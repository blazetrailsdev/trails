import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [trailsPlugin({ target: "cloudflare-worker" })],
});
