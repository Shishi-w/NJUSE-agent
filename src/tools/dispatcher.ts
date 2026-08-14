import type { ToolCall, ToolResult } from '../core/types.js';
import type { ToolRegistry } from './registry.js';

// 工具分发器：把 LLM 返回的 ToolCall 委托给注册表执行。
export class ToolDispatcher {
  constructor(private readonly registry: ToolRegistry) {}

  async execute(call: ToolCall): Promise<ToolResult> {
    const tool = this.registry.get(call.name);
    if (!tool) {
      throw new Error(`工具未注册: ${call.name}`);
    }
    return tool.execute(call.arguments);
  }
}
