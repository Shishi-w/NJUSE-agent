import { execSync } from 'node:child_process';
import type { ToolResult } from '../core/types.js';
import type { SandboxExecutor } from './executor.js';

// 直接执行器：在宿主机进程内执行命令，带超时。是 sandbox.mode=direct 的实现。
// 安全边界由上游护栏 + 权限 + HITL 保证，本执行器只负责执行与超时。
export class DirectExecutor implements SandboxExecutor {
  async run(command: string, timeoutMs = 30000): Promise<ToolResult> {
    try {
      const output = execSync(command, { timeout: timeoutMs, encoding: 'utf8' });
      return { success: true, output };
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      return { success: false, output: [e.stdout, e.stderr, e.message].filter(Boolean).join('\n').trim() };
    }
  }
}
