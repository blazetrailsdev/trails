#!/usr/bin/env node
import { resourceUsage } from "node:process";
import { register } from "tsx/esm/api";

register();

const { main } = await import("../lib/engine/verify/run.ts");
try {
  process.exitCode = await main(process.argv.slice(2), {
    env: process.env,
    peakRssKb: () => resourceUsage().maxRSS,
  });
} catch (err) {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  process.exitCode = 1;
}
