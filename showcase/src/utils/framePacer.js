// Keep a stable 60 fps cadence on high-refresh displays without catch-up bursts.
export function createFramePacer() {
  const interval = 1000 / 60;
  let next = 0;
  return {
    reset() { next = 0; },
    due(now) {
      if (next && now + 0.5 < next) return false;
      next = next && now < next + interval ? next + interval : now + interval;
      return true;
    },
  };
}
