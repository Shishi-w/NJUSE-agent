import type { Message, ToolDef, LLMResponse } from '../core/types.js';

// LLM 抽象层：harness 主循环只依赖此接口。
// 生产用 DeepSeekProvider（真实 API），测试用 MockLLMProvider（脚本化，零网络）。
export interface LLMProvider {
  complete(messages: Message[], tools: ToolDef[]): Promise<LLMResponse>;
}
