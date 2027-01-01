import { stripHeredoc } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatedApp, type GeneratedApp } from "../../../trailties/test/support/generated-app.js";

const README = File.read(File.expandPath("../../README.md", import.meta.dirname));

function readme(containing: string, part = /^[\s\S]*$/): string {
  const found = [...README.matchAll(/^```(?:ts|sh)\n([\s\S]*?)^```$/gm)]
    .map(([, code]) => code)
    .filter((code) => code.includes(containing));
  expect(found, containing).toHaveLength(1);
  return stripHeredoc(part.exec(found[0])![0]);
}

const indent = (code: string, by: string): string => code.replaceAll(/^(?=.)/gm, by);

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

const SIGN_IN_TEST = `import "../test-helper.js";
import { describe, expect, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { WebAuthn } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import { User as Model } from "../../app/models/user.js";

const User = Model as any;

export class SignInTest extends IntegrationTest {
  static {
    constSet(TopLevel, "SignInTest", this);
  }

  async options(path: string): Promise<string> {
    await this.post(path, { as: ":json" });
    return (this.response.parsedBody() as any).get("challenge");
  }

  async isSignedIn(): Promise<boolean> {
    await this.get("/");
    return this.response.body === "signed in";
  }
}

describe("SignInTest", () => {
  it<{ testCase: SignInTest }>("a second factor, then a passkey", async ({ testCase: t }) => {
    const user = await User.createBang({ email: "ada@example.com", password: "correct horse" });
    const password = { user: { email: "ada@example.com", password: "correct horse" } };
    const client = new FakeClient("https://yourapp.com");
    await t.get("/users/sign-in");
    await t.post("/users/sign-in", { params: password });
    expect(await t.isSignedIn()).toBe(true);

    await t.get("/users/passkeys/new");
    expect(t.response.body).toContain("<webauthn-create");
    const created = client.create({
      challenge: await t.options("/users/passkey_registration_options"),
      userVerified: true,
    });
    await t.post("/users/passkeys", {
      params: { name: "Phone", publicKeyCredential: JSON.stringify(created) },
    });
    expect(await user.passkeys.count()).toBe(1);

    await t.resetBang();
    await t.get("/users/sign-in");
    expect(t.response.body).toContain("<webauthn-get");
    await t.post("/users/sign-in", { params: password });
    expect(t.response.location).toContain("/users/two_factor_authentication/new");
    expect(await t.isSignedIn()).toBe(false);
    const userHandle = WebAuthn.configuration().encoder.decode((await user.reload()).webauthn_id);
    const secondFactor = client.get({
      challenge: await t.options("/users/security_key_authentication_options"),
      userHandle,
      signCount: 1,
    });
    await t.post("/users/two_factor_authentication", {
      params: { publicKeyCredential: JSON.stringify(secondFactor) },
    });
    expect(await t.isSignedIn()).toBe(true);

    await t.resetBang();
    const passkey = client.get({
      challenge: await t.options("/users/passkey_authentication_options"),
      userVerified: true,
      userHandle,
      signCount: 2,
    });
    await t.post("/users/sign-in", { params: { publicKeyCredential: JSON.stringify(passkey) } });
    expect(await t.isSignedIn()).toBe(true);
  });
});
`;

describe("devise-webauthn in a generated app", { timeout: 300_000 }, () => {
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
    app = await generatedApp("webauthn");
    const json = JSON.parse(File.read(path("package.json"))) as {
      dependencies: Record<string, string>;
    };
    for (const name of ["devise", "devise-webauthn", "webauthn"]) {
      json.dependencies[`@blazetrails/${name}`] = "*";
    }
    File.write(path("package.json"), JSON.stringify(json));

    write("app/javascript/entrypoints/application.js", "");

    const trails = (...args: string[]) => succeed("node", "bin/trails", ...args);
    await trails("generate", "devise:install");
    await trails("generate", "devise", "User");
    for (const command of readme("trails db:migrate").trim().split("\n")) {
      await trails(...command.split(" ").slice(1));
    }
    await trails("generate", "devise:webauthn:controllers", "users");
  }, 240_000);

  afterAll(() => app.remove());

  it("type-checks, migrates, and signs in with a passkey", async () => {
    edit(
      "app/models/user.ts",
      /^ *this\.devise\([^)]*\);\n/m,
      indent(readme('"webauthnTwoFactorAuthenticatable",', /^ *this\.devise\([^)]*\);\n/m), "    "),
    );
    edit(
      "config/initializers/webauthn.ts",
      /^ *\/\/ config\.allowedOrigins = .*\n/m,
      indent(readme("config.allowedOrigins = ", /(?:^ *config\..*\n)+/m), "  "),
    );
    edit(
      "config/routes.ts",
      /this\.deviseFor\("users"\);\n/,
      `${readme('passkeys: "users/passkeys"', /^ *this\.deviseFor.*\n/m)}\n  this.root({ to: "home#index" });\n`,
    );
    write("app/controllers/home-controller.ts", HOME_CONTROLLER);
    write("test/fixtures/users.yml", "");
    write("test/fixtures/webauthn_credentials.yml", "");

    await succeed("npm", "run", "build");

    expect(File.read(path("app/javascript/entrypoints/application.js"))).toContain(
      'import "@blazetrails/devise-webauthn/webauthn.js"',
    );
    write("test/integration/sign-in.test.ts", SIGN_IN_TEST);
    await succeed("node", "bin/trails", "test", "test/integration/sign-in.test.ts");
  });
});
