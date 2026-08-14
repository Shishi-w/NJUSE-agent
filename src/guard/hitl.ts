import type { GuardResult } from '../core/types.js';

// Human-In-The-Loop：把 "ask" 交给可注入的审批回调。
// 终端模式回调是 Inquirer confirm，WebUI 模式回调是浏览器按钮，测试模式是纯函数。
export class HITL {
  constructor(private readonly prompt: (reason: string) => Promise<boolean>) {}

  async requestApproval(result: GuardResult): Promise<boolean> {
    if (result.action === 'allow') return true;
    if (result.action === 'deny') return false;
    return this.prompt(result.reason);
  }
}
