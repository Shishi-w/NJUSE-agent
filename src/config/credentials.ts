import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// 凭据存储接口：get/set/delete，绝不回显明文（get 只返回给调用方，status 命令只显示"已配置/未配置"）。
export interface CredentialStore {
  get(service: string): Promise<string | null>;
  set(service: string, value: string): Promise<void>;
  delete(service: string): Promise<void>;
}

// Mock 存储：内存 Map，仅用于离线单元测试。
export class MockCredentialStore implements CredentialStore {
  private readonly map = new Map<string, string>();

  async get(service: string): Promise<string | null> {
    return this.map.get(service) ?? null;
  }

  async set(service: string, value: string): Promise<void> {
    this.map.set(service, value);
  }

  async delete(service: string): Promise<void> {
    this.map.delete(service);
  }
}

interface VaultEntry {
  iv: string;
  data: string;
}

interface VaultFile {
  salt: string;
  entries: Record<string, VaultEntry>;
}

// 带主密码的加密文件存储（§3.1 允许的形态之一）：
// 主密码经 scrypt 派生密钥，每个条目用 AES-256-GCM 独立加密（随机 IV + auth tag）。
// 不依赖任何原生模块，跨平台可移植；密文落盘，主密码仅存内存。
export class EncryptedFileCredentialStore implements CredentialStore {
  private readonly key: Buffer;
  private readonly salt: Buffer;
  private readonly entries: Record<string, string> = {};

  constructor(
    private readonly vaultPath: string,
    masterPassword: string,
  ) {
    if (existsSync(vaultPath)) {
      const vault = JSON.parse(readFileSync(vaultPath, 'utf8')) as VaultFile;
      this.salt = Buffer.from(vault.salt, 'base64');
      this.key = scryptSync(masterPassword, this.salt, 32);
      for (const [svc, entry] of Object.entries(vault.entries)) {
        try {
          this.entries[svc] = this.decrypt(entry);
        } catch {
          throw new Error('主密码错误，无法解密凭据文件');
        }
      }
    } else {
      this.salt = randomBytes(16);
      this.key = scryptSync(masterPassword, this.salt, 32);
    }
  }

  private encrypt(value: string): VaultEntry {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return { iv: iv.toString('base64'), data: Buffer.concat([enc, tag]).toString('base64') };
  }

  private decrypt(entry: VaultEntry): string {
    const iv = Buffer.from(entry.iv, 'base64');
    const buf = Buffer.from(entry.data, 'base64');
    const tag = buf.subarray(buf.length - 16);
    const enc = buf.subarray(0, buf.length - 16);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  }

  private persist(): void {
    mkdirSync(dirname(this.vaultPath), { recursive: true });
    const vault: VaultFile = {
      salt: this.salt.toString('base64'),
      entries: Object.fromEntries(Object.entries(this.entries).map(([svc, val]) => [svc, this.encrypt(val)])),
    };
    writeFileSync(this.vaultPath, JSON.stringify(vault, null, 2), 'utf8');
  }

  async get(service: string): Promise<string | null> {
    return this.entries[service] ?? null;
  }

  async set(service: string, value: string): Promise<void> {
    this.entries[service] = value;
    this.persist();
  }

  async delete(service: string): Promise<void> {
    delete this.entries[service];
    this.persist();
  }
}
