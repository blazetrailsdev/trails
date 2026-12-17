import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface BinCiTest extends Generation {}
class BinCiTest extends TestCase {}
include(BinCiTest, Isolation);
registerSpecType(/^BinCiTest$/, BinCiTest);

describe("BinCiTest", { timeout: 120_000 }, () => {
  let t: BinCiTest;

  beforeEach(async () => {
    t = new BinCiTest("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("bin/ci exists and is executable with default content", async () => {
    await Dir.chdir(await t.appPath(), async () => {
      expect(File.isExist("bin/ci")).toBeTruthy();
      expect(File.isExecutable("bin/ci")).toBeTruthy();

      const content = File.read("config/ci.ts");

      expect(content).toMatch(/bin\/eslint/);
      expect(content).toMatch(/pnpm audit/);
      expect(content).toMatch(/"bin\/trails test"\);$/m);
      expect(content).toMatch(/"bin\/trails test:system"\);$/m);
      expect(content).toMatch(/bin\/trails db:seed:replant/);

      expect(content).not.toMatch(/yarn audit/);

      expect(content).toMatch(/\/\/ .*gh signoff/);
    });
  });
});
