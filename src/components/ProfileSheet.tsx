import {
  Bell,
  BellOff,
  Check,
  ChevronRight,
  Compass,
  Contrast,
  Cpu,
  FlaskConical,
  GraduationCap,
  Landmark,
  LogIn,
  LogOut,
  Moon,
  Palette,
  Pencil,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useEffect, useState } from 'react';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';
import { openNotificationSettings } from '../services/localNotifications';
import {
  getActiveEngineSummary,
  loadAiConfig,
  requestOpenAiSettings,
  subscribeAiConfig,
  type AiEngineConfig,
} from '../services/aiProvider';
import { useActiveSchool } from '../hooks/useActiveSchool';
import {
  loadWiseduSnapshot,
  requestOpenWiseduLogin,
  subscribeWiseduSnapshot,
  type WiseduCampusSnapshot,
} from '../services/wiseduPortal';
import {
  loadPrismAppearance,
  PRISM_SEED_PRESETS,
  savePrismAppearance,
  subscribePrismAppearance,
  type PrismAppearanceConfig,
  type PrismBrightness,
  type PrismColorStyle,
  type PrismGlassQuality,
} from '../services/prismTheme';
import {
  loadBuctSnapshot,
  requestOpenBuctLogin,
  subscribeBuctSnapshot,
  type BuctCampusSnapshot,
} from '../services/buctPortal';
import {
  loadNwpuSnapshot,
  requestOpenNwpuLogin,
  subscribeNwpuSnapshot,
  type NwpuCampusSnapshot,
} from '../services/nwpuPortal';
import { useAuraStore } from '../state/useAuraStore';
import type { AuthUser } from '../types/aura';
import {
  getHapticMode,
  isSoundEnabled,
  setHapticMode,
  setSoundEnabled,
  subscribeHapticMode,
  subscribeSensory,
  triggerHaptic,
  triggerSensory,
  type HapticMode,
} from '../utils/sensory';
import { VariableFontHover } from './ui/Variable_Font_Hover';

export interface ProfileSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onRequestAuth?: () => void;
}

async function compressAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('头像必须是图片文件');
  if (file.size > 8 * 1024 * 1024) throw new Error('图片不能超过 8MB');
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('图片读取失败'));
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器不支持图片处理');
    const scale = Math.max(size / image.width, size / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 550_000) throw new Error('头像压缩后仍然过大');
    return dataUrl;
  } finally {
    URL.revokeObjectURL(source);
  }
}

const EMPTY_PROFILE: AuthUser = {
  id: 0,
  email: '',
  displayName: '',
  school: '',
  major: '',
  avatarDataUrl: '',
  signature: '',
};

export const ProfileSheet = memo(function ProfileSheet({
  open,
  onClose,
  onRequestAuth,
}: Readonly<ProfileSheetProps>) {
  const { auth, workspace, actions } = useAuraStore();
  const { school, allSchools, switchSchool, isBuct } = useActiveSchool();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [avatarError, setAvatarError] = useState(false);
  const [draftAvatarError, setDraftAvatarError] = useState(false);
  const [draft, setDraft] = useState<AuthUser>(auth.user ?? EMPTY_PROFILE);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [hapticMode, setHapticModeState] = useState<HapticMode>(() => getHapticMode());
  const [appearance, setAppearance] = useState<PrismAppearanceConfig>(() =>
    loadPrismAppearance(isBuct),
  );
  const [aiConfig, setAiConfig] = useState<AiEngineConfig>(() => loadAiConfig());
  const [nwpuSnapshot, setNwpuSnapshot] = useState<NwpuCampusSnapshot>(() => loadNwpuSnapshot());
  const [buctSnapshot, setBuctSnapshot] = useState<BuctCampusSnapshot>(() => loadBuctSnapshot());
  const [wiseduSnapshot, setWiseduSnapshot] = useState<WiseduCampusSnapshot>(() =>
    loadWiseduSnapshot(school.id),
  );
  const { dragY: sheetDragY, gripHandlers } = useSheetSwipeDismiss({ open, onClose });
  const handleSheetGripPointerDown = gripHandlers.onPointerDown;
  const handleSheetGripPointerMove = gripHandlers.onPointerMove;
  const handleSheetGripPointerEnd = gripHandlers.onPointerUp;

  useEffect(() => subscribeSensory(setSoundOn), []);
  useEffect(() => subscribeHapticMode(setHapticModeState), []);
  useEffect(() => subscribePrismAppearance(setAppearance), []);
  useEffect(() => subscribeAiConfig(setAiConfig), []);
  useEffect(() => subscribeNwpuSnapshot(setNwpuSnapshot), []);
  useEffect(() => subscribeBuctSnapshot(setBuctSnapshot), []);
  useEffect(() => {
    setWiseduSnapshot(loadWiseduSnapshot(school.id));
    return subscribeWiseduSnapshot((snap) => {
      if (snap.schoolId === school.id) setWiseduSnapshot(snap);
    });
  }, [school.id]);

  const updateAppearance = (patch: Partial<PrismAppearanceConfig>) => {
    triggerSensory('tick');
    savePrismAppearance({ ...appearance, ...patch }, isBuct);
  };

  useEffect(() => {
    if (open) {
      setDraft(auth.user ?? EMPTY_PROFILE);
      setEditing(false);
      setError('');
      setAvatarError(false);
      setDraftAvatarError(false);
    }
  }, [auth.user, open]);

  useEffect(() => {
    setAvatarError(false);
  }, [auth.user?.avatarDataUrl]);

  useEffect(() => {
    setDraftAvatarError(false);
  }, [draft.avatarDataUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  const user = auth.user;
  const isGuest = auth.status === 'guest';

  const handleChooseAvatar = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const avatarDataUrl = await compressAvatar(file);
      setDraft((prev) => ({ ...prev, avatarDataUrl }));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '头像处理失败，请换一张图片');
    }
  };

  const handleSaveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextName = draft.displayName.trim();
    if (!nextName) {
      setError('请填写显示名称');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await auth.updateProfile({
        displayName: nextName,
        school: draft.school,
        major: draft.major,
        avatarDataUrl: draft.avatarDataUrl || '',
        signature: draft.signature || '',
      });
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '资料保存失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNotifications = async () => {
    setSyncing(true);
    try {
      const result = await actions.syncNotifications();
      if (result.status === 'scheduled') {
        actions.triggerToast(`已同步 ${result.scheduled} 条本地课程与 DDL 提醒`, 'emerald');
      } else if (result.status === 'unsupported') {
        actions.triggerToast('Web 端已保留调度计划，安装 Android APK 后将原生推送', 'cyan');
      } else if (result.status === 'denied') {
        actions.triggerToast('通知权限未开启，请点击「系统设置」授权', 'amber');
      } else {
        actions.triggerToast('当前已暂停系统通知调度', 'amber');
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenSettings = async () => {
    const opened = await openNotificationSettings();
    if (!opened) {
      actions.triggerToast('请在系统设置 → 应用通知中开启 UniX 提醒权限', 'amber');
    }
  };

  const handleLogout = async () => {
    await auth.logout();
    onClose();
  };

  const permissionText = !workspace.permission.supported
    ? 'Web 预览模式 · 安装 APK 后启用原生静音通道'
    : workspace.permission.granted
      ? 'Android 原生静音通知权限已授予'
      : 'Android 通知权限未授予';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50 flex min-h-[100dvh] w-full items-end justify-center overflow-hidden bg-black/52 sm:items-center"
        >
          <button
            type="button"
            aria-label="关闭个人资料面板"
            onClick={onClose}
            className="absolute inset-0 cursor-default"
          />

          <motion.section
            data-testid="profile-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-sheet-title"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%', transition: { duration: 0.24, ease: [0.32, 0.72, 0, 1] } }}
            transition={{ type: 'spring', stiffness: 360, damping: 35, mass: 0.85 }}
            style={{ y: sheetDragY }}
            className="prism-sheet-surface relative z-10 max-h-[88dvh] w-full max-w-[390px] overflow-y-auto overflow-x-hidden rounded-t-[28px] px-5 pt-2.5 pb-safe shadow-monolith will-change-transform sm:rounded-[28px]"
          >
            {/* Interactive Swipe-Down Handle & Header */}
            <div
              onPointerDown={handleSheetGripPointerDown}
              onPointerMove={handleSheetGripPointerMove}
              onPointerUp={handleSheetGripPointerEnd}
              onPointerCancel={handleSheetGripPointerEnd}
              className="touch-none select-none pb-1"
            >
              <div
                style={{
                  backgroundColor: 'color-mix(in oklab, var(--prism-ink, #F8FAFC) 24%, transparent)',
                }}
                className="mx-auto mb-3 h-1 w-10 rounded-full"
              />

              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 id="profile-sheet-title" className="font-display text-base font-bold text-on-surface">
                    {editing ? '编辑个人资料' : '空间身份与设置'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭"
                  className="prism-elastic-glass-btn flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/8 text-on-surface-variant hover:text-on-surface"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {!editing && !user && (
              <div className="mt-4 space-y-3 pb-1">
                <div className="prism-surface-block rounded-folio p-4 text-center">
                  <p className="font-display text-sm font-semibold text-on-surface">
                    尚未进入空间工作台
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                    请先登录 UniX 云端账号，或一键开启免登本地体验以管理个人资料与校园提醒。
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {onRequestAuth && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRequestAuth();
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-aurora to-emerald-aurora py-2.5 text-xs font-semibold text-on-secondary shadow-glow-cyan"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      登录 / 注册
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      auth.enterGuestMode();
                      onClose();
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-medium text-on-surface transition-colors hover:border-cyan-aurora/40 ${
                      onRequestAuth ? '' : 'col-span-2'
                    }`}
                  >
                    免登本地体验
                  </button>
                </div>
              </div>
            )}

            {!editing && user && (
              <div className="mt-4 space-y-4">
                <div className="prism-surface-block flex items-center gap-3.5 rounded-folio p-3.5">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-white/15 bg-white/95 p-0.5">
                    {user.avatarDataUrl && !avatarError ? (
                      <img
                        src={user.avatarDataUrl}
                        alt={user.displayName}
                        onError={() => setAvatarError(true)}
                        className="h-full w-full rounded-full object-cover"
                      />
                    ) : avatarError ? (
                      <span
                        aria-label={user.displayName}
                        className="flex h-full w-full items-center justify-center rounded-full bg-surface-elevated font-display text-lg font-bold text-cyan-aurora"
                      >
                        {(user.displayName || 'U').trim().slice(0, 1).toUpperCase()}
                      </span>
                    ) : (
                      <img
                        src="/unix_mark.png"
                        alt={user.displayName}
                        className="h-full w-full rounded-full object-contain p-1.5"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-display text-base font-semibold text-on-surface">
                        {user.displayName}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] ${
                          isGuest
                            ? 'border border-cyan-aurora/40 bg-cyan-aurora/15 text-cyan-aurora'
                            : 'border border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora'
                        }`}
                      >
                        {isGuest ? '本地访客' : '云端已连'}
                      </span>
                    </div>
                    <p className="truncate font-mono text-[11px] text-on-surface-variant">
                      {user.email}
                    </p>
                    {user.signature && (
                      <div className="mt-1">
                        <VariableFontHover label={user.signature} className="profile-signature !text-xs" />
                      </div>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-white/10 bg-surface/60 px-3 py-2.5">
                    <dt className="text-[10px] text-on-surface-muted">学校 / 机构</dt>
                    <dd className="mt-0.5 truncate text-xs font-medium text-on-surface">
                      {user.school && user.school !== '学校'
                        ? user.school
                        : school.schoolName}
                    </dd>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-surface/60 px-3 py-2.5">
                    <dt className="text-[10px] text-on-surface-muted">专业方向</dt>
                    <dd className="mt-0.5 truncate text-xs font-medium text-on-surface">
                      {user.major || '未设置'}
                    </dd>
                  </div>
                </dl>

                <div className="prism-surface-block space-y-2.5 rounded-folio p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                          workspace.notificationOn
                            ? 'border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora'
                            : 'border-white/15 bg-white/5 text-on-surface-muted'
                        }`}
                      >
                        {workspace.notificationOn ? (
                          <Bell className="h-4 w-4" />
                        ) : (
                          <BellOff className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-xs font-semibold text-on-surface">
                          静音校园提醒
                        </strong>
                        <small className="block truncate text-[10px] text-on-surface-variant">
                          {permissionText}
                        </small>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={workspace.notificationOn}
                      aria-label={workspace.notificationOn ? '关闭静音校园提醒' : '开启静音校园提醒'}
                      onClick={() => void actions.toggleNotifications()}
                      className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                        workspace.notificationOn
                          ? 'border-emerald-aurora/60 bg-emerald-aurora/35'
                          : 'border-white/15 bg-surface/80'
                      }`}
                    >
                      <span
                        className={`block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                          workspace.notificationOn ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => void handleSyncNotifications()}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2 text-[11px] font-medium text-on-surface transition-colors hover:border-cyan-aurora/40 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                      {syncing ? '同步中...' : '立即校准提醒'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenSettings()}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-medium text-on-surface-variant transition-colors hover:text-on-surface"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      系统设置
                    </button>
                  </div>
                </div>

                {/* Offline-First Cloud Workspace Sync Status (Authenticated Accounts) */}
                {auth.status === 'authenticated' && (
                  <div
                    data-testid="cloud-sync-card"
                    className="prism-surface-block space-y-2.5 rounded-folio p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="block text-xs font-semibold text-on-surface">
                          工作区云端快照同步
                        </strong>
                        <small className="block truncate text-[10px] text-on-surface-variant">
                          {workspace.cloudSyncStatus === 'syncing'
                            ? '正在同步课表、资料与任务...'
                            : workspace.cloudSyncStatus === 'synced'
                              ? `已同步至云端 · 版本 r${workspace.cloudRevision}`
                              : workspace.cloudSyncStatus === 'conflict'
                                ? '检测到多端并发修改，请选择处理方式'
                                : workspace.cloudSyncStatus === 'offline'
                                  ? '当前离线，修改已安全保存在本机'
                                  : `本地优先模式 · 版本 r${workspace.cloudRevision}`}
                        </small>
                      </div>
                      <button
                        type="button"
                        data-testid="cloud-sync-now-btn"
                        disabled={workspace.cloudSyncStatus === 'syncing'}
                        onClick={() => {
                          triggerSensory('tick');
                          void actions.syncCloudWorkspaceNow();
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-aurora/40 bg-cyan-aurora/15 px-2.5 py-1 text-[10.5px] font-medium text-cyan-aurora disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${
                            workspace.cloudSyncStatus === 'syncing' ? 'animate-spin' : ''
                          }`}
                        />
                        立即同步
                      </button>
                    </div>

                    {workspace.cloudSyncStatus === 'conflict' && workspace.cloudConflict && (
                      <div className="grid grid-cols-3 gap-1.5 border-t border-white/10 pt-2">
                        <button
                          type="button"
                          onClick={() => void actions.resolveCloudConflict('merge')}
                          className="rounded-xl border border-emerald-aurora/45 bg-emerald-aurora/15 py-1.5 text-[11px] font-medium text-emerald-aurora"
                        >
                          智能合并
                        </button>
                        <button
                          type="button"
                          onClick={() => void actions.resolveCloudConflict('keep_local')}
                          className="rounded-xl border border-white/15 bg-white/5 py-1.5 text-[11px] text-on-surface"
                        >
                          保留本机
                        </button>
                        <button
                          type="button"
                          onClick={() => void actions.resolveCloudConflict('use_cloud')}
                          className="rounded-xl border border-cyan-aurora/40 bg-cyan-aurora/15 py-1.5 text-[11px] text-cyan-aurora"
                        >
                          使用云端
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Prism UI × Apple HIG Appearance & Liquid Glass Studio */}
                <div
                  data-testid="prism-appearance-studio"
                  className="prism-surface-card space-y-3 rounded-group p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/35 bg-cyan-aurora/15 text-cyan-aurora">
                        <Palette className="h-4 w-4" />
                      </span>
                      <div>
                        <strong className="block text-xs font-semibold text-on-surface">
                          Prism 外观与液态玻璃
                        </strong>
                        <small className="block text-[10px] text-on-surface-variant">
                          明暗模式 · 4 种风格 · 实时光学折射
                        </small>
                      </div>
                    </div>
                  </div>

                  {/* Brightness Mode: Dark / Light / OLED Pure Black */}
                  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="明暗外观模式">
                    {(
                      [
                        { id: 'dark', label: '深色', Icon: Moon },
                        { id: 'light', label: '浅色', Icon: Sun },
                        { id: 'oled', label: '纯黑 OLED', Icon: Contrast },
                      ] as ReadonlyArray<{ id: PrismBrightness; label: string; Icon: typeof Moon }>
                    ).map(({ id, label, Icon }) => {
                      const active = appearance.brightness === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          data-testid={`prism-brightness-${id}`}
                          aria-pressed={active}
                          onClick={() => updateAppearance({ brightness: id })}
                          className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-cyan-aurora/55 bg-cyan-aurora/15 text-on-surface'
                              : 'border-white/10 bg-surface/55 text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Prism 4 Color Styles: Vivid / Tinted / Soft / Monochrome */}
                  <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Prism 色彩风格">
                    {(
                      [
                        { id: 'vivid', label: '鲜明' },
                        { id: 'tinted', label: '浸润' },
                        { id: 'soft', label: '柔和' },
                        { id: 'monochrome', label: '极简' },
                      ] as ReadonlyArray<{ id: PrismColorStyle; label: string }>
                    ).map(({ id, label }) => {
                      const active = appearance.style === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          data-testid={`prism-style-${id}`}
                          aria-pressed={active}
                          onClick={() => updateAppearance({ style: id })}
                          className={`min-h-[34px] rounded-full border px-2 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-secondary/55 bg-secondary/15 text-on-surface'
                              : 'border-white/10 bg-surface/55 text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Seed Colors + Liquid Glass Quality */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5" role="group" aria-label="主题种子色">
                      {PRISM_SEED_PRESETS.map((preset) => {
                        const active = appearance.seedId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`prism-seed-${preset.id}`}
                            aria-label={`种子色：${preset.label}`}
                            aria-pressed={active}
                            onClick={() => updateAppearance({ seedId: preset.id })}
                            className={`flex h-7 w-7 items-center justify-center rounded-full border transition-transform active:scale-90 ${
                              active
                                ? 'scale-110 border-on-surface ring-2 ring-cyan-aurora/45'
                                : 'border-white/20 opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: preset.hex }}
                          >
                            {active && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1" role="group" aria-label="液态玻璃光学档位">
                      {(
                        [
                          { id: 'standard', label: '标准' },
                          { id: 'ultra', label: '极致折射' },
                        ] as ReadonlyArray<{ id: PrismGlassQuality; label: string }>
                      ).map(({ id, label }) => {
                        const active = appearance.glassQuality === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            data-testid={`prism-glass-${id}`}
                            aria-pressed={active}
                            onClick={() => updateAppearance({ glassQuality: id })}
                            className={`inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 text-[10.5px] font-medium transition-colors ${
                              active
                                ? 'border-emerald-aurora/55 bg-emerald-aurora/15 text-emerald-aurora'
                                : 'border-white/10 bg-surface/55 text-on-surface-variant hover:text-on-surface'
                            }`}
                          >
                            {id === 'ultra' && <Sparkles className="h-3 w-3" />}
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Tactile Haptics & Glass Micro-Audio Card (button aria-pressed to preserve unique notification role="switch") */}
                <div className="kinetic-glass space-y-2.5 rounded-folio px-3.5 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                          soundOn
                            ? 'border-cyan-aurora/45 bg-cyan-aurora/15 text-cyan-aurora'
                            : 'border-white/15 bg-white/5 text-on-surface-muted'
                        }`}
                      >
                        {soundOn ? (
                          <Volume2 className="h-4 w-4" />
                        ) : (
                          <VolumeX className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-xs font-semibold text-on-surface">
                          触感马达与玻璃微音效
                        </strong>
                        <small className="block truncate text-[10px] text-on-surface-variant">
                          {soundOn ? '已开启 · 划槽微振与飞卡音效' : '已静音 · 仅保留马达触感与动效'}
                        </small>
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="sensory-sound-toggle"
                      aria-pressed={soundOn}
                      aria-label={soundOn ? '关闭触感与玻璃微音效' : '开启触感与玻璃微音效'}
                      onClick={() => {
                        const next = !soundOn;
                        setSoundEnabled(next);
                        if (next) triggerSensory('confirm');
                      }}
                      className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                        soundOn
                          ? 'border-cyan-aurora/60 bg-cyan-aurora/35'
                          : 'border-white/15 bg-surface/80'
                      }`}
                    >
                      <span
                        className={`block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                          soundOn ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* 4-mode native linear-motor selector (instant tactile preview on tap) */}
                  <div
                    data-testid="haptic-mode-selector"
                    className="grid grid-cols-4 gap-1.5 border-t border-white/8 pt-2.5"
                  >
                    {(
                      [
                        { id: 'crisp', label: '清脆' },
                        { id: 'light', label: '轻盈' },
                        { id: 'strong', label: '直驱' },
                        { id: 'off', label: '关闭' },
                      ] as const
                    ).map(({ id, label }) => {
                      const active = hapticMode === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          data-testid={`haptic-mode-${id}`}
                          aria-label={id === 'off' ? '关闭触觉反馈' : `${label}触觉反馈`}
                          aria-pressed={active}
                          onClick={() => {
                            setHapticMode(id);
                            setHapticModeState(id);
                            if (id !== 'off') {
                              triggerHaptic('tick', id);
                            }
                          }}
                          className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-cyan-aurora/55 bg-cyan-aurora/15 text-cyan-aurora'
                              : 'border-white/10 bg-surface/55 text-on-surface-variant hover:border-white/25'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Universal Multi-School Switcher */}
                <div
                  data-testid="profile-school-switcher"
                  className="prism-surface-block space-y-2.5 rounded-folio p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-xs font-semibold text-on-surface">
                        所属高校与教务适配
                      </strong>
                      <small className="block truncate text-[10px] text-on-surface-variant">
                        当前：{school.schoolName} · {school.campusSubtitle}
                      </small>
                    </div>
                    <span className="shrink-0 rounded-full border border-cyan-aurora/35 bg-cyan-aurora/12 px-2 py-0.5 font-mono text-[10px] text-cyan-aurora">
                      {school.shortCode}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 border-t border-white/8 pt-2.5">
                    {allSchools.slice(0, 5).map((item) => {
                      const active = item.id === school.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`profile-school-${item.id}`}
                          aria-pressed={active}
                          onClick={() => {
                            if (active) return;
                            triggerSensory('tick');
                            switchSchool(item.id);
                            if (auth.status === 'authenticated') {
                              void auth.updateProfile({
                                school: item.schoolName,
                                schoolId: item.id,
                              });
                            }
                          }}
                          className={`rounded-xl border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-cyan-aurora/55 bg-cyan-aurora/15 text-cyan-aurora'
                              : 'border-white/10 bg-surface/55 text-on-surface-variant hover:border-white/25'
                          }`}
                        >
                          {item.dockLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* School Portal Binding Card (Runtime-Adaptive) */}
                {school.portalType === 'buct' ? (
                  <button
                    type="button"
                    data-testid="open-buct-portal-btn"
                    onClick={() => {
                      triggerSensory('tick');
                      requestOpenBuctLogin();
                    }}
                    className="kinetic-glass flex w-full items-center justify-between gap-3 rounded-folio px-3.5 py-3 text-left transition-colors hover:border-cyan-aurora/50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/45 bg-cyan-aurora/15 text-cyan-aurora">
                        <FlaskConical className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-xs font-semibold text-on-surface">
                          北京化工大学 · 统一认证绑定
                        </strong>
                        <small className="block truncate text-[10px] text-on-surface-variant">
                          {buctSnapshot.connected
                            ? `${buctSnapshot.profile.studentNo || '已认证'} · 正方教务 + 北化在线`
                            : '绑定学号 · 同步课表、GPA 与北化在线作业'}
                        </small>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-aurora/40 bg-cyan-aurora/15 px-2.5 py-1 text-[10.5px] font-medium text-cyan-aurora">
                      {buctSnapshot.connected ? '管理' : '登录'}
                      <ChevronRight className="h-3 w-3" />
                    </span>
                  </button>
                ) : school.portalType === 'nwpu' ? (
                  <button
                    type="button"
                    data-testid="open-nwpu-portal-btn"
                    onClick={() => {
                      triggerSensory('tick');
                      requestOpenNwpuLogin();
                    }}
                    className="kinetic-glass flex w-full items-center justify-between gap-3 rounded-folio px-3.5 py-3 text-left transition-colors hover:border-primary/50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/45 bg-primary/15 text-primary">
                        <GraduationCap className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-xs font-semibold text-on-surface">
                          西工大 · 翱翔门户绑定
                        </strong>
                        <small className="block truncate text-[10px] text-on-surface-variant">
                          {nwpuSnapshot.connected
                            ? `${nwpuSnapshot.profile.studentNo} · 已连翱翔 30 天会话`
                            : '绑定学号 · 自动同步课表、GPA 与电费'}
                        </small>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-1 text-[10.5px] font-medium text-primary">
                      {nwpuSnapshot.connected ? '管理' : '登录'}
                      <ChevronRight className="h-3 w-3" />
                    </span>
                  </button>
                ) : school.portalType === 'wisedu' ? (
                  <button
                    type="button"
                    data-testid="open-wisedu-portal-btn"
                    onClick={() => {
                      triggerSensory('tick');
                      requestOpenWiseduLogin(school.id);
                    }}
                    className="kinetic-glass flex w-full items-center justify-between gap-3 rounded-folio px-3.5 py-3 text-left transition-colors hover:border-cyan-aurora/50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/45 bg-cyan-aurora/15 text-cyan-aurora">
                        {school.dockIcon === 'cpu' ? <Cpu className="h-4 w-4" /> : <Landmark className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-xs font-semibold text-on-surface">
                          {school.schoolName} · 金智 EHall 同步
                        </strong>
                        <small className="block truncate text-[10px] text-on-surface-variant">
                          {wiseduSnapshot.connected
                            ? `已同步 ${wiseduSnapshot.courses.length} 节课程 · ${wiseduSnapshot.grades.length} 条成绩`
                            : '交互登录官方大厅，兼容验证码与校外 WebVPN'}
                        </small>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-aurora/40 bg-cyan-aurora/15 px-2.5 py-1 text-[10.5px] font-medium text-cyan-aurora">
                      {wiseduSnapshot.connected ? '同步' : '登录'}
                      <ChevronRight className="h-3 w-3" />
                    </span>
                  </button>
                ) : (
                  <div className="kinetic-glass flex items-center gap-2.5 rounded-folio px-3.5 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora">
                      <Compass className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <strong className="block text-xs font-semibold text-on-surface">
                        通用高校模式
                      </strong>
                      <small className="block truncate text-[10px] text-on-surface-variant">
                        无需教务绑定 · 支持 AI 截图导课与手动排课
                      </small>
                    </div>
                  </div>
                )}

                {/* AI Model & Vision Engine Router Card */}
                <button
                  type="button"
                  data-testid="open-ai-engine-btn"
                  onClick={() => {
                    triggerSensory('tick');
                    requestOpenAiSettings();
                  }}
                  className="kinetic-glass flex w-full items-center justify-between gap-3 rounded-folio px-3.5 py-3 text-left transition-colors hover:border-cyan-aurora/45"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora">
                      <Cpu className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <strong className="block text-xs font-semibold text-on-surface">
                        AI 引擎与课表识图
                      </strong>
                      <small className="block truncate text-[10px] text-on-surface-variant">
                        当前：{getActiveEngineSummary(aiConfig).label}
                      </small>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-aurora/35 bg-cyan-aurora/12 px-2.5 py-1 text-[10.5px] font-medium text-cyan-aurora">
                    配置
                    <ChevronRight className="h-3 w-3" />
                  </span>
                </button>

                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-surface/55 px-3 py-2.5 text-[11px] text-on-surface-variant">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-aurora" />
                  <span>
                    {isGuest
                      ? '当前使用本地离线存储，绑定账号后可接入云端认证。'
                      : '当前工作区按账号独立隔离，密码不会以明文保存。'}
                  </span>
                </div>

                <div className="space-y-2 pb-1">
                  {isGuest && onRequestAuth && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRequestAuth();
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-aurora to-emerald-aurora py-2.5 text-xs font-semibold text-on-secondary shadow-glow-cyan"
                    >
                      <LogIn className="h-4 w-4" />
                      登录 / 绑定 UniX 云端账号
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(user);
                        setEditing(true);
                        setError('');
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-medium text-on-surface transition-colors hover:border-white/30"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      编辑资料
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex items-center justify-center gap-1.5 rounded-2xl border border-primary/35 bg-primary/10 py-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      {isGuest ? '退出访客' : '退出登录'}
                    </button>
                  </div>

                  {/* Copyright & Open-Source License Attribution */}
                  <div
                    data-testid="profile-copyright-notice"
                    className="rounded-2xl border border-white/10 bg-surface/55 px-3 py-2 text-center text-[10px] leading-relaxed text-on-surface-muted"
                  >
                    <p className="font-mono text-[10px] text-on-surface-variant">
                      UniX v1.1.0 · © 2026 moming-Q · GNU GPL-3.0
                    </p>
                    <p className="mt-0.5 text-[9.5px] opacity-80">
                      开源仓库 github.com/moming-Q/UniX-Campus · 光学参考 prism_ui (GPL-3.0) · 非高校官方应用
                    </p>
                  </div>
                </div>
              </div>
            )}

            {editing && (
              <form className="mt-4 space-y-3 pb-1" onSubmit={handleSaveProfile}>
                <div className="flex items-center gap-3.5">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-white/20 bg-white/95 p-0.5">
                    {draft.avatarDataUrl && !draftAvatarError ? (
                      <img
                        src={draft.avatarDataUrl}
                        alt="头像预览"
                        onError={() => setDraftAvatarError(true)}
                        className="h-full w-full rounded-full object-cover"
                      />
                    ) : draftAvatarError ? (
                      <span
                        aria-label="头像占位"
                        className="flex h-full w-full items-center justify-center rounded-full bg-surface-elevated font-display text-lg font-bold text-cyan-aurora"
                      >
                        {(draft.displayName || 'U').trim().slice(0, 1).toUpperCase()}
                      </span>
                    ) : (
                      <img
                        src="/unix_mark.png"
                        alt="头像预览"
                        className="h-full w-full rounded-full object-contain p-1.5"
                      />
                    )}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-aurora/40 bg-cyan-aurora/15 px-3 py-2 text-xs font-medium text-cyan-aurora">
                    <Upload className="h-3.5 w-3.5" />
                    更换头像（自动压缩）
                    <input
                      type="file"
                      name="avatar"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => void handleChooseAvatar(e)}
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-[11px] text-on-surface-variant">显示名称</span>
                  <input
                    name="displayName"
                    value={draft.displayName}
                    autoComplete="name"
                    onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/75 px-3 py-2 text-sm text-on-surface focus:border-cyan-aurora/60 focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-on-surface-variant">学校</span>
                    <input
                      name="school"
                      value={draft.school}
                      autoComplete="organization"
                      onChange={(e) => setDraft((prev) => ({ ...prev, school: e.target.value }))}
                      className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/75 px-3 py-2 text-sm text-on-surface focus:border-cyan-aurora/60 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-on-surface-variant">专业</span>
                    <input
                      name="major"
                      value={draft.major}
                      autoComplete="off"
                      onChange={(e) => setDraft((prev) => ({ ...prev, major: e.target.value }))}
                      className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/75 px-3 py-2 text-sm text-on-surface focus:border-cyan-aurora/60 focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-[11px] text-on-surface-variant">个性签名</span>
                  <input
                    name="signature"
                    maxLength={120}
                    value={draft.signature || ''}
                    autoComplete="off"
                    placeholder="写一句属于你的空间注脚"
                    onChange={(e) => setDraft((prev) => ({ ...prev, signature: e.target.value }))}
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/75 px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-muted focus:border-cyan-aurora/60 focus:outline-none"
                  />
                </label>

                {draft.signature && (
                  <div className="rounded-xl border border-white/10 bg-surface/55 px-3 py-2">
                    <span className="block text-[10px] text-on-surface-muted">动态签名预览</span>
                    <VariableFontHover label={draft.signature} className="profile-signature !text-xs" />
                  </div>
                )}

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl border border-primary/40 bg-primary/15 px-3 py-2 text-xs text-primary"
                  >
                    {error}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setError('');
                    }}
                    className="rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-medium text-on-surface-variant"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-aurora to-cyan-aurora py-2.5 text-xs font-semibold text-on-secondary shadow-glow-emerald disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" />
                    {busy ? '保存中...' : '保存资料'}
                  </button>
                </div>
              </form>
            )}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
