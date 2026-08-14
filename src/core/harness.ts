import type { LLMProvider } from '../llm/provider.js';
import type { ToolRegistry } from '../tools/registry.js';
import { ToolDispatcher } from '../tools/dispatcher.js';
import type { Guardrail } from '../guard/guardrail.js';
import type { Permissions } from '../guard/permissions.js';
import type { HITL } from '../guard/hitl.js';
import type { ValidatorPipeline } from '../feedback/pipeline.js';
import { injectFeedback } from '../feedback/injector.js';
import { createSession, addMessage, addToolResultMessage } from '../memory/session.js';
import { buildContext } from '../memory/context.js';
import type { Message, ToolCall, ToolResult, ValidationResult } from './types.js';

export interface StepRecord {
  step: number;
  toolCalls: ToolCall[];
  validations: ValidationResult[];
}

export interface HarnessResult {
  success: boolean;
  text: string;
  reason: 'done' | 'max_steps' | 'error';
  steps: StepRecord[];
  context: Message[];
}

export interface HarnessConfig {
  llm: LLMProvider;
  tools: ToolRegistry;
  guardrail: Guardrail;
  permissions: Permissions;
  hitl: HITL;
  validatorPipeline: ValidatorPipeline;
  systemPrompt: string;
  maxSteps: number;
  maxHistoryTokens: number;
  onStep?: (record: StepRecord) => void;
}

// harness 内核：极简 while 循环 + ReAct。
// 组织上下文 → 调用 LLM → 解析动作 → 治理(护栏/权限/HITL) → 工具分发 → 反馈注入 → 回灌 → 停机判断。
// 全部机制都是确定性代码，替换为 MockLLM 后仍可离线单测验证。
export function createHarness(config: HarnessConfig) {
  const dispatcher = new ToolDispatcher(config.tools);

  return {
    async run(task: string): Promise<HarnessResult> {
      const session = createSession();
      addMessage(session, { role: 'user', content: task });
      const steps: StepRecord[] = [];

      for (let step = 1; step <= config.maxSteps; step++) {
        const ctx = buildContext(session, config.tools.list(), config.systemPrompt, config.maxHistoryTokens);
        const response = await config.llm.complete(ctx.messages, ctx.tools);

        if (response.done) {
          if (response.text) addMessage(session, { role: 'assistant', content: response.text });
          return { success: true, text: response.text ?? '', reason: 'done', steps, context: session.messages };
        }

        const toolCalls = response.toolCalls ?? [];
        if (toolCalls.length === 0) {
          addMessage(session, { role: 'assistant', content: response.text ?? '' });
          continue;
        }

        // 先记录 assistant 的工具调用，保持 OpenAI 消息流正确。
        addMessage(session, { role: 'assistant', content: response.text ?? '', toolCalls });

        const validations: ValidationResult[] = [];

        for (const call of toolCalls) {
          const blocked = await this.resolveGovernance(call);
          if (blocked) {
            addToolResultMessage(session, call.id, `[BLOCKED] ${call.blockReason}`);
            continue;
          }

          let result: ToolResult;
          try {
            result = await dispatcher.execute(call);
          } catch (err) {
            result = { success: false, output: `工具执行异常: ${err instanceof Error ? err.message : String(err)}` };
          }
          call.result = result;

          // 反馈闭环：解析工具输出 → 结构化判定 → 回灌给 LLM。
          const stepValidations = config.validatorPipeline.run(result);
          validations.push(...stepValidations);
          const feedback = injectFeedback(stepValidations);
          addToolResultMessage(session, call.id, `${result.output}\n\n${feedback.content}`);
        }

        const record: StepRecord = { step, toolCalls, validations };
        steps.push(record);
        config.onStep?.(record);
      }

      return { success: false, text: '', reason: 'max_steps', steps, context: session.messages };
    },

    // 治理决策：护栏 → 权限 → HITL。返回是否被拦截。
    async resolveGovernance(call: ToolCall): Promise<boolean> {
      const guardResult = config.guardrail.check(call);
      if (guardResult.action === 'deny') {
        call.blocked = true;
        call.blockReason = guardResult.reason;
        return true;
      }
      if (guardResult.action === 'ask') {
        const approved = await config.hitl.requestApproval(guardResult);
        if (!approved) {
          call.blocked = true;
          call.blockReason = `用户拒绝审批: ${guardResult.reason}`;
          return true;
        }
      }

      const perm = config.permissions.decide(call.name, call.arguments);
      if (perm === 'deny') {
        call.blocked = true;
        call.blockReason = `权限拒绝: 工具 ${call.name} 未被允许`;
        return true;
      }
      if (perm === 'ask') {
        const approved = await config.hitl.requestApproval({
          action: 'ask',
          reason: `工具 ${call.name} 需要人工确认`,
          requiresApproval: true,
        });
        if (!approved) {
          call.blocked = true;
          call.blockReason = `用户拒绝权限: ${call.name}`;
          return true;
        }
      }

      return false;
    },
  };
}

export type Harness = ReturnType<typeof createHarness>;
