import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [trailsPlugin({ target: "serverless-lambda", entry: "serverless/netlify.ts" })],
});
