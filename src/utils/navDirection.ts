const ROUTE_ORDER = ['/', '/timeline', '/campus', '/vault', '/portal'] as const;

let lastDirection: -1 | 0 | 1 = 0;
let lastRouteIndex = 0;

export function getRouteIndex(pathname: string): number {
  if (pathname.startsWith('/timeline')) return 1;
  if (pathname.startsWith('/campus')) return 2;
  if (pathname.startsWith('/vault')) return 3;
  if (pathname.startsWith('/portal')) return 4;
  if (pathname === '/') return 0;
  return -1;
}

/**
 * Records navigation direction between primary dock tabs so incoming views
 * perform a subtle GPU-composited directional slide matching thumb travel.
 */
export function recordTabNavigation(fromPathname: string, toPathname: string): -1 | 0 | 1 {
  const fromIdx = getRouteIndex(fromPathname);
  const toIdx = getRouteIndex(toPathname);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) {
    lastDirection = 0;
    if (toIdx !== -1) lastRouteIndex = toIdx;
    return 0;
  }
  lastDirection = toIdx > fromIdx ? 1 : -1;
  lastRouteIndex = toIdx;
  return lastDirection;
}

export function getLastNavDirection(currentPathname: string): -1 | 0 | 1 {
  const currentIdx = getRouteIndex(currentPathname);
  if (currentIdx === -1) return 0;
  if (currentIdx !== lastRouteIndex) {
    const dir: -1 | 1 = currentIdx > lastRouteIndex ? 1 : -1;
    lastDirection = dir;
    lastRouteIndex = currentIdx;
    return dir;
  }
  return lastDirection;
}

type ActiveTabListener = (tab: string | null) => void;
const activeTabListeners = new Set<ActiveTabListener>();

export function notifyActiveTabChange(tab: string | null): void {
  for (const listener of activeTabListeners) {
    listener(tab);
  }
}

export function subscribeActiveTabChange(listener: ActiveTabListener): () => void {
  activeTabListeners.add(listener);
  return () => {
    activeTabListeners.delete(listener);
  };
}

export { ROUTE_ORDER };
