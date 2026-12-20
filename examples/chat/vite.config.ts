import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import RubyPlugin from "vite-plugin-ruby";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [
    RubyPlugin(),
    {
      name: "playground-relative-base",
      config: (_, { mode }) =>
        mode === "playground"
          ? { base: "./", build: { sourcemap: false, emptyOutDir: true } }
          : null,
    },
  ],
  resolve: {
    alias: [
      {
        find: /^(initializers|controllers)$/,
        replacement: path("app/javascript/") + "$1/index.js",
      },
      {
        find: /^(initializers|lib|controllers|helpers|models)\/(.*)$/,
        replacement: path("app/javascript/") + "$1/$2.js",
      },
      { find: /^languages\/(.*)$/, replacement: path("vendor/javascript/languages/") + "$1.js" },
      { find: /^highlight\.js$/, replacement: path("vendor/javascript/highlight.js/core.js") },
      { find: /^@rails\/request\.js$/, replacement: path("vendor/javascript/@rails--request.js") },
      { find: /^lexxy$/, replacement: "@37signals/lexxy" },
    ],
  },
});
