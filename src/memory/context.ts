import type { Message, Session, ToolDef } from '../core/types.js';

export interface AgentContext {
  messages: Message[];
  tools: ToolDef[];
}

// token 估算：约 4 字符/token，用于无 tokenizer 时的上下文预算裁剪。
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// 从最新消息开始累加，超出预算即停止，丢弃更早的消息。
export function trimHistory(messages: Message[], maxTokens: number): Message[] {
  const kept: Message[] = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const cost = estimateTokens(messages[i].content) + 4; // 每条消息的角色/元数据开销
    if (kept.length > 0 && used + cost > maxTokens) break;
    used += cost;
    kept.unshift(messages[i]);
  }
  return kept;
}

// 构建发给 LLM 的完整上下文：system prompt + 裁剪后的历史 + 工具定义。
export function buildContext(
  session: Session,
  tools: ToolDef[],
  systemPrompt: string,
  maxHistoryTokens: number,
): AgentContext {
  const system: Message = { role: 'system', content: systemPrompt };
  const history = trimHistory(session.messages, maxHistoryTokens);
  return { messages: [system, ...history], tools };
}
