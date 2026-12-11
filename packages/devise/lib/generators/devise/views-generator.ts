/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include ViewPathTemplates` (`views_generator.rb:62`); the class/interface merge is how a mixin surfaces on the type side. */
import "../../constants.devise-views-generator.generated.js";
import { pluralize, presence, underscore } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/trailties/generators";
import { File } from "@blazetrails/ruby-compat/file";
import { include, included, rbCallSuper, type Included } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

const __dir__ = import.meta.dirname;

interface ViewPathTemplatesHost extends Base {
  scope: string | null;
  options: Base["options"] & { views?: string[] };
  _targetPath?: string;
  _pluralScope?: string | null;
  targetPath(): string;
  pluralScope(): string | null;
  viewDirectory(name: string, targetPath?: string | null): Promise<void>;
}

export const ViewPathTemplates = {
  async copyViews(this: ViewPathTemplatesHost): Promise<void> {
    const views = (this.options as { views?: string[] }).views;
    if (views) {
      for (const directory of views) {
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
    _targetPath: string | null = null,
  ): Promise<void> {
    await this.directory(
      name,
      _targetPath ?? `${this.targetPath()}/${name}`,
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
  targetPath(this: ViewPathTemplatesHost): string {
    return (this._targetPath ??= `app/views/${this.pluralScope() ?? "devise"}`);
  },

  /** @internal */
  pluralScope(this: ViewPathTemplatesHost): string | null {
    if (this._pluralScope === undefined) {
      const scope = presence(this.scope);
      this._pluralScope = scope != null ? pluralize(underscore(scope)) : null;
    }
    return this._pluralScope;
  },

  /** @missingRailsCall public_task — PERMANENT */
  [included](base: unknown): void {
    const klass = base as typeof Base;
    klass.argument("scope", { required: false, default: null, desc: "The scope to copy views to" });

    klass.classOption("formBuilder", { aliases: "-b" });
    klass.classOption("markerb");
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
    Object.defineProperty(this, "name", { value: "Devise::Generators::SharedViewsGenerator" });
    this.sourceRoot(File.expandPath("../../../app/views/devise", __dir__));
    this.hideBang();
  }

  async copyViews(): Promise<void> {
    await this.viewDirectory("shared");
  }
}
include(SharedViewsGenerator, ViewPathTemplates);

export interface FormForGenerator extends Host {}

export class FormForGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Devise::Generators::FormForGenerator" });
    this.sourceRoot(File.expandPath("../../../app/views/devise", __dir__));
    this.hideBang();
  }
}
include(FormForGenerator, ViewPathTemplates);

export interface SimpleFormForGenerator extends Host {}

export class SimpleFormForGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Devise::Generators::SimpleFormForGenerator" });
    this.sourceRoot(File.expandPath("../templates/simple-form-for", __dir__));
    this.hideBang();
  }

  async copyViews(): Promise<void> {
    const views = (this.options as { views?: string[] }).views;
    if (views) {
      const index = views.indexOf("mailer");
      if (index !== -1) views.splice(index, 1);
    }
    await rbCallSuper(this, SimpleFormForGenerator.prototype.copyViews);
  }
}
include(SimpleFormForGenerator, ViewPathTemplates);

export interface TseGenerator extends Host {}

export class TseGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Devise::Generators::TseGenerator" });
    this.sourceRoot(File.expandPath("../../../app/views/devise", __dir__));
    this.hideBang();
  }

  async copyViews(): Promise<void> {
    const views = (this.options as { views?: string[] }).views;
    if (!views || views.includes("mailer")) {
      await this.viewDirectory("mailer");
    }
  }
}
include(TseGenerator, ViewPathTemplates);

export interface MarkerbGenerator extends Host {}

export class MarkerbGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Devise::Generators::MarkerbGenerator" });
    this.sourceRoot(File.expandPath("../templates", __dir__));
    this.hideBang();
  }

  async copyViews(): Promise<void> {
    const views = (this.options as { views?: string[] }).views;
    if (!views || views.includes("mailer")) {
      await this.viewDirectory("markerb", this.targetPath());
    }
  }

  targetPath(): string {
    return `app/views/${this.pluralScope() ?? "devise"}/mailer`;
  }
}
include(MarkerbGenerator, ViewPathTemplates);

export class ViewsGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Devise::Generators::ViewsGenerator" });
    this.argument("scope", { required: false, default: null, desc: "The scope to copy views to" });

    (this as unknown as { invoke(...names: unknown[]): void }).invoke(SharedViewsGenerator);

    this.hookFor("formBuilder", {
      aliases: "-b",
      desc: "Form builder to be used",
      default:
        (TopLevel as Record<string, unknown>).SimpleForm !== undefined
          ? "simple-form-for"
          : "form-for",
    });

    this.hookFor("markerb", {
      desc: "Generate markerb instead of tse mail views",
      default: (TopLevel as Record<string, unknown>).Markerb !== undefined,
      type: "boolean",
    });

    this.hookFor("tse", {
      desc: "Generate tse mail views",
      default: (TopLevel as Record<string, unknown>).Markerb === undefined,
      type: "boolean",
    });
  }
}

await SharedViewsGenerator.desc("Copies shared Devise views to your application.");
await FormForGenerator.desc("Copies default Devise views to your application.");
await SimpleFormForGenerator.desc("Copies simple form enabled views to your application.");
await TseGenerator.desc("Copies Devise mail tse views to your application.");
await MarkerbGenerator.desc("Copies Devise mail markerb views to your application.");
await ViewsGenerator.desc("Copies Devise views to your application.");
