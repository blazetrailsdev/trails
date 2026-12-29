import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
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

    it.skipIf(ENV.ARCONN !== "postgresql")("bin setup output", async () => {
      await Dir.chdir(await t.appPath(), async () => {
        try {
          await t.trails("db:system:change", "--to=postgresql");
          await t.trails("db:drop", { allowFailure: true });

          await t.appFile("db/schema.ts", "");

          let output = await rbFBackquote("bin/setup --skip-server 2>&1");

          output = output.replaceAll(/^Progress: resolved .*\n/gm, "");
          output = output.replace(
            /^Packages are .* from the content-addressable store .*$/m,
            "Packages are hard linked from the content-addressable store to the virtual store.",
          );
          output = output.replaceAll(/^ {2}(Content-addressable|Virtual) store is at: .*\n/gm, "");
          output = output.replace(/^Packages: \+\d+\n\++\n/m, "");
          output = output.replaceAll(/^(\+ \S+) \S+$/gm, "$1");
          output = output.replace(/^Done in .*\n/m, "");
          output = output.replaceAll(/^.*warning:\s.*\n/gm, "");

          expect(output).toBe(`== Installing dependencies ==
Packages are hard linked from the content-addressable store to the virtual store.

dependencies:
+ @blazetrails/pg
+ pg

devDependencies:
+ @eslint/js
+ @parcel/watcher
+ @types/node
+ eslint
+ eslint-config-prettier
+ globals
+ playwright
+ prettier
+ typescript
+ typescript-eslint
+ vite
+ vitest


== Preparing database ==
Created database 'app_development'
Created database 'app_test'

== Removing old logs and tempfiles ==
`);
        } finally {
          await t.trails("db:drop", { allowFailure: true });
        }
      });
    });
  });
});
