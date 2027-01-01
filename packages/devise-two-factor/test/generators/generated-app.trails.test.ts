import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatedApp, type GeneratedApp } from "../../../trailties/test/support/generated-app.js";

const README = File.read(File.expandPath("../../README.md", import.meta.dirname));

const readmeBlocks = [...README.matchAll(/^( *)```(?:ts|sh)\n([\s\S]*?)^ *```$/gm)].map(
  ([, indent, code]) => code.replaceAll(new RegExp(`^${indent}`, "gm"), ""),
);

const usedBlocks = new Set<string>();

function readme(containing: string): string {
  const found = readmeBlocks.filter((code) => code.includes(containing));
  expect(found, containing).toHaveLength(1);
  usedBlocks.add(found[0]);
  return found[0];
}

const HOME_CONTROLLER = `import { ApplicationController } from "./application-controller.ts";

export class HomeController extends ApplicationController {
  static {
    this.beforeAction(":authenticateUserBang");
  }

  async index(): Promise<void> {
    await this.render({ plain: "signed in" });
  }
}
`;

const APPROVED = `
  get approved(): boolean {
    return !(this as any).email.startsWith("new-");
  }

`;

function part(code: string, pattern: RegExp): string {
  const found = pattern.exec(code);
  expect(found, code).not.toBeNull();
  return found![0];
}

const indent = (code: string, by: string): string => code.replaceAll(/^(?=.)/gm, by);

const signInTest = (): string => `import "../test-helper.js";
import { describe, expect, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { Time } from "@blazetrails/date";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { User as Model } from "../../app/models/user.js";

const User = Model as any;
const code = (user: any) => user.otp().at(Time.now().plus(30));

async function enroll(user: any): Promise<string> {
${indent(readme("generateOtpSecret()"), "  ")}  return uri;
}

async function confirm(user: any, code: string): Promise<void> {
${indent(readme("validateAndConsumeOtpBang("), "  ")}}

async function generateCodes(user: any): Promise<string[]> {
${indent(readme("generateOtpBackupCodesBang()"), "  ")}  return codes;
}

export class SignInTest extends IntegrationTest {
  static {
    constSet(TopLevel, "SignInTest", this);
  }

  async createUser(email: string): Promise<any> {
    const user = await User.createBang({ email, password: "correct horse" });
    expect(await enroll(user)).toContain("issuer=My%20Service");
    await confirm(user, "000000x");
    expect(user.otp_required_for_login).toBeFalsy();
    await confirm(user, user.currentOtp());
    expect(user.otp_required_for_login).toBe(true);
    return user;
  }

  async signIn(params: Record<string, unknown>): Promise<boolean> {
    await this.post("/users/sign-in", {
      params: { user: { email: "ada@example.com", password: "correct horse", ...params } },
    });
    await this.get("/");
    return this.response.body === "signed in";
  }
}

describe("SignInTest", () => {
  it<{ testCase: SignInTest }>("a user who needs a code", async ({ testCase: t }) => {
    const user = await t.createUser("ada@example.com");
    const [backupCode] = await generateCodes(user);

    expect(user.inspect()).toContain("otp_secret: [FILTERED]");
    expect(user.inspect()).not.toContain(user.otp_secret);
    expect(await user.asJson()).toHaveProperty("otp_secret", user.otp_secret);
    expect(await user.asJson({ only: ["id", "email"] })).toEqual({ id: user.id, email: user.email });

    expect(await t.signIn({})).toBe(false);
    expect(await t.signIn({ otpAttempt: "000000x" })).toBe(false);
    expect(await t.signIn({ otpAttempt: code(user) })).toBe(true);
    await t.resetBang();
    expect(await t.signIn({ otpAttempt: backupCode })).toBe(true);
    await t.resetBang();
    expect(await t.signIn({ otpAttempt: backupCode })).toBe(false);
  });

  it<{ testCase: SignInTest }>("a user the model refuses", async ({ testCase: t }) => {
    const email = "new-ada@example.com";
    const user = await t.createUser(email);

    expect(await t.signIn({ email, otpAttempt: code(user) })).toBe(false);
  });

  it<{ testCase: SignInTest }>("a password reset", async ({ testCase: t }) => {
    const user = await t.createUser("ada@example.com");
    const password = "battery staple";
    const reset_password_token = await user.setResetPasswordToken();
    const passwords = { password, password_confirmation: password };
    await t.put("/users/password", { params: { user: { reset_password_token, ...passwords } } });

    expect(await user.reload().then((user: any) => user.isValidPassword(password))).toBe(true);
    await t.get("/");
    expect(t.response.body).not.toBe("signed in");
    expect(await t.signIn({ password })).toBe(false);
    expect(await t.signIn({ password, otpAttempt: code(user) })).toBe(true);
  });
});
`;

const userTest = (): string => `import "../test-helper.js";
import { User as Model } from "../../app/models/user.js";
${readme("spec-helpers").replace("describe(", "const User = Model as any;\n\ndescribe(")}`;

describe("devise-two-factor in a generated app", { timeout: 300_000 }, () => {
  let app: GeneratedApp;

  const path = (rel: string): string => File.join(app.root, rel);

  const write = (rel: string, body: string): void => {
    FileUtils.mkdirP(File.dirname(path(rel)));
    File.write(path(rel), body);
  };

  const edit = (rel: string, from: string | RegExp, to: string): void => {
    const before = File.read(path(rel));
    const after = before.replace(from, to);
    expect(after, `${rel}:\n${before}`).not.toBe(before);
    File.write(path(rel), after);
  };

  const succeed = async (...command: string[]): Promise<string> => {
    const [output, passed] = await app.run(...command);
    expect(passed, output).toBe(true);
    return output;
  };

  beforeAll(async () => {
    app = await generatedApp("two-factor");
    const json = JSON.parse(File.read(path("package.json"))) as {
      dependencies: Record<string, string>;
    };
    json.dependencies["@blazetrails/devise"] = "*";
    json.dependencies["@blazetrails/devise-two-factor"] = "*";
    File.write(path("package.json"), JSON.stringify(json));

    const trails = (...args: string[]) => succeed("node", "bin/trails", ...args);
    const [keys] = await Promise.all([
      trails("db:encryption:init"),
      trails("generate", "devise:install"),
    ]);
    write("tmp/keys.yml", /^active_record_encryption:\n(?: {2}\w+: \w+\n){3}/m.exec(keys)![0]);
    write("tmp/editor.sh", 'cat tmp/keys.yml >> "$1"\n');
    await succeed("env", "VISUAL=sh tmp/editor.sh", "node", "bin/trails", "credentials:edit");
    await trails("generate", "devise", "User");
    await trails("generate", "devise:views");
    await trails("generate", "migration", "AddOtpBackupCodesToUsers", "otp_backup_codes:text");
    for (const command of readme("trails db:migrate").trim().split("\n")) {
      await trails(...command.split(" ").slice(1));
    }
  }, 240_000);

  afterAll(() => app.remove());

  it("refuses a password alone, and accepts a TOTP code or an unused backup code", async () => {
    expect(File.read(path("app/models/user.ts"))).not.toContain("databaseAuthenticatable");
    write(
      "tsconfig.model.json",
      JSON.stringify({
        extends: "./tsconfig.json",
        compilerOptions: { noEmit: true },
        include: [],
        files: ["app/models/user.ts", "config/initializers/devise.ts"],
      }),
    );
    await succeed("node", "node_modules/typescript/bin/tsc", "-p", "tsconfig.model.json");

    const [migration] = Dir.glob(path("db/migrate/*_add_otp_backup_codes_to_users.ts"));
    expect(File.read(migration)).toContain(readme('"otp_backup_codes", "text"').trim());

    const devise = part(readme('"twoFactorBackupable");\n  }\n}'), /^ {4}this\.devise\(.*\n/m);
    const serialized = part(readme("this.serialize("), /^(?: {4}this\..*\n)+/m);
    expect(serialized).toContain(devise);
    edit("app/models/user.ts", '    this.devise("twoFactorAuthenticatable");\n', serialized);
    edit(
      "config/initializers/devise.ts",
      /^.*unshift\("twoFactorAuthenticatable"\);\n/m,
      part(readme('unshift("twoFactorBackupable")'), /^(?: {4}manager\..*\n)+/m),
    );
    edit(
      "config/initializers/devise.ts",
      /^ *\/\/ config\.signInAfterResetPassword = true;$/m,
      `  ${/`(config\.signInAfterResetPassword = false)`/.exec(README)![1]};`,
    );
    edit("config/routes.ts", /deviseFor\("users"\);/, '$&\n  this.root({ to: "home#index" });');
    edit(
      "app/views/devise/sessions/new.html.tse",
      /^.*class="actions".*$/m,
      '  <div class="field"><%= f.textField("otpAttempt", { autocomplete: "one-time-code" }) %></div>\n\n$&',
    );
    const guarded = readme("rbCallSuper");
    edit("app/models/user.ts", /^/, part(guarded, /^import .*\n/));
    edit(
      "app/models/user.ts",
      /\n\}\s*$/,
      `\n${APPROVED}${part(guarded, /^ {2}async isValidForAuthentication[\s\S]*?^ {2}\}\n/m)}}\n`,
    );
    write("app/controllers/application-controller.ts", readme("deviseParameterSanitizer"));
    write("app/controllers/home-controller.ts", HOME_CONTROLLER);
    write("test/fixtures/users.yml", "");
    write("test/integration/sign-in.test.ts", signInTest());
    write("test/models/user.test.ts", userTest());
    const tests = ["test/integration/sign-in.test.ts", "test/models/user.test.ts"];
    await succeed("node", "bin/trails", "test", ...tests);

    const log = File.read(path("log/test.log"));
    expect(log).toMatch(/otpAttempt\W+\[FILTERED\]/);
    expect(log).not.toContain("000000x");
  });

  it("the README shows the PostgreSQL column the test app migrates", () => {
    const [migration] = Dir.glob(
      File.expandPath("../trails-app/db/migrate/*.ts", import.meta.dirname),
    );
    const addColumn = part(readme("{ array: true }"), /await this\.addColumn\(.*/);
    expect(File.read(migration)).toContain(addColumn);
  });

  it("uses every example in the README", () => {
    expect(readmeBlocks.filter((code) => !usedBlocks.has(code))).toEqual([]);
  });
});
