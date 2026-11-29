/**
 * 更新流程中与界面呈现相关的纯逻辑（主进程与渲染进程共用，便于单测）。
 */

export type UpdatePhase = 'check' | 'download';

/**
 * 判定一次更新错误是否要呈现在界面上。
 *
 * 背景：GitHub 在部分网络环境下连不上（ERR_CONNECTION_CLOSED / 超时）很常见，
 * 而应用启动 4 秒后就会自动检查一次更新。如果自动检查失败也弹窗，
 * 用户每次启动都会被「更新检查失败」打断。
 *
 * 规则：
 * - 下载失败：一定提示（用户已经点了「下载并安装」，需要知道结果）
 * - 检查失败：只有用户主动点「检查更新」时才提示；后台自动检查只写日志
 */
export function shouldSurfaceUpdateError(
  phase: UpdatePhase,
  userInitiated: boolean,
): boolean {
  if (phase === 'download') return true;
  return userInitiated;
}
