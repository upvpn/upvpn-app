import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), svgr()],

  // src/assets is a link to upvpn-assets, outside of this package: what is imported from
  // there, such as react by an svg made a component, is resolved from this package
  resolve: {
    dedupe: ["react", "react-dom"],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  // prevent vite from obscuring rust errors
  clearScreen: false,
  // tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: true,
  },
  // Not all of TAURI_: the key that signs updates and its password are in
  // TAURI_SIGNING_PRIVATE_KEY*, in the environment of a release build, and
  // nothing of them is to be had from import.meta.env.
  envPrefix: ["VITE_", "TAURI_ENV_", "UPVPN_"],
  build: {
    // Tauri supports es2021
    target: ["es2021", "chrome100", "safari13"],
    // don't minify for debug builds
    minify: !process.env.TAURI_DEBUG,
    // produce sourcemaps for debug builds
    sourcemap: !!process.env.TAURI_DEBUG,
  },
});
