export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface Message {
  role: MessageRole;
  content: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result?: ToolResult;
  blocked?: boolean;
  blockReason?: string;
}

export interface ToolResult {
  success: boolean;
  output: string;
  structuredOutput?: unknown;
}

export interface ToolDef {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LLMResponse {
  done: boolean;
  text?: string;
  toolCalls?: ToolCall[];
}

export interface ValidationResult {
  validator: string;
  passed: boolean;
  failures: Failure[];
  summary: string;
}

export interface Failure {
  type: 'test' | 'lint' | 'type_error' | 'build_error';
  file?: string;
  line?: number;
  message: string;
  severity: 'error' | 'warning';
}

export type GuardResult =
  | { action: 'allow' }
  | { action: 'deny'; reason: string }
  | { action: 'ask'; reason: string; requiresApproval: true };

export type PermissionLevel = 'allow' | 'ask' | 'deny';

// Session 暂时放在这里，Task 3.1 (memory/session.ts) 实现后移走
export interface Session {
  id: string;
  messages: Message[];
  steps: number;
  createdAt: Date;
}