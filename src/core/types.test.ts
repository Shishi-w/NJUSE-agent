import { describe, it, expect } from 'vitest';
import type {
  Message,
  ToolCall,
  ToolResult,
  ToolDef,
  LLMResponse,
  ValidationResult,
  Failure,
  GuardResult,
  PermissionLevel,
  Session,
} from './types.js';

describe('core types', () => {
  it('Message supports all four roles', () => {
    const systemMsg: Message = { role: 'system', content: 'You are a helpful assistant.' };
    const userMsg: Message = { role: 'user', content: 'Hello' };
    const assistantMsg: Message = { role: 'assistant', content: 'Hi!' };
    const toolMsg: Message = { role: 'tool', content: 'Result', toolCallId: 'call_1' };

    expect(systemMsg.role).toBe('system');
    expect(userMsg.role).toBe('user');
    expect(assistantMsg.role).toBe('assistant');
    expect(toolMsg.role).toBe('tool');
  });

  it('Message can carry toolCalls', () => {
    const msg: Message = {
      role: 'assistant',
      content: '',
      toolCalls: [{
        id: 'call_1', name: 'read_file', arguments: { path: '/test.txt' },
      }],
    };
    expect(msg.toolCalls).toHaveLength(1);
    expect(msg.toolCalls![0].name).toBe('read_file');
  });

  it('ToolCall.result is ToolResult object, not string', () => {
    const call: ToolCall = {
      id: 'call_1',
      name: 'shell',
      arguments: { command: 'echo hello' },
      result: { success: true, output: 'hello' },
    };
    expect(call.result).toBeDefined();
    expect(call.result!.success).toBe(true);
    expect(call.result!.output).toBe('hello');
  });

  it('ToolCall.result can be undefined', () => {
    const call: ToolCall = { id: 'call_1', name: 'shell', arguments: {} };
    expect(call.result).toBeUndefined();
  });

  it('ToolCall.blocked flag and reason', () => {
    const call: ToolCall = {
      id: 'call_1', name: 'shell', arguments: { command: 'rm -rf /' },
      blocked: true, blockReason: '危险命令: rm -rf /',
    };
    expect(call.blocked).toBe(true);
    expect(call.blockReason).toContain('rm -rf /');
  });

  it('ToolResult supports structuredOutput', () => {
    const result: ToolResult = {
      success: true,
      output: '{"data": "value"}',
      structuredOutput: { data: 'value' },
    };
    expect(result.structuredOutput).toEqual({ data: 'value' });
  });

  it('ToolResult with failure has no structuredOutput', () => {
    const result: ToolResult = { success: false, output: 'Not found' };
    expect(result.success).toBe(false);
    expect(result.structuredOutput).toBeUndefined();
  });

  it('LLMResponse done semantics', () => {
    const doneResponse: LLMResponse = { done: true, text: 'Task complete.' };
    const toolResponse: LLMResponse = {
      done: false,
      toolCalls: [{ id: 'call_1', name: 'read_file', arguments: { path: '/test' } }],
    };

    expect(doneResponse.done).toBe(true);
    expect(doneResponse.text).toBeDefined();
    expect(toolResponse.done).toBe(false);
    expect(toolResponse.toolCalls).toHaveLength(1);
  });

  it('LLMResponse can have both text and toolCalls', () => {
    const response: LLMResponse = {
      done: false,
      text: 'Let me check that file.',
      toolCalls: [{ id: 'call_1', name: 'read_file', arguments: { path: '/test' } }],
    };
    expect(response.text).toBeDefined();
    expect(response.toolCalls).toHaveLength(1);
  });

  it('ToolDef has OpenAI-compatible shape', () => {
    const tool: ToolDef = {
      type: 'function',
      function: {
        name: 'read_file',
        description: 'Read a file from disk',
        parameters: {
          type: 'object',
          properties: { path: { type: 'string' } },
        },
      },
    };
    expect(tool.type).toBe('function');
    expect(tool.function.name).toBe('read_file');
  });

  it('ValidationResult holds failures and summary', () => {
    const validation: ValidationResult = {
      validator: 'TestResultValidator',
      passed: false,
      failures: [
        { type: 'test', file: 'auth.test.ts', line: 42, message: 'login returns 500', severity: 'error' },
      ],
      summary: '1 failure: auth.test.ts:42',
    };
    expect(validation.passed).toBe(false);
    expect(validation.failures[0].file).toBe('auth.test.ts');
    expect(validation.failures[0].line).toBe(42);
  });

  it('Failure.type is literal union, not string', () => {
    const testFailure: Failure = { type: 'test', message: '', severity: 'error' };
    const lintFailure: Failure = { type: 'lint', message: '', severity: 'warning' };
    const typeErr: Failure = { type: 'type_error', message: '', severity: 'error' };
    const buildErr: Failure = { type: 'build_error', message: '', severity: 'error' };

    expect(testFailure.type).toBe('test');
    expect(lintFailure.type).toBe('lint');
    expect(typeErr.type).toBe('type_error');
    expect(buildErr.type).toBe('build_error');
  });

  it('Failure supports warning severity', () => {
    const failure: Failure = {
      type: 'lint',
      file: 'index.ts',
      line: 10,
      message: 'Unused variable',
      severity: 'warning',
    };
    expect(failure.severity).toBe('warning');
  });

  it('GuardResult allow', () => {
    const result: GuardResult = { action: 'allow' };
    expect(result.action).toBe('allow');
  });

  it('GuardResult deny', () => {
    const result: GuardResult = { action: 'deny', reason: 'rm -rf / is dangerous' };
    expect(result.action).toBe('deny');
    expect(result.reason).toContain('rm -rf');
  });

  it('GuardResult ask with requiresApproval', () => {
    const result: GuardResult = { action: 'ask', reason: 'npm publish', requiresApproval: true };
    expect(result.action).toBe('ask');
    expect(result.requiresApproval).toBe(true);
  });

  it('PermissionLevel literal union values', () => {
    const allow: PermissionLevel = 'allow';
    const ask: PermissionLevel = 'ask';
    const deny: PermissionLevel = 'deny';

    expect(allow).toBe('allow');
    expect(ask).toBe('ask');
    expect(deny).toBe('deny');
  });

  it('Session has id, messages, steps, createdAt', () => {
    const session: Session = {
      id: 'session_1',
      messages: [{ role: 'user', content: 'Hi' }],
      steps: 0,
      createdAt: new Date('2026-01-01'),
    };
    expect(session.id).toBe('session_1');
    expect(session.messages).toHaveLength(1);
    expect(session.steps).toBe(0);
    expect(session.createdAt).toBeInstanceOf(Date);
  });
});