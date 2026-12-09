import { defineConfig } from "vite";

// The dev build without file watching, so edits in src do not reload the page mid-capture.
export default defineConfig({
  root: new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
  base: "./",
  server: { port: 5191, strictPort: true, hmr: false, watch: null },
});
