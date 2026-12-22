import "../../../constants.devise-passwordless-install-generator.generated.js";
import { deepMerge, indent, stripHeredoc } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { toYaml, YAML } from "@blazetrails/ruby-compat/yaml";
import type * as ThorActions from "@blazetrails/thor/actions";
import { Base } from "@blazetrails/trailties/generators";

type Translations = Record<string, unknown>;

type ThorFileHost = {
  createFile: OmitThisParameter<typeof ThorActions.Actions.createFile>;
};

export class InstallGenerator extends Base {
  static {
    Object.defineProperty(this, "name", {
      value: "Devise::Passwordless::Generators::InstallGenerator",
    });
    this.methodAdded("updateDeviseInitializer");
    this.methodAdded("addMailerView");
    this.methodAdded("updateDeviseYaml");
  }

  static override async defaultGeneratorRoot(): Promise<string> {
    return import.meta.dirname;
  }

  /** @missingRailsArgs inject_into_file — PERMANENT */
  async updateDeviseInitializer(): Promise<void> {
    await this.injectIntoFile("config/initializers/devise.ts", { before: /^\}\);$/m }, () =>
      indent(
        stripHeredoc(`
          // ==> Configuration for magicLinkAuthenticatable

          // Need to use a custom Devise mailer in order to send magic links.
          // If you're already using a custom mailer just have it inherit from
          // Devise.Passwordless.Mailer instead of Devise.Mailer
          config.mailer = "Devise::Passwordless::Mailer";

          // Which algorithm to use for tokenizing magic links. See README for descriptions
          config.passwordlessTokenizer = "SignedGlobalIDTokenizer";

          // Time period after a magic login link is sent out that it will be valid for.
          // config.passwordlessLoginWithin = minutes(20);

          // The secret key used to generate passwordless login tokens. The default value
          // is null, which means defer to Devise's \`secretKey\` config value. Changing this
          // key will render invalid all existing passwordless login tokens. You can
          // generate your own secret value with e.g. \`trails secret\`
          // config.passwordlessSecretKey = null;

          // When using the trackable module and MessageEncryptorTokenizer, set to true to
          // consider magic link tokens generated before the user's current sign in time to
          // be expired. In other words, each time you sign in, all existing magic links
          // will be considered invalid.
          // config.passwordlessExpireOldTokensOnSignIn = false;
`),
        2,
      ),
    );
  }

  /** @missingRailsArgs create_file — PERMANENT */
  async addMailerView(): Promise<void> {
    await (this as unknown as ThorFileHost).createFile(
      "app/views/devise/mailer/magic-link.html.tse",
      () =>
        stripHeredoc(`          <p>Hello <%= this.resource.email %>!</p>

          <p>You can login using the link below:</p>

          <p><%= linkTo("Log in to my account", magicLinkUrl(this.resource, { [this.scopeName]: { email: this.resource.email, token: this.token, rememberMe: this.rememberMe } })) %></p>

          <p>Note that the link will expire in <%= Devise.passwordlessLoginWithin.inspect() %>.</p>
`),
    );
  }

  async updateDeviseYaml(): Promise<void> {
    const deviseYaml = "config/locales/devise.en.ts";
    let existingConfig: Translations = {};
    try {
      await this.inRoot(async () => {
        existingConfig = { en: (await loadIseqEval(deviseYaml, true)).en };
      });
    } catch (e) {
      if (!(e instanceof LoadError)) throw e;
      this.sayStatus(":skip", deviseYaml, ":yellow");
      return;
    }
    const defaultConfig: Translations = {
      en: {
        devise: {
          passwordless: {
            not_found_in_database: "Could not find a user for that email address",
            magic_link_sent:
              "A login link has been sent to your email address. Please follow the link to log in to your account.",
            magic_link_sent_paranoid:
              "If your account exists, you will receive an email with a login link. Please follow the link to log in to your account.",
          },
          failure: {
            magic_link_invalid: "Invalid or expired login link.",
          },
          mailer: {
            "magic-link": {
              subject: "Here's your magic login link ✨",
            },
          },
        },
      },
    };
    const mergedConfig = deepMerge(existingConfig, defaultConfig) as Translations;
    if (toYaml(existingConfig) === toYaml(mergedConfig)) {
      this.sayStatus(":identical", deviseYaml, ":blue");
    } else {
      await this.inRoot(async () => {
        await File.writeAsync(deviseYaml, this.forceDoubleQuoteYaml(toYaml(mergedConfig)));
      });
      this.sayStatus(":insert", deviseYaml, ":green");
    }
  }

  /** @internal */
  private forceDoubleQuoteYaml(yamlStr: string): string {
    const ast = JSON.stringify(
      (YAML.safeLoad(yamlStr) as Map<string, unknown>).get("en"),
      (_key, node: unknown) => (node instanceof Map ? Object.fromEntries(node) : node),
      2,
    ).replace(/^( *)"([A-Za-z_$][\w$]*)":/gm, "$1$2:");
    return `export const en: Record<string, unknown> = ${ast};\n`;
  }
}

await InstallGenerator.desc(
  "Creates default install and config files for the Devise magicLinkAuthenticatable strategy",
);
