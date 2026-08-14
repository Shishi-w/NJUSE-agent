import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DirectExecutor } from '../sandbox/direct.js';
import { buildToolRegistry } from './index.js';
import type { ToolDispatcher } from './dispatcher.js';
import { ToolDispatcher as Dispatcher } from './dispatcher.js';

let dir: string;
let dispatcher: ToolDispatcher;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'njuse-tools-'));
  dispatcher = new Dispatcher(buildToolRegistry(new DirectExecutor()));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('built-in tools', () => {
  it('read_file 读存在的文件 → success', async () => {
    const p = join(dir, 'a.txt');
    writeFileSync(p, 'hello content', 'utf8');
    const r = await dispatcher.execute({ id: 'c1', name: 'read_file', arguments: { path: p } });
    expect(r.success).toBe(true);
    expect(r.output).toBe('hello content');
  });

  it('read_file 读不存在的文件 → fail', async () => {
    const r = await dispatcher.execute({ id: 'c1', name: 'read_file', arguments: { path: join(dir, 'nope.txt') } });
    expect(r.success).toBe(false);
  });

  it('write_file 写入后可读回验证', async () => {
    const p = join(dir, 'sub', 'b.txt');
    const w = await dispatcher.execute({ id: 'c1', name: 'write_file', arguments: { path: p, content: 'data' } });
    expect(w.success).toBe(true);
    expect(readFileSync(p, 'utf8')).toBe('data');
  });

  it('shell echo 输出内容', async () => {
    const r = await dispatcher.execute({ id: 'c1', name: 'shell', arguments: { command: 'echo hello' } });
    expect(r.success).toBe(true);
    expect(r.output).toContain('hello');
  });

  it('shell 错误命令 → success=false', async () => {
    const r = await dispatcher.execute({ id: 'c1', name: 'shell', arguments: { command: 'nonexistentcmd_xyz' } });
    expect(r.success).toBe(false);
  });

  it('run_tests 运行不存在的命令 → success=false', async () => {
    const r = await dispatcher.execute({ id: 'c1', name: 'run_tests', arguments: { command: 'nonexistent-test-cmd' } });
    expect(r.success).toBe(false);
  });
});
