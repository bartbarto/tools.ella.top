/** Frame-rate-independent exponential ease toward a target. */
export function easeToward(current: number, target: number, dtMs: number, tauMs: number): number {
  if (tauMs <= 0 || dtMs <= 0) return target
  const alpha = 1 - Math.exp(-dtMs / tauMs)
  return current + (target - current) * alpha
}