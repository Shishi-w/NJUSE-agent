import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryStorage, type ProjectMemory } from './storage.js';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'njuse-mem-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('MemoryStorage', () => {
  it('不存在时返回空记忆', () => {
    const store = new MemoryStorage(dir);
    const mem = store.load('/some/project');
    expect(mem.conventions).toEqual([]);
    expect(mem.decisions).toEqual([]);
  });

  it('保存后可跨会话加载', () => {
    const store = new MemoryStorage(dir);
    const mem: ProjectMemory = {
      conventions: ['use TypeScript'],
      decisions: [{ title: 'feedback as deep contribution', rationale: 'pure functions', date: '2026-08-14' }],
      lastUpdated: '',
    };
    store.save('/proj/a', mem);
    const loaded = store.load('/proj/a');
    expect(loaded.conventions).toEqual(['use TypeScript']);
    expect(loaded.decisions[0].title).toBe('feedback as deep contribution');
    expect(loaded.lastUpdated).not.toBe('');
  });

  it('不同项目路径互不干扰', () => {
    const store = new MemoryStorage(dir);
    store.save('/proj/a', { conventions: ['A'], decisions: [], lastUpdated: '' });
    store.save('/proj/b', { conventions: ['B'], decisions: [], lastUpdated: '' });
    expect(store.load('/proj/a').conventions).toEqual(['A']);
    expect(store.load('/proj/b').conventions).toEqual(['B']);
  });
});
