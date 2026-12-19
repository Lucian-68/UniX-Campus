import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export interface SplashScreenProps {
  readonly visible: boolean;
  readonly onSkip?: () => void;
}

export function SplashScreen({ visible, onSkip }: Readonly<SplashScreenProps>) {
  const reducedMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          data-testid="splash-screen"
          role="status"
          aria-label="UniX AURA 正在启动"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: reducedMotion ? 1 : 1.03 }}
          transition={{ duration: reducedMotion ? 0.1 : 0.35, ease: 'easeOut' }}
          onClick={onSkip}
          className="fixed inset-0 z-[70] flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-surface px-6 text-on-surface"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(6, 182, 212, 0.2), transparent 55%), radial-gradient(circle at 52% 58%, rgba(16, 185, 129, 0.14), transparent 55%)',
            }}
          />

          <div className="relative flex h-44 w-44 items-center justify-center">
            <svg
              aria-hidden="true"
              viewBox="0 0 180 180"
              className="radar-spin absolute inset-0 h-full w-full"
            >
              <circle
                cx="90"
                cy="90"
                r="82"
                fill="none"
                stroke="rgba(6, 182, 212, 0.32)"
                strokeWidth="1"
                strokeDasharray="6 8"
              />
              <circle
                cx="90"
                cy="90"
                r="66"
                fill="none"
                stroke="rgba(16, 185, 129, 0.28)"
                strokeWidth="1"
                strokeDasharray="3 7"
              />
            </svg>

            <motion.div
              animate={
                reducedMotion
                  ? { scale: 1, opacity: 0.9 }
                  : { scale: [0.96, 1.04, 0.96], opacity: [0.45, 0.9, 0.45] }
              }
              transition={
                reducedMotion ? { duration: 0 } : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }
              }
              className="absolute h-28 w-28 rounded-full border border-cyan-aurora/35 bg-cyan-aurora/10"
            />

            <div className="relative z-10 flex h-20 w-20 items-center justify-center rounded-full border border-white/20 bg-white/95 p-3 shadow-glow-cyan">
              <img src="/unix_mark.png" alt="UniX" className="h-full w-full object-contain" />
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="relative z-10 mt-6 flex flex-col items-center text-center"
          >
            <h1 className="font-display text-xl font-bold tracking-[0.22em] text-on-surface">
              UniX · AURA
            </h1>
            <p className="mt-1.5 font-mono text-[10px] tracking-[0.24em] text-cyan-aurora">
              SPATIAL CHRONOMETER V2
            </p>
            <div className="mt-5 flex items-center gap-2 rounded-full border border-white/10 bg-surface-elevated/80 px-3 py-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-aurora" />
              <span className="font-mono text-[10px] text-on-surface-variant">
                CALIBRATING LOCAL MERIDIAN
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
