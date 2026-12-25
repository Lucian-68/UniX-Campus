import { useEffect, useState } from 'react';
import { Contrast, Moon, ShieldCheck, Sparkles, Sun, WifiOff } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import type { SchoolManifest } from '../config/schoolRegistry';
import { useActiveSchool } from '../hooks/useActiveSchool';
import {
  loadPrismAppearance,
  savePrismAppearance,
  subscribePrismAppearance,
  type PrismAppearanceConfig,
  type PrismBrightness,
} from '../services/prismTheme';
import { useAuraAuth } from '../state/useAuraStore';
import { triggerSensory } from '../utils/sensory';

export interface SpatialTopBarProps {
  readonly onOpenProfile?: () => void;
  readonly onOpenAuth?: () => void;
  readonly subtitle?: string;
}

function getRouteMeta(pathname: string, school: SchoolManifest): { title: string; tag: string; hint: string } {
  if (pathname.startsWith('/timeline')) {
    return { title: '今日课表', tag: 'MERIDIAN', hint: '左右滑动切周 · 冲突一键挪走' };
  }
  if (pathname.startsWith('/campus')) {
    return {
      title: school.campusTitle,
      tag: school.shortCode,
      hint: school.campusSubtitle,
    };
  }
  if (pathname.startsWith('/vault')) {
    return { title: '课程资料', tag: 'VAULT', hint: '点叠放卷宗展开 · 进入暗房精读' };
  }
  if (pathname.startsWith('/portal')) {
    return { title: '导入与助手', tag: 'PORTAL', hint: '上传教务通知自动识别 · AI 问答' };
  }
  return { title: '待办审阅', tag: 'DECK', hint: '右滑确认入表 · 左滑跳过' };
}

export function SpatialTopBar({
  onOpenProfile,
  onOpenAuth,
  subtitle,
}: Readonly<SpatialTopBarProps>) {
  const auth = useAuraAuth();
  const { pathname } = useLocation();
  const { school, isBuct } = useActiveSchool();
  const [avatarError, setAvatarError] = useState(false);
  const [appearance, setAppearance] = useState<PrismAppearanceConfig>(() =>
    loadPrismAppearance(isBuct),
  );

  useEffect(() => subscribePrismAppearance(setAppearance), []);

  useEffect(() => {
    setAvatarError(false);
  }, [auth.user?.avatarDataUrl]);

  const cycleBrightness = () => {
    const order: PrismBrightness[] = ['dark', 'light', 'oled'];
    const nextBrightness = order[(order.indexOf(appearance.brightness) + 1) % order.length];
    triggerSensory('tick');
    savePrismAppearance({ ...appearance, brightness: nextBrightness }, isBuct);
  };

  const brightnessLabel =
    appearance.brightness === 'light'
      ? '浅色模式，点击切换纯黑'
      : appearance.brightness === 'oled'
        ? 'OLED 纯黑模式，点击切换深色'
        : '深色模式，点击切换浅色';

  const isGuest = auth.status === 'guest';
  const isAuthed = auth.status === 'authenticated';
  const displayName = auth.user?.displayName || (isGuest ? '本地访客' : '未登录');
  const routeMeta = getRouteMeta(pathname, school);

  const handleProfileClick = () => {
    triggerSensory('tick');
    if (auth.status === 'anonymous' && onOpenAuth) {
      onOpenAuth();
      return;
    }
    onOpenProfile?.();
  };

  return (
    <header
      data-testid="spatial-topbar"
      className="relative z-30 mx-auto flex w-full max-w-[390px] shrink-0 items-center justify-between gap-2 px-4 pb-3 pt-safe"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/95 p-1 shadow-monolith">
          <img src="/unix_mark.png" alt="UniX" className="h-full w-full object-contain" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate font-display text-[19px] font-bold tracking-tight text-on-surface">
            {routeMeta.title}
          </h1>
          {subtitle && (
            <p className="truncate text-[11px] text-on-surface-variant">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          data-testid="quick-theme-toggle-btn"
          onClick={cycleBrightness}
          aria-label={brightnessLabel}
          title={brightnessLabel}
          className="prism-elastic-glass-btn prism-surface-card flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-surface"
        >
          <span key={appearance.brightness} className="prism-icon-pop inline-flex items-center justify-center">
            {appearance.brightness === 'light' ? (
              <Sun className="h-4 w-4 text-amber-gold" />
            ) : appearance.brightness === 'oled' ? (
              <Contrast className="h-4 w-4 text-cyan-aurora" />
            ) : (
              <Moon className="h-4 w-4 text-on-surface-variant" />
            )}
          </span>
        </button>

        <button
          type="button"
          data-testid="profile-trigger-btn"
          onClick={handleProfileClick}
          aria-label={auth.status === 'anonymous' ? '打开登录入口' : '打开个人资料面板'}
          className="prism-elastic-glass-btn prism-surface-card flex h-10 max-w-[120px] shrink-0 items-center gap-1.5 rounded-full py-1 pl-1.5 pr-2.5 text-left"
        >
          {auth.user?.avatarDataUrl && !avatarError ? (
            <img
              src={auth.user.avatarDataUrl}
              alt={displayName}
              onError={() => setAvatarError(true)}
              className="h-6 w-6 shrink-0 rounded-full border border-white/20 object-cover"
            />
          ) : (
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 bg-surface-elevated text-cyan-aurora">
              {isAuthed ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-aurora" />
              ) : isGuest ? (
                <WifiOff className="h-3.5 w-3.5 text-cyan-aurora" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-secondary" />
              )}
            </span>
          )}
          <span className="min-w-0 truncate text-[11.5px] font-medium text-on-surface">
            {displayName}
          </span>
        </button>
      </div>
    </header>
  );
}
