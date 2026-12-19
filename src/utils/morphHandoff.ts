import type { FolioItem } from '../types/aura';

export interface FolioMorphOrigin {
  folioId: string;
  top: number;
  left: number;
  width: number;
  height: number;
  accent: FolioItem['accent'];
  timestamp: number;
}

let pendingOrigin: FolioMorphOrigin | null = null;

export function setFolioMorphOrigin(
  folioId: string,
  rect: DOMRect | { top: number; left: number; width: number; height: number },
  accent: FolioItem['accent'],
): void {
  pendingOrigin = {
    folioId,
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    accent,
    timestamp: Date.now(),
  };
}

export function consumeFolioMorphOrigin(folioId: string): FolioMorphOrigin | null {
  if (!pendingOrigin) return null;
  const origin = pendingOrigin;
  pendingOrigin = null;
  if (origin.folioId !== folioId) return null;
  if (Date.now() - origin.timestamp > 1200) return null;
  return origin;
}
