import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLang, useT } from '../i18n';
import { renderNotes } from './releaseNotes';

export interface UpdateDialogProps {
  status: 'available' | 'progress' | 'downloaded' | 'error';
  version: string;
  notes: string;
  percent?: number;
  errorText?: string;
  /** 区分「检查更新失败」与「下载更新失败」，两者的文案与排查方向不同 */
  errorPhase?: 'check' | 'download';
  onDismiss: () => void;
  onDownload: () => void;
  onRetry: () => void;
  onInstall: () => void;
}

const Mark = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path
      d="M4.5 6.2A2.2 2.2 0 0 1 6.7 4h10.6a2.2 2.2 0 0 1 2.2 2.2v1.1a2.2 2.2 0 0 1-2.2 2.2H6.7a2.2 2.2 0 0 1-2.2-2.2V6.2Z"
      fill="currentColor"
      opacity="0.55"
    />
    <path
      d="M4.5 12.1a2.2 2.2 0 0 1 2.2-2.2h10.6a2.2 2.2 0 0 1 2.2 2.2v1.1a2.2 2.2 0 0 1-2.2 2.2H6.7a2.2 2.2 0 0 1-2.2-2.2v-1.1Z"
      fill="currentColor"
      opacity="0.8"
    />
    <path
      d="M4.5 18a2.2 2.2 0 0 1 2.2-2.2h6.6a2.2 2.2 0 0 1 2.2 2.2 2.2 2.2 0 0 1-2.2 2.2H6.7A2.2 2.2 0 0 1 4.5 18Z"
      fill="currentColor"
    />
  </svg>
);

/**
 * electron-updater 的报错信息是原始英文/JSON（例如
 * `ZIP file not provided: [{ "url": ... }]`），直接丢给用户不友好。
 * 这里做两件事：① 只取第一行，去掉冗长堆栈；② 命中已知错误码时给出中文解释。
 */
const KNOWN_ERRORS: Array<[RegExp, string]> = [
  [
    /ERR_UPDATER_ZIP_FILE_NOT_FOUND|ZIP file not provided/i,
    '更新包缺少 macOS 所需的 zip 格式，请到 Release 页面手动下载安装。',
  ],
  [
    /ERR_UPDATER_CHANNEL_FILE_NOT_FOUND|Cannot find latest-mac\.yml/i,
    '未找到更新元数据文件，请检查网络或稍后重试。',
  ],
  [
    /ERR_UPDATER_NO_PUBLISHED_VERSIONS|No published versions/i,
    '没有可用的发布版本。',
  ],
  [
    /ERR_UPDATER_LATEST_RELEASE_NOT_FOUND/i,
    '未找到最新的发布版本。',
  ],
  [
    /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|EHOSTUNREACH|ENETUNREACH|socket hang up/i,
    '无法连接到 GitHub，请检查网络或代理设置后重试。',
  ],
  [
    /ERR_CONNECTION_CLOSED|ERR_CONNECTION_RESET|ERR_CONNECTION_REFUSED|ERR_NETWORK_CHANGED|ERR_INTERNET_DISCONNECTED|ERR_PROXY/i,
    '无法连接到 GitHub，请检查网络或代理设置后重试。',
  ],
];

function formatError(text?: string): string {
  if (!text) return '';
  const raw = String(text);
  for (const [re, msg] of KNOWN_ERRORS) {
    if (re.test(raw)) return msg;
  }
  const firstLine = raw.split('\n')[0].trim();
  return firstLine.length > 220 ? `${firstLine.slice(0, 220)}…` : firstLine;
}

export default function UpdateDialog({
  status,
  version,
  notes,
  percent = 0,
  errorText,
  errorPhase = 'check',
  onDismiss,
  onDownload,
  onRetry,
  onInstall,
}: UpdateDialogProps) {
  const t = useT();
  const lang = useLang();
  const [current, setCurrent] = useState('');

  useEffect(() => {
    void window.clip?.getVersion().then(setCurrent).catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onDismiss]);

  const body = useMemo(() => renderNotes(notes, lang), [notes, lang]);
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const busy = status === 'progress';

  const title =
    status === 'error'
      ? t(
          errorPhase === 'download'
            ? 'update.downloadFailed'
            : 'update.errorTitle',
        )
      : status === 'downloaded'
        ? t('update.downloaded')
        : t('update.found');

  return (
    <div
      className="upd-mask"
      onClick={() => !busy && onDismiss()}
      role="presentation"
    >
      <div
        className={`upd-card upd-card--${status}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="upd-head">
          <div className="upd-mark">
            <Mark />
          </div>
          <div className="upd-headtext">
            <h2 className="upd-title">{title}</h2>
            <p className="upd-sub">
              {status === 'error' ? (
                <span>
                  {t(
                    errorPhase === 'download'
                      ? 'update.downloadFailedSub'
                      : 'update.errorSub',
                  )}
                </span>
              ) : (
                <>
                  {current && (
                    <>
                      <span className="upd-ver upd-ver--old">v{current}</span>
                      <span className="upd-arrow">→</span>
                    </>
                  )}
                  <span className="upd-ver upd-ver--new">v{version || '—'}</span>
                </>
              )}
            </p>
          </div>
          <button
            className="upd-close"
            onClick={onDismiss}
            title={t('clip.close')}
            aria-label={t('clip.close')}
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path
                d="M3.5 3.5l9 9M12.5 3.5l-9 9"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        <div className="upd-body">
          {status === 'available' && (
            <section className="upd-notes">
              <div className="upd-notes-head">
                <span className="upd-notes-title">{t('update.whatsNew')}</span>
                <span className="upd-notes-badge">v{version}</span>
              </div>
              <div className="upd-notes-scroll">
                {body.length ? (
                  body
                ) : (
                  <p className="upd-p upd-p--empty">{t('update.noNotes')}</p>
                )}
              </div>
            </section>
          )}

          {busy && (
            <div className="upd-progress">
              <div className="upd-progress-track">
                <div
                  className="upd-progress-fill"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="upd-progress-meta">
                <span>{t('update.downloading')}</span>
                <span className="upd-progress-pct">{pct}%</span>
              </div>
            </div>
          )}

          {status === 'downloaded' && (
            <div className="upd-done">
              <span className="upd-done-icon">
                <svg viewBox="0 0 20 20" width="16" height="16">
                  <path
                    d="M4.5 10.5l3.6 3.6 7.4-7.4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <p className="upd-done-text">
                {t('update.downloadedDesc', { version })}
              </p>
            </div>
          )}

          {status === 'error' && (
            <div className="upd-error">
              <p className="upd-error-text">
                {formatError(errorText) || t('update.errorDesc')}
              </p>
            </div>
          )}
        </div>

        <footer className="upd-foot">
          {status === 'available' && (
            <>
              <button className="upd-btn upd-btn--ghost" onClick={onDismiss}>
                {t('update.later')}
              </button>
              <button className="upd-btn upd-btn--primary" onClick={onDownload}>
                <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                  <path
                    d="M8 2.5v7m0 0L5 6.6M8 9.5l3-2.9M3 12.5h10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {t('update.downloadInstall')}
              </button>
            </>
          )}
          {busy && (
            <button
              className="upd-btn upd-btn--ghost"
              onClick={onDismiss}
              style={{ flex: 1 }}
            >
              {t('update.background')}
            </button>
          )}
          {status === 'downloaded' && (
            <>
              <button className="upd-btn upd-btn--ghost" onClick={onDismiss}>
                {t('update.nextTime')}
              </button>
              <button className="upd-btn upd-btn--primary" onClick={onInstall}>
                {t('update.restartInstall')}
              </button>
            </>
          )}
          {status === 'error' && (
            <>
              <button className="upd-btn upd-btn--ghost" onClick={onDismiss}>
                {t('update.ok')}
              </button>
              <button className="upd-btn upd-btn--primary" onClick={onRetry}>
                {t('update.retry')}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
