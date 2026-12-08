import { describe, expect, it } from "vitest";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { AppBase } from "../../lib/generators/app-base.js";

describe("GeneratorTest", () => {
  function makeBuilderClass() {
    const klass = class extends AppBase {
      static {
        this.addSharedOptionsFor("application");
      }
    };

    const mod = {
      packageEntries(this: AppBase) {
        return rbCallSuper(this, mod.packageEntries);
      },
      async invokeAll(this: AppBase) {
        await rbCallSuper(this, mod.invokeAll);
        return this;
      },
    };
    include(klass, mod);
    return klass;
  }

  it("construction", async () => {
    const klass = makeBuilderClass();
    expect(await klass.start(["new", "blah"])).toBeTruthy();
  });

  it("recommended rails versions", async () => {
    const klass = makeBuilderClass();
    const generator = (await klass.start(["new", "blah"])) as {
      trailsVersionSpecifier(gemVersion: InstanceType<typeof Gem.Version>): string | string[];
    };

    const specifierFor = (v: string) => generator.trailsVersionSpecifier(new Gem.Version(v));

    expect(specifierFor("4.1.13")).toEqual("~4.1.13");
    expect(specifierFor("4.1.6.rc1")).toEqual("~4.1.6-rc1");
    expect(specifierFor("4.1.7.1")).toEqual(["~4.1.7", ">=4.1.7.1"]);
    expect(specifierFor("4.1.7.1.2")).toEqual(["~4.1.7", ">=4.1.7.1.2"]);
    expect(specifierFor("4.1.7.1.rc2")).toEqual(["~4.1.7", ">=4.1.7.1.rc2"]);
    expect(specifierFor("4.2.0.beta1")).toEqual("~4.2.0-beta1");
    expect(specifierFor("5.0.0.beta1")).toEqual("~5.0.0-beta1");
  });

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Ruby version managers are not ported (`version_manager_ruby_version`)"
  it.skip("version manager ruby version with rbenv env var", () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Ruby version managers are not ported (`version_manager_ruby_version`)"
  it.skip("version manager ruby version with rvm env var", () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Ruby version managers are not ported (`version_manager_ruby_version`)"
  it.skip("version manager ruby version with mri ruby", () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Ruby version managers are not ported (`version_manager_ruby_version`)"
  it.skip("version manager ruby version with mri ruby prerelease", () => {});

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "Ruby version managers are not ported (`version_manager_ruby_version`)"
  it.skip("version manager ruby version with non mri ruby", () => {});
});
