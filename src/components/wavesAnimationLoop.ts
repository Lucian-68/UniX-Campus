export function createScrollPauseController(options: {
  start: () => void;
  stop: () => void;
  setTimeout: (callback: () => void, delay: number) => number;
  clearTimeout: (id: number) => void;
  delay?: number;
}) {
  let resumeTimer: number | null = null;
  let disposed = false;

  const onScroll = () => {
    if (disposed) return;
    options.stop();
    if (resumeTimer !== null) options.clearTimeout(resumeTimer);
    resumeTimer = options.setTimeout(() => {
      resumeTimer = null;
      if (!disposed) options.start();
    }, options.delay ?? 160);
  };

  return {
    onScroll,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (resumeTimer !== null) options.clearTimeout(resumeTimer);
      resumeTimer = null;
    },
  };
}

export function createVisibilityAwareLoop(options: {
  document: Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;
  requestFrame: (callback: FrameRequestCallback) => number;
  cancelFrame: (id: number) => void;
  draw: (time: number) => void;
  animate?: boolean;
  frameInterval?: number;
}) {
  let frame: number | null = null;
  let started = false;
  let disposed = false;
  let lastDraw = -Infinity;

  const schedule = () => {
    if (!started || disposed || options.document.hidden || frame !== null) return;
    frame = options.requestFrame((time) => {
      frame = null;
      if (!started || disposed || options.document.hidden) return;
      if (!options.frameInterval || time - lastDraw >= options.frameInterval) {
        lastDraw = time;
        options.draw(time);
      }
      if (options.animate !== false) schedule();
    });
  };
  const onVisibilityChange = () => {
    if (options.document.hidden) {
      if (frame !== null) options.cancelFrame(frame);
      frame = null;
      return;
    }
    schedule();
  };

  return {
    start() {
      if (started || disposed) return;
      started = true;
      options.document.addEventListener("visibilitychange", onVisibilityChange);
      schedule();
    },
    stop() {
      if (!started) return;
      started = false;
      lastDraw = -Infinity;
      options.document.removeEventListener("visibilitychange", onVisibilityChange);
      if (frame !== null) options.cancelFrame(frame);
      frame = null;
    },
    dispose() {
      if (disposed) return;
      this.stop();
      disposed = true;
    },
  };
}
