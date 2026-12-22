/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, ExternalLink, Globe, ShieldCheck, Sparkles, Wifi, X } from 'lucide-react';
import { useState } from 'react';
import { resolveSeasonalBellPreset, type SchoolManifest } from '../config/schoolRegistry';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';
import {
  isWiseduNativeAndroid,
  loadWiseduSnapshot,
  syncWiseduViaInteractiveWebView,
  type WiseduCampusSnapshot,
} from '../services/wiseduPortal';
import { useAuraStore } from '../state/useAuraStore';
import { triggerSensory } from '../utils/sensory';

export interface WiseduLoginModalProps {
  readonly open: boolean;
  readonly school: SchoolManifest;
  readonly onClose: () => void;
  readonly onSynced?: (snapshot: WiseduCampusSnapshot) => void;
}

export function WiseduLoginModal({
  open,
  school,
  onClose,
  onSynced,
}: Readonly<WiseduLoginModalProps>) {
  const { actions } = useAuraStore();
  const { dragY, gripHandlers } = useSheetSwipeDismiss({ open, onClose });
  const [busy, setBusy] = useState(false);
  const [useWebVpn, setUseWebVpn] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copiedDiag, setCopiedDiag] = useState(false);
  const [snapshot, setSnapshot] = useState<WiseduCampusSnapshot>(() => loadWiseduSnapshot(school.id));

  const bellPreset = resolveSeasonalBellPreset(school);

  const handleInteractiveSync = async () => {
    if (busy) return;
    triggerSensory('tick');
    setBusy(true);
    setStatusMessage(null);
    try {
      const result = await syncWiseduViaInteractiveWebView(school, { useWebVpn });
      setSnapshot(result.snapshot);
      setStatusMessage(result.message);
      if (result.ok && result.snapshot.courses.length > 0) {
        const imported = result.snapshot.courses.map((c) => ({
          title: c.title,
          teacher: c.teacher,
          room: c.room,
          weekday: c.weekday,
          start: c.start,
          end: c.end,
          weeks: c.weeks,
          courseCode: c.courseCode,
        }));
        actions.applyWiseduSchedule(school.id, imported, result.snapshot.semesterStart);
        triggerSensory('confirm');
        onSynced?.(result.snapshot);
      }
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : '同步过程发生异常');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyDiagnostic = async () => {
    if (!snapshot.diagnosticReport) return;
    triggerSensory('tick');
    const text = JSON.stringify(snapshot.diagnosticReport, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDiag(true);
      window.setTimeout(() => setCopiedDiag(false), 1800);
    } catch {
      setStatusMessage('剪贴板受限，请稍后重试复制');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex min-h-[100dvh] w-full items-end justify-center overflow-hidden px-3 pb-4 pt-10 sm:items-center">
          <motion.button
            type="button"
            aria-label="关闭同步窗口"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 cursor-default bg-black/60"
          />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="wisedu-login-title"
            data-testid="wisedu-login-modal"
            style={{ y: dragY }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%', transition: { duration: 0.2 } }}
            transition={{ type: 'spring', stiffness: 400, damping: 35, mass: 0.8 }}
            onClick={(e) => e.stopPropagation()}
            className="prism-sheet-surface relative z-10 w-full max-w-[374px] overflow-hidden rounded-[28px] p-5 shadow-monolith will-change-transform"
          >
            <div
              {...gripHandlers}
              className="-mx-5 -mt-5 mb-2 cursor-grab touch-none px-5 pt-4 pb-2 active:cursor-grabbing"
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-white/25" />
            </div>

            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] tracking-[0.14em] text-cyan-aurora uppercase">
                  {school.shortCode} · EHall
                </p>
                <h2 id="wisedu-login-title" className="mt-0.5 font-display text-lg font-bold text-on-surface">
                  {school.schoolName}同步
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭窗口"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 text-xs text-on-surface-variant">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-on-surface">当前作息自动匹配</span>
                  <span className="rounded-full bg-cyan-aurora/15 px-2.5 py-0.5 font-mono text-[10px] text-cyan-aurora">
                    {bellPreset.label}
                  </span>
                </div>
                <p className="mt-2 leading-relaxed">
                  通过内置官方门户页面完成统一认证，原生兼容滑块验证码与二次验证；登录后打开「我的课表」或点顶部「抓课表」即可自动入表。
                </p>
              </div>

              {school.wisedu?.webVpnUrl && (
                <div className="grid grid-cols-2 gap-1.5 rounded-full border border-white/10 bg-surface/65 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerSensory('tick');
                      setUseWebVpn(false);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-medium transition-colors ${
                      !useWebVpn ? 'bg-white/15 text-on-surface' : 'text-on-surface-variant'
                    }`}
                  >
                    <Wifi className="h-3.5 w-3.5" />
                    直连 EHall
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerSensory('tick');
                      setUseWebVpn(true);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-medium transition-colors ${
                      useWebVpn ? 'bg-white/15 text-on-surface' : 'text-on-surface-variant'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    校外 WebVPN
                  </button>
                </div>
              )}

              {statusMessage && (
                <p
                  role="status"
                  className="rounded-2xl border border-cyan-aurora/30 bg-cyan-aurora/10 px-3.5 py-2.5 text-xs leading-relaxed text-on-surface"
                >
                  {statusMessage}
                </p>
              )}

              <button
                type="button"
                data-testid="wisedu-start-webview-btn"
                disabled={busy}
                onClick={handleInteractiveSync}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-aurora to-emerald-aurora py-3 text-sm font-semibold text-on-secondary shadow-glow-cyan transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {busy
                  ? '正在门户同步...'
                  : isWiseduNativeAndroid()
                    ? `启动 ${school.shortCode} 官方门户登录`
                    : '网页模式（请使用 AI 导课或实机登录）'}
              </button>

              {school.wisedu?.portalBaseUrl && (
                <a
                  href={useWebVpn && school.wisedu.webVpnUrl ? school.wisedu.webVpnUrl : school.wisedu.portalBaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-white/[0.03] py-2.5 text-xs text-on-surface-variant transition-colors hover:text-on-surface"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  在外部浏览器查看 {school.shortCode} 大厅
                </a>
              )}

              {snapshot.diagnosticReport && (
                <button
                  type="button"
                  data-testid="wisedu-copy-diag-btn"
                  onClick={handleCopyDiagnostic}
                  className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-left text-xs text-on-surface-variant transition-colors hover:border-cyan-aurora/35 hover:text-on-surface"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-aurora" />
                    <span>复制脱敏结构诊断（不含个人信息）</span>
                  </span>
                  {copiedDiag ? (
                    <Check className="h-4 w-4 text-emerald-aurora" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              )}
            </div>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
}
