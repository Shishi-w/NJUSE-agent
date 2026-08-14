import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MockCredentialStore, EncryptedFileCredentialStore } from './credentials.js';

describe('MockCredentialStore', () => {
  const store = new MockCredentialStore();

  it('set → get 值一致', async () => {
    await store.set('api-key', 'sk-test-123');
    expect(await store.get('api-key')).toBe('sk-test-123');
  });

  it('get 不存在 → null', async () => {
    expect(await store.get('nonexistent')).toBeNull();
  });

  it('delete 后 get 返回 null', async () => {
    await store.set('tmp', 'x');
    await store.delete('tmp');
    expect(await store.get('tmp')).toBeNull();
  });
});

describe('EncryptedFileCredentialStore', () => {
  let dir: string;
  let vaultPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'njuse-vault-'));
    vaultPath = join(dir, 'vault.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('set → get 往返一致', async () => {
    const store = new EncryptedFileCredentialStore(vaultPath, 'master-pw');
    await store.set('api-key', 'sk-secret-abc');
    expect(await store.get('api-key')).toBe('sk-secret-abc');
  });

  it('密文文件不包含明文', async () => {
    const store = new EncryptedFileCredentialStore(vaultPath, 'master-pw');
    await store.set('api-key', 'sk-secret-abc');
    const raw = readFileSync(vaultPath, 'utf8');
    expect(raw).not.toContain('sk-secret-abc');
  });

  it('可跨实例加载（同一主密码）', async () => {
    const s1 = new EncryptedFileCredentialStore(vaultPath, 'master-pw');
    await s1.set('api-key', 'sk-persist');
    const s2 = new EncryptedFileCredentialStore(vaultPath, 'master-pw');
    expect(await s2.get('api-key')).toBe('sk-persist');
  });

  it('错误主密码 → 抛异常', () => {
    const s1 = new EncryptedFileCredentialStore(vaultPath, 'correct');
    void s1.set('api-key', 'x');
    expect(() => new EncryptedFileCredentialStore(vaultPath, 'wrong')).toThrow(/主密码/);
  });

  it('delete 后 get 返回 null 并持久化', async () => {
    const store = new EncryptedFileCredentialStore(vaultPath, 'master-pw');
    await store.set('api-key', 'x');
    await store.delete('api-key');
    expect(await store.get('api-key')).toBeNull();
    const s2 = new EncryptedFileCredentialStore(vaultPath, 'master-pw');
    expect(await s2.get('api-key')).toBeNull();
  });
});
