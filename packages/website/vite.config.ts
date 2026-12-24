import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { packageEntries, resolveEntries } from "./aliases.js";

const siteBase = (process.env.SITE_BASE ?? "") as "" | `/${string}`;

function pkgAlias(name: string, replacement: string) {
  return {
    find: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
    replacement,
  };
}

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      adapter: adapter({
        fallback: "404.html",
      }),
      paths: {
        base: siteBase,
      },
      prerender: {
        handleHttpError: ({ path, message }) => {
          const docs = `${siteBase}/docs/`;
          if (path === `${siteBase}/playground/`) return;
          if (
            ["", "guides/", "guides/idioms", "guides/getting-started", "api/README"].some(
              (p) => path === docs + p,
            ) ||
            /^api\/@blazetrails\/[a-z0-9-]+\/README$/.test(path.slice(docs.length))
          )
            return;
          throw new Error(message);
        },
      },
    }),
  ],
  resolve: {
    alias: resolveEntries(packageEntries).map(([name, entry]) => pkgAlias(name, entry)),
  },
  build: {
    target: "es2022",
    rollupOptions: {
      external: (id: string) =>
        id.startsWith("node:") ||
        id.startsWith("@blazetrails/activesupport/") ||
        [
          "fs",
          "path",
          "crypto",
          "url",
          "zlib",
          "child_process",
          "util",
          "events",
          "stream",
          "net",
          "tls",
          "dns",
        ].includes(id),
    },
  },
});
