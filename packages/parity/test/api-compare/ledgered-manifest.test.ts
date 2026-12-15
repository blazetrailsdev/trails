import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { ledgeredManifest } from "../../lib/api-compare/build-rails-privates-manifest.js";
import { serializeShard } from "../../lib/api-compare/body-pins.js";

describe("ledgeredManifest", () => {
  it("holds a ledgered removed row at the cross-file tsFiles its Ruby file's pins record", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "ledgered-manifest-"));
    const rubyFile = "active_record/core.rb";
    await fs.mkdir(path.join(root, "vendor/rails/bump-ledger/pairs"), { recursive: true });
    await fs.writeFile(
      path.join(root, "vendor/rails/bump-ledger/pairs/activerecord.json"),
      JSON.stringify([
        {
          package: "activerecord",
          rubyFile,
          rubyName: "gone",
          kind: "removed",
          from: "a",
          to: "b",
        },
      ]),
    );
    await fs.mkdir(path.join(root, "packages/activerecord/parity"), { recursive: true });
    await fs.writeFile(
      path.join(root, "packages/activerecord/parity/body-pins.json"),
      serializeShard([
        { package: "activerecord", rubyFile, rubyName: "kept", digest: "d", tsFiles: ["base.ts"] },
      ]),
    );
    const out = ledgeredManifest(
      { root, packageDirs: { activerecord: "packages/activerecord/lib" } },
      { packages: {} },
    );
    expect(out["packages/activerecord/lib/base.ts"]).toContain("gone");
    await fs.rm(root, { recursive: true });
  });
});
