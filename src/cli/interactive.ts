import inquirer from 'inquirer';

// 交互式终端输入：隐藏输入用于凭据，confirm 用于 HITL 审批。
export async function promptHidden(message: string): Promise<string> {
  const { value } = await inquirer.prompt<{ value: string }>([
    { type: 'password', name: 'value', message, mask: '*' },
  ]);
  return value;
}

export async function promptConfirm(message: string): Promise<boolean> {
  const { value } = await inquirer.prompt<{ value: boolean }>([
    { type: 'confirm', name: 'value', message, default: false },
  ]);
  return value;
}
