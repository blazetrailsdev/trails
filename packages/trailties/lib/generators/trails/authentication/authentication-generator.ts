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

export interface AuthenticationGenerator extends Included<typeof BundleHelper> {} // eslint-disable-line @typescript-eslint/no-empty-object-type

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

  /** @missingRailsArgs inject_into_class — PERMANENT */
  async configureApplicationController(): Promise<void> {
    const file = "app/controllers/application-controller.ts";
    await this.gsubFile(file, /(class ApplicationController\b[^{\n]*\{)\}/, "\\1\n}");
    await this.injectIntoClass(file, "ApplicationController", ALLOW_UNAUTHENTICATED_ACCESS);
    await this.injectIntoClass(file, "ApplicationController", INCLUDE_AUTHENTICATION);
    await this.injectIntoFile(file, INCLUDED_SURFACE, {
      before: /export class ApplicationController\b/,
    });

    const src = await File.readAsync(File.join(this.destinationRoot, file));
    const imports = [
      ...src.matchAll(/import\s+(type\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g),
    ].map(([statement, type, imported, from]) => ({
      statement,
      from: from.replace(/\.[jt]s$/, ""),
      entries: imported
        .split(",")
        .map((entry) => entry.trim().replace(/^type\s+/, "type "))
        .filter((entry) => entry !== "")
        .map((entry) => (type != null && !entry.startsWith("type ") ? `type ${entry}` : entry)),
    }));
    for (const [names, path] of IMPORTS) {
      const existing = imports.filter(({ from }) => from === path.replace(/\.ts$/, ""));
      for (const { statement, entries } of existing) {
        const values = entries.map((entry) =>
          entry.startsWith("type ") && names.includes(entry.slice(5)) ? entry.slice(5) : entry,
        );
        if (values.some((entry, index) => entry !== entries[index]))
          await this.gsubFile(
            file,
            statement,
            statement.replace(/^[^}]*\}/, `import { ${values.join(", ")} }`),
          );
      }
      const present = existing.flatMap(({ entries }) =>
        entries.map((entry) => entry.replace("type ", "")),
      );
      const missing = names.filter((name) => !present.includes(name.replace("type ", "")));
      if (missing.length > 0) {
        const line = `import { ${missing.join(", ")} } from "${path}";\n`;
        await this.prependFile(
          file,
          line.length > 101 ? `import {\n  ${missing.join(",\n  ")},\n} from "${path}";\n` : line,
        );
      }
    }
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

const IMPORTS: [names: string[], path: string][] = [
  [
    ["Authentication", "type ClassMethods as AuthenticationMethods"],
    "./concerns/authentication.ts",
  ],
  [["include", "type Extended", "type Included"], "@blazetrails/activesupport"],
];
const INCLUDED_SURFACE = `export interface ApplicationController extends Included<typeof Authentication> {}\n\n`;
const INCLUDE_AUTHENTICATION = `  static {\n    include(this, Authentication);\n  }\n`;
const ALLOW_UNAUTHENTICATED_ACCESS = `\n  declare static allowUnauthenticatedAccess: Extended<\n    typeof AuthenticationMethods\n  >["allowUnauthenticatedAccess"];\n`;
