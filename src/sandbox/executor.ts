import type { ToolResult } from '../core/types.js';

// 沙箱执行器接口：命令执行边界。direct = 宿主机直接执行，docker = 容器内执行。
export interface SandboxExecutor {
  run(command: string, timeoutMs?: number): Promise<ToolResult>;
}
