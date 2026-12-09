/**
 * Skeleton preview — a small standalone page (`npm run spine`) for looking at
 * the Spine rigs in public/assets/spine/ outside the game: pick a skeleton,
 * an animation and a skin. Served by its own Vite dev server on its own port,
 * so it can run next to `npm run dev`.
 *
 * The page's root is this folder; the project's `public/` is served as-is, so
 * the rigs load from the same `/assets/spine/<name>.{json,atlas,webp}` URLs the
 * game uses. `/__skeletons` lists them: every `<name>.json` with a matching
 * `<name>.atlas`, read from disk on each request (a new export shows up on a
 * page reload; the folder is also watched, and a change reloads the page).
 */
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, "../..");
const publicDir = path.join(projectRoot, "public");
const spineDir = path.join(publicDir, "assets", "spine");
const PORT = 5190;

function listSkeletons() {
  if (!fs.existsSync(spineDir)) return [];
  const files = new Set(fs.readdirSync(spineDir));
  return [...files]
    .filter((f) => f.endsWith(".json") && files.has(f.replace(/\.json$/, ".atlas")))
    .map((f) => f.replace(/\.json$/, ""))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export default defineConfig({
  root: here,
  publicDir,
  cacheDir: path.join(projectRoot, "node_modules", ".vite-spine-preview"),
  // SPINE_PREVIEW_NO_OPEN=1 keeps the browser shut (headless checks).
  server: { port: PORT, strictPort: true, open: !process.env.SPINE_PREVIEW_NO_OPEN, fs: { allow: [projectRoot] } },
  plugins: [
    {
      name: "spine-preview-list",
      configureServer(server) {
        server.middlewares.use("/__skeletons", (_req, res) => {
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(listSkeletons()));
        });
        // A re-exported or new rig reloads the page.
        server.watcher.add(spineDir);
        server.watcher.on("all", (_event, file) => {
          if (path.resolve(file).startsWith(spineDir)) server.ws.send({ type: "full-reload" });
        });
      },
    },
  ],
});
