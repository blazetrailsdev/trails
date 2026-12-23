import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import type { NamedBase } from "@blazetrails/trailties/generators";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InstallGenerator } from "../lib/generators/pundit/install/install-generator.js";
import { PolicyGenerator } from "../lib/generators/pundit/policy/policy-generator.js";
import { PolicyGenerator as RspecPolicyGenerator } from "../lib/generators/rspec/policy-generator.js";
import { PolicyGenerator as TestUnitPolicyGenerator } from "../lib/generators/test-unit/policy-generator.js";

describe("the policy generators", () => {
  let root: string;
  const read = (path: string): string => File.read(File.join(root, path));

  beforeEach(() => {
    root = Dir.mktmpdir("pundit");
    File.write(File.join(root, "tsconfig.json"), "{}");
  });

  afterEach(() => FileUtils.rmRf(root));

  it("writes kebab-case files under the policy's namespace", async () => {
    const run = (Generator: typeof NamedBase): Promise<unknown> =>
      new Generator(["admin/BlogPost"], { quiet: true }, { destinationRoot: root }).invokeAll();
    await run(PolicyGenerator);
    await run(TestUnitPolicyGenerator);
    await run(RspecPolicyGenerator);

    const policy = read("app/policies/admin/blog-post-policy.ts");
    expect(policy).toContain('from "../application-policy.ts"');
    expect(policy).toContain("class BlogPostPolicy extends ApplicationPolicy");
    const test = read("test/policies/admin/blog-post-policy.test.ts");
    expect(test).toContain('import "../../test-helper.ts"');
    expect(test).toContain('describe("Admin::BlogPostPolicyTest"');
    const spec = read("spec/policies/admin/blog-post-policy.spec.ts");
    expect(spec).toContain('import "../../../test/test-helper.ts"');
    expect(spec).toContain('describe("Admin::BlogPostPolicy"');
  });

  it("imports the spec helper an app already has", async () => {
    FileUtils.mkdirP(File.join(root, "spec"));
    File.write(File.join(root, "spec/spec-helper.ts"), "");
    await new RspecPolicyGenerator(
      ["post"],
      { quiet: true },
      { destinationRoot: root },
    ).invokeAll();
    expect(read("spec/policies/post-policy.spec.ts")).toContain('import "../spec-helper.ts"');
  });

  it("writes an application policy with no types into a JavaScript app", async () => {
    FileUtils.rm(File.join(root, "tsconfig.json"));
    await new InstallGenerator([], { quiet: true }, { destinationRoot: root }).invokeAll();
    const policy = read("app/policies/application-policy.js");
    expect(policy).toContain("constructor(user, record)");
    expect(policy).not.toMatch(/readonly|Promise<|: unknown/);
  });
});
