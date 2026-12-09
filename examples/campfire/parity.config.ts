import type { PackageParityConfig } from "../../packages/parity/lib/config.js";

export default {
  units: [
    { name: "campfire", tsRoot: "examples/campfire/app", testRoot: "examples/campfire/test/" },
  ],
} satisfies PackageParityConfig;
