import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Application } from "../../lib/application.js";
import "../../lib/generators.js";
import { Trails } from "../../lib/trails.js";
import "../../lib/trailties/active-record.js";
import "../../lib/test-unit/trailtie.js";
import "@blazetrails/bcrypt";
import { Base } from "@blazetrails/activerecord";

class ModelGeneratorApp extends Application {}
let ModelGenerator: typeof import("../../lib/generators/trails/model/model-generator.js").ModelGenerator;

beforeAll(async () => {
  await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
  await ModelGeneratorApp.instance().loadGenerators();
  ({ ModelGenerator } = await import("../../lib/generators/trails/model/model-generator.js"));
});

beforeEach(async () => {
  Trails.application = ModelGeneratorApp.instance();
  await Trails.application.loadGenerators();
});

afterEach(() => {
  Trails.application = null;
});

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "trails-test-"));
  fs.writeFileSync(path.join(tmpDir, "tsconfig.json"), "{}");
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function listFiles(root: string): string[] {
  return (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) =>
    fs.statSync(path.join(root, f)).isFile(),
  );
}

function makeGen() {
  return {
    run: async (name: string, args: string[]) => {
      await ModelGenerator.start([name, ...args], { destinationRoot: tmpDir });
      return listFiles(tmpDir);
    },
  };
}

describe("ModelGeneratorTest", () => {
  it("password digest attribute adds has secure password as the last line", async () => {
    await makeGen().run("User", ["account:references", "token:token", "password:digest"]);
    const content = fs.readFileSync(path.join(tmpDir, "app/models/user.ts"), "utf-8");
    expect(content).toContain(
      '    this.belongsTo("account");\n    this.hasSecureToken();\n    this.hasSecurePassword();\n  }',
    );
  });

  it("password digest attribute creates password_digest string column", async () => {
    const files = await makeGen().run("User", ["name", "password:digest"]);
    const migFile = files.find((f) => f.startsWith("db/migrate/"));
    const content = fs.readFileSync(path.join(tmpDir, migFile!), "utf-8");
    expect(content).toContain('t.string("password_digest");');
    expect(content).not.toContain("t.digest");
  });

  it("digest attribute not named password does not add has secure password", async () => {
    await makeGen().run("User", ["recovery:digest"]);
    const content = fs.readFileSync(path.join(tmpDir, "app/models/user.ts"), "utf-8");
    expect(content).not.toContain("hasSecurePassword");
  });

  it("unknown attribute type raises GeneratedAttribute's error", async () => {
    expect(await capture("stderr", () => makeGen().run("User", ["name:unknown"]))).toContain(
      "Could not generate field 'name' with unknown type 'unknown'.",
    );
  });

  it("unknown attribute index raises GeneratedAttribute's error", async () => {
    expect(await capture("stderr", () => makeGen().run("User", ["name:string:unknown"]))).toContain(
      "Could not generate field 'name' with unknown index 'unknown'.",
    );
  });

  it("writes a namespaced model's unit test and fixture under its class path, importing test/test-helper", async () => {
    await makeGen().run("admin/account", ["name:string"]);
    const unitTest = fs.readFileSync(
      path.join(tmpDir, "test/models/admin/account.test.ts"),
      "utf-8",
    );
    expect(unitTest).toContain('import "../../test-helper.js";');
    expect(unitTest).toContain('describe("Admin::AccountTest"');
    expect(fs.existsSync(path.join(tmpDir, "test/fixtures/admin/accounts.yml"))).toBe(true);
  });
});

describe("ModelGenerator (JavaScript project)", () => {
  let jsTmpDir: string;

  beforeEach(() => {
    jsTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "trails-js-test-"));
  });

  afterEach(() => {
    fs.rmSync(jsTmpDir, { recursive: true, force: true });
  });

  function makeJsGen() {
    return {
      run: async (name: string, args: string[]) => {
        await ModelGenerator.start([name, ...args], {
          destinationRoot: jsTmpDir,
        });
        return (fs.readdirSync(jsTmpDir, { recursive: true }) as string[]).filter((f) =>
          fs.statSync(path.join(jsTmpDir, f)).isFile(),
        );
      },
    };
  }

  it("generates .js model and test files", async () => {
    const gen = makeJsGen();
    const files = await gen.run("User", ["name:string"]);
    expect(files).toContain("app/models/user.js");
    expect(files).toContain("test/models/user.test.js");
  });

  it("generates .js migration file", async () => {
    const gen = makeJsGen();
    const files = await gen.run("User", ["name:string"]);
    const migFile = files.find((f) => f.startsWith("db/migrate/"));
    expect(migFile).toMatch(/\.js$/);
  });

  it("uses ESM imports and exports in model", async () => {
    const gen = makeJsGen();
    await gen.run("User", ["name:string"]);
    const content = fs.readFileSync(path.join(jsTmpDir, "app/models/user.js"), "utf-8");
    expect(content).toContain('import { ApplicationRecord } from "./application-record.js"');
    expect(content).toContain("export class User");
  });
});
