/** Time-based, bounded marker motion independent of refresh rate. */
export function offerMotion(elapsedMs: number) {
  const phase = ((Math.max(0, elapsedMs) % 2400) / 2400)
  // Two playful waves in a short burst, then rest. The movement never relocates the map point.
  const wave = phase < 0.55 ? Math.sin(phase / 0.55 * Math.PI * 4) * Math.sin(phase / 0.55 * Math.PI) : 0
  return { radius: 18 + 17 * phase, opacity: 0.65 * (1 - phase), rotation: wave * 10, lift: Math.abs(wave) * 5 }
}
export function directoryFocusRadius(progress: number) {
  const p = Math.max(0, Math.min(1, progress))
  return 15 + 8 * (1 - (1 - p) ** 3)
}
