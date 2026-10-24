/**
 * Layout — the one place that turns the window size into the logical stage
 * transform every view positions against, plus a tiny broadcast bus.
 *
 * The art was authored for a stage whose logical HEIGHT is fixed:
 *   landscape → 1080 logical units tall, portrait → 1920 logical units tall.
 * The stage origin sits at the screen centre, so views lay out in
 * centre-relative coordinates (x: -halfWidth..halfWidth, y: -halfHeight..halfHeight).
 */
export const LOGICAL_H_LANDSCAPE = 1080;
export const LOGICAL_H_PORTRAIT = 1920;
/** Aspect ratios below this are laid out as portrait (tall phones AND square-ish windows). */
export const PORTRAIT_BELOW_RATIO = 1.4;

export interface Layout {
  /** Canvas size in CSS px. */
  width: number;
  height: number;
  /** width / height. */
  ratio: number;
  /** Stage scale: logical units → CSS px. */
  scale: number;
  portrait: boolean;
  /** Half extents of the visible area in logical units (centre-relative). */
  halfWidth: number;
  halfHeight: number;
}

export interface Layoutable {
  layout(l: Layout): void;
}

export function computeLayout(width: number, height: number): Layout {
  const ratio = width / height;
  const portrait = ratio < PORTRAIT_BELOW_RATIO;
  const logicalH = portrait ? LOGICAL_H_PORTRAIT : LOGICAL_H_LANDSCAPE;
  const scale = height / logicalH;
  return {
    width,
    height,
    ratio,
    scale,
    portrait,
    halfWidth: width / scale / 2,
    halfHeight: logicalH / 2,
  };
}

// ── Broadcast bus (main.ts is the single owner that pushes) ─────────────────
const listeners = new Set<(l: Layout) => void>();
let current: Layout | null = null;

/** Subscribe; fires immediately with the current layout if one exists. Returns an unsubscribe. */
export function onLayout(cb: (l: Layout) => void): () => void {
  listeners.add(cb);
  if (current) cb(current);
  return () => listeners.delete(cb);
}

export function pushLayout(l: Layout): void {
  current = l;
  for (const cb of listeners) cb(l);
}

export function currentLayout(): Layout | null {
  return current;
}
