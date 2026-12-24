import { CheckCircle2, RotateCcw, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useEffect } from 'react';
import { useAuraActions } from '../state/useAuraStore';
import type { ToastMessage, ToastTone } from '../types/aura';
import { triggerSensory } from '../utils/sensory';

export interface QuickToastProps {
  readonly toast: ToastMessage | null;
  readonly onClear: () => void;
}

const TONE_RING: Record<ToastTone, { border: string; glow: string; icon: string }> = {
  emerald: {
    border: 'border-emerald-aurora/45',
    glow: 'shadow-[0_10px_24px_-10px_rgba(16,185,129,0.22)]',
    icon: 'text-emerald-aurora',
  },
  crimson: {
    border: 'border-primary/45',
    glow: 'shadow-[0_10px_24px_-10px_rgba(255,94,58,0.22)]',
    icon: 'text-primary',
  },
  amber: {
    border: 'border-secondary/45',
    glow: 'shadow-[0_10px_24px_-10px_rgba(245,166,35,0.20)]',
    icon: 'text-secondary',
  },
  cyan: {
    border: 'border-cyan-aurora/45',
    glow: 'shadow-[0_10px_24px_-10px_rgba(6,182,212,0.20)]',
    icon: 'text-cyan-aurora',
  },
};

export const QuickToast = memo(function QuickToast({ toast, onClear }: Readonly<QuickToastProps>) {
  const actions = useAuraActions();

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onClear, toast.canUndo ? 3400 : 2900);
    return () => window.clearTimeout(timer);
  }, [toast, onClear]);

  const handleUndo = () => {
    triggerSensory('undo');
    actions.undoLastProposal();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-0 right-0 z-50 mx-auto flex max-w-[390px] justify-center px-4 toast-top-safe"
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            key="active-toast"
            data-testid="quick-toast"
            initial={{ opacity: 0, y: -18, scaleX: 0.52, scaleY: 0.72 }}
            animate={{ opacity: 1, y: 0, scaleX: 1, scaleY: 1 }}
            exit={{ opacity: 0, y: -14, scaleX: 0.65, scaleY: 0.78 }}
            transition={{ type: 'spring', stiffness: 460, damping: 28, mass: 0.75 }}
            className={`pointer-events-auto kinetic-glass-strong flex max-w-full items-center gap-2 rounded-full border px-3.5 py-2 text-xs text-on-surface ${TONE_RING[toast.tone].border} ${TONE_RING[toast.tone].glow}`}
          >
            {toast.tone === 'emerald' ? (
              <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${TONE_RING[toast.tone].icon}`} />
            ) : (
              <Sparkles className={`h-3.5 w-3.5 shrink-0 ${TONE_RING[toast.tone].icon}`} />
            )}
            <span className="truncate font-medium text-on-surface">{toast.message}</span>
            {toast.canUndo && (
              <button
                type="button"
                data-testid="toast-undo-btn"
                onClick={handleUndo}
                className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-on-surface transition-transform active:scale-95"
              >
                <RotateCcw className="h-3 w-3" />
                撤回
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
