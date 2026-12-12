import { trailsPlugin } from "@blazetrails/vite-server-trails";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [trailsPlugin({ target: "cloudflare-worker" })],
});
