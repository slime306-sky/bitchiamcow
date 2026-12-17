import path from "node:path";
import { defineConfig } from "vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "/share/bitchiamcow/static/dist/",
  plugins: [
    tailwindcss(),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
  build: {
    outDir: "../pocket_share/static/dist",
    emptyOutDir: true,
  },
  server: {
    proxy: {
      "/share/bitchiamcow": { target: "http://127.0.0.1:5000", changeOrigin: true },
    },
  },
});
