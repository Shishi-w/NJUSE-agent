import { describe, it, expect, vi } from 'vitest';
import { HITL } from './hitl.js';

describe('HITL', () => {
  it('allow 自动通过，不调用回调', async () => {
    const cb = vi.fn(async () => true);
    const hitl = new HITL(cb);
    const ok = await hitl.requestApproval({ action: 'allow' });
    expect(ok).toBe(true);
    expect(cb).not.toHaveBeenCalled();
  });

  it('deny 自动拒绝，不调用回调', async () => {
    const cb = vi.fn(async () => true);
    const hitl = new HITL(cb);
    const ok = await hitl.requestApproval({ action: 'deny', reason: 'nope' });
    expect(ok).toBe(false);
    expect(cb).not.toHaveBeenCalled();
  });

  it('ask 调用回调并返回其值（true）', async () => {
    const cb = vi.fn(async () => true);
    const hitl = new HITL(cb);
    const ok = await hitl.requestApproval({ action: 'ask', reason: 'npm publish', requiresApproval: true });
    expect(ok).toBe(true);
    expect(cb).toHaveBeenCalledWith('npm publish');
  });

  it('ask 回调返回 false 时拒绝', async () => {
    const cb = vi.fn(async () => false);
    const hitl = new HITL(cb);
    const ok = await hitl.requestApproval({ action: 'ask', reason: 'git push', requiresApproval: true });
    expect(ok).toBe(false);
  });
});
