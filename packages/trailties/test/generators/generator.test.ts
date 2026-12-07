import { describe, expect, it } from "vitest";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { AppBase } from "../../lib/generators/app-base.js";

describe("GeneratorTest", () => {
  it("recommended rails versions", () => {
    const generator = Object.create(AppBase.prototype) as AppBase;

    const specifierFor = (v: string) =>
      (
        generator as unknown as {
          trailsVersionSpecifier(gemVersion: InstanceType<typeof Gem.Version>): string | string[];
        }
      ).trailsVersionSpecifier(new Gem.Version(v));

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
