/* eslint-disable @typescript-eslint/no-empty-object-type */
import "../../constants.devise-invitable-views-generator.generated.js";
import { ViewPathTemplates } from "@blazetrails/devise/generators/devise/views-generator";
import { File } from "@blazetrails/ruby-compat/file";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

type Host = Included<typeof ViewPathTemplates> & { scope: string | null };

export interface InvitationViewsGenerator extends Host {}

export class InvitationViewsGenerator extends Base {
  static {
    include(this, ViewPathTemplates);
    Object.defineProperty(this, "name", {
      value: "DeviseInvitable::Generators::InvitationViewsGenerator",
    });
  }

  async copyViews(): Promise<void> {
    await this.viewDirectory("invitations");
  }
}

export class SimpleFormForGenerator extends InvitationViewsGenerator {
  static {
    Object.defineProperty(this, "name", {
      value: "DeviseInvitable::Generators::SimpleFormForGenerator",
    });
    this.sourceRoot(File.expandPath("templates/simple-form-for", __dir__));
  }
}

export class FormForGenerator extends InvitationViewsGenerator {
  static {
    Object.defineProperty(this, "name", { value: "DeviseInvitable::Generators::FormForGenerator" });
    this.sourceRoot(File.expandPath("../../../app/views/devise", __dir__));
  }
}

export interface MailerViewsGenerator extends Host {}

export class MailerViewsGenerator extends Base {
  static {
    include(this, ViewPathTemplates);
    Object.defineProperty(this, "name", {
      value: "DeviseInvitable::Generators::MailerViewsGenerator",
    });
    this.sourceRoot(File.expandPath("../../../app/views/devise", __dir__));
    this.hideBang();
  }

  async copyViews(): Promise<void> {
    await this.viewDirectory("mailer");
  }
}

export class ViewsGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "DeviseInvitable::Generators::ViewsGenerator" });
    this.argument("scope", { required: false, default: null, desc: "The scope to copy views to" });

    (this as unknown as { invoke(...names: unknown[]): void }).invoke(MailerViewsGenerator);

    this.hookFor("formBuilder", {
      aliases: "-b",
      desc: "Form builder to be used",
      default:
        (TopLevel as Record<string, unknown>).SimpleForm !== undefined
          ? "simple-form-for"
          : "form-for",
    });
  }
}

await MailerViewsGenerator.desc("Copies Devise mail tse views to your application.");
await ViewsGenerator.desc("Copies all DeviseInvitable views to your application.");
