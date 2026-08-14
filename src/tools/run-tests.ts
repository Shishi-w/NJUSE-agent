import type { SandboxExecutor } from '../sandbox/executor.js';
import type { Tool } from './registry.js';

export function createRunTestsTool(executor: SandboxExecutor): Tool {
  return {
    def: {
      type: 'function',
      function: {
        name: 'run_tests',
        description: '运行测试套件（默认 npm test），返回原始输出供反馈闭环解析',
        parameters: { type: 'object', properties: { command: { type: 'string' } } },
      },
    },
    async execute(args) {
      const command = String(args.command ?? 'npm test');
      return executor.run(command, 120000);
    },
  };
}
