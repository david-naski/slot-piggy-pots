// MaxRects bin packing (best short side fit), shared by the atlas builder and the
// Spine page repacker. Rects are padded on every side so mipmapped sampling
// never bleeds a neighbour in.

/** Try to place every rect ({ id, w, h }) in a binW×binH bin. Map id → {x, y}, or null if they don't fit. */
export function packInto(rects, binW, binH, padding) {
  let free = [{ x: 0, y: 0, w: binW + padding, h: binH + padding }];
  const placed = new Map();
  const order = [...rects].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);
  for (const r of order) {
    const w = r.w + padding;
    const h = r.h + padding;
    let best = null;
    for (const f of free) {
      if (w > f.w || h > f.h) continue;
      const shortSide = Math.min(f.w - w, f.h - h);
      const longSide = Math.max(f.w - w, f.h - h);
      if (!best || shortSide < best.s || (shortSide === best.s && longSide < best.l)) best = { x: f.x, y: f.y, s: shortSide, l: longSide };
    }
    if (!best) return null;
    const node = { x: best.x, y: best.y, w, h };
    placed.set(r.id, { x: node.x, y: node.y });
    const next = [];
    for (const f of free) {
      if (node.x >= f.x + f.w || node.x + node.w <= f.x || node.y >= f.y + f.h || node.y + node.h <= f.y) {
        next.push(f);
        continue;
      }
      if (node.x > f.x) next.push({ x: f.x, y: f.y, w: node.x - f.x, h: f.h });
      if (node.x + node.w < f.x + f.w) next.push({ x: node.x + node.w, y: f.y, w: f.x + f.w - node.x - node.w, h: f.h });
      if (node.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: node.y - f.y });
      if (node.y + node.h < f.y + f.h) next.push({ x: f.x, y: node.y + node.h, w: f.w, h: f.y + f.h - node.y - node.h });
    }
    free = next.filter((a, i) => !next.some((b, j) => j !== i && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h && (j < i || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h)));
  }
  return placed;
}

/** The smallest bin (by area, then squareness) that holds every rect. Sizes are
 *  multiples of `step`, or powers of two with `pot`; never wider/taller than `max`. */
export function packSmallest(rects, { padding, max = 4096, step = 4, pot = false }) {
  const minW = Math.max(...rects.map((r) => r.w)) + padding;
  const minH = Math.max(...rects.map((r) => r.h)) + padding;
  const area = rects.reduce((s, r) => s + (r.w + padding) * (r.h + padding), 0);
  const sizes = [];
  if (pot) {
    for (let w = 1; w <= max; w *= 2) for (let h = 1; h <= max; h *= 2) sizes.push([w, h]);
  } else {
    for (let w = ceilTo(minW, step); w <= max; w += step) {
      const h0 = Math.max(minH, Math.ceil(area / w));
      for (let h = ceilTo(h0, step); h <= Math.min(max, ceilTo(h0 * 1.6, step)); h += step) sizes.push([w, h]);
    }
  }
  sizes.sort((a, b) => a[0] * a[1] - b[0] * b[1] || Math.abs(a[0] - a[1]) - Math.abs(b[0] - b[1]));
  for (const [w, h] of sizes) {
    if (w < minW - padding || h < minH - padding || w * h < area * 0.98) continue;
    const placed = packInto(rects, w, h, padding);
    if (placed) return { width: w, height: h, placed };
  }
  throw new Error(`maxrects: ${rects.length} rects do not fit in ${max}x${max}`);
}

const ceilTo = (v, step) => Math.ceil(v / step) * step;
