import { readFileSync, existsSync } from 'node:fs';
import type { Tool } from './registry.js';

export const readFileTool: Tool = {
  def: {
    type: 'function',
    function: {
      name: 'read_file',
      description: '读取指定路径的文件内容',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    },
  },
  execute(args) {
    const path = String(args.path ?? '');
    if (!path) return { success: false, output: '缺少 path 参数' };
    if (!existsSync(path)) return { success: false, output: `文件不存在: ${path}` };
    try {
      return { success: true, output: readFileSync(path, 'utf8') };
    } catch (err) {
      return { success: false, output: `读取失败: ${err instanceof Error ? err.message : String(err)}` };
    }
  },
};
