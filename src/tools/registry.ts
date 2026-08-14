import type { ToolDef, ToolResult } from '../core/types.js';

// 工具：一个可被 agent 调用的动作。execute 接收 LLM 解析出的 arguments。
export interface Tool {
  def: ToolDef;
  execute(args: Record<string, unknown>): Promise<ToolResult> | ToolResult;
}

// 工具注册表：按名查找。harness 主循环依赖它做工具分发。
export class ToolRegistry {
  private readonly tools = new Map<string, Tool>();

  register(tool: Tool): void {
    this.tools.set(tool.def.function.name, tool);
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  list(): ToolDef[] {
    return [...this.tools.values()].map((t) => t.def);
  }
}
