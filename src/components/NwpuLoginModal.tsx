import {
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  MessageSquareCode,
  QrCode,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  isNwpuNativeAndroid,
  NWPU_JWXT_LOGIN_URL,
  openOfficialAoxiangWebView,
  startNwpuLogin,
  syncAllNwpuData,
  verifyNwpuSmsLogin,
} from '../services/nwpuPortal';
import { useAuraStore } from '../state/useAuraStore';
import { triggerSensory } from '../utils/sensory';

export interface NwpuLoginModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onAuthenticated?: () => void;
}

export function NwpuLoginModal({
  open,
  onClose,
  onAuthenticated,
}: Readonly<NwpuLoginModalProps>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { auth, actions } = useAuraStore();

  const [studentId, setStudentId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Official NWPU SMS MFA state
  const [mfaPending, setMfaPending] = useState<{
    state: string;
    gid: string;
    securePhone: string;
  } | null>(null);
  const [smsCode, setSmsCode] = useState('');

  // Auto-sync preferences
  const [autoImportSchedule, setAutoImportSchedule] = useState(true);
  const [autoSyncAcademic, setAutoSyncAcademic] = useState(true);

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
      if (!busy && pressedOutside && isOutside(e)) {
        onClose();
      }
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
      setMfaPending(null);
      setSmsCode('');
      setShowPassword(false);
    }
  }, [open]);

  const finishSyncAndEnter = async (preferWebCookie = false) => {
    // Ensure workbench is unlocked when logging in directly from Auth Gate
    if (auth.status === 'anonymous') {
      auth.enterGuestMode();
    }

    setStageText('正在自动拉取本学期课表、GPA 与校园数据...');
    const syncRes = await syncAllNwpuData({
      includeSchedule: autoImportSchedule,
      includeAcademic: autoSyncAcademic,
      includeElectricity: autoSyncAcademic,
      includeBus: autoSyncAcademic,
      includeNetworkFee: autoSyncAcademic,
      preferWebCookie,
      fallbackName: auth.user?.displayName || '',
    });

    if (autoImportSchedule && syncRes.courses.length > 0) {
      actions.importCourses(syncRes.courses, 'replace');
      if (syncRes.semesterStart) {
        actions.updateSemesterStart(syncRes.semesterStart);
      }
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
          school: '西北工业大学',
          major: syncRes.snapshot.profile.major || '航空航天与信息工程',
          avatarDataUrl: auth.user?.avatarDataUrl || '',
          signature: `NWPU · ${syncRes.snapshot.profile.campus} · ${syncRes.snapshot.profile.studentNo}`,
        })
        .catch(() => undefined);
    }

    if (syncRes.needsInteractiveLogin) {
      triggerSensory('tick');
      actions.triggerToast(
        '翱翔会话已连接，若教务成绩/电费未同步请点击「打开官方翱翔门户网页登录」确认',
        'amber',
      );
    } else {
      triggerSensory('confirm');
      const summaryParts = ['翱翔门户已连接'];
      if (syncRes.courses.length > 0) {
        summaryParts.push(`自动导入 ${syncRes.courses.length} 门课程`);
      }
      if (syncRes.snapshot.officialGpa !== null) {
        summaryParts.push(`GPA ${syncRes.snapshot.officialGpa.toFixed(2)}`);
      }
      actions.triggerToast(summaryParts.join(' · '), 'emerald');
    }
    setPassword('');
    setSmsCode('');
    onAuthenticated?.();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = studentId.trim();
    if (!trimmedId) {
      setError('请输入西工大学号 / 工号');
      return;
    }
    if (!password) {
      setError('请输入翱翔门户统一认证密码');
      return;
    }

    setBusy(true);
    setError('');

    try {
      if (mfaPending) {
        const cleanCode = smsCode.trim();
        if (!cleanCode) {
          setError('请输入翱翔统一认证发送的短信验证码');
          setBusy(false);
          return;
        }
        setStageText('正在校验翱翔短信验证码...');
        await verifyNwpuSmsLogin({
          username: trimmedId,
          password,
          state: mfaPending.state,
          gid: mfaPending.gid,
          code: cleanCode,
        });
        await finishSyncAndEnter(false);
        return;
      }

      setStageText('正在连接 token.nwpu.edu.cn 统一认证...');
      const res = await startNwpuLogin(trimmedId, password);
      if (res.status === 'mfa_required' && res.state && res.gid) {
        setMfaPending({
          state: res.state,
          gid: res.gid,
          securePhone: res.securePhone || '已绑定手机',
        });
        setStageText('');
        triggerSensory('tick');
        return;
      }

      await finishSyncAndEnter(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '翱翔认证失败，请核对学号密码或改用下方官方网页登录',
      );
      setStageText('');
    } finally {
      setBusy(false);
    }
  };

  const handleInteractiveWebLogin = async () => {
    setBusy(true);
    setError('');
    setStageText('正在打开西北工业大学官方翱翔门户...');
    try {
      await openOfficialAoxiangWebView(
        NWPU_JWXT_LOGIN_URL,
        '西北工业大学 · 翱翔统一身份认证',
        true,
      );
      await finishSyncAndEnter(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '打开翱翔门户网页失败');
      setStageText('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      data-testid="nwpu-login-modal"
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="nwpu-login-title"
      className="liquid-glass-strong m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-[366px] overflow-y-auto overflow-x-hidden overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="relative space-y-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 right-0 h-32 w-32 rounded-full opacity-35"
            style={{
              background: 'radial-gradient(circle, rgba(255,94,58,0.55), transparent 72%)',
            }}
          />

          {/* Header */}
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/45 bg-primary/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-primary">
                <GraduationCap className="h-3 w-3" />
                NWPU · 翱翔统一身份认证
              </span>
              <h1
                id="nwpu-login-title"
                className="mt-2 font-display text-lg font-bold text-on-surface"
              >
                连接西北工业大学翱翔门户
              </h1>
              <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                一次验证，30 天长期会话自动同步课表、GPA 成绩与电费
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="关闭翱翔门户登录"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant hover:text-on-surface disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Credentials Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="relative z-10 space-y-3" noValidate>
            <label className="block">
              <span className="sr-only">西工大学号 / 工号</span>
              <div className="relative flex items-center">
                <UserRound className="pointer-events-none absolute left-3 h-4 w-4 text-on-surface-muted" />
                <input
                  name="nwpuStudentId"
                  data-testid="nwpu-student-id-input"
                  inputMode="numeric"
                  autoComplete="username"
                  disabled={busy}
                  value={studentId}
                  onChange={(e) => {
                    setStudentId(e.target.value);
                    setError('');
                  }}
                  placeholder="学号 / 工号（例如 2023301842）"
                  className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/80 py-2.5 pl-9 pr-3 font-mono text-sm text-on-surface placeholder:font-sans placeholder:text-on-surface-muted outline-none focus:border-primary/65"
                />
              </div>
            </label>

            <label className="block">
              <span className="sr-only">翱翔门户密码</span>
              <div className="relative flex items-center">
                <Lock className="pointer-events-none absolute left-3 h-4 w-4 text-on-surface-muted" />
                <input
                  name="nwpuPassword"
                  data-testid="nwpu-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={busy}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="翱翔门户密码"
                  className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/80 py-2.5 pl-9 pr-10 text-sm text-on-surface placeholder:text-on-surface-muted outline-none focus:border-primary/65"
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

            {/* Official SMS MFA Verification Row (shown automatically when NWPU requires 2FA) */}
            {mfaPending ? (
              <div className="space-y-2 rounded-2xl border border-primary/45 bg-primary/10 p-3">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 font-medium text-primary">
                    <MessageSquareCode className="h-3.5 w-3.5" />
                    短信二次验证已发送
                  </span>
                  <span className="font-mono text-[10px] text-on-surface-variant">
                    {mfaPending.securePhone}
                  </span>
                </div>
                <div className="relative flex items-center">
                  <KeyRound className="pointer-events-none absolute left-3 h-4 w-4 text-primary" />
                  <input
                    autoFocus
                    name="nwpuSmsCode"
                    data-testid="nwpu-sms-code-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    value={smsCode}
                    onChange={(e) => {
                      setSmsCode(e.target.value.replace(/\D/g, ''));
                      setError('');
                    }}
                    placeholder="输入 6 位翱翔短信验证码"
                    className="w-full min-w-0 rounded-xl border border-primary/45 bg-surface/90 py-2 pl-9 pr-3 font-mono text-sm tracking-widest text-on-surface placeholder:tracking-normal placeholder:font-sans placeholder:text-on-surface-muted outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-1 text-[11px] text-on-surface-variant">
                <MessageSquareCode className="h-3.5 w-3.5 text-primary" />
                <span>若校方开启新设备保护，提交后将自动展开官方短信二次验证</span>
              </div>
            )}

            {/* Auto-Sync Preferences Panel */}
            <div className="divide-y divide-white/10 rounded-2xl border border-white/15 bg-surface/65">
              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="text-xs leading-snug text-on-surface">
                  登录后自动导入本学期课表并校准第 1 周开学日
                </span>
                <button
                  type="button"
                  data-testid="nwpu-auto-schedule-toggle"
                  aria-pressed={autoImportSchedule}
                  aria-label="登录后自动导入本学期课表"
                  onClick={() => setAutoImportSchedule((v) => !v)}
                  className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                    autoImportSchedule
                      ? 'border-primary/70 bg-primary'
                      : 'border-white/15 bg-surface-elevated'
                  }`}
                >
                  <span
                    className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                      autoImportSchedule ? 'translate-x-5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="text-xs leading-snug text-on-surface">
                  同步学生画像、GPA 成绩排名、考试与宿舍电费
                </span>
                <button
                  type="button"
                  data-testid="nwpu-auto-academic-toggle"
                  aria-pressed={autoSyncAcademic}
                  aria-label="同步学生画像与校园数据"
                  onClick={() => setAutoSyncAcademic((v) => !v)}
                  className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                    autoSyncAcademic
                      ? 'border-primary/70 bg-primary'
                      : 'border-white/15 bg-surface-elevated'
                  }`}
                >
                  <span
                    className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                      autoSyncAcademic ? 'translate-x-5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {!isNwpuNativeAndroid() && (
              <div className="flex items-center gap-1.5 rounded-xl border border-cyan-aurora/30 bg-cyan-aurora/10 px-2.5 py-1.5 text-[10.5px] text-cyan-aurora">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>当前为 Web 预览环境，提交后将导入西工大示例课表与画像；Android 真机直连翱翔门户。</span>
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

            {/* Action Stack */}
            <div className="space-y-2 pt-0.5">
              <button
                type="submit"
                data-testid="nwpu-login-submit-btn"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-[#FF7A45] py-3 text-sm font-bold text-white shadow-[0_12px_28px_-8px_rgba(255,94,58,0.65)] transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GraduationCap className="h-4 w-4" />
                )}
                {busy
                  ? '正在同步翱翔数据...'
                  : mfaPending
                    ? '验证短信并自动导入课表'
                    : '登录并自动导入课表'}
              </button>

              <button
                type="button"
                data-testid="nwpu-open-webview-btn"
                disabled={busy}
                onClick={() => void handleInteractiveWebLogin()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.04] py-2.5 text-xs font-medium text-on-surface transition-colors hover:border-cyan-aurora/45 hover:text-cyan-aurora disabled:opacity-50"
              >
                <QrCode className="h-3.5 w-3.5 text-cyan-aurora" />
                <span>打开官方翱翔门户网页登录（扫码 / 图形验证码）</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </button>
            </div>
          </form>

          {/* Footer Trust & Privacy Strip */}
          <div className="relative z-10 flex items-start gap-2 pt-1 text-[10px] leading-relaxed text-on-surface-muted">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span>
              账号凭证与 30 天会话令牌仅通过 Android Keystore 在本地硬件级加密存储，设备端直连西工大官方系统，绝不上传至任何第三方服务器。
            </span>
          </div>
        </div>
      )}
    </dialog>
  );
}
