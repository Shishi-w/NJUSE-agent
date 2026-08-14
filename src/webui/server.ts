import express from 'express';
import type { Response } from 'express';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config/loader.js';
import { EncryptedFileCredentialStore } from '../config/credentials.js';
import { buildHarness } from '../runtime.js';
import type { StepRecord } from '../core/harness.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', '..', 'public');

export interface ServeOptions {
  port: number;
  configPath: string;
  vaultPath: string;
}

// 读取 API Key：优先环境变量，其次用主密码解密 vault。都不存在返回 null。
async function resolveApiKey(vaultPath: string): Promise<string | null> {
  if (process.env.NJUSE_AGENT_API_KEY) return process.env.NJUSE_AGENT_API_KEY;
  const master = process.env.NJUSE_AGENT_MASTER_PASSWORD;
  if (master && existsSync(vaultPath)) {
    try {
      return await new EncryptedFileCredentialStore(vaultPath, master).get('njuse-agent/api-key');
    } catch {
      return null;
    }
  }
  return null;
}

export async function startServer(opts: ServeOptions): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use(express.static(publicDir));

  const clients = new Set<Response>();
  let approveResolver: ((approved: boolean) => void) | null = null;

  function broadcast(event: string, data: unknown): void {
    for (const c of clients) {
      c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  }

  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    clients.add(res);
    req.on('close', () => clients.delete(res));
  });

  app.post('/api/hitl/respond', (req, res) => {
    const approved = Boolean(req.body?.approved);
    if (approveResolver) {
      approveResolver(approved);
      approveResolver = null;
    }
    res.json({ ok: true });
  });

  app.post('/api/run', async (req, res) => {
    const task = String(req.body?.task ?? '').trim();
    if (!task) {
      res.status(400).json({ error: '缺少 task' });
      return;
    }

    const config = loadConfig(opts.configPath);
    const apiKey = config.model.provider === 'deepseek' ? await resolveApiKey(opts.vaultPath) : undefined;
    if (config.model.provider === 'deepseek' && !apiKey) {
      res.status(400).json({ error: '未配置 API Key。请设置 NJUSE_AGENT_API_KEY 环境变量，或提供 NJUSE_AGENT_MASTER_PASSWORD 解密 vault。' });
      return;
    }

    broadcast('status', { message: `开始任务: ${task}` });

    const hitlPrompt = (reason: string): Promise<boolean> => {
      return new Promise((resolve) => {
        approveResolver = resolve;
        broadcast('approval_required', { reason });
      });
    };

    const harness = buildHarness({
      config,
      apiKey: apiKey ?? undefined,
      hitlPrompt,
      onStep: (record: StepRecord) => broadcast('step', record),
    });

    try {
      const result = await harness.run(task);
      broadcast('done', result);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      broadcast('error', { message });
      res.status(500).json({ error: message });
    }
  });

  app.listen(opts.port, () => {
    console.log(`[njuse-agent] WebUI 运行在 http://localhost:${opts.port}`);
  });
}
