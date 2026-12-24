import type { HooksConfig } from "@blazetrails/parity/config";

export const PAPERS_RE =
  /(^|\/)(package\.json|pnpm-lock\.yaml|LICENSE[^/]*|NOTICE|papers\.lock\.json)$|^vendor\/sources\.(ts|lock\.json)$|^parity\.config\.ts$|^packages\/[^/]+\/parity\.config\.ts$|^scripts\/papers\//;

export const HOOKS: HooksConfig = {
  typecheck: ["node", "scripts/typecheck.mjs"],
  linkVendor: ["bash", "scripts/link-vendor.sh"],
  generators: [
    {
      run: ["node", "packages/parity/bin/parity.js", "api:conventions"],
      inputs:
        /^(packages\/parity\/lib\/conventions\.ts|parity\/conventions\.ts|parity\.config\.ts|packages\/[^/]+\/parity\.config\.ts)$/,
      outputs: /^docs\/ruby-ts-conventions\.md$/,
    },
    {
      run: ["pnpm", "papers", "--write"],
      inputs: PAPERS_RE,
      outputs: /^(papers\.lock\.json|LICENSES\.md)$/,
      edits: /(^|\/)(NOTICE|package\.json)$/,
      readsVendor: true,
    },
  ],
};
