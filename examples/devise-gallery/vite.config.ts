import { defineConfig } from "vite";
import RubyPlugin from "vite-plugin-ruby";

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
});
