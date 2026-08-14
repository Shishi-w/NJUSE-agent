import { describe, it, expect } from 'vitest';
import { DirectExecutor } from './direct.js';

describe('DirectExecutor', () => {
  const exec = new DirectExecutor();

  it('执行 echo 成功', async () => {
    const r = await exec.run('echo test123');
    expect(r.success).toBe(true);
    expect(r.output).toContain('test123');
  });

  it('错误命令 → success=false', async () => {
    const r = await exec.run('nonexistentcmd_xyz');
    expect(r.success).toBe(false);
  });
});
