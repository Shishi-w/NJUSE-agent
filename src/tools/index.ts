import type { SandboxExecutor } from '../sandbox/executor.js';
import { ToolRegistry } from './registry.js';
import { readFileTool } from './read-file.js';
import { writeFileTool } from './write-file.js';
import { createShellTool } from './shell.js';
import { createRunTestsTool } from './run-tests.js';

// 组装内置工具注册表。shell / run_tests 依赖沙箱执行器（direct 或 docker）。
export function buildToolRegistry(executor: SandboxExecutor): ToolRegistry {
  const registry = new ToolRegistry();
  registry.register(readFileTool);
  registry.register(writeFileTool);
  registry.register(createShellTool(executor));
  registry.register(createRunTestsTool(executor));
  return registry;
}

export { ToolRegistry } from './registry.js';
export type { Tool } from './registry.js';
