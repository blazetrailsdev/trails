import "../../../constants.trails-authentication-authentication-generator.generated.js";
import { TopLevel } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, include, type Included } from "@blazetrails/ruby-compat/include";
import { Base, type GeneratorOptions, type GeneratorConfig } from "../../base.js";
import type { GeneratorClass } from "../../../generators.js";
import { BundleHelper } from "../../bundle-helper.js";

export interface AuthenticationGeneratorOptions extends GeneratorOptions {
  api?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
export interface AuthenticationGenerator extends Included<typeof BundleHelper> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AuthenticationGenerator extends Base {
  declare options: AuthenticationGeneratorOptions;

  static {
    include(this, BundleHelper);

    this.classOption("api", {
      type: "boolean",
      desc: "Generate API-only controllers and models, with no view templates",
    });

    this.hookFor(
      "templateEngine",
      { as: "authentication" },
      function (this: Base, templateEngine: GeneratorClass) {
        if (!(this.options as AuthenticationGeneratorOptions).api)
          return this.invoke(templateEngine);
      },
    );

    this.methodAdded("createAuthenticationFiles");
    this.methodAdded("configureApplicationController");
    this.methodAdded("configureAuthenticationRoutes");
    this.methodAdded("enableBcrypt");
    this.methodAdded("addMigrations");

    this.hookFor("testFramework");
  }

  constructor(args: unknown[] = [], localOptions: unknown = {}, config: GeneratorConfig = {}) {
    super(args, localOptions, config);
    if (!this.isTypeScript())
      throw new Error("AuthenticationGenerator currently emits TypeScript only.");
  }

  /** @missingRailsArgs template — PERMANENT */
  async createAuthenticationFiles(): Promise<void> {
    await this.template("app/models/session.ts");
    await this.template("app/models/user.ts");
    await this.template("app/models/current.ts");

    await this.template("app/controllers/sessions-controller.ts");
    await this.template("app/controllers/concerns/authentication.ts");
    await this.template("app/controllers/passwords-controller.ts");

    if (TopLevel.ActionCable?.Engine !== undefined)
      await this.template("app/channels/application-cable/connection.ts");

    if (constDefined(TopLevel, "ActionMailer::Railtie")) {
      await this.template("app/mailers/passwords-mailer.ts");

      await this.template("app/views/passwords-mailer/reset.html.tse");
      await this.template("app/views/passwords-mailer/reset.text.tse");
    }
  }

  configureApplicationController(): void {
    const file = "app/controllers/application-controller.ts";
    if (!File.isExist(File.join(this.destinationRoot, file))) return;
    const full = File.join(this.destinationRoot, file);
    let src = File.read(full);
    const mixin = src.includes("include(this, Authentication)") ? "" : STATIC_INIT;
    const hasAuth = /import\s*\{[^}]*\bAuthentication\b[^}]*\}\s*from\s*["'][^"']+["']/.test(src);
    const hasInclude = /import\s*\{[^}]*\binclude\b[^}]*\}\s*from\s*["'][^"']+["']/.test(src);
    const imp = (hasInclude ? "" : INCLUDE_IMPORT) + (hasAuth ? "" : AUTH_IMPORT);
    if (!mixin && !imp) return;
    const m = src.match(/export\s+class\s+ApplicationController\b[^{]*\{/);
    if (!m || m.index === undefined) return;
    const at = m.index + m[0].length;
    const surface = mixin ? INCLUDED_SURFACE : "";
    src = imp + src.slice(0, m.index) + surface + src.slice(m.index, at) + mixin + src.slice(at);
    File.write(full, src);
  }

  /** @missingRailsArgs route — PERMANENT */
  async configureAuthenticationRoutes(): Promise<void> {
    await this.route(`this.resources("passwords", { param: "token" });`);
    await this.route(`this.resource("session");`);
  }

  /** @missingRailsArgs bundle_command — PERMANENT */
  async enableBcrypt(): Promise<void> {
    const json = JSON.parse(await File.readAsync(File.join(this.destinationRoot, "package.json")));
    if (json.dependencies?.["@blazetrails/bcrypt"] != null) {
      await this.installCommand("install --silent");
    } else {
      await this.installCommand("add @blazetrails/bcrypt", {}, { quiet: true });
    }
  }

  async addMigrations(): Promise<void> {
    await this.generate(
      "migration",
      "CreateUsers",
      "email_address:string!:uniq password_digest:string!",
      "--force",
    );
    await this.generate(
      "migration",
      "CreateSessions",
      "user:references ip_address:string user_agent:string",
      "--force",
    );
  }
}

const INCLUDE_IMPORT = `import { include, type Extended, type Included } from "@blazetrails/activesupport";\n`;
const AUTH_IMPORT = `import { Authentication, type ClassMethods } from "./concerns/authentication.ts";\n`;
const INCLUDED_SURFACE = `export interface ApplicationController extends Included<typeof Authentication> {}\n\n`;
const STATIC_INIT =
  `\n  declare static allowUnauthenticatedAccess: Extended<typeof ClassMethods>["allowUnauthenticatedAccess"];\n` +
  `\n  static {\n    include(this, Authentication);\n  }`;
