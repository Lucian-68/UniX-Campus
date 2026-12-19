import { MotionConfig } from 'motion/react';
import { memo, startTransition, useCallback, useEffect, useMemo, useState } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AiEngineModal } from './components/AiEngineModal';
import { AmbientAurora } from './components/AmbientAurora';
import { AuthGateModal } from './components/AuthGateModal';
import { BottomDock } from './components/BottomDock';
import { BuctLoginModal } from './components/BuctLoginModal';
import { LiquidGlassFilterDefs } from './components/LiquidGlassFilterDefs';
import { NwpuLoginModal } from './components/NwpuLoginModal';
import { ProfileSheet } from './components/ProfileSheet';
import { QuickAiDrawer } from './components/QuickAiDrawer';
import { QuickToast } from './components/QuickToast';
import { SpatialTopBar } from './components/SpatialTopBar';
import { SplashScreen } from './components/SplashScreen';
import { IS_BUCT_EDITION } from './config/schoolEdition';
import { BuctCampusPage } from './pages/BuctCampusPage';
import { DarkroomReaderPage } from './pages/DarkroomReaderPage';
import { DeckReviewPage } from './pages/DeckReviewPage';
import { MeridianTimelinePage } from './pages/MeridianTimelinePage';
import { NwpuCampusPage } from './pages/NwpuCampusPage';
import { PortalAuditPage } from './pages/PortalAuditPage';
import { WalletVaultPage } from './pages/WalletVaultPage';
import { subscribeOpenAiSettings } from './services/aiProvider';
import { subscribeOpenBuctLogin } from './services/buctPortal';
import { subscribeOpenNwpuLogin } from './services/nwpuPortal';
import { applyPrismThemeToDocument, loadPrismAppearance } from './services/prismTheme';
import { AuraStoreProvider, useAuraStore } from './state/useAuraStore';
import type { AuroraMood } from './types/aura';
import { notifyActiveTabChange } from './utils/navDirection';

const MemoDeckReviewPage = memo(DeckReviewPage);
const MemoMeridianTimelinePage = memo(MeridianTimelinePage);
const MemoNwpuCampusPage = memo(NwpuCampusPage);
const MemoBuctCampusPage = memo(BuctCampusPage);
const MemoWalletVaultPage = memo(WalletVaultPage);
const MemoPortalAuditPage = memo(PortalAuditPage);
const MemoQuickAiDrawer = memo(QuickAiDrawer);
const MemoAiEngineModal = memo(AiEngineModal);

type PrimaryTabPath = '/' | '/timeline' | '/campus' | '/vault' | '/portal';

const PRIMARY_TAB_PATHS: readonly PrimaryTabPath[] = [
  '/',
  '/timeline',
  '/campus',
  '/vault',
  '/portal',
];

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
      setWarmed((prev) => ({ ...prev, [activeTab]: true }));
    }
  }, [activeTab, warmed]);

  // Staggered idle pre-warming so cold boot is instant and every subsequent tap hits warm GPU layers
  useEffect(() => {
    const timers: number[] = [];
    const remaining = PRIMARY_TAB_PATHS.filter((p) => !warmed[p]);
    remaining.forEach((tabPath, idx) => {
      const id = window.setTimeout(() => {
        startTransition(() => {
          setWarmed((prev) => (prev[tabPath] ? prev : { ...prev, [tabPath]: true }));
        });
      }, 280 + idx * 140);
      timers.push(id);
    });
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
    // Run once after entering workspace
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        {node}
      </div>
    );
  };

  return (
    <>
      {renderPanel('/', <MemoDeckReviewPage />)}
      {renderPanel('/timeline', <MemoMeridianTimelinePage />)}
      {renderPanel('/campus', IS_BUCT_EDITION ? <MemoBuctCampusPage /> : <MemoNwpuCampusPage />)}
      {renderPanel('/vault', <MemoWalletVaultPage />)}
      {renderPanel('/portal', <MemoPortalAuditPage />)}
    </>
  );
}

function AuraSpatialShell() {
  const location = useLocation();
  const { auth, workspace, actions, splashVisible, dismissSplash } = useAuraStore();
  const [profileOpen, setProfileOpen] = useState(false);
  const [manualAuthOpen, setManualAuthOpen] = useState(false);
  const [quickAiOpen, setQuickAiOpen] = useState(false);
  const [aiEngineOpen, setAiEngineOpen] = useState(false);
  const [nwpuLoginOpen, setNwpuLoginOpen] = useState(false);
  const [buctLoginOpen, setBuctLoginOpen] = useState(false);

  const isEntered = auth.status === 'guest' || auth.status === 'authenticated';
  const isReader = location.pathname.startsWith('/reader/');
  const activePrimaryTab = resolvePrimaryTab(location.pathname);

  const openProfile = useCallback(() => setProfileOpen(true), []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);
  const openManualAuth = useCallback(() => setManualAuthOpen(true), []);
  const openQuickAi = useCallback(() => setQuickAiOpen(true), []);
  const closeQuickAi = useCallback(() => setQuickAiOpen(false), []);
  const closeAiEngine = useCallback(() => setAiEngineOpen(false), []);
  const requestAuthFromProfile = useCallback(() => {
    setProfileOpen(false);
    setManualAuthOpen(true);
  }, []);

  useEffect(() => {
    applyPrismThemeToDocument(loadPrismAppearance(IS_BUCT_EDITION), IS_BUCT_EDITION);
  }, []);

  useEffect(() => subscribeOpenAiSettings(() => setAiEngineOpen(true)), []);
  useEffect(() => subscribeOpenNwpuLogin(() => setNwpuLoginOpen(true)), []);
  useEffect(() => subscribeOpenBuctLogin(() => setBuctLoginOpen(true)), []);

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
        <AuthGateModal
          open={authGateOpen}
          canClose={auth.status !== 'anonymous'}
          onClose={() => setManualAuthOpen(false)}
        />
      )}

      {IS_BUCT_EDITION ? (
        buctLoginOpen && (
          <BuctLoginModal
            open={buctLoginOpen}
            onClose={() => setBuctLoginOpen(false)}
            onAuthenticated={() => setManualAuthOpen(false)}
          />
        )
      ) : (
        nwpuLoginOpen && (
          <NwpuLoginModal
            open={nwpuLoginOpen}
            onClose={() => setNwpuLoginOpen(false)}
            onAuthenticated={() => setManualAuthOpen(false)}
          />
        )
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

              <Routes location={location}>
                <Route path="/" element={null} />
                <Route path="/timeline" element={null} />
                <Route path="/campus" element={null} />
                <Route path="/vault" element={null} />
                <Route path="/portal" element={null} />
                <Route path="/reader/:id" element={<DarkroomReaderPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>
          </div>

          {!isReader && (
            <BottomDock
              pendingCount={workspace.unresolvedCount}
              showAiOrb={location.pathname === '/timeline' || location.pathname === '/vault'}
              onOpenAiDrawer={openQuickAi}
            />
          )}

          <MemoQuickAiDrawer
            open={quickAiOpen}
            isVault={quickAiOpen && location.pathname.startsWith('/vault')}
            onClose={closeQuickAi}
          />

          <MemoAiEngineModal
            open={aiEngineOpen}
            onClose={closeAiEngine}
          />

          <ProfileSheet
            open={profileOpen}
            onClose={closeProfile}
            onRequestAuth={requestAuthFromProfile}
          />
        </>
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
