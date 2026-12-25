import { MotionConfig } from 'motion/react';
import { lazy, memo, startTransition, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AmbientAurora } from './components/AmbientAurora';
import { BottomDock as RawBottomDock } from './components/BottomDock';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LiquidGlassFilterDefs } from './components/LiquidGlassFilterDefs';
import { QuickToast } from './components/QuickToast';
import { SpatialTopBar as RawSpatialTopBar } from './components/SpatialTopBar';
import { SplashScreen } from './components/SplashScreen';
import { useActiveSchool } from './hooks/useActiveSchool';
import { DeckReviewPage } from './pages/DeckReviewPage';
import { MeridianTimelinePage } from './pages/MeridianTimelinePage';
import { subscribeOpenAiSettings } from './services/aiProvider';
import { subscribeOpenBuctLogin } from './services/buctPortal';
import { subscribeOpenNwpuLogin } from './services/nwpuPortal';
import { applyPrismThemeToDocument, loadPrismAppearance } from './services/prismTheme';
import { subscribeOpenWiseduLogin } from './services/wiseduPortal';
import { AuraStoreProvider, useAuraStore } from './state/useAuraStore';
import type { AuroraMood } from './types/aura';
import { notifyActiveTabChange } from './utils/navDirection';

const CampusHubPage = lazy(() =>
  import('./pages/CampusHubPage').then((m) => ({ default: m.CampusHubPage })),
);
const WalletVaultPage = lazy(() =>
  import('./pages/WalletVaultPage').then((m) => ({ default: m.WalletVaultPage })),
);
const PortalAuditPage = lazy(() =>
  import('./pages/PortalAuditPage').then((m) => ({ default: m.PortalAuditPage })),
);
const DarkroomReaderPage = lazy(() =>
  import('./pages/DarkroomReaderPage').then((m) => ({ default: m.DarkroomReaderPage })),
);
const AuthGateModal = lazy(() =>
  import('./components/AuthGateModal').then((m) => ({ default: m.AuthGateModal })),
);
const ProfileSheet = lazy(() =>
  import('./components/ProfileSheet').then((m) => ({ default: m.ProfileSheet })),
);
const QuickAiDrawer = lazy(() =>
  import('./components/QuickAiDrawer').then((m) => ({ default: m.QuickAiDrawer })),
);
const AiEngineModal = lazy(() =>
  import('./components/AiEngineModal').then((m) => ({ default: m.AiEngineModal })),
);
const NwpuLoginModal = lazy(() =>
  import('./components/NwpuLoginModal').then((m) => ({ default: m.NwpuLoginModal })),
);
const BuctLoginModal = lazy(() =>
  import('./components/BuctLoginModal').then((m) => ({ default: m.BuctLoginModal })),
);
const WiseduLoginModal = lazy(() =>
  import('./components/WiseduLoginModal').then((m) => ({ default: m.WiseduLoginModal })),
);

const MemoDeckReviewPage = memo(DeckReviewPage);
const MemoMeridianTimelinePage = memo(MeridianTimelinePage);
const MemoCampusHubPage = memo(CampusHubPage);
const MemoWalletVaultPage = memo(WalletVaultPage);
const MemoPortalAuditPage = memo(PortalAuditPage);
const BottomDock = memo(RawBottomDock);
const SpatialTopBar = memo(RawSpatialTopBar);
const MemoQuickAiDrawer = memo(QuickAiDrawer);
const MemoAiEngineModal = memo(AiEngineModal);

type PrimaryTabPath = '/' | '/timeline' | '/campus' | '/vault' | '/portal';

function resolvePrimaryTab(pathname: string): PrimaryTabPath | null {
  if (pathname === '/') return '/';
  if (pathname === '/timeline') return '/timeline';
  if (pathname === '/campus') return '/campus';
  if (pathname === '/vault') return '/vault';
  if (pathname === '/portal') return '/portal';
  return null;
}

/**
 * FlClash-grade Fixed-Viewport Zero-Reflow Keep-Alive Tab Host.
 *
 * Every primary tab permanently owns an `absolute inset-0 overflow-y-auto` scroll layer inside
 * the locked `100dvh` spatial shell:
 * - ZERO `position`, `height`, `display`, or document scroll jumps on tab switch.
 * - Continuous GPU CSS `transition` on `opacity` + `transform` (never resetting `@keyframes`),
 *   so rapid-fire tapping across tabs at 10 taps/sec smoothly cross-blends from exact mid-flight
 *   opacity with ZERO black flash and ZERO Blink layout recalculation.
 * - Background perpetual animations pause automatically inside inactive panes to free 100% GPU.
 */
const ALL_PRIMARY_TABS: readonly PrimaryTabPath[] = [
  '/',
  '/timeline',
  '/campus',
  '/vault',
  '/portal',
];

function KeepAlivePrimaryTabs({ activeTab }: Readonly<{ activeTab: PrimaryTabPath | null }>) {
  const [warmed, setWarmed] = useState<Record<PrimaryTabPath, boolean>>(() => ({
    '/': activeTab === '/' || activeTab === null,
    '/timeline': activeTab === '/timeline',
    '/campus': activeTab === '/campus',
    '/vault': activeTab === '/vault',
    '/portal': activeTab === '/portal',
  }));

  useEffect(() => {
    notifyActiveTabChange(activeTab);
    if (activeTab && !warmed[activeTab]) {
      setWarmed((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
    }
  }, [activeTab, warmed]);

  // Quiet post-boot idle pre-warm so tapping or drag-releasing onto any BottomDock tab never incurs a cold React mount stall
  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];
    const idleIds: number[] = [];

    const preloadChunksTimer = window.setTimeout(() => {
      if (cancelled) return;
      void import('./pages/CampusHubPage');
      void import('./pages/WalletVaultPage');
      void import('./pages/PortalAuditPage');
    }, 520);
    timers.push(preloadChunksTimer);

    ALL_PRIMARY_TABS.forEach((tab, idx) => {
      const t = window.setTimeout(() => {
        if (cancelled) return;
        const warmOne = () => {
          if (cancelled) return;
          startTransition(() => {
            setWarmed((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
          });
        };
        if (typeof window.requestIdleCallback === 'function') {
          const id = window.requestIdleCallback(warmOne, { timeout: 450 });
          idleIds.push(id);
        } else {
          warmOne();
        }
      }, 920 + idx * 320);
      timers.push(t);
    });

    return () => {
      cancelled = true;
      for (const t of timers) window.clearTimeout(t);
      if (typeof window.cancelIdleCallback === 'function') {
        for (const id of idleIds) window.cancelIdleCallback(id);
      }
    };
  }, []);

  const renderPanel = (tabPath: PrimaryTabPath, node: React.ReactNode) => {
    if (!warmed[tabPath]) return null;
    const isActive = activeTab === tabPath;
    return (
      <div
        key={tabPath}
        data-keepalive-tab={tabPath}
        data-tab-state={isActive ? 'active' : 'hidden'}
        aria-hidden={!isActive || undefined}
        className={`prism-tab-pane prism-tab-scroll ${
          isActive ? 'prism-tab-pane-active' : 'prism-tab-pane-inactive'
        }`}
      >
        <ErrorBoundary scopeLabel="当前页面">
          <Suspense fallback={null}>{node}</Suspense>
        </ErrorBoundary>
      </div>
    );
  };

  return (
    <>
      {renderPanel('/', <MemoDeckReviewPage />)}
      {renderPanel('/timeline', <MemoMeridianTimelinePage />)}
      {renderPanel('/campus', <MemoCampusHubPage />)}
      {renderPanel('/vault', <MemoWalletVaultPage />)}
      {renderPanel('/portal', <MemoPortalAuditPage />)}
    </>
  );
}

function AuraSpatialShell() {
  const location = useLocation();
  const { auth, workspace, actions, splashVisible, dismissSplash } = useAuraStore();
  const { school, isBuct } = useActiveSchool();
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileMounted, setProfileMounted] = useState(false);
  const [manualAuthOpen, setManualAuthOpen] = useState(false);
  const [quickAiOpen, setQuickAiOpen] = useState(false);
  const [quickAiMounted, setQuickAiMounted] = useState(false);
  const [aiEngineOpen, setAiEngineOpen] = useState(false);
  const [aiEngineMounted, setAiEngineMounted] = useState(false);
  const [nwpuLoginOpen, setNwpuLoginOpen] = useState(false);
  const [buctLoginOpen, setBuctLoginOpen] = useState(false);
  const [wiseduLoginOpen, setWiseduLoginOpen] = useState(false);

  const isEntered = auth.status === 'guest' || auth.status === 'authenticated';
  const isReader = location.pathname.startsWith('/reader/');
  const activePrimaryTab = resolvePrimaryTab(location.pathname);

  const openProfile = useCallback(() => {
    setProfileMounted(true);
    setProfileOpen(true);
  }, []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);
  const openManualAuth = useCallback(() => setManualAuthOpen(true), []);
  const openQuickAi = useCallback(() => {
    setQuickAiMounted(true);
    setQuickAiOpen(true);
  }, []);
  const closeQuickAi = useCallback(() => setQuickAiOpen(false), []);
  const closeAiEngine = useCallback(() => setAiEngineOpen(false), []);
  const requestAuthFromProfile = useCallback(() => {
    setProfileOpen(false);
    setManualAuthOpen(true);
  }, []);

  useEffect(() => {
    applyPrismThemeToDocument(loadPrismAppearance(isBuct), isBuct);
  }, [isBuct]);

  useEffect(
    () =>
      subscribeOpenAiSettings(() => {
        setAiEngineMounted(true);
        setAiEngineOpen(true);
      }),
    [],
  );
  useEffect(() => subscribeOpenNwpuLogin(() => setNwpuLoginOpen(true)), []);
  useEffect(() => subscribeOpenBuctLogin(() => setBuctLoginOpen(true)), []);
  useEffect(() => subscribeOpenWiseduLogin(() => setWiseduLoginOpen(true)), []);

  useEffect(() => {
    setQuickAiOpen((prev) => (prev ? false : prev));
  }, [location.pathname]);

  useEffect(() => {
    if (auth.status === 'authenticated') {
      setManualAuthOpen(false);
    }
  }, [auth.status]);

  useEffect(() => {
    if (!isEntered) {
      setProfileOpen(false);
      setQuickAiOpen(false);
      setAiEngineOpen(false);
    }
  }, [isEntered]);

  const mood: AuroraMood = useMemo(() => {
    if (isReader || location.pathname.startsWith('/vault')) {
      return 'amber';
    }
    if (location.pathname.startsWith('/timeline')) {
      return 'cyan';
    }
    if (location.pathname.startsWith('/campus')) {
      return 'crimson';
    }
    if (location.pathname.startsWith('/portal')) {
      return 'emerald';
    }
    return (
      workspace.proposals[0]?.accentMood ??
      (workspace.unresolvedCount > 0 ? 'crimson' : 'emerald')
    );
  }, [isReader, location.pathname, workspace.proposals, workspace.unresolvedCount]);

  const authGateOpen = (!splashVisible && auth.status === 'anonymous') || manualAuthOpen;

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-surface text-on-surface">
      <LiquidGlassFilterDefs />
      <AmbientAurora mood={mood} />
      <QuickToast toast={workspace.toast} onClear={actions.clearToast} />

      <SplashScreen visible={splashVisible} onSkip={dismissSplash} />

      {authGateOpen && (
        <Suspense fallback={null}>
          <AuthGateModal
            open={authGateOpen}
            canClose={auth.status !== 'anonymous'}
            onClose={() => setManualAuthOpen(false)}
          />
        </Suspense>
      )}

      {isEntered && (
        <>
          {/* Locked-viewport iOS Spatial Depth Stage: gently recedes on GPU when ProfileSheet rises */}
          <div
            className={`prism-shell-stage flex min-h-0 w-full flex-1 flex-col overflow-hidden ${
              profileOpen ? 'prism-shell-stage-receded' : ''
            }`}
          >
            {!isReader && (
              <SpatialTopBar
                onOpenProfile={openProfile}
                onOpenAuth={openManualAuth}
              />
            )}

            {/* Locked 100dvh per-tab scroll stage: ZERO layout jump, continuous GPU cross-fade */}
            <main
              className={`relative mx-auto min-h-0 w-full max-w-[390px] flex-1 ${
                isReader ? 'prism-tab-scroll overflow-y-auto overflow-x-hidden' : 'overflow-hidden'
              }`}
            >
              <KeepAlivePrimaryTabs activeTab={isReader ? null : activePrimaryTab} />

              <Suspense fallback={null}>
                <Routes location={location}>
                  <Route path="/" element={null} />
                  <Route path="/timeline" element={null} />
                  <Route path="/campus" element={null} />
                  <Route path="/vault" element={null} />
                  <Route path="/portal" element={null} />
                  <Route path="/reader/:id" element={<DarkroomReaderPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </main>
          </div>

          {!isReader && (
            <BottomDock
              pendingCount={workspace.unresolvedCount}
              showAiOrb={location.pathname === '/timeline' || location.pathname === '/vault'}
              onOpenAiDrawer={openQuickAi}
            />
          )}

          {quickAiMounted && (
            <Suspense fallback={null}>
              <MemoQuickAiDrawer
                open={quickAiOpen}
                isVault={quickAiOpen && location.pathname.startsWith('/vault')}
                onClose={closeQuickAi}
              />
            </Suspense>
          )}

          {aiEngineMounted && (
            <Suspense fallback={null}>
              <MemoAiEngineModal
                open={aiEngineOpen}
                onClose={closeAiEngine}
              />
            </Suspense>
          )}

          {profileMounted && (
            <Suspense fallback={null}>
              <ProfileSheet
                open={profileOpen}
                onClose={closeProfile}
                onRequestAuth={requestAuthFromProfile}
              />
            </Suspense>
          )}
        </>
      )}

      {buctLoginOpen && (
        <Suspense fallback={null}>
          <BuctLoginModal
            open={buctLoginOpen}
            onClose={() => setBuctLoginOpen(false)}
            onAuthenticated={() => setManualAuthOpen(false)}
          />
        </Suspense>
      )}

      {nwpuLoginOpen && (
        <Suspense fallback={null}>
          <NwpuLoginModal
            open={nwpuLoginOpen}
            onClose={() => setNwpuLoginOpen(false)}
            onAuthenticated={() => setManualAuthOpen(false)}
          />
        </Suspense>
      )}

      {wiseduLoginOpen && school.portalType === 'wisedu' && (
        <Suspense fallback={null}>
          <WiseduLoginModal
            open={wiseduLoginOpen}
            school={school}
            onClose={() => setWiseduLoginOpen(false)}
            onSynced={() => setManualAuthOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuraStoreProvider>
        <HashRouter>
          <AuraSpatialShell />
        </HashRouter>
      </AuraStoreProvider>
    </MotionConfig>
  );
}

export default App;
