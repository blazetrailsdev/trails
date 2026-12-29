import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { createArTrailsProgram, getPreEmitDiagnostics } from "@blazetrails/activerecord-cli/tsc";
import {
  registerChildProcessAdapter,
  childProcessAdapterConfig,
} from "@blazetrails/ruby-compat/child-process-adapter";
import { AuthenticationGenerator } from "../../../../lib/generators/trails/authentication/authentication-generator.js";
import { Application } from "../../../../lib/application.js";
import { Trails } from "../../../../lib/trails.js";
import "../../../../lib/trailties/active-record.js";
import "../../../../lib/trailties/action-mailer.js";

class AuthenticationGeneratorApp extends Application {}

beforeEach(() => {
  Trails.application = AuthenticationGeneratorApp.instance();
});

afterEach(() => {
  Trails.application = null;
});

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const compilerOptions = {
  strict: true,
  module: "nodenext",
  noEmit: true,
  skipLibCheck: true,
  rewriteRelativeImportExtensions: true,
  erasableSyntaxOnly: true,
};
const APP_FILES: Record<string, string> = {
  "package.json": `{ "type": "module" }`,
  "tsconfig.json": JSON.stringify({ compilerOptions, include: ["app/**/*.ts"] }),
  "app/controllers/application-controller.ts": `import { ActionController } from "@blazetrails/actionpack";\nexport class ApplicationController extends ActionController.Base {}\n`,
  "app/models/application-record.ts": `import { Base } from "@blazetrails/activerecord";\nexport class ApplicationRecord extends Base {}\n`,
  "app/mailers/application-mailer.ts": `import { ActionMailer } from "@blazetrails/actionmailer";\nexport class ApplicationMailer extends ActionMailer.Base {}\n`,
  "config/routes.ts": "Trails.application!.routes().draw(function () {\n});\n",
  "app/routes.generated.d.ts": [
    "export {};",
    'declare module "@blazetrails/actionpack" {',
    "  namespace ActionController {",
    "    interface Base {",
    ...["newSessionPath", "newSessionUrl", "newPasswordPath", "editPasswordPath", "rootUrl"].map(
      (name) => `      ${name}(...args: unknown[]): string;`,
    ),
    "    }",
    "  }",
    "}",
  ].join("\n"),
};

describe("AuthenticationGenerator", () => {
  it("the generated app type-checks under --strict", async () => {
    registerChildProcessAdapter("trailties-auth-strict-test", {
      spawnSync: () => ({ status: 0, signal: null, stdout: "", stderr: "" }),
      system: async () => ({ pid: 1, status: 0, signal: null }),
      capture2e: async () => ["", { pid: 1, status: 0, signal: null }],
    });
    childProcessAdapterConfig.adapter = "trailties-auth-strict-test";
    const appDir = fs.mkdtempSync(path.join(PACKAGE_DIR, "tmp-auth-strict-"));
    try {
      for (const [rel, content] of Object.entries(APP_FILES)) {
        fs.mkdirSync(path.dirname(path.join(appDir, rel)), { recursive: true });
        fs.writeFileSync(path.join(appDir, rel), content);
      }
      await new AuthenticationGenerator([], {}, { destinationRoot: appDir }).invokeAll();

      const configPath = path.join(appDir, "tsconfig.json");
      const { program } = createArTrailsProgram(configPath, {
        schemaColumnsByTable: { users: { email_address: "string", password_digest: "string" } },
      });
      const diagnostics = getPreEmitDiagnostics(program).map(
        (d) => `${path.relative(appDir, d.fileName ?? "")}: TS${d.code} ${d.text}`,
      );

      expect(diagnostics).toEqual([]);
    } finally {
      fs.rmSync(appDir, { recursive: true, force: true });
    }
  });
});

describe("AuthenticationGenerator enable_bcrypt", () => {
  it("adds the bcrypt gem port and requires it from config/application.ts", async () => {
    const commands: string[] = [];
    registerChildProcessAdapter("trailties-auth-bcrypt-test", {
      spawnSync: () => ({ status: 0, signal: null, stdout: "", stderr: "" }),
      system: async (command: string) => {
        commands.push(command);
        return { pid: 1, status: 0, signal: null };
      },
      capture2e: async () => ["", { pid: 1, status: 0, signal: null }],
    });
    childProcessAdapterConfig.adapter = "trailties-auth-bcrypt-test";
    const appDir = fs.mkdtempSync(path.join(PACKAGE_DIR, "tmp-auth-bcrypt-"));
    try {
      const files = {
        ...APP_FILES,
        "config/application.ts": `import { Application } from "@blazetrails/trailties";\n\nimport "@blazetrails/trailties/all";\n`,
      };
      for (const [rel, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(appDir, rel)), { recursive: true });
        fs.writeFileSync(path.join(appDir, rel), content);
      }
      await new AuthenticationGenerator([], {}, { destinationRoot: appDir }).invokeAll();
      await new AuthenticationGenerator([], {}, { destinationRoot: appDir }).invokeAll();

      expect(fs.readFileSync(path.join(appDir, "config/application.ts"), "utf-8")).toBe(
        files["config/application.ts"],
      );
      expect(commands.some((c) => c.includes("add @blazetrails/bcrypt"))).toBe(true);
    } finally {
      fs.rmSync(appDir, { recursive: true, force: true });
    }
  });
});
