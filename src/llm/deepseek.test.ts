import { describe, it, expect } from 'vitest';
import { DeepSeekProvider, mapMessages, mapTools, parseResponse } from './deepseek.js';
import type { Message, ToolDef } from '../core/types.js';

describe('DeepSeekProvider (白盒，无网络)', () => {
  it('构造成功且不因缺 apiKey 抛异常（SDK 在调用时才校验）', () => {
    const p = new DeepSeekProvider({ apiKey: '', model: 'deepseek-chat' });
    expect(p).toBeDefined();
  });

  it('mapMessages 正确映射 assistant tool_calls（arguments 序列化为 JSON string）', () => {
    const msgs: Message[] = [
      { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'read_file', arguments: { path: '/a.ts' } }] },
    ];
    const out = mapMessages(msgs) as Array<Record<string, unknown>>;
    expect(out[0].role).toBe('assistant');
    const tcs = out[0].tool_calls as Array<Record<string, unknown>>;
    expect(tcs[0].function).toEqual({ name: 'read_file', arguments: '{"path":"/a.ts"}' });
  });

  it('mapMessages 映射 tool 消息携带 tool_call_id', () => {
    const msgs: Message[] = [{ role: 'tool', content: 'result', toolCallId: 'c1' }];
    const out = mapMessages(msgs) as Array<Record<string, unknown>>;
    expect(out[0]).toEqual({ role: 'tool', content: 'result', tool_call_id: 'c1' });
  });

  it('mapTools 透传 OpenAI 兼容结构', () => {
    const tools: ToolDef[] = [{ type: 'function', function: { name: 'shell', description: 'd', parameters: {} } }];
    expect(mapTools(tools)).toEqual(tools);
  });

  it('parseResponse 解析 tool_calls（JSON string → 对象）', () => {
    const res = parseResponse({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [{ id: 'c1', type: 'function', function: { name: 'shell', arguments: '{"command":"npm test"}' } }],
          },
        },
      ],
    });
    expect(res.done).toBe(false);
    expect(res.toolCalls).toHaveLength(1);
    expect(res.toolCalls![0].name).toBe('shell');
    expect(res.toolCalls![0].arguments).toEqual({ command: 'npm test' });
  });

  it('parseResponse 解析 finish_reason=stop 为 done', () => {
    const res = parseResponse({
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'All done' } }],
    });
    expect(res.done).toBe(true);
    expect(res.text).toBe('All done');
  });

  it('parseResponse 对非法 arguments JSON 容错为空对象', () => {
    const res = parseResponse({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [{ id: 'c1', type: 'function', function: { name: 'x', arguments: 'not-json' } }],
          },
        },
      ],
    });
    expect(res.toolCalls![0].arguments).toEqual({});
  });
});
