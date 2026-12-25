import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatedApp, type GeneratedApp } from "../../../trailties/test/support/generated-app.js";

const APPLICATION_CONTROLLER = `import { ActionController } from "@blazetrails/actionpack";

export class ApplicationController extends ActionController.Base {
  static {
    this.beforeAction(":configurePermittedParameters", { if: ":isDeviseController" });
  }

  protected configurePermittedParameters(): void {
    this.deviseParameterSanitizer().permit("signIn", { keys: ["otpAttempt"] });
  }
}
`;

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

const IS_VALID_FOR_AUTHENTICATION = `
  isApproved(): boolean {
    return !(this as any).email.startsWith("new-");
  }

  async isValidForAuthentication(block?: () => unknown): Promise<unknown> {
    return (
      (await rbCallSuper(this, User.prototype.isValidForAuthentication, block)) &&
      this.isApproved()
    );
  }
`;

const SIGN_IN_TEST = `import "../test-helper.js";
import { describe, expect, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { User } from "../../app/models/user.js";

export class SignInTest extends IntegrationTest {
  static {
    constSet(TopLevel, "SignInTest", this);
  }

  async createUser(email: string): Promise<any> {
    const user = (await User.createBang({ email, password: "correct horse" })) as any;
    user.otp_secret = (User as any).generateOtpSecret();
    user.otp_required_for_login = true;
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
    const [backupCode] = user.generateOtpBackupCodesBang();
    await user.saveBang();

    expect(await t.signIn({})).toBe(false);
    expect(await t.signIn({ otpAttempt: "000000x" })).toBe(false);
    expect(await t.signIn({ otpAttempt: user.currentOtp() })).toBe(true);
    await t.resetBang();
    expect(await t.signIn({ otpAttempt: backupCode })).toBe(true);
    await t.resetBang();
    expect(await t.signIn({ otpAttempt: backupCode })).toBe(false);
  });

  it<{ testCase: SignInTest }>("a user the model refuses", async ({ testCase: t }) => {
    const email = "new-ada@example.com";
    const user = await t.createUser(email);
    await user.saveBang();

    expect(await t.signIn({ email, otpAttempt: user.currentOtp() })).toBe(false);
  });
});
`;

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
    await trails("generate", "devise-two-factor", "User");
    await trails("generate", "devise:views");
    await trails("generate", "migration", "AddOtpBackupCodesToUsers", "otp_backup_codes:text");
    await trails("db:migrate");
  }, 240_000);

  afterAll(() => app.remove());

  it("refuses a password alone, and accepts a TOTP code or an unused backup code", async () => {
    expect(File.read(path("app/models/user.ts"))).not.toContain("databaseAuthenticatable");
    edit(
      "app/models/application-record.ts",
      /^(export class ApplicationRecord .*\n)/m,
      "$1  declare static devise: (...modules: (string | object)[]) => void;\n\n",
    );
    write(
      "tsconfig.model.json",
      JSON.stringify({
        extends: "./tsconfig.json",
        compilerOptions: { noEmit: true },
        include: [],
        files: ["app/models/user.ts"],
      }),
    );
    await succeed("node", "node_modules/typescript/bin/tsc", "-p", "tsconfig.model.json");

    edit(
      "app/models/user.ts",
      'this.devise("twoFactorAuthenticatable");',
      'this.devise("twoFactorAuthenticatable", "twoFactorBackupable");\n    this.serialize("otp_backup_codes", { type: Array, coder: JSON });',
    );
    edit(
      "config/initializers/devise.ts",
      /^.*unshift\("twoFactorAuthenticatable"\);\n/m,
      '$&    manager.defaultStrategies({ scope: "user" }).unshift("twoFactorBackupable");\n',
    );
    edit("config/routes.ts", /deviseFor\("users"\);/, '$&\n  this.root({ to: "home#index" });');
    edit(
      "app/views/devise/sessions/new.html.tse",
      /^.*class="actions".*$/m,
      '  <div class="field"><%= f.textField("otpAttempt", { autocomplete: "one-time-code" }) %></div>\n\n$&',
    );
    edit(
      "app/models/user.ts",
      /^/,
      'import { rbCallSuper } from "@blazetrails/ruby-compat/include";\n',
    );
    edit("app/models/user.ts", /\n\}\s*$/, `\n${IS_VALID_FOR_AUTHENTICATION}}\n`);
    write("app/controllers/application-controller.ts", APPLICATION_CONTROLLER);
    write("app/controllers/home-controller.ts", HOME_CONTROLLER);
    write("test/fixtures/users.yml", "");
    write("test/integration/sign-in.test.ts", SIGN_IN_TEST);
    await succeed("node", "bin/trails", "test", "test/integration/sign-in.test.ts");

    const log = File.read(path("log/test.log"));
    expect(log).toMatch(/otpAttempt\W+\[FILTERED\]/);
    expect(log).not.toContain("000000x");
  });
});
