import { describe, it, expect } from 'vitest';
import { ToolRegistry, type Tool } from './registry.js';
import { ToolDispatcher } from './dispatcher.js';

const echoTool: Tool = {
  def: {
    type: 'function',
    function: { name: 'echo', description: 'echo', parameters: { type: 'object', properties: { text: { type: 'string' } } } },
  },
  async execute(args) {
    return { success: true, output: String(args.text ?? '') };
  },
};

describe('ToolRegistry + ToolDispatcher', () => {
  it('注册 echo 工具并分发执行', async () => {
    const registry = new ToolRegistry();
    registry.register(echoTool);
    const dispatcher = new ToolDispatcher(registry);

    const result = await dispatcher.execute({ id: 'c1', name: 'echo', arguments: { text: 'hello' } });
    expect(result.success).toBe(true);
    expect(result.output).toBe('hello');
  });

  it('list 返回所有工具定义', () => {
    const registry = new ToolRegistry();
    registry.register(echoTool);
    expect(registry.list()).toHaveLength(1);
    expect(registry.list()[0].function.name).toBe('echo');
  });

  it('分发未注册工具抛异常', async () => {
    const registry = new ToolRegistry();
    const dispatcher = new ToolDispatcher(registry);
    await expect(dispatcher.execute({ id: 'c1', name: 'nonexistent', arguments: {} })).rejects.toThrow(/未注册/);
  });

  it('get 未注册工具返回 undefined', () => {
    const registry = new ToolRegistry();
    expect(registry.get('nope')).toBeUndefined();
  });
});
