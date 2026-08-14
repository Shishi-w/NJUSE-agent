// 声明式配置的类型定义。所有字段均可在 agent.yaml 中覆盖。

export interface ModelConfig {
  provider: 'deepseek' | 'mock';
  model: string;
  maxTokens: number;
  temperature: number;
}

export interface LoopConfig {
  maxSteps: number;
  maxHistoryTokens: number;
}

export interface GuardConfig {
  dangerousPatterns: string[];
  approvalPatterns: string[];
}

export type PermissionRule =
  | 'allow'
  | 'ask'
  | 'deny'
  | { default: 'allow' | 'ask' | 'deny'; allowlist?: string[] };

export interface PermissionsConfig {
  rules: Record<string, PermissionRule>;
}

export interface SandboxConfig {
  mode: 'direct' | 'docker';
}

export interface MemoryConfig {
  projectMemoryPath: string;
  maxTokens: number;
}

export interface AgentConfig {
  model: ModelConfig;
  loop: LoopConfig;
  guard: GuardConfig;
  permissions: PermissionsConfig;
  sandbox: SandboxConfig;
  memory: MemoryConfig;
}
