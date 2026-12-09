import * as fs from "node:fs";

import { describe, expect, it } from "vitest";

import { Pagy } from "../../lib/index.js";

describe("Version match", () => {
  const version = Pagy.VERSION;
  const read = (file: string): string => fs.readFileSync(String(Pagy.ROOT.join(file)), "utf8");

  it("has version", () => {
    expect(version).not.toBeNull();
  });

  describe("Documentation and Config", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "The pagy repository is not ported (`bin/pagy`, `apps/`, `docs/`)".
    it.skip("matches in retype.yml", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "The pagy repository is not ported (`bin/pagy`, `apps/`, `docs/`)".
    it.skip("matches in .github/ISSUE_TEMPLATE/Code.yml", () => {});

    it("matches in config/pagy.rb", () => {
      const content = read("config/pagy.ts");
      expect(content).toMatch(`// Pagy initializer file (${version})`);
    });

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "The pagy repository is not ported (`bin/pagy`, `apps/`, `docs/`)".
    it.skip("has a section in CHANGELOG.md", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "The pagy repository is not ported (`bin/pagy`, `apps/`, `docs/`)".
    it.skip("matches in pagy-next.md (minor version)", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "The pagy repository is not ported (`bin/pagy`, `apps/`, `docs/`)".
    it.skip("matches in quick-start.md (minor version)", () => {});
  });

  describe("App Racks", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "The pagy repository is not ported (`bin/pagy`, `apps/`, `docs/`)".
    it.skip("matches in apps/*.ru", () => {});
  });

  describe("Javascript Assets", () => {
    it("matches in pagy.min.js", () => {
      expect(read("javascripts/pagy.min.js")).toMatch(`version:"${version}",`);
    });

    it("matches in pagy.js", () => {
      expect(read("javascripts/pagy.js")).toMatch(`version: "${version}",`);
    });

    it("matches in pagy.mjs", () => {
      expect(read("javascripts/pagy.mjs")).toMatch(`version: "${version}",`);
    });
  });
});
