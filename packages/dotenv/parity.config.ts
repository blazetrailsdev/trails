import type { PackageParityConfig } from "../parity/lib/config.js";

const notPorted = "PERMANENT: not ported by operator ruling of 2026-12-09 (RFC 0287 Non-goals); a Rails app never runs the CLI, template writer or rake task.";

export default {
  sources: [{ name: "dotenv", version: "v3.2.0" }],
  unportedFiles: [
    { pattern: "/cli.rb", testFile: "dotenv/cli_spec.rb", package: "dotenv", reason: notPorted },
    { pattern: "/template.rb", package: "dotenv", reason: notPorted },
    { pattern: "/tasks.rb", package: "dotenv", reason: notPorted },
  ],
  units: [{ name: "dotenv", tsRoot: "packages/dotenv/lib", testRoot: "packages/dotenv/test/" }],
} satisfies PackageParityConfig;
