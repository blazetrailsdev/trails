import { fileURLToPath } from "node:url";
import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
import { defineConfig } from "vite";
import RubyPlugin from "vite-plugin-ruby";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [
    RubyPlugin(),
    mode === "test" ? [] : trailsPlugin({ target: "node", entry: "electron/main.ts" }),
  ],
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
}));
