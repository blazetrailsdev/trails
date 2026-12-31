import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import {
  registerChildProcessAdapter,
  childProcessAdapterConfig,
} from "@blazetrails/ruby-compat/child-process-adapter";
import { TopLevel } from "@blazetrails/activesupport";
import { parseTs, assertNoRubySource } from "../../../../lib/template-builder/testing.js";
import { Application } from "../../../../lib/application.js";
import "../../../../lib/generators.js";
import { Trails } from "../../../../lib/trails.js";
import "../../../../lib/trailties/active-record.js";
import "../../../../lib/trailties/action-mailer.js";
import "../../../../lib/test-unit/trailtie.js";

class AuthenticationGeneratorApp extends Application {}

let AuthenticationGenerator: typeof import("../../../../lib/generators/trails/authentication/authentication-generator.js").AuthenticationGenerator;

beforeAll(async () => {
  await AuthenticationGeneratorApp.instance().loadGenerators();
  ({ AuthenticationGenerator } =
    await import("../../../../lib/generators/trails/authentication/authentication-generator.js"));
});

beforeEach(() => {
  Trails.application = AuthenticationGeneratorApp.instance();
});

afterEach(() => {
  Trails.application = null;
});

// prettier-ignore
const TS_EMIT = ["app/models/session.ts","app/models/user.ts","app/models/current.ts","app/controllers/sessions-controller.ts","app/controllers/concerns/authentication.ts","app/controllers/passwords-controller.ts","app/channels/application-cable/connection.ts","app/mailers/passwords-mailer.ts","test/mailers/previews/passwords-mailer-preview.ts"];
// prettier-ignore
const VIEWS = ["app/views/passwords-mailer/reset.html.tse","app/views/passwords-mailer/reset.text.tse"];
// prettier-ignore
const TEMPLATE_ENGINE_VIEWS = ["app/views/passwords/new.html.tse","app/views/passwords/edit.html.tse","app/views/sessions/new.html.tse"];
const APP_CTRL_PATH = "app/controllers/application-controller.ts";
const APP_CTRL_EMPTY = `import { ActionController } from "@blazetrails/actionpack";\n\nexport class ApplicationController extends ActionController.Base {}\n`;

let tmpDir: string;
const read = (rel: string) => fs.readFileSync(path.join(tmpDir, rel), "utf-8");
const exists = (rel: string) => fs.existsSync(path.join(tmpDir, rel));
const listFiles = (root: string): string[] =>
  (fs.readdirSync(root, { recursive: true }) as string[])
    .filter((f) => fs.statSync(path.join(root, f)).isFile())
    .sort();
let bundleCommands: unknown[][];
const makeGen = (options: { api?: boolean; skip?: boolean } = {}) => ({
  run: async () => {
    const generator = new AuthenticationGenerator([], options, { destinationRoot: tmpDir });
    bundleCommands = [];
    generator.installCommand = async (...args) => {
      bundleCommands.push(args);
    };
    await generator.invokeAll();
    return listFiles(tmpDir);
  },
});
const withActionCableEngine = async (block: () => Promise<unknown>) => {
  const oldValue = TopLevel.ActionCable;
  TopLevel.ActionCable = { Engine: class Engine {} };
  try {
    await block();
  } finally {
    TopLevel.ActionCable = oldValue;
  }
};

const write = (rel: string, content: string) => {
  const full = path.join(tmpDir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
};
const writeAC = (find: string, replace: string) =>
  write(APP_CTRL_PATH, APP_CTRL_EMPTY.replace(find, replace));
let spawned: string[][];
beforeEach(() => {
  spawned = [];
  registerChildProcessAdapter("trailties-auth-test", {
    spawnSync: (cmd, args) => {
      spawned.push([cmd, ...args]);
      return { status: 0, signal: null, stdout: "", stderr: "" };
    },
    system: async (command, _env, args) => {
      spawned.push(args == null ? command.split(" ") : [command, ...args]);
      return { pid: 1, status: 0, signal: null };
    },
    capture2e: async (command, _env, args) => {
      spawned.push(args == null ? command.split(" ") : [command, ...args]);
      return ["", { pid: 1, status: 0, signal: null }];
    },
  });
  childProcessAdapterConfig.adapter = "trailties-auth-test";
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "trails-auth-"));
  write("tsconfig.json", "{}");
  write("package.json", '{ "dependencies": { "@blazetrails/activerecord": "*" } }');
  write("pnpm-lock.yaml", "");
  write(APP_CTRL_PATH, APP_CTRL_EMPTY);
  write("config/routes.ts", "Trails.application!.routes().draw(function () {\n});\n");
  write("test/test-helper.ts", 'await import("@blazetrails/trailties/test-help");\n');
});
afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("AuthenticationGenerator", () => {
  it("emits the full file set; each .ts file parses + carries no Ruby source", async () => {
    await withActionCableEngine(() => makeGen().run());
    for (const rel of [...VIEWS, ...TEMPLATE_ENGINE_VIEWS]) expect(exists(rel), rel).toBe(true);
    const combined: string[] = [];
    for (const rel of TS_EMIT) {
      const src = read(rel);
      expect(parseTs(src).diagnostics, `diagnostics for ${rel}`).toEqual([]);
      assertNoRubySource(src);
      combined.push(`=== ${rel} ===\n${src}`);
    }
    expect(combined.join("\n")).toMatchSnapshot();
    expect(exists("test/models/user.test.ts")).toBe(true);
    expect(exists("test/fixtures/users.yml")).toBe(true);
    expect(read("test/fixtures/users.yml")).toMatch(
      /<% const passwordDigest = BCrypt\.Password\.create\("password"\) %>[\s\S]*password_digest: <%= passwordDigest %>/,
    );
  });

  it("--api still templates the mailer, its views and its preview", async () => {
    await AuthenticationGenerator.start(["--api"], { destinationRoot: tmpDir });
    expect(exists("app/mailers/passwords-mailer.ts")).toBe(true);
    for (const rel of VIEWS) expect(exists(rel), rel).toBe(true);
    for (const rel of TEMPLATE_ENGINE_VIEWS) expect(exists(rel), rel).toBe(false);
    expect(exists("test/mailers/previews/passwords-mailer-preview.ts")).toBe(true);
    expect(exists("test/models/user.test.ts")).toBe(true);
    expect(exists("test/fixtures/users.yml")).toBe(true);
  });

  it("connection_class_skipped_without_action_cable", async () => {
    const oldValue = TopLevel.ActionCable;
    TopLevel.ActionCable = {};
    try {
      await makeGen().run();
    } finally {
      TopLevel.ActionCable = oldValue;
    }

    expect(exists("app/channels/application-cable/connection.ts")).toBe(false);
  });

  it("includes Authentication in a static block of the default ApplicationController", async () => {
    await makeGen().run();
    expect(read(APP_CTRL_PATH)).toMatch(
      /class ApplicationController .*\n {2}static \{\n {4}include\(this, Authentication\);/,
    );
  });

  it("injects inside the class even when ApplicationController has a body", async () => {
    writeAC("{}", "{\n  async preexisting(): Promise<void> { return; }\n}");
    await makeGen().run();
    const ac = read(APP_CTRL_PATH);
    expect(parseTs(ac).diagnostics).toEqual([]);
    expect(ac.indexOf("include(this, Authentication)")).toBeLessThan(ac.indexOf("preexisting"));
  });

  it("throws clearly for a missing application-controller / routes and in JS projects", async () => {
    const applicationController = read(APP_CTRL_PATH);
    fs.unlinkSync(path.join(tmpDir, APP_CTRL_PATH));
    await expect(makeGen().run()).rejects.toThrow(/application-controller\.ts/);
    expect(exists("app/models/user.ts")).toBe(true);
    write(APP_CTRL_PATH, applicationController);
    fs.unlinkSync(path.join(tmpDir, "config/routes.ts"));
    await expect(makeGen().run()).rejects.toThrow(/routes\.ts/);
    fs.unlinkSync(path.join(tmpDir, "tsconfig.json"));
    await expect(makeGen().run()).rejects.toThrow(/TypeScript only/);
  });

  it("partial pre-existing config: missing pieces filled, no duplicates", async () => {
    write(
      "config/routes.ts",
      `Trails.application!.routes().draw(function () {\n  this.resources("passwords", { param: "token" });\n  this.resource("session");\n});\n`,
    );
    writeAC(
      "\n\nexport",
      `\nimport { include } from "@blazetrails/activesupport";\nimport { Authentication } from "./concerns/authentication";\n\nexport`,
    );
    await makeGen().run();
    const routes = read("config/routes.ts");
    expect(routes.match(/this\.resources\("passwords"/g)).toHaveLength(1);
    expect(routes.match(/this\.resource\("session"\)/g)).toHaveLength(1);
    const ac = read(APP_CTRL_PATH);
    expect(ac.match(/import\s+\{\s*Authentication\b/g)).toHaveLength(1);
    expect(ac.match(/import\s+\{\s*include\b/g)).toHaveLength(1);
    expect(ac).toContain(
      'import { type Extended, type Included } from "@blazetrails/activesupport";',
    );
    expect(ac).toContain(
      'import { type ClassMethods as AuthenticationMethods } from "./concerns/authentication.ts";',
    );
    expect(ac).toContain("include(this, Authentication);");
    expect(parseTs(ac).diagnostics).toEqual([]);
  });

  it("counts a type-only import, and only one from the same module", async () => {
    writeAC(
      "\n\nexport",
      `\nimport type { Included } from "@blazetrails/activesupport";\nimport { type ClassMethods } from "./concerns/audited.ts";\n\nexport`,
    );
    await makeGen().run();
    const ac = read(APP_CTRL_PATH);
    expect(ac).toContain('import { include, type Extended } from "@blazetrails/activesupport";');
    expect(ac).toContain(
      'import {\n  Authentication,\n  type ClassMethods as AuthenticationMethods,\n} from "./concerns/authentication.ts";',
    );
    expect(ac).toMatch(/Extended<\s*typeof AuthenticationMethods\s*>/);
    expect(parseTs(ac).diagnostics).toEqual([]);
  });

  it("turns a type-only import of a value it calls into a value import", async () => {
    writeAC(
      "\n\nexport",
      `\nimport type { Authentication } from "./concerns/authentication.ts";\nimport { type include, type Included } from "@blazetrails/activesupport";\n\nexport`,
    );
    await makeGen().run();
    const ac = read(APP_CTRL_PATH);
    expect(ac).toContain('import { Authentication } from "./concerns/authentication.ts";');
    expect(ac).toContain('import { include, type Included } from "@blazetrails/activesupport";');
    expect(ac).not.toMatch(/type (Authentication|include)\b/);
    expect(ac.match(/import[^;]*\bIncluded\b/g)).toHaveLength(1);
    expect(parseTs(ac).diagnostics).toEqual([]);
  });

  it("repairs partial config: mixin present but import missing (and vice versa)", async () => {
    writeAC("{}", "{\n  static {\n    include(this, Authentication);\n  }\n}");
    await makeGen().run();
    const ac = read(APP_CTRL_PATH);
    expect(ac).toContain(
      'import {\n  Authentication,\n  type ClassMethods as AuthenticationMethods,\n} from "./concerns/authentication.ts";',
    );
    expect(ac.match(/include\(this, Authentication\)/g)).toHaveLength(1);
    expect(parseTs(ac).diagnostics).toEqual([]);
  });

  it("does not clobber a pre-existing application-cable Connection", async () => {
    write("app/channels/application-cable/connection.ts", "// user\n");
    await withActionCableEngine(() => makeGen({ skip: true }).run());
    expect(read("app/channels/application-cable/connection.ts")).toBe("// user\n");
  });

  it("is idempotent — re-running yields byte-identical injected files", async () => {
    await makeGen().run();
    const [ac, rt] = [read(APP_CTRL_PATH), read("config/routes.ts")];
    await makeGen().run();
    expect([read(APP_CTRL_PATH), read("config/routes.ts")]).toEqual([ac, rt]);
    expect(parseTs(ac).diagnostics).toEqual([]);
  });

  it("emits working method bodies, not comment stubs", async () => {
    await withActionCableEngine(() => makeGen().run());
    for (const rel of TS_EMIT) expect(read(rel), rel).not.toMatch(/\{\s*\/\/[^\n]*\n\s*\}/);
    expect(read("app/controllers/sessions-controller.ts")).toContain("User.authenticateBy(");
    expect(read("app/controllers/concerns/authentication.ts")).toContain("Session.findBy(");
  });

  it("redirects through the route helpers, never a hand-built path", async () => {
    await withActionCableEngine(() => makeGen().run());
    for (const rel of [
      "app/controllers/sessions-controller.ts",
      "app/controllers/concerns/authentication.ts",
      "app/controllers/passwords-controller.ts",
    ]) {
      expect(read(rel), rel).not.toMatch(/redirectTo\(\s*["`]/);
    }
    expect(read("app/controllers/concerns/authentication.ts")).toContain(
      "this.redirectTo(this.newSessionPath())",
    );
    expect(read("app/controllers/passwords-controller.ts")).toContain(
      'this.editPasswordPath(this.params.get("token"))',
    );
  });

  it("runs the create_users and create_sessions migration generators in line", async () => {
    await makeGen().run();
    const commands = spawned.map((command) => command.join(" "));
    const generated = commands.filter((command) => command.includes("bin/trails generate"));
    expect(generated[0]).toContain("generate migration CreateUsers email_address:string!:uniq");
    expect(generated[1]).toContain("generate migration CreateSessions user:references");
  });

  it("adds bcryptjs to the application's dependencies and installs it", async () => {
    write("package.json", '{ "dependencies": { "@blazetrails/bcrypt": "*" } }');
    await makeGen().run();
    expect(bundleCommands).toContainEqual(["install --silent"]);
  });

  it("authentication_generator_without_bcrypt_in_gemfile", async () => {
    await makeGen().run();
    expect(bundleCommands).toContainEqual(["add @blazetrails/bcrypt", {}, { quiet: true }]);
  });

  it("does not silently overwrite an existing file", async () => {
    write("app/models/user.ts", "// mine\n");
    await makeGen({ skip: true }).run();
    expect(read("app/models/user.ts")).toBe("// mine\n");
  });
});
