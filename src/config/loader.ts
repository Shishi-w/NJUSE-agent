import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import type {
  AgentConfig,
  GuardConfig,
  PermissionsConfig,
  ModelConfig,
  LoopConfig,
  SandboxConfig,
  MemoryConfig,
} from './schema.js';

// 默认护栏规则：危险命令硬拦截（deny），高风险操作需审批（ask）。
export const DEFAULT_DANGEROUS_PATTERNS: string[] = [
  String.raw`rm\s+-rf\s+/`,
  String.raw`rm\s+-rf\s+~`,
  String.raw`DROP\s+TABLE`,
  String.raw`TRUNCATE\s+TABLE`,
  String.raw`git\s+push\s+--force`,
  String.raw`git\s+push\s+-f\b`,
  String.raw`curl\s+[^\n]*\|\s*(ba)?sh`,
  String.raw`wget\s+[^\n]*\|\s*(ba)?sh`,
  String.raw`>?\s*/dev/sd[a-z]`,
  String.raw`mkfs\.`,
  String.raw`:\s*\(\)\s*\{[^}]*\};\s*:` , // fork bomb
  String.raw`shutdown`,
  String.raw`reboot`,
];

export const DEFAULT_APPROVAL_PATTERNS: string[] = [
  String.raw`npm\s+publish`,
  String.raw`git\s+push\b`,
  String.raw`docker\s+(build|push|run)`,
  String.raw`aws\s+`,
  String.raw`gh\s+`,
  String.raw`pip\s+install`,
  String.raw`npm\s+install\s+-g`,
];

const DEFAULTS: {
  loop: LoopConfig;
  model: Pick<ModelConfig, 'maxTokens' | 'temperature'>;
  guard: GuardConfig;
  sandbox: SandboxConfig;
  memory: MemoryConfig;
} = {
  loop: { maxSteps: 50, maxHistoryTokens: 8000 },
  model: { maxTokens: 4096, temperature: 0.1 },
  guard: { dangerousPatterns: DEFAULT_DANGEROUS_PATTERNS, approvalPatterns: DEFAULT_APPROVAL_PATTERNS },
  sandbox: { mode: 'direct' },
  memory: { projectMemoryPath: '.njuse-memory', maxTokens: 2000 },
};

type RawConfig = Record<string, unknown>;

function asRecord(v: unknown, field: string): Record<string, unknown> {
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
    return v as Record<string, unknown>;
  }
  throw new Error(`agent.yaml 的 ${field} 字段必须是对象`);
}

function asStringArray(v: unknown, field: string): string[] {
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) {
    return v as string[];
  }
  throw new Error(`agent.yaml 的 ${field} 字段必须是字符串数组`);
}

function asString(v: unknown, field: string): string {
  if (typeof v === 'string') return v;
  throw new Error(`agent.yaml 的 ${field} 字段必须是字符串`);
}

function asNumber(v: unknown, field: string): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  throw new Error(`agent.yaml 的 ${field} 字段必须是数字`);
}

export function loadConfig(path: string): AgentConfig {
  const raw = parse(readFileSync(path, 'utf8')) as RawConfig | null;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('agent.yaml 内容为空或格式错误');
  }

  // model 是唯一必需的字段：provider 与 model 决定了接哪个 LLM。
  if (raw.model === undefined) {
    throw new Error('agent.yaml 缺少必需的 model 字段');
  }
  const model = asRecord(raw.model, 'model');
  const provider = asString(model.provider, 'model.provider');
  if (provider !== 'deepseek' && provider !== 'mock') {
    throw new Error(`agent.yaml 的 model.provider 必须是 "deepseek" 或 "mock"，收到 "${provider}"`);
  }

  const loopRaw = raw.loop === undefined ? {} : asRecord(raw.loop, 'loop');
  const guardRaw = raw.guard === undefined ? {} : asRecord(raw.guard, 'guard');
  const sandboxRaw = raw.sandbox === undefined ? {} : asRecord(raw.sandbox, 'sandbox');
  const memoryRaw = raw.memory === undefined ? {} : asRecord(raw.memory, 'memory');

  const loop: LoopConfig = {
    maxSteps: loopRaw.maxSteps === undefined ? DEFAULTS.loop.maxSteps : asNumber(loopRaw.maxSteps, 'loop.maxSteps'),
    maxHistoryTokens:
      loopRaw.maxHistoryTokens === undefined
        ? DEFAULTS.loop.maxHistoryTokens
        : asNumber(loopRaw.maxHistoryTokens, 'loop.maxHistoryTokens'),
  };

  const guard: GuardConfig = {
    dangerousPatterns:
      guardRaw.dangerousPatterns === undefined
        ? DEFAULTS.guard.dangerousPatterns
        : asStringArray(guardRaw.dangerousPatterns, 'guard.dangerousPatterns'),
    approvalPatterns:
      guardRaw.approvalPatterns === undefined
        ? DEFAULTS.guard.approvalPatterns
        : asStringArray(guardRaw.approvalPatterns, 'guard.approvalPatterns'),
  };

  const sandboxMode = sandboxRaw.mode === undefined ? DEFAULTS.sandbox.mode : asString(sandboxRaw.mode, 'sandbox.mode');
  if (sandboxMode !== 'direct' && sandboxMode !== 'docker') {
    throw new Error('agent.yaml 的 sandbox.mode 必须是 "direct" 或 "docker"');
  }

  const permissions: PermissionsConfig = {
    rules: raw.permissions === undefined ? {} : (asRecord(raw.permissions, 'permissions').rules as PermissionsConfig['rules'] ?? {}),
  };

  const memory: MemoryConfig = {
    projectMemoryPath:
      memoryRaw.projectMemoryPath === undefined
        ? DEFAULTS.memory.projectMemoryPath
        : asString(memoryRaw.projectMemoryPath, 'memory.projectMemoryPath'),
    maxTokens:
      memoryRaw.maxTokens === undefined ? DEFAULTS.memory.maxTokens : asNumber(memoryRaw.maxTokens, 'memory.maxTokens'),
  };

  return {
    model: {
      provider,
      model: asString(model.model, 'model.model'),
      maxTokens:
        model.maxTokens === undefined ? DEFAULTS.model.maxTokens : asNumber(model.maxTokens, 'model.maxTokens'),
      temperature:
        model.temperature === undefined ? DEFAULTS.model.temperature : asNumber(model.temperature, 'model.temperature'),
    },
    loop,
    guard,
    permissions,
    sandbox: { mode: sandboxMode },
    memory,
  };
}
