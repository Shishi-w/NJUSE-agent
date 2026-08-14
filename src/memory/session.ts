import { randomUUID } from 'node:crypto';
import type { Session, Message } from '../core/types.js';

// 会话：维护对话历史与步数。harness 主循环全程持有一个 Session。
export function createSession(id?: string): Session {
  return { id: id ?? randomUUID(), messages: [], steps: 0, createdAt: new Date() };
}

export function addMessage(session: Session, msg: Message): void {
  session.messages.push(msg);
}

// 把工具执行结果作为 tool 消息回灌给 LLM。
export function addToolResultMessage(session: Session, toolCallId: string, output: string): void {
  session.messages.push({ role: 'tool', content: output, toolCallId });
}
