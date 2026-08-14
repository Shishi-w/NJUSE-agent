import { describe, it, expect } from 'vitest';
import { Permissions } from './permissions.js';
import type { PermissionsConfig } from '../config/schema.js';

describe('Permissions', () => {
  const config: PermissionsConfig = {
    rules: {
      read_file: 'allow',
      write_file: 'ask',
      shell: { default: 'ask', allowlist: ['npm test', 'npm run build'] },
    },
  };

  it('read_file 配置为 allow → allow', () => {
    const p = new Permissions(config);
    expect(p.decide('read_file', {})).toBe('allow');
  });

  it('shell 白名单命中 → allow', () => {
    const p = new Permissions(config);
    expect(p.decide('shell', { command: 'npm test' })).toBe('allow');
  });

  it('shell 未知命令 → ask', () => {
    const p = new Permissions(config);
    expect(p.decide('shell', { command: 'rm ./tmp' })).toBe('ask');
  });

  it('未注册工具 → deny', () => {
    const p = new Permissions(config);
    expect(p.decide('delete_db', {})).toBe('deny');
  });

  it('write_file 配置为 ask → ask', () => {
    const p = new Permissions(config);
    expect(p.decide('write_file', {})).toBe('ask');
  });
});
