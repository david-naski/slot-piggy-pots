/**
 * Skeleton preview page (see vite.config.mjs): lists the rigs in
 * public/assets/spine/, shows the chosen one centred and fitted to the
 * window, and plays the chosen animation with the chosen skin.
 *
 * Fit and the "Bounds" box use the bounds the rig's JSON records for its
 * setup pose (`skeleton.x / y / width / height`, y up) — an animation may
 * move outside them. The cross marks the rig's origin. The choice is kept in
 * the URL (`?s=<skeleton>&a=<animation>&k=<skin>`), so a reload — the dev
 * server reloads the page when a rig file changes — comes back to it.
 */
import { Application, Assets, Container, Graphics } from "pixi.js";
import { Spine } from "@esotericsoftware/spine-pixi-v8";

const SPINE_DIR = "/assets/spine/";
const SETUP_POSE = "(setup pose)";
/** Share of the window (under the bar) a fitted skeleton fills. */
const FIT_FRAC = 0.8;
const ZOOM_STEP = 1.1;

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const ui = {
  bar: el<HTMLDivElement>("bar"),
  skeleton: el<HTMLSelectElement>("skeleton"),
  animation: el<HTMLSelectElement>("animation"),
  skin: el<HTMLSelectElement>("skin"),
  loop: el<HTMLInputElement>("loop"),
  replay: el<HTMLButtonElement>("replay"),
  speed: el<HTMLInputElement>("speed"),
  speedValue: el<HTMLSpanElement>("speedValue"),
  background: el<HTMLSelectElement>("background"),
  origin: el<HTMLInputElement>("origin"),
  bounds: el<HTMLInputElement>("bounds"),
  fit: el<HTMLButtonElement>("fit"),
  info: el<HTMLSpanElement>("info"),
  error: el<HTMLDivElement>("error"),
};

/** The setup-pose bounds a rig's JSON records, turned y-down for Pixi. */
interface RigBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const app = new Application();
/** Pan + zoom: the rig and its guides live in here. */
const view = new Container();
const guides = new Graphics();
let rig: Spine | null = null;
let bounds: RigBounds = { x: -100, y: -100, width: 200, height: 200 };
/** Rigs whose files are already registered with the loader. */
const registered = new Set<string>();
/** Bumped per load, so a slow load that was overtaken is dropped. */
let loadToken = 0;

function fillSelect(select: HTMLSelectElement, values: string[], selected?: string | null): void {
  select.replaceChildren(...values.map((v) => new Option(v, v)));
  if (selected && values.includes(selected)) select.value = selected;
}

function showError(message: string | null): void {
  ui.error.textContent = message ?? "";
  ui.error.style.display = message ? "block" : "none";
}

function saveChoice(): void {
  const q = new URLSearchParams();
  q.set("s", ui.skeleton.value);
  if (ui.animation.value) q.set("a", ui.animation.value);
  if (ui.skin.value) q.set("k", ui.skin.value);
  history.replaceState(null, "", `?${q.toString()}`);
}

/** Centre the bounds in the window under the bar, FIT_FRAC of it. */
function fit(): void {
  const top = ui.bar.offsetHeight;
  const w = app.screen.width;
  const h = Math.max(1, app.screen.height - top);
  const scale = Math.min((w * FIT_FRAC) / Math.max(bounds.width, 1), (h * FIT_FRAC) / Math.max(bounds.height, 1));
  view.scale.set(scale);
  view.position.set(w / 2 - (bounds.x + bounds.width / 2) * scale, top + h / 2 - (bounds.y + bounds.height / 2) * scale);
  drawGuides();
}

/** The origin cross and the bounds box, at a constant on-screen weight. */
function drawGuides(): void {
  const px = 1 / view.scale.x;
  guides.clear();
  if (ui.bounds.checked) guides.rect(bounds.x, bounds.y, bounds.width, bounds.height).stroke({ width: px, color: 0x5ad1ff, alpha: 0.8 });
  if (ui.origin.checked) {
    const arm = 14 * px;
    guides.moveTo(-arm, 0).lineTo(arm, 0).moveTo(0, -arm).lineTo(0, arm).stroke({ width: 2 * px, color: 0xff5a7a, alpha: 0.95 });
  }
}

/** The calls the Spine 4.2 and 4.3 runtimes name differently (the slots run 4.2, the instant games 4.3). */
interface AnySkeleton {
  setSkinByName?(name: string): void;
  setSkin(name: string): void;
  setupPoseSlots?(): void;
  setSlotsToSetupPose?(): void;
  setupPose?(): void;
  setToSetupPose?(): void;
}
const skeletonOf = (spine: Spine): AnySkeleton => spine.skeleton as unknown as AnySkeleton;

function applySkin(): void {
  if (!rig) return;
  const skeleton = skeletonOf(rig);
  if (skeleton.setSkinByName) skeleton.setSkinByName(ui.skin.value);
  else skeleton.setSkin(ui.skin.value);
  (skeleton.setupPoseSlots ?? skeleton.setSlotsToSetupPose)?.call(skeleton);
  saveChoice();
}

/** (Re)start the chosen animation from the setup pose. */
function play(): void {
  if (!rig) return;
  rig.state.clearTracks();
  const skeleton = skeletonOf(rig);
  (skeleton.setupPose ?? skeleton.setToSetupPose)?.call(skeleton);
  const name = ui.animation.value;
  const animation = name === SETUP_POSE ? null : rig.skeleton.data.findAnimation(name);
  if (animation) rig.state.setAnimation(0, name, ui.loop.checked);
  rig.state.timeScale = Number(ui.speed.value);
  rig.update(0);
  const data = rig.skeleton.data;
  ui.info.textContent =
    `${Math.round(bounds.width)} × ${Math.round(bounds.height)} rig units · ${data.bones.length} bones · ${data.slots.length} slots` +
    (animation ? ` · ${animation.duration.toFixed(2)} s` : "");
  saveChoice();
}

async function load(name: string, wanted?: { animation?: string | null; skin?: string | null }): Promise<void> {
  const token = ++loadToken;
  showError(null);
  try {
    const skeleton = `${name}:skeleton`;
    const atlas = `${name}:atlas`;
    if (!registered.has(name)) {
      registered.add(name);
      Assets.add({ alias: skeleton, src: `${SPINE_DIR}${name}.json` });
      Assets.add({ alias: atlas, src: `${SPINE_DIR}${name}.atlas` });
    }
    // Loading several aliases resolves to a record keyed by alias.
    const loaded = (await Assets.load([skeleton, atlas])) as Record<string, { skeleton?: Partial<RigBounds> }>;
    const json = loaded[skeleton] ?? {};
    if (token !== loadToken) return;

    rig?.destroy();
    rig = Spine.from({ skeleton, atlas });
    view.addChildAt(rig, 0);

    // The JSON's bounds are y-up; Pixi runs the skeleton y-down.
    const b = json.skeleton ?? {};
    const width = b.width || 200;
    const height = b.height || 200;
    bounds = { x: b.x ?? -width / 2, y: -((b.y ?? -height / 2) + height), width, height };

    const data = rig.skeleton.data;
    const animations = data.animations.map((a) => a.name);
    fillSelect(ui.animation, [...animations, SETUP_POSE], wanted?.animation ?? animations[0]);
    const skins = data.skins.map((s) => s.name);
    // A rig whose art is all in named skins shows nothing in "default":
    // start on the first named skin when there is one.
    fillSelect(ui.skin, skins, wanted?.skin ?? skins.find((s) => s !== "default") ?? skins[0]);
    applySkin();
    play();
    fit();
  } catch (err) {
    if (token !== loadToken) return;
    rig?.destroy();
    rig = null;
    showError(`Could not load "${name}":\n${err instanceof Error ? err.message : String(err)}`);
  }
}

async function start(): Promise<void> {
  await app.init({ resizeTo: window, antialias: true, backgroundColor: ui.background.value, autoDensity: true, resolution: window.devicePixelRatio || 1 });
  el<HTMLDivElement>("stage").appendChild(app.canvas);
  view.addChild(guides);
  app.stage.addChild(view);

  const names = (await (await fetch("/__skeletons")).json()) as string[];
  if (!names.length) {
    showError("No skeletons found in public/assets/spine/ (a rig is a <name>.json with a <name>.atlas).");
    return;
  }
  const q = new URLSearchParams(location.search);
  fillSelect(ui.skeleton, names, q.get("s"));

  ui.skeleton.addEventListener("change", () => void load(ui.skeleton.value));
  ui.animation.addEventListener("change", play);
  ui.skin.addEventListener("change", () => {
    applySkin();
    play();
  });
  ui.loop.addEventListener("change", play);
  ui.replay.addEventListener("click", play);
  ui.speed.addEventListener("input", () => {
    ui.speedValue.textContent = `${Number(ui.speed.value).toFixed(2)}x`;
    if (rig) rig.state.timeScale = Number(ui.speed.value);
  });
  ui.background.addEventListener("change", () => {
    app.renderer.background.color = ui.background.value;
    document.body.style.background = ui.background.value;
  });
  ui.origin.addEventListener("change", drawGuides);
  ui.bounds.addEventListener("change", drawGuides);
  ui.fit.addEventListener("click", fit);

  // Drag to pan, wheel to zoom about the pointer.
  let drag: { x: number; y: number } | null = null;
  app.canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX - view.x, y: e.clientY - view.y };
    app.canvas.setPointerCapture(e.pointerId);
  });
  app.canvas.addEventListener("pointermove", (e) => {
    if (drag) view.position.set(e.clientX - drag.x, e.clientY - drag.y);
  });
  const endDrag = (): void => {
    drag = null;
  };
  app.canvas.addEventListener("pointerup", endDrag);
  app.canvas.addEventListener("pointercancel", endDrag);
  app.canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const k = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      view.position.set(e.clientX - (e.clientX - view.x) * k, e.clientY - (e.clientY - view.y) * k);
      view.scale.set(view.scale.x * k);
      drawGuides();
    },
    { passive: false },
  );

  await load(ui.skeleton.value, { animation: q.get("a"), skin: q.get("k") });
}

void start();
