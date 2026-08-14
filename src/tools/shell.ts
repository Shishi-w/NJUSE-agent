import type { SandboxExecutor } from '../sandbox/executor.js';
import type { Tool } from './registry.js';

export function createShellTool(executor: SandboxExecutor): Tool {
  return {
    def: {
      type: 'function',
      function: {
        name: 'shell',
        description: '在沙箱中执行一条 shell 命令，返回 stdout/stderr',
        parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
      },
    },
    async execute(args) {
      const command = String(args.command ?? '');
      if (!command) return { success: false, output: '缺少 command 参数' };
      return executor.run(command);
    },
  };
}
