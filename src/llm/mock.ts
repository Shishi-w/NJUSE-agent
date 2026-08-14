import type { Message, ToolDef, LLMResponse } from '../core/types.js';
import type { LLMProvider } from './provider.js';

// 脚本化的 Mock LLM：每次 complete() 按序消费一个预设响应。
// 用于离线确定性测试，验证 harness 的每一个机制，不依赖真实 LLM。
export class MockLLMProvider implements LLMProvider {
  private index = 0;

  constructor(private readonly script: LLMResponse[]) {}

  async complete(_messages: Message[], _tools: ToolDef[]): Promise<LLMResponse> {
    if (this.index >= this.script.length) {
      throw new Error('mock LLM script exhausted');
    }
    return this.script[this.index++];
  }

  /** 已消费的响应数，供测试断言轮次。 */
  get consumed(): number {
    return this.index;
  }
}
