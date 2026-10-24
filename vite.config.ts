import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { port: 5174, host: true },
  build: { target: "es2022", assetsInlineLimit: 0 },
});
