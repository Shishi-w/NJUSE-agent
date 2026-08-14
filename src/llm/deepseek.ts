import OpenAI from 'openai';
import type { Message, ToolDef, ToolCall, LLMResponse } from '../core/types.js';
import type { LLMProvider } from './provider.js';

// 与 OpenAI SDK 解耦的最小结构类型，方便纯函数离线白盒测试（不发起网络）。
interface OpenAIToolCall {
  id: string;
  type: string;
  function: { name: string; arguments: string };
}

interface OpenAICompletionMessage {
  role: string;
  content: string | null;
  tool_calls?: OpenAIToolCall[];
}

export interface OpenAICompletionLike {
  choices: { finish_reason: string | null; message: OpenAICompletionMessage }[];
}

// 内部 Message → OpenAI Chat Completions 消息格式。
export function mapMessages(messages: Message[]): unknown[] {
  return messages.map((m) => {
    if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
        })),
      };
    }
    if (m.role === 'tool') {
      return { role: 'tool', content: m.content, tool_call_id: m.toolCallId };
    }
    return { role: m.role, content: m.content };
  });
}

// 内部 ToolDef 已经是 OpenAI 兼容结构，直接透传。
export function mapTools(tools: ToolDef[]): unknown[] {
  return tools;
}

// OpenAI 补全响应 → 内部 LLMResponse。tool call 的 arguments 是 JSON string，需解析。
export function parseResponse(completion: OpenAICompletionLike): LLMResponse {
  const choice = completion.choices[0];
  if (!choice) {
    return { done: true, text: '' };
  }
  const msg = choice.message;
  const toolCalls: ToolCall[] | undefined = msg.tool_calls?.map((tc) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function.arguments);
    } catch {
      args = {};
    }
    return { id: tc.id, name: tc.function.name, arguments: args };
  });

  if (toolCalls && toolCalls.length > 0) {
    return { done: false, text: msg.content ?? undefined, toolCalls };
  }
  return { done: true, text: msg.content ?? '' };
}

export interface DeepSeekOptions {
  apiKey: string;
  model: string;
  maxTokens?: number;
  temperature?: number;
  baseURL?: string;
}

// 真实供应商适配器：DeepSeek API 兼容 OpenAI 格式。
// 仅在运行时调用真实网络；单元测试只测 mapMessages / parseResponse 纯函数。
export class DeepSeekProvider implements LLMProvider {
  private readonly client: OpenAI;
  private readonly model: string;
  private readonly maxTokens: number;
  private readonly temperature: number;

  constructor(opts: DeepSeekOptions) {
    this.client = new OpenAI({
      apiKey: opts.apiKey,
      baseURL: opts.baseURL ?? 'https://api.deepseek.com',
    });
    this.model = opts.model;
    this.maxTokens = opts.maxTokens ?? 4096;
    this.temperature = opts.temperature ?? 0.1;
  }

  async complete(messages: Message[], tools: ToolDef[]): Promise<LLMResponse> {
    const completion = await this.client.chat.completions.create({
      model: this.model,
      messages: mapMessages(messages) as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      tools: tools.length > 0 ? (mapTools(tools) as OpenAI.Chat.Completions.ChatCompletionTool[]) : undefined,
      max_tokens: this.maxTokens,
      temperature: this.temperature,
    });
    return parseResponse(completion as unknown as OpenAICompletionLike);
  }
}
