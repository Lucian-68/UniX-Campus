import {
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  FlaskConical,
  Globe,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  UserRound,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BUCT_JWGLXT_URL,
  BUCT_WEBVPN_URL,
  isBuctNativeAndroid,
  loadBuctSnapshot,
  loginBuctWithCredentials,
  openOfficialBuctWebView,
  setBuctNetworkMode,
  syncAllBuctData,
  syncBuctHomeworkInBackground,
  type BuctNetworkMode,
} from '../services/buctPortal';
import { useAuraStore } from '../state/useAuraStore';
import { triggerSensory } from '../utils/sensory';

export interface BuctLoginModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onAuthenticated?: () => void;
}

export function BuctLoginModal({
  open,
  onClose,
  onAuthenticated,
}: Readonly<BuctLoginModalProps>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { auth, actions } = useAuraStore();

  const [studentId, setStudentId] = useState(() => isBuctNativeAndroid() ? loadBuctSnapshot().profile.studentNo : '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [networkMode, setNetworkMode] = useState<BuctNetworkMode>(
    () => loadBuctSnapshot().networkMode,
  );
  const [autoImportSchedule, setAutoImportSchedule] = useState(() => loadBuctSnapshot().autoSchedule ?? true);
  const [autoSyncAcademic, setAutoSyncAcademic] = useState(() => loadBuctSnapshot().autoAcademic ?? true);
  const [autoSyncMeol, setAutoSyncMeol] = useState(true);

  const [busy, setBusy] = useState(false);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    const handleCancel = (event: Event) => {
      event.preventDefault();
      if (!busy) onClose();
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!busy && pressedOutside && isOutside(e)) onClose();
      pressedOutside = false;
    };

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [busy, onClose]);

  useEffect(() => {
    if (open) {
      setError('');
      setStageText('');
      setBusy(false);
      setShowPassword(false);
      setNetworkMode(loadBuctSnapshot().networkMode);
    }
  }, [open]);

  const handleSelectNetwork = (mode: BuctNetworkMode) => {
    setNetworkMode(mode);
    setBuctNetworkMode(mode);
    triggerSensory('tick');
  };

  const finishSyncAndEnter = async (officialLogin = false) => {
    setPassword('');
    setStageText('正在读取课表，稍候即可返回北化页…');
    const syncRes = await syncAllBuctData({
      includeSchedule: autoImportSchedule,
      includeAcademic: autoSyncAcademic,
      includeMeol: false,
      networkMode,
      owner: auth.status === 'authenticated' ? String(auth.user?.id) : 'guest-local',
      autoSchedule: autoImportSchedule,
      officialLogin,
      fallbackName: auth.user?.displayName || '',
    });
    if (auth.status === 'anonymous') auth.enterGuestMode();
    if (!syncRes.snapshot.connected || syncRes.needsInteractiveLogin) {
      actions.triggerToast(syncRes.warnings[0] || '教务数据尚未更新，已保留本地内容', 'amber');
      onAuthenticated?.();
      onClose();
      return;
    }
    if (autoImportSchedule && syncRes.courses.length) {
      actions.applyBuctSchedule(syncRes.courses, syncRes.semesterStart);
    }
    if (autoSyncMeol && isBuctNativeAndroid()) syncBuctHomeworkInBackground();
    if (syncRes.snapshot.connected && !syncRes.snapshot.demoMode) {
      actions.clearStarterDemoSeeds();
    }

    const syncedName = syncRes.snapshot.profile.name?.trim() || '';
    if (
      (auth.status === 'guest' || auth.status === 'anonymous') &&
      syncedName &&
      !syncedName.includes('未绑定')
    ) {
      await auth
        .updateProfile({
          displayName: syncedName,
          school: '北京化工大学',
          major: syncRes.snapshot.profile.major || '化学工程与信息工程',
          avatarDataUrl: auth.user?.avatarDataUrl || '',
          signature: `BUCT · ${syncRes.snapshot.profile.campus} · ${syncRes.snapshot.profile.studentNo}`,
        })
        .catch(() => undefined);
    }

    if (syncRes.warnings.length) {
      actions.triggerToast(syncRes.warnings[0], 'amber');
    } else {
      triggerSensory('confirm');
      const parts = ['北化教务已连接'];
      if (syncRes.courses.length > 0) parts.push(`导入 ${syncRes.courses.length} 门课`);
      actions.triggerToast(parts.join(' · '), 'emerald');
    }

    setPassword('');
    onAuthenticated?.();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = studentId.trim();
    if (!trimmedId) {
      setError('请输入北化学号 / 工号');
      return;
    }
    if (!password) {
      setError('请输入北化统一身份认证密码');
      return;
    }

    setBusy(true);
    setError('');
    try {
      setStageText(
        networkMode === 'webvpn'
          ? '正在打开北化 WebVPN (w.buct.edu.cn) 并自动填表...'
          : '正在打开北化统一身份认证 (sidportal.buct.edu.cn)...',
      );
      await loginBuctWithCredentials({
        username: trimmedId,
        password,
        networkMode,
      });
      await finishSyncAndEnter();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '北化统一认证失败，请核对密码或切换「校外 WebVPN / 官方网页登录」',
      );
      setStageText('');
    } finally {
      setBusy(false);
    }
  };

  const handleInteractiveWebLogin = async () => {
    setBusy(true);
    setError('');
    setStageText(
      networkMode === 'webvpn'
        ? '正在打开北京化工大学 WebVPN (w.buct.edu.cn)...'
        : '正在打开北京化工大学官方统一认证页面...',
    );
    try {
      await openOfficialBuctWebView(
        networkMode === 'webvpn' ? BUCT_WEBVPN_URL : BUCT_JWGLXT_URL,
        networkMode === 'webvpn' ? '北京化工大学 · WebVPN' : '北京化工大学 · 统一身份认证',
        networkMode,
        true,
      );
      await finishSyncAndEnter(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '打开北化官方网页失败');
      setStageText('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      data-testid="buct-login-modal"
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="buct-login-title"
      className="liquid-glass-strong m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-[366px] overflow-y-auto overflow-x-hidden overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="relative space-y-3.5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 right-0 h-32 w-32 rounded-full opacity-35"
            style={{
              background: 'radial-gradient(circle, rgba(6,182,212,0.55), transparent 72%)',
            }}
          />

          {/* Header */}
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-aurora/45 bg-cyan-aurora/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-cyan-aurora">
                <FlaskConical className="h-3 w-3" />
                BUCT · 北化统一身份认证
              </span>
              <h1
                id="buct-login-title"
                className="mt-2 font-display text-lg font-bold text-on-surface"
              >
                连接北京化工大学教务与北化在线
              </h1>
              <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                登录后请打开个人课表，看到课程后点「完成并同步」。下次会优先沿用本机登录状态。
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="关闭北化认证登录"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant hover:text-on-surface disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Dual Network Path Switcher: Direct Public Network vs WebVPN */}
          <div
            data-testid="buct-network-mode-switcher"
            className="relative z-10 grid grid-cols-2 gap-1 rounded-2xl border border-white/15 bg-surface/75 p-1"
          >
            <button
              type="button"
              data-testid="buct-net-direct-btn"
              aria-pressed={networkMode === 'direct'}
              onClick={() => handleSelectNetwork('direct')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-semibold transition-colors ${
                networkMode === 'direct'
                  ? 'border border-cyan-aurora/45 bg-cyan-aurora/20 text-cyan-aurora'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Wifi className="h-3.5 w-3.5" />
              <span>公网 / 校园网直连</span>
            </button>
            <button
              type="button"
              data-testid="buct-net-webvpn-btn"
              aria-pressed={networkMode === 'webvpn'}
              onClick={() => handleSelectNetwork('webvpn')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-semibold transition-colors ${
                networkMode === 'webvpn'
                  ? 'border border-secondary/45 bg-secondary/20 text-amber-gold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>校外 WebVPN</span>
            </button>
          </div>

          {networkMode === 'webvpn' && (
            <p className="relative z-10 rounded-xl border border-secondary/35 bg-secondary/10 px-3 py-1.5 text-[10.5px] leading-relaxed text-amber-gold">
              将通过北化官方 WebVPN（w.buct.edu.cn）通道连接。若校外流量无法直连教务，请使用此模式并在网页内打开教务系统。
            </p>
          )}

          {/* Credentials Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="relative z-10 space-y-2.5" noValidate>
            <label className="block">
              <span className="sr-only">北化学号 / 工号</span>
              <div className="relative flex items-center">
                <UserRound className="pointer-events-none absolute left-3 h-4 w-4 text-on-surface-muted" />
                <input
                  name="buctStudentId"
                  data-testid="buct-student-id-input"
                  inputMode="numeric"
                  autoComplete="username"
                  disabled={busy}
                  value={studentId}
                  onChange={(e) => {
                    setStudentId(e.target.value);
                    setError('');
                  }}
                  placeholder="北化学号 / 工号（10位数字）"
                  className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/80 py-2.5 pl-9 pr-3 font-mono text-sm text-on-surface placeholder:font-sans placeholder:text-on-surface-muted outline-none focus:border-cyan-aurora/65"
                />
              </div>
            </label>

            <label className="block">
              <span className="sr-only">统一身份认证密码</span>
              <div className="relative flex items-center">
                <Lock className="pointer-events-none absolute left-3 h-4 w-4 text-on-surface-muted" />
                <input
                  name="buctPassword"
                  data-testid="buct-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={busy}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="北化统一身份认证密码"
                  className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/80 py-2.5 pl-9 pr-10 text-sm text-on-surface placeholder:text-on-surface-muted outline-none focus:border-cyan-aurora/65"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-lg text-on-surface-muted hover:text-on-surface"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            {/* Auto-Sync Toggles */}
            <div className="divide-y divide-white/10 rounded-2xl border border-white/15 bg-surface/65">
              {(
                [
                  {
                    label: '登录后导入课表，启动和返回应用时自动同步',
                    value: autoImportSchedule,
                    toggle: () => setAutoImportSchedule((v) => !v),
                  },
                  {
                    label: '同步成绩、官方 GPA 与考试安排，开启课表自动同步后启动时更新',
                    value: autoSyncAcademic,
                    toggle: () => setAutoSyncAcademic((v) => !v),
                  },
                  {
                    label: '打通北化在线 MEOL 同步待交作业 DDL 与课程通知',
                    value: autoSyncMeol,
                    toggle: () => setAutoSyncMeol((v) => !v),
                  },
                ] as const
              ).map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-[11.5px] leading-snug text-on-surface">{item.label}</span>
                  <button
                    type="button"
                    aria-pressed={item.value}
                    disabled={busy}
                    onClick={item.toggle}
                    className={`relative h-5 w-10 shrink-0 rounded-full border transition-colors ${
                      item.value
                        ? 'border-cyan-aurora/70 bg-cyan-aurora'
                        : 'border-white/15 bg-surface-elevated'
                    }`}
                  >
                    <span
                      className={`block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        item.value ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>

            {!autoImportSchedule && !autoSyncAcademic && (
              <p className="text-xs text-amber-gold">请选择课表或成绩与考试，以验证教务登录。</p>
            )}
            {!isBuctNativeAndroid() && (
              <div className="flex items-center gap-1.5 rounded-xl border border-cyan-aurora/30 bg-cyan-aurora/10 px-2.5 py-1.5 text-[10.5px] text-cyan-aurora">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>当前为 Web 预览环境，提交后将加载北化演示课表与作业；Android 真机直连正方教务与北化在线。</span>
              </div>
            )}

            {stageText && (
              <div className="flex items-center gap-2 rounded-xl border border-cyan-aurora/35 bg-cyan-aurora/10 px-3 py-2 text-xs text-cyan-aurora">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                <span>{stageText}</span>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-primary/45 bg-primary/15 px-3 py-2 text-xs text-primary"
              >
                {error}
              </p>
            )}

            <div className="space-y-2 pt-0.5">
              <button
                type="submit"
                data-testid="buct-login-submit-btn"
                disabled={busy || (!autoImportSchedule && !autoSyncAcademic)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-aurora to-emerald-aurora py-3 text-sm font-bold text-surface shadow-[0_12px_28px_-8px_rgba(6,182,212,0.55)] transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FlaskConical className="h-4 w-4" />
                )}
                {busy ? '正在同步北化数据...' : '登录并同步课表与作业'}
              </button>

              <button
                type="button"
                data-testid="buct-open-webview-btn"
                disabled={busy || (!autoImportSchedule && !autoSyncAcademic)}
                onClick={() => void handleInteractiveWebLogin()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-medium text-on-surface transition-colors hover:border-cyan-aurora/45 hover:text-cyan-aurora disabled:opacity-50"
              >
                <QrCode className="h-3.5 w-3.5 text-cyan-aurora" />
                <span>
                  {networkMode === 'webvpn'
                    ? '打开北化 WebVPN 官方登录页'
                    : '打开北化教务管理系统登录'}
                </span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </button>
            </div>
          </form>

          <div className="relative z-10 flex items-start gap-2 pt-0.5 text-[10px] leading-relaxed text-on-surface-muted">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-aurora" />
            <span>
              仅限 *.buct.edu.cn 官方域名通信，密码仅用于当次认证填表，绝不上传至任何第三方服务器。
            </span>
          </div>
        </div>
      )}
    </dialog>
  );
}
