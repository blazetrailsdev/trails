import { defineParityConfig } from "@blazetrails/parity/config";

export default defineParityConfig({
  sources: [],
  eslintManifestDir: "eslint",
  packages: [
    {
      name: "fixture-gem",
      tsRoot: "packages/fixture-gem/lib",
      testRoot: "packages/fixture-gem/test/",
    },
  ],
});
