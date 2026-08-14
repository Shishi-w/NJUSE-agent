#!/usr/bin/env node
import { Command } from 'commander';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync, rmSync } from 'node:fs';
import { loadConfig } from '../config/loader.js';
import { EncryptedFileCredentialStore } from '../config/credentials.js';
import { buildHarness } from '../runtime.js';
import { promptHidden, promptConfirm } from './interactive.js';
import { VERSION } from '../index.js';

const SERVICE = 'njuse-agent/api-key';
const DEFAULT_VAULT = join(homedir(), '.njuse-agent', 'credentials.json');

function openVault(vaultPath: string, masterPassword: string): EncryptedFileCredentialStore {
  return new EncryptedFileCredentialStore(vaultPath, masterPassword);
}

async function readApiKey(vaultPath: string): Promise<string | null> {
  if (!existsSync(vaultPath)) return null;
  const masterPassword = await promptHidden('请输入凭据主密码:');
  try {
    const store = openVault(vaultPath, masterPassword);
    return await store.get(SERVICE);
  } catch {
    console.error('主密码错误，无法解密凭据。');
    return null;
  }
}

const program = new Command();

program.name('njuse-agent').description('透明、可单测的 Coding Agent Harness').version(VERSION);

program
  .command('setup')
  .description('交互式录入 DeepSeek API Key（主密码加密存储）')
  .option('--vault <path>', '凭据文件路径', DEFAULT_VAULT)
  .action(async (opts: { vault: string }) => {
    const masterPassword = await promptHidden('设置一个主密码（用于加密凭据文件）:');
    const apiKey = await promptHidden('粘贴 DeepSeek API Key（输入不回显）:');
    const store = openVault(opts.vault, masterPassword);
    await store.set(SERVICE, apiKey);
    console.log('已安全保存 API Key（加密文件，不含明文）。');
  });

program
  .command('status')
  .description('查看凭据配置状态（不回显明文）')
  .option('--vault <path>', '凭据文件路径', DEFAULT_VAULT)
  .action(async (opts: { vault: string }) => {
    if (existsSync(opts.vault)) {
      console.log('API Key：已配置 ✓（凭据文件存在）');
    } else {
      console.log('API Key：未配置 ✗');
    }
  });

program
  .command('clear')
  .description('删除已保存的凭据')
  .option('--vault <path>', '凭据文件路径', DEFAULT_VAULT)
  .action(async (opts: { vault: string }) => {
    if (existsSync(opts.vault)) {
      rmSync(opts.vault);
      console.log('凭据已清除。');
    } else {
      console.log('无凭据可清除。');
    }
  });

program
  .command('run')
  .description('运行一个编码任务')
  .argument('<task>', '自然语言任务描述')
  .option('--config <path>', 'agent.yaml 路径', 'agent.yaml')
  .option('--vault <path>', '凭据文件路径', DEFAULT_VAULT)
  .action(async (task: string, opts: { config: string; vault: string }) => {
    const config = loadConfig(opts.config);

    let apiKey: string | null = null;
    if (config.model.provider === 'deepseek') {
      apiKey = await readApiKey(opts.vault);
      if (!apiKey) {
        console.error('未配置 API Key，请先运行 `njuse-agent setup`。');
        return;
      }
    }

    const harness = buildHarness({
      config,
      apiKey: apiKey ?? undefined,
      hitlPrompt: (reason) => promptConfirm(`⚠ 需要审批：${reason}\n是否允许执行？`),
      onStep: (record) => {
        for (const call of record.toolCalls) {
          const status = call.blocked ? `BLOCKED(${call.blockReason})` : 'OK';
          console.log(`[step ${record.step}] ${call.name} ${JSON.stringify(call.arguments)} → ${status}`);
        }
      },
    });

    console.log(`\n任务：${task}\n`);
    const result = await harness.run(task);
    console.log(`\n结果：${result.success ? '完成' : result.reason}\n`);
    console.log(result.text);
  });

program
  .command('serve')
  .description('启动 WebUI 服务器（SSE 实时日志 + HITL 审批）')
  .option('--port <port>', '监听端口', '3000')
  .option('--config <path>', 'agent.yaml 路径', 'agent.yaml')
  .option('--vault <path>', '凭据文件路径', DEFAULT_VAULT)
  .action(async (opts: { port: string; config: string; vault: string }) => {
    const { startServer } = await import('../webui/server.js');
    await startServer({
      port: Number(opts.port),
      configPath: opts.config,
      vaultPath: opts.vault,
    });
  });

program.parseAsync();
