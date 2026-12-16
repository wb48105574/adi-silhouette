// Idle-preview spectrum before any audio is loaded.
// Beta 0.7.3: stable gentle oscillation, mathematically closed 8s loop.
// h_i(t) = 0.30 + 0.12*sin(2π*t/8 + 0.31*i) + 0.07*sin(4π*t/8 − 0.17*i)
// Integer-period waves guarantee exact loop closure (h_i(t+8)=h_i(t)).

export const DEMO_PERIOD_SECONDS = 8;
export const DEMO_BAR_COUNT = 64;

export function computeDemoBars(timeSeconds, count = DEMO_BAR_COUNT) {
  const safeCount = Math.min(128, Math.max(8, Math.round(Number(count) || DEMO_BAR_COUNT)));
  const period = DEMO_PERIOD_SECONDS;
  const t = Number(timeSeconds) || 0;
  const twoPiOverPeriod = (Math.PI * 2) / period;
  const bars = new Float32Array(safeCount);

  for (let i = 0; i < safeCount; i++) {
    bars[i] =
      0.30 +
      0.12 * Math.sin(twoPiOverPeriod * t + 0.31 * i) +
      0.07 * Math.sin(2 * twoPiOverPeriod * t - 0.17 * i);
  }
  return bars;
}
