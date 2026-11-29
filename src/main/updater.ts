import { autoUpdater } from 'electron-updater';
import { BrowserWindow } from 'electron';
import { IPC } from '../shared/types';
import { shouldSurfaceUpdateError } from '../shared/updater';
import { logError, logInfo } from './logger';

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

const updateWindows: Array<() => BrowserWindow | null> = [];
let downloaded = false;
let checking = false;
/**
 * 当前更新操作的阶段。electron-updater 的 `error` 事件既可能来自「检查」
 * 也可能来自「下载」，必须区分——两者的界面文案与排查方向完全不同。
 */
let phase: 'check' | 'download' | null = null;
/** 本次检查是否由用户主动触发（决定失败时要不要打扰用户） */
let checkUserInitiated = false;
/** 本次操作是否已经广播过错误（避免 error 事件 + catch 各播一次） */
let errorBroadcasted = false;

function broadcast(payload: Record<string, unknown>): void {
  for (const getW of updateWindows) {
    const w = getW();
    if (w && !w.isDestroyed()) w.webContents.send(IPC.UPDATE_STATE, payload);
  }
}

export function setupUpdater(getWindow: () => BrowserWindow | null): void {
  if (!updateWindows.includes(getWindow)) updateWindows.push(getWindow);

  autoUpdater.on('update-available', (info) => {
    logInfo(`update available: ${info.version}`);
    downloaded = false;
    broadcast({
      status: 'available',
      version: info.version,
      notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : '',
    });
  });
  autoUpdater.on('update-not-available', () => {
    broadcast({ status: 'not-available' });
  });
  autoUpdater.on('download-progress', (p) => {
    broadcast({ status: 'progress', percent: p.percent });
  });
  autoUpdater.on('update-downloaded', () => {
    downloaded = true;
    broadcast({ status: 'downloaded' });
  });
  autoUpdater.on('error', (e) => {
    logError(e, 'updater');
    const current = phase ?? 'check';
    // 自动检查失败**不弹窗**：受限网络里连不上 GitHub 非常常见，
    // 每次启动都弹一个「更新检查失败」只会打扰用户。这种情况只写日志，
    // 用户主动点「检查更新」时才把错误呈现在界面上。
    if (!shouldSurfaceUpdateError(current, checkUserInitiated)) {
      logInfo('[updater] automatic check failed (ignored silently)');
      return;
    }
    broadcast({
      status: 'error',
      phase: current,
      message: String(e instanceof Error ? e.message : e),
    });
    errorBroadcasted = true;
  });
}

/** 注册额外窗口（如偏好设置）以接收更新状态广播 */
export function registerUpdateWindow(
  getWindow: () => BrowserWindow | null,
): void {
  if (!updateWindows.includes(getWindow)) updateWindows.push(getWindow);
}

export function isUpdateDownloaded(): boolean {
  return downloaded;
}

/**
 * 检查更新
 *
 * @param userInitiated 用户是否主动触发（偏好设置里点「检查更新」）。
 *   自动检查（启动后 / 每 6 小时）失败时不弹窗，只有用户主动检查才报错。
 */
export async function checkForUpdates(userInitiated = false): Promise<unknown> {
  // 并发保护：自动检查与手动检查可能撞在一起，避免重复请求与重复弹窗
  if (checking) {
    logInfo('[updater] check already in progress, skipped');
    return null;
  }
  checking = true;
  phase = 'check';
  checkUserInitiated = userInitiated;
  errorBroadcasted = false;
  try {
    // 失败时 electron-updater 会先 emit('error') 再 reject，
    // 错误广播统一由上面的 error 监听器负责，这里只兜底记日志。
    return await autoUpdater.checkForUpdates();
  } catch (e) {
    logError(e, 'updater');
    return null;
  } finally {
    checking = false;
    phase = null;
  }
}

export async function downloadUpdate(): Promise<unknown> {
  downloaded = false;
  phase = 'download';
  errorBroadcasted = false;
  try {
    return await autoUpdater.downloadUpdate();
  } catch (e) {
    logError(e, 'updater');
    // 兜底：若 electron-updater 未触发 error 事件，这里补一次广播
    if (!errorBroadcasted) {
      broadcast({
        status: 'error',
        phase: 'download',
        message: String(e instanceof Error ? e.message : e),
      });
    }
    return null;
  } finally {
    phase = null;
  }
}

export function quitAndInstall(): void {
  autoUpdater.quitAndInstall();
}
