import { describe, it, expect } from 'vitest';
import { createSession, addMessage } from './session.js';
import { buildContext, trimHistory, estimateTokens } from './context.js';
import type { ToolDef, Message } from '../core/types.js';

const tools: ToolDef[] = [{ type: 'function', function: { name: 'read_file', description: 'd', parameters: {} } }];

describe('ContextBuilder', () => {
  it('构建上下文：首条为 system，tools 正确', () => {
    const session = createSession();
    addMessage(session, { role: 'user', content: 'hi' });
    const ctx = buildContext(session, tools, 'You are a coding agent', 8000);
    expect(ctx.messages[0]).toEqual({ role: 'system', content: 'You are a coding agent' });
    expect(ctx.tools).toEqual(tools);
  });

  it('空 session 构建后仅含 system message', () => {
    const session = createSession();
    const ctx = buildContext(session, tools, 'sys', 8000);
    expect(ctx.messages).toHaveLength(1);
    expect(ctx.messages[0].role).toBe('system');
  });

  it('100 条长消息 → 裁剪后数量显著减少', () => {
    const session = createSession();
    const longText = 'x'.repeat(2000); // ~500 tokens each
    for (let i = 0; i < 100; i++) {
      addMessage(session, { role: 'user', content: `${i}:${longText}` });
    }
    const trimmed = trimHistory(session.messages, 8000);
    expect(trimmed.length).toBeLessThan(50);
  });

  it('trimHistory 保留最新消息', () => {
    const msgs: Message[] = [
      { role: 'user', content: 'old' },
      { role: 'user', content: 'new' },
    ];
    const trimmed = trimHistory(msgs, 1);
    expect(trimmed[trimmed.length - 1].content).toBe('new');
  });

  it('estimateTokens 约 4 字符/token', () => {
    expect(estimateTokens('12345678')).toBe(2);
  });
});
