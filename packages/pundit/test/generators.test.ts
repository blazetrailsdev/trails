import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { constSet } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InstallGenerator } from "../lib/generators/pundit/install/install-generator.js";
import { PolicyGenerator } from "../lib/generators/pundit/policy/policy-generator.js";
import type { PolicyClass, ScopeClass } from "../lib/pundit.js";
import { permissions } from "../lib/rspec.js";
import { double } from "./spec-helper.js";

describe("generators", () => {
  let tmpdir: string;
  let WidgetPolicy: PolicyClass & { Scope: ScopeClass };

  beforeAll(async () => {
    tmpdir = Dir.mktmpdir("pundit", import.meta.dirname);
    File.write(File.join(tmpdir, "tsconfig.json"), "{}");

    const config = { destinationRoot: tmpdir };
    await new InstallGenerator([], { quiet: true }, config).invokeAll();
    await new PolicyGenerator(["Widget"], { quiet: true }, config).invokeAll();

    ({ WidgetPolicy } = await import(File.join(tmpdir, "app/policies/widget-policy.ts")));
    constSet(TopLevel, "WidgetPolicy", WidgetPolicy);
  });

  afterAll(() => {
    FileUtils.rmRf(tmpdir);
    delete (TopLevel as Record<string, unknown>).WidgetPolicy;
  });

  describe("WidgetPolicy", () => {
    permissions("isIndex", "isShow", "isCreate", "isNew", "isUpdate", "isEdit", "isDestroy", () => {
      it("has safe defaults", async () => {
        await expect(WidgetPolicy).not.toPermit(double("User"), double("Widget"));
      });
    });

    describe("WidgetPolicy::Scope", () => {
      describe("#resolve", () => {
        it("raises a descriptive error", () => {
          const scope = new WidgetPolicy.Scope(
            double("User") as never,
            double("User.all") as never,
          );
          expect(() => scope.resolve()).toThrow(
            new NoMethodError("You must define resolve() in WidgetPolicy::Scope"),
          );
        });
      });
    });
  });
});
