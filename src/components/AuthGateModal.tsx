import { Compass, Cpu, Eye, EyeOff, FlaskConical, GraduationCap, Landmark, Mail, ShieldCheck, Sparkles, WifiOff, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useActiveSchool } from '../hooks/useActiveSchool';
import { requestOpenBuctLogin } from '../services/buctPortal';
import { requestOpenNwpuLogin } from '../services/nwpuPortal';
import { requestOpenWiseduLogin } from '../services/wiseduPortal';
import { useAuraStore } from '../state/useAuraStore';
import { triggerSensory } from '../utils/sensory';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthGateModalProps {
  readonly open: boolean;
  readonly canClose?: boolean;
  readonly onClose?: () => void;
  readonly initialMode?: 'login' | 'register';
}

export function AuthGateModal({
  open,
  canClose = false,
  onClose,
  initialMode = 'login',
}: Readonly<AuthGateModalProps>) {
  const { auth } = useAuraStore();
  const { school, allSchools, switchSchool } = useActiveSchool();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
    }
  }, [initialMode, open]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  useEffect(() => {
    if (!open || !canClose || !onClose) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [canClose, onClose, open]);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError('');
    setPassword('');
    setCode('');
    setShowPassword(false);
  };

  const handleRequestCode = async () => {
    const nextEmail = email.trim();
    if (!nextEmail || !EMAIL_REGEX.test(nextEmail)) {
      setError('请先输入有效的邮箱地址');
      return;
    }
    setSendingCode(true);
    setError('');
    try {
      const result = await auth.sendCode(nextEmail);
      setCountdown(Math.ceil(result.expiresIn > 0 ? 60 : 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败，请稍后重试');
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextEmail = email.trim();
    if (!nextEmail || !EMAIL_REGEX.test(nextEmail)) {
      setError('请输入有效的邮箱地址');
      return;
    }

    if (mode === 'register') {
      const nextName = displayName.trim();
      if (!nextName) {
        setError('请填写显示名称');
        return;
      }
      if (password.length < 8) {
        setError('密码至少需要 8 位');
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        setError('请输入 6 位邮箱验证码');
        return;
      }
      setBusy(true);
      setError('');
      try {
        await auth.register({ email: nextEmail, password, code, displayName: nextName });
        setPassword('');
        setCode('');
        onClose?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : '注册失败，请稍后重试');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 8) {
      setError('密码至少需要 8 位');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await auth.login(nextEmail, password);
      setPassword('');
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const handleGuestEntry = () => {
    auth.enterGuestMode();
    onClose?.();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          data-testid="auth-gate-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-gate-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-50 flex min-h-[100dvh] w-full items-center justify-center overflow-y-auto overflow-x-hidden bg-surface/80 px-3 py-5 pt-safe pb-safe backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="liquid-glass-strong relative w-full max-w-[366px] overflow-hidden rounded-monolith p-5 shadow-monolith"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 right-0 h-36 w-36 rounded-full opacity-40"
              style={{
                background: 'radial-gradient(circle, rgba(6,182,212,0.45), transparent 70%)',
              }}
            />

            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/95 p-1.5 shadow-glow-cyan">
                  <img src="/unix_mark.png" alt="UniX" className="h-full w-full object-contain" />
                </div>
                <div>
                  <span className="font-mono text-[10px] tracking-[0.18em] text-cyan-aurora">
                    UNIX · {school.shortCode} {school.dockLabel}
                  </span>
                  <h1 id="auth-gate-title" className="font-display text-lg font-bold text-on-surface">
                    {mode === 'login' ? '接入空间工作台' : '创建 UniX 账号'}
                  </h1>
                </div>
              </div>
              {canClose && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭登录窗口"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant transition-colors hover:text-on-surface"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="relative z-10 mt-4 grid grid-cols-2 gap-1.5 rounded-full border border-white/10 bg-surface/65 p-1">
              <button
                type="button"
                data-testid="auth-login-tab"
                onClick={() => switchMode('login')}
                className={`rounded-full py-2 text-xs font-medium transition-all ${
                  mode === 'login'
                    ? 'bg-white/15 text-on-surface shadow-glow-cyan'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                邮箱登录
              </button>
              <button
                type="button"
                data-testid="auth-register-tab"
                onClick={() => switchMode('register')}
                className={`rounded-full py-2 text-xs font-medium transition-all ${
                  mode === 'register'
                    ? 'bg-white/15 text-on-surface shadow-glow-cyan'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                注册新账号
              </button>
            </div>

            <form className="relative z-10 mt-4 space-y-3" onSubmit={handleSubmit} noValidate>
              {mode === 'register' && (
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-on-surface-variant">
                    显示名称
                  </span>
                  <input
                    name="displayName"
                    value={displayName}
                    autoComplete="name"
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      setError('');
                    }}
                    placeholder="例如：林同学"
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/75 px-3 py-2.5 text-sm text-on-surface placeholder:text-on-surface-muted focus:border-cyan-aurora/60 focus:outline-none"
                  />
                </label>
              )}

              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-on-surface-variant">
                  校园 / 个人邮箱
                </span>
                <div className="relative flex items-center">
                  <Mail className="pointer-events-none absolute left-3 h-4 w-4 text-on-surface-muted" />
                  <input
                    name="email"
                    type="email"
                    value={email}
                    autoComplete="email"
                    spellCheck={false}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError('');
                    }}
                    placeholder="name@example.com"
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/75 py-2.5 pl-9 pr-3 text-sm text-on-surface placeholder:text-on-surface-muted focus:border-cyan-aurora/60 focus:outline-none"
                  />
                </div>
              </label>

              {mode === 'register' && (
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-on-surface-variant">
                    邮箱验证码
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      name="verificationCode"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.replace(/\D/g, ''));
                        setError('');
                      }}
                      placeholder="6 位数字"
                      className="min-w-0 flex-1 rounded-xl border border-white/15 bg-surface/75 px-3 py-2.5 font-mono text-sm tabular-nums text-on-surface placeholder:text-on-surface-muted focus:border-cyan-aurora/60 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={sendingCode || countdown > 0}
                      onClick={() => void handleRequestCode()}
                      className="shrink-0 rounded-xl border border-cyan-aurora/40 bg-cyan-aurora/15 px-3 py-2.5 font-mono text-xs font-medium text-cyan-aurora transition-colors disabled:opacity-50"
                    >
                      {sendingCode ? '发送中' : countdown > 0 ? `${countdown}s` : '发送验证码'}
                    </button>
                  </div>
                </label>
              )}

              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-on-surface-variant">
                  密码
                </span>
                <div className="relative flex items-center">
                  <input
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError('');
                    }}
                    placeholder="至少 8 位密码"
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/75 py-2.5 pl-3 pr-10 text-sm text-on-surface placeholder:text-on-surface-muted focus:border-cyan-aurora/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    title={showPassword ? '隐藏密码' : '显示密码'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-primary/40 bg-primary/15 px-3 py-2 text-xs text-primary"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-aurora to-emerald-aurora py-3 text-sm font-semibold text-on-secondary shadow-glow-cyan transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {busy ? '正在连接认证服务...' : mode === 'login' ? '登录空间工作台' : '注册并进入'}
              </button>
            </form>

            <div className="relative z-10 mt-4 space-y-2.5 border-t border-white/10 pt-3.5">
              {/* Universal Multi-School Quick Picker */}
              <div className="space-y-1.5" data-testid="auth-school-picker">
                <div className="flex items-center justify-between text-[10.5px] text-on-surface-variant">
                  <span>选择所属高校</span>
                  <span className="font-mono text-[10px] text-cyan-aurora">{school.schoolName}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {allSchools.slice(0, 5).map((item) => {
                    const selected = item.id === school.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`auth-school-opt-${item.id}`}
                        aria-pressed={selected}
                        onClick={() => {
                          triggerSensory('tick');
                          switchSchool(item.id);
                        }}
                        className={`rounded-xl border px-1 py-1.5 text-[11px] font-medium transition-colors ${
                          selected
                            ? 'border-cyan-aurora/60 bg-cyan-aurora/18 text-cyan-aurora'
                            : 'border-white/10 bg-white/[0.04] text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {item.dockLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {school.portalType === 'buct' ? (
                <button
                  type="button"
                  data-testid="auth-buct-portal-btn"
                  onClick={() => requestOpenBuctLogin()}
                  className="flex w-full items-center justify-between gap-2 rounded-2xl border border-cyan-aurora/45 bg-gradient-to-r from-cyan-aurora/20 via-cyan-aurora/15 to-emerald-aurora/10 px-3.5 py-2.5 text-left transition-colors hover:border-cyan-aurora/75 active:scale-[0.99]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/45 bg-cyan-aurora/20 text-cyan-aurora">
                      <FlaskConical className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-xs font-semibold text-on-surface">
                        {school.authPortalLabel}
                      </strong>
                      <small className="block truncate text-[10px] text-on-surface-variant">
                        {school.authPortalHint}
                      </small>
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-cyan-aurora">BUCT →</span>
                </button>
              ) : school.portalType === 'nwpu' ? (
                <button
                  type="button"
                  data-testid="auth-nwpu-portal-btn"
                  onClick={() => requestOpenNwpuLogin()}
                  className="flex w-full items-center justify-between gap-2 rounded-2xl border border-primary/45 bg-gradient-to-r from-primary/20 via-primary/15 to-secondary/10 px-3.5 py-2.5 text-left transition-colors hover:border-primary/75 active:scale-[0.99]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/45 bg-primary/20 text-primary">
                      <GraduationCap className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-xs font-semibold text-on-surface">
                        {school.authPortalLabel}
                      </strong>
                      <small className="block truncate text-[10px] text-on-surface-variant">
                        {school.authPortalHint}
                      </small>
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-primary">NWPU →</span>
                </button>
              ) : school.portalType === 'wisedu' ? (
                <button
                  type="button"
                  data-testid="auth-wisedu-portal-btn"
                  onClick={() => requestOpenWiseduLogin(school.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-2xl border border-cyan-aurora/45 bg-gradient-to-r from-cyan-aurora/20 via-cyan-aurora/12 to-violet-aurora/12 px-3.5 py-2.5 text-left transition-colors hover:border-cyan-aurora/75 active:scale-[0.99]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/45 bg-cyan-aurora/20 text-cyan-aurora">
                      {school.dockIcon === 'cpu' ? <Cpu className="h-4 w-4" /> : <Landmark className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-xs font-semibold text-on-surface">
                        {school.authPortalLabel}
                      </strong>
                      <small className="block truncate text-[10px] text-on-surface-variant">
                        {school.authPortalHint}
                      </small>
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-cyan-aurora">
                    {school.shortCode} →
                  </span>
                </button>
              ) : (
                <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-aurora/35 bg-emerald-aurora/10 px-3.5 py-2.5 text-left">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora">
                    <Compass className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs font-semibold text-on-surface">{school.authPortalLabel}</strong>
                    <small className="block truncate text-[10px] text-on-surface-variant">
                      {school.authPortalHint}
                    </small>
                  </span>
                </div>
              )}

              <button
                type="button"
                data-testid="guest-entry-btn"
                onClick={handleGuestEntry}
                className="flex w-full items-center justify-between gap-2 rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-left transition-colors hover:border-cyan-aurora/40 hover:bg-cyan-aurora/10 active:scale-[0.99]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/35 bg-cyan-aurora/15 text-cyan-aurora">
                    <WifiOff className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs font-semibold text-on-surface">
                      免登本地体验
                    </strong>
                    <small className="block truncate text-[10px] text-on-surface-variant">
                      零门槛开启 AURA 5 大空间视图与本地存储
                    </small>
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-cyan-aurora">LOCAL →</span>
              </button>

              <p className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-on-surface-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-aurora" />
                <span>密码仅用于本次认证，本地工作区数据独立隔离保存</span>
              </p>
              <p className="text-center font-mono text-[9.5px] text-on-surface-muted/75">
                UniX · © 2026 moming-Q · GNU GPL-3.0
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
