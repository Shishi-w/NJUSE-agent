import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, DEFAULT_DANGEROUS_PATTERNS } from './loader.js';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'njuse-config-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function writeConfig(content: string): string {
  const p = join(dir, 'agent.yaml');
  writeFileSync(p, content, 'utf8');
  return p;
}

describe('loadConfig', () => {
  it('加载最小配置并填充默认值', () => {
    const p = writeConfig('model:\n  provider: mock\n  model: mock-1\n');
    const cfg = loadConfig(p);

    expect(cfg.model.provider).toBe('mock');
    expect(cfg.model.model).toBe('mock-1');
    expect(cfg.model.maxTokens).toBe(4096);
    expect(cfg.model.temperature).toBe(0.1);
    expect(cfg.loop.maxSteps).toBe(50);
    expect(cfg.loop.maxHistoryTokens).toBe(8000);
    expect(cfg.sandbox.mode).toBe('direct');
    expect(cfg.guard.dangerousPatterns.length).toBeGreaterThan(0);
    expect(cfg.guard.dangerousPatterns).toEqual(DEFAULT_DANGEROUS_PATTERNS);
  });

  it('缺少 model 字段时抛异常', () => {
    const p = writeConfig('loop:\n  maxSteps: 5\n');
    expect(() => loadConfig(p)).toThrow(/model/);
  });

  it('model.provider 非法值时抛异常', () => {
    const p = writeConfig('model:\n  provider: gpt-4\n  model: x\n');
    expect(() => loadConfig(p)).toThrow(/provider/);
  });

  it('覆盖 loop 和 model 的字段', () => {
    const p = writeConfig(
      'model:\n  provider: deepseek\n  model: deepseek-chat\n  maxTokens: 2048\n  temperature: 0.7\nloop:\n  maxSteps: 3\n',
    );
    const cfg = loadConfig(p);
    expect(cfg.model.maxTokens).toBe(2048);
    expect(cfg.model.temperature).toBe(0.7);
    expect(cfg.loop.maxSteps).toBe(3);
  });

  it('缺少 model.model 字段时抛异常', () => {
    const p = writeConfig('model:\n  provider: mock\n');
    expect(() => loadConfig(p)).toThrow(/model\.model/);
  });
});
