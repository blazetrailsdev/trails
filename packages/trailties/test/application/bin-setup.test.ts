import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface BinSetupTest extends Generation {}
class BinSetupTest extends TestCase {}
include(BinSetupTest, Isolation);
registerSpecType(/^BinSetupTest$/, BinSetupTest);

describe("ApplicationTests", () => {
  describe("BinSetupTest", { timeout: 300_000 }, () => {
    let t: BinSetupTest;

    beforeEach(async () => {
      t = new BinSetupTest("test");
      await t.buildApp();
    });

    afterEach(() => t.teardownApp());

    it("bin setup", async () => {
      await Dir.chdir(await t.appPath(), async () => {
        await t.trails("generate", "model", "article");

        const listTables = async () =>
          (
            await t.trails(
              "runner",
              "const { rbInspect } = await import('@blazetrails/ruby-compat/object'); console.log(rbInspect((await (await ActiveRecord.Base.leaseConnection()).tables()).sort()))",
            )
          ).trim();
        File.write("log/test.log", "zomg!");

        expect(await listTables()).toBe("[]");
        expect(File.size("log/test.log")).toBe(5);
        expect(File.isExist("tmp/restart.txt")).toBeFalsy();

        await rbFBackquote("bin/setup --skip-server 2>&1");
        expect(File.size("log/test.log")).toBe(0);
        expect(await listTables()).toBe(
          '["ar_internal_metadata", "articles", "schema_migrations"]',
        );
      });
    });

    // BLOCKED: trailties-test-application-uploads-and-bin-setup
    it.skip("bin setup output", () => {});
  });
});
