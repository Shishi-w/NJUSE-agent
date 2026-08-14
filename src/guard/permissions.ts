import type { PermissionsConfig, PermissionRule } from '../config/schema.js';
import type { PermissionLevel } from '../core/types.js';

// 权限引擎：按工具名给出 allow / ask / deny 三级判定。
// 未在配置中注册的工具一律 deny（默认拒绝，符合最小权限原则）。
export class Permissions {
  constructor(private readonly config: PermissionsConfig) {}

  decide(toolName: string, args: Record<string, unknown>): PermissionLevel {
    const rule: PermissionRule | undefined = this.config.rules[toolName];
    if (rule === undefined) return 'deny';

    if (typeof rule === 'string') {
      return rule;
    }

    // 对象规则 { default, allowlist }：allowlist 命中的命令放行，否则需审批。
    const command = typeof args.command === 'string' ? args.command : '';
    if (rule.allowlist && rule.allowlist.length > 0) {
      return rule.allowlist.some((prefix) => command.startsWith(prefix)) ? 'allow' : 'ask';
    }
    return rule.default;
  }
}
