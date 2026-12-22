import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Generation, Rack, Reload } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

interface ReloadReseatsConstantTest extends Generation, Reload {}
class ReloadReseatsConstantTest extends TestCase {}
include(ReloadReseatsConstantTest, Isolation);
registerSpecType(/^ReloadReseatsConstantTest$/, ReloadReseatsConstantTest);

describe("ReloadReseatsConstantTest", { timeout: 120_000 }, () => {
  let t: ReloadReseatsConstantTest;

  beforeEach(async () => {
    t = new ReloadReseatsConstantTest("test");
    await t.buildApp();
  });

  afterEach(async () => {
    Reflect.deleteProperty(TopLevel, "Post");
    await t.teardownApp();
  });

  it("Dependencies.clear seats a new app constant after a reload", async () => {
    await t.trails("generate", "model", "post", "title:string");
    await t.trails("db:migrate");

    await (t as unknown as Rack).app("development");

    const before = constGet(TopLevel, "Post");
    expect(before).toBeDefined();

    await t.reload();

    expect(constGet(TopLevel, "Post")).toBeDefined();
    expect(constGet(TopLevel, "Post")).not.toBe(before);
  });

  it("an app model names an Active Storage service at boot and after a reload", async () => {
    await t.trails("generate", "model", "post", "title:string");
    await t.appFile(
      "app/models/post.ts",
      `
        import { ApplicationRecord } from "./application-record.ts";
        export class Post extends ApplicationRecord {
          static {
            this.hasOneAttached("file", { service: "local" });
            this.hasOneAttached("cover");
          }
        }
`,
    );
    await t.trails("db:migrate");

    await (t as unknown as Rack).app("development");

    const before = constGet(TopLevel, "Post");
    expect(constGet(TopLevel, "ActiveStorage::Blob")).toBeDefined();

    await t.reload();

    expect(constGet(TopLevel, "Post")).not.toBe(before);
    expect(constGet(TopLevel, "ActiveStorage::Blob")).toBeDefined();
  });

  it("a service named after a reload is checked at the model's own line", async () => {
    const model = (service: string) => `
        import { ApplicationRecord } from "./application-record.ts";
        export class Post extends ApplicationRecord {
          static {
            this.hasOneAttached("file", { service: "${service}" });
          }
        }
`;
    await t.trails("generate", "model", "post", "title:string");
    await t.appFile("app/models/post.ts", model("local"));
    await t.trails("db:migrate");

    await (t as unknown as Rack).app("development");

    await t.appFile("app/models/post.ts", model("nope"));
    await expect(t.reload()).rejects.toThrow('Cannot configure service "nope" for Post#file');
    expect(constGet(TopLevel, "ActiveStorage::Blob")).toBeDefined();

    await t.appFile("app/models/post.ts", model("local"));
    await t.reload();
    expect(constGet(TopLevel, "Post")).toBeDefined();
  });
});
