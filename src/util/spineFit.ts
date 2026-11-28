/**
 * spineFit — measure what a Spine rig actually draws.
 *
 * The art drop's rigs are not authored around their origin (several skins of
 * one rig sit thousands of units apart) and carry invisible helper
 * attachments, so the skeleton's own bounds are useless for placement. This
 * measures the attachments that are VISIBLE in the current pose, in the Spine
 * container's local (unscaled) space, so a view can centre and scale the rig
 * onto a target box. spine-pixi runs skeletons with `Skeleton.yDown`, so world
 * vertices are already y-down — the same space the container draws in.
 */
import { MeshAttachment, Physics, RegionAttachment, type Spine } from "@esotericsoftware/spine-pixi-v8";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_ALPHA = 0.08;

/**
 * Bounds of the visible attachments in the current pose, or null when nothing
 * is drawn. With `only`, just the slots whose name matches are measured (a rig
 * whose glows and helper parts sit far from the art it should be placed by).
 */
export function measureSpine(spine: Spine, only?: RegExp): Box | null {
  const skeleton = spine.skeleton;
  skeleton.updateWorldTransform(Physics.pose);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const verts: number[] = [];
  for (const slot of skeleton.drawOrder) {
    if (!slot.bone.active || slot.color.a < MIN_ALPHA) continue;
    if (only && !only.test(slot.data.name)) continue;
    const attachment = slot.getAttachment();
    let count = 0;
    if (attachment instanceof RegionAttachment) {
      if (attachment.color.a < MIN_ALPHA) continue;
      attachment.computeWorldVertices(slot, verts, 0, 2);
      count = 8;
    } else if (attachment instanceof MeshAttachment) {
      if (attachment.color.a < MIN_ALPHA) continue;
      count = attachment.worldVerticesLength;
      attachment.computeWorldVertices(slot, 0, count, verts, 0, 2);
    }
    for (let i = 0; i < count; i += 2) {
      minX = Math.min(minX, verts[i]);
      maxX = Math.max(maxX, verts[i]);
      minY = Math.min(minY, verts[i + 1]);
      maxY = Math.max(maxY, verts[i + 1]);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Scale + position that draw `measured` over `target` (same aspect assumed;
 * the area ratio decides the scale so a slightly different glow does not skew it).
 */
export function fitTo(measured: Box, target: Box): { scale: number; x: number; y: number } {
  const scale = Math.sqrt((target.width * target.height) / Math.max(1, measured.width * measured.height));
  return {
    scale,
    x: target.x + target.width / 2 - (measured.x + measured.width / 2) * scale,
    y: target.y + target.height / 2 - (measured.y + measured.height / 2) * scale,
  };
}
