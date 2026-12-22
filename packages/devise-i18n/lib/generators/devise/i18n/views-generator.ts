/* eslint-disable @typescript-eslint/no-empty-object-type */
import "../../../constants.devise-i18n-views-generator.generated.js";
import { dasherize, pluralize, presence, underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { include, included, type Included } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

interface ViewPathTemplatesHost extends Base {
  scope: string | null;
  options: Base["options"] & { views?: string[] };
  _defaultTargetPath?: string;
  _pluralScope?: string | null;
  defaultTargetPath(): string;
  pluralScope(): string | null;
  viewDirectory(name: string, targetPath?: string | null): Promise<void>;
}

export const ViewPathTemplates = {
  async copyViews(this: ViewPathTemplatesHost): Promise<void> {
    if (this.options.views) {
      for (const directory of this.options.views) {
        await this.viewDirectory(directory);
      }
    } else {
      await this.viewDirectory("confirmations");
      await this.viewDirectory("passwords");
      await this.viewDirectory("registrations");
      await this.viewDirectory("sessions");
      await this.viewDirectory("unlocks");
    }
  },

  /** @internal */
  async viewDirectory(
    this: ViewPathTemplatesHost,
    name: string,
    targetPath: string | null = null,
  ): Promise<void> {
    await this.directory(
      name,
      targetPath ?? `${this.defaultTargetPath()}/${name}`,
      (bytes: Uint8Array) => {
        const content = new TextDecoder().decode(bytes);
        if (this.scope != null) {
          return content.replaceAll("devise/shared", `${this.pluralScope()}/shared`);
        } else {
          return content;
        }
      },
    );
  },

  /** @internal */
  defaultTargetPath(this: ViewPathTemplatesHost): string {
    return (this._defaultTargetPath ??= `app/views/${this.pluralScope() ?? "devise"}`);
  },

  /** @internal */
  pluralScope(this: ViewPathTemplatesHost): string | null {
    return (this._pluralScope ??=
      presence(this.scope) && pluralize(dasherize(underscore(this.scope!))));
  },

  /** @missingRailsCall public_task — PERMANENT */
  [included](base: unknown): void {
    const klass = base as typeof Base;
    klass.argument("scope", { required: false, default: null, desc: "The scope to copy views to" });

    klass.classOption("formBuilder", { aliases: "-b" });
    klass.classOption("views", {
      aliases: "-v",
      type: "array",
      desc: "Select specific view directories to generate (confirmations, passwords, registrations, sessions, unlocks, mailer)",
    });

    klass.methodAdded("copyViews");
  },
};

type Host = Included<typeof ViewPathTemplates> & { scope: string | null };

export interface SharedViewsGenerator extends Host {}

export class SharedViewsGenerator extends Base {
  static {
    include(this, ViewPathTemplates);
    Object.defineProperty(this, "name", { value: "Devise::I18n::SharedViewsGenerator" });
    this.sourceRoot(File.expandPath("../../../../app/views/devise", __dir__));
    this.hideBang();
  }

  async copyViews(): Promise<void> {
    await this.viewDirectory("shared");
  }
}

export interface FormForGenerator extends Host {}

export class FormForGenerator extends Base {
  static {
    include(this, ViewPathTemplates);
    Object.defineProperty(this, "name", { value: "Devise::I18n::FormForGenerator" });
    this.sourceRoot(File.expandPath("../../../../app/views/devise", __dir__));
    this.hideBang();
  }
}

export interface MailerViewsGenerator extends Host {}

export class MailerViewsGenerator extends Base {
  static {
    include(this, ViewPathTemplates);
    Object.defineProperty(this, "name", { value: "Devise::I18n::MailerViewsGenerator" });
    this.sourceRoot(File.expandPath("../../../../app/views/devise", __dir__));
    this.hideBang();
  }

  async copyViews(): Promise<void> {
    const views = (this.options as { views?: string[] }).views;
    if (!views || views.includes("mailer")) {
      await this.viewDirectory("mailer");
    }
  }
}

export class ViewsGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Devise::I18n::ViewsGenerator" });
    this.argument("scope", { required: false, default: null, desc: "The scope to copy views to" });

    const { invoke } = this as unknown as { invoke(...names: unknown[]): void };
    invoke.call(this, SharedViewsGenerator);
    invoke.call(this, MailerViewsGenerator);

    this.hookFor("formBuilder", {
      aliases: "-b",
      desc: "Form builder to be used",
      default: `i18n:${(TopLevel as Record<string, unknown>).SimpleForm !== undefined ? "simple-form-for" : "form-for"}`,
    });
  }
}

await SharedViewsGenerator.desc("Copies shared Devise views to your application.");
await FormForGenerator.desc("Copies default Devise views to your application.");
await MailerViewsGenerator.desc("Copies Devise mail tse views to your application.");
await ViewsGenerator.desc("Copies Devise views to your application.");
