import { describe, it, expect } from 'vitest';
import { MockLLMProvider } from './mock.js';
import type { LLMResponse, ToolCall } from '../core/types.js';

function toolCall(name: string, args: Record<string, unknown> = {}): ToolCall {
  return { id: `call_${name}`, name, arguments: args };
}

describe('MockLLMProvider', () => {
  it('按序返回预设响应（toolCall → text → done）', async () => {
    const script: LLMResponse[] = [
      { done: false, toolCalls: [toolCall('read_file', { path: '/a.ts' })] },
      { done: false, text: 'reading...' },
      { done: true, text: 'done' },
    ];
    const mock = new MockLLMProvider(script);

    const r1 = await mock.complete([], []);
    const r2 = await mock.complete([], []);
    const r3 = await mock.complete([], []);

    expect(r1.toolCalls).toHaveLength(1);
    expect(r1.toolCalls![0].name).toBe('read_file');
    expect(r2.text).toBe('reading...');
    expect(r3.done).toBe(true);
    expect(mock.consumed).toBe(3);
  });

  it('脚本耗尽时抛异常', async () => {
    const mock = new MockLLMProvider([{ done: true, text: 'x' }]);
    await mock.complete([], []);
    await expect(mock.complete([], [])).rejects.toThrow(/exhausted/);
  });

  it('空脚本第一次调用即抛异常', async () => {
    const mock = new MockLLMProvider([]);
    await expect(mock.complete([], [])).rejects.toThrow(/exhausted/);
  });
});
