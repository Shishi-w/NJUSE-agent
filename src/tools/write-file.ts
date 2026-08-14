import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Tool } from './registry.js';

export const writeFileTool: Tool = {
  def: {
    type: 'function',
    function: {
      name: 'write_file',
      description: '写入文件内容（自动创建父目录）',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, content: { type: 'string' } },
        required: ['path', 'content'],
      },
    },
  },
  execute(args) {
    const path = String(args.path ?? '');
    const content = String(args.content ?? '');
    if (!path) return { success: false, output: '缺少 path 参数' };
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content, 'utf8');
      return { success: true, output: `已写入 ${path}` };
    } catch (err) {
      return { success: false, output: `写入失败: ${err instanceof Error ? err.message : String(err)}` };
    }
  },
};
