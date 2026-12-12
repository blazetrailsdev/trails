import { cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
/// <reference types="vitest/config" />
import { trailsPlugin } from "@blazetrails/vite-server-trails";
import { defineConfig, type Plugin } from "vite";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Copies `app/assets` flat beside the bundle, where `stylesheet_link_tag` and `image_tag` look. */
const copyAssets: Plugin = {
  name: "bookshelf:assets",
  applyToEnvironment: ({ name }) => name === "client",
  async writeBundle({ dir }) {
    for (const kind of ["images", "stylesheets"]) {
      await cp(path(`app/assets/${kind}`), dir!, { recursive: true });
    }
  },
};

export default defineConfig({
  plugins: [trailsPlugin({ target: "node", entry: "electron/main.ts" }), copyAssets],
  test: {
    root: path("."),
    include: process.env.TRAILS_SYSTEM_TESTS
      ? ["test/system/**/*.system.test.ts"]
      : ["test/**/*.test.ts"],
    exclude: process.env.TRAILS_SYSTEM_TESTS ? [] : ["test/system/**"],
    globalSetup: ["test/global-setup.ts"],
    fileParallelism: false,
    hookTimeout: process.env.TRAILS_SYSTEM_TESTS ? 60_000 : undefined,
    server: { deps: { external: [/\/packages\//] } },
  },
  publicDir: false,
  resolve: {
    alias: [
      { find: /^actions$/, replacement: path("app/javascript/actions/index.js") },
      { find: /^controllers$/, replacement: path("app/javascript/controllers/index.js") },
      {
        find: /^(actions|controllers|helpers)\/(.*)$/,
        replacement: path("app/javascript/") + "$1/$2.js",
      },
      { find: /^house$/, replacement: path("vendor/javascript/house.min.js") },
      { find: /^@rails\/request\.js$/, replacement: path("vendor/javascript/@rails--request.js") },
    ],
  },
  build: {
    outDir: "public/assets",
    assetsDir: ".",
    emptyOutDir: true,
    rollupOptions: {
      input: { application: path("app/javascript/application.js") },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "[name].js",
        assetFileNames: "[name][extname]",
      },
    },
  },
});
