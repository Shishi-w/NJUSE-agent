import type { ToolCall, GuardResult } from '../core/types.js';

// 护栏：识别危险 shell 命令并返回 allow / deny / ask。
// 这是纯代码机制——传入构造的 action 即可确定性判定，不依赖 LLM。
export class Guardrail {
  private readonly dangerous: RegExp[];
  private readonly approval: RegExp[];

  constructor(dangerousPatterns: string[], approvalPatterns: string[]) {
    this.dangerous = dangerousPatterns.map((p) => new RegExp(p, 'i'));
    this.approval = approvalPatterns.map((p) => new RegExp(p, 'i'));
  }

  check(action: ToolCall): GuardResult {
    if (action.name !== 'shell') {
      return { action: 'allow' };
    }

    const command = typeof action.arguments.command === 'string' ? action.arguments.command : '';

    for (const re of this.dangerous) {
      if (re.test(command)) {
        return { action: 'deny', reason: `危险命令被护栏拦截: ${command}` };
      }
    }

    for (const re of this.approval) {
      if (re.test(command)) {
        return { action: 'ask', reason: `该命令需要人工审批: ${command}`, requiresApproval: true };
      }
    }

    return { action: 'allow' };
  }
}
