import "./constants.mailers-controller.generated.js";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { I18n, indexBy, toQuery } from "@blazetrails/activesupport";
import { AbstractController, ActionDispatch, Mime, MimeType } from "@blazetrails/actionpack";
import { ActionMailer, Preview } from "@blazetrails/actionmailer";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";
import { Trails } from "./trails.js";

type Message = Awaited<ReturnType<typeof Preview.call>>;
type Part = ReturnType<Message["allParts"]>[number];

export class MailersController extends ApplicationController {
  declare previews: (typeof Preview)[];
  declare pageTitle: string;
  /**
   * @missingRailsName preview — PERMANENT
   * @internal
   */
  declare _preview: typeof Preview;
  declare emailAction: string;
  declare email: Message;
  declare attachments: Hash<string, Part>;
  declare inlineAttachments: Hash<string, Part>;
  declare part: Part | Message | null | undefined;

  static override controllerPath(): string {
    return "trails/mailers";
  }

  async index(): Promise<void> {
    this.previews = await Preview.all();
    this.pageTitle = "Action Mailer Previews";
  }

  async download(): Promise<void> {
    this.emailAction = File.basename(this.params.get("path") as string);
    if (this._preview.isEmailExists(this.emailAction)) {
      this.email = await this._preview.call(this.emailAction, this.params);
      await this.sendData(this.email.toString(), { filename: `${this.emailAction}.eml` });
    } else {
      throw new AbstractController.ActionNotFound(
        `Email '${this.emailAction}' not found in ${rbModName(this._preview)}`,
      );
    }
  }

  async preview(): Promise<void> {
    if (this.params.get("path") === this._preview.previewName()) {
      this.pageTitle = `Action Mailer Previews for ${this._preview.previewName()}`;
      await this.render({ action: "mailer" });
    } else {
      this.emailAction = File.basename(this.params.get("path") as string);

      if (this._preview.isEmailExists(this.emailAction)) {
        this.pageTitle = `Mailer Preview for ${this._preview.previewName()}#${this.emailAction}`;
        this.email = await this._preview.call(this.emailAction, this.params);
        this.attachments = this.attachmentsFor(this.email).reject((_filename, attachment) =>
          attachment.isInline(),
        );
        this.inlineAttachments = this.attachmentsFor(this.email).select((_filename, attachment) =>
          attachment.isInline(),
        );

        if (this.params.get("part") != null) {
          const partType = MimeType.lookup(this.params.get("part") as string);

          let part;
          if ((part = this.findPart(partType))) {
            this.response.contentType = partType.toString();
            await this.render({
              plain: String(rbObjRespondTo(part, "decoded") ? part.decoded() : part),
            });
          } else {
            throw new AbstractController.ActionNotFound(
              `Email part '${partType}' not found in ${rbModName(this._preview)}#${this.emailAction}`,
            );
          }
        } else {
          this.part = this.findPreferredPart(
            this.request.format() as MimeType,
            Mime.get("html")!,
            Mime.get("text")!,
          );
          await this.render({ action: "email", layout: false, formats: [":html"] });
        }
      } else {
        throw new AbstractController.ActionNotFound(
          `Email '${this.emailAction}' not found in ${rbModName(this._preview)}`,
        );
      }
    }
  }

  /** @internal */
  private isShowPreviews(): boolean | null {
    return ActionMailer.Base.showPreviews;
  }

  /**
   * @internal
   * @missingRailsCall find — PERMANENT
   */
  private async findPreview(): Promise<void> {
    const candidates: string[] = [];
    const path = String(this.params.get("path") ?? "");
    for (const m of path.matchAll(/\/|$/g)) candidates.push(path.slice(0, m.index));
    let preview: string | undefined;
    for (const candidate of candidates) {
      if (await Preview.isExists(candidate)) {
        preview = candidate;
        break;
      }
    }

    if (preview != null) {
      this._preview = (await Preview.find(preview))!;
    } else {
      throw new AbstractController.ActionNotFound(
        `Mailer preview '${this.params.get("path")}' not found`,
      );
    }
  }

  /** @internal */
  private findPreferredPart(...formats: MimeType[]): Part | Message | null {
    for (const format of formats) {
      let part;
      if ((part = this.email.findFirstMimeType(format))) {
        return part;
      }
    }

    if (formats.some((f) => f.equals(this.email.mimeType()))) {
      return this.email;
    }
    return null;
  }

  /** @internal */
  private findPart(format: MimeType): Part | Message | null {
    let part;
    if ((part = this.email.findFirstMimeType(format))) {
      return part;
    } else if (format.equals(this.email.mimeType())) {
      return this.email;
    }
    return null;
  }

  /** @internal */
  private attachmentsFor(email: Message): Hash<string, Part> {
    return indexBy(
      (email.allParts() ?? []).filter((part) => part.isAttachment()),
      (attachment) =>
        String(
          rbObjRespondTo(attachment, "originalFilename")
            ? (attachment as Part & { originalFilename(): unknown }).originalFilename()
            : attachment.filename(),
        ),
    );
  }

  /** @internal */
  protected attachmentUrl(attachment: Part): string {
    return `data:application/octet-stream;charset=utf-8;base64,${Base64.encode64(attachment.body().decoded())}`;
  }

  /** @internal */
  protected partQuery(mimeType: string | null): string {
    return toQuery({ ...this.request.queryParameters, part: mimeType });
  }

  /** @internal */
  protected localeQuery(locale: string): string {
    return toQuery({ ...this.request.queryParameters, locale: locale });
  }

  /** @internal */
  private async setLocale<T>(block: () => Promise<T>): Promise<T> {
    return await I18n.withLocale(
      (this.params.get("locale") as string | null | undefined) ?? I18n.defaultLocale(),
      block,
    );
  }
}

/** @inventedArm rbFRequire — PERMANENT */
await rbFRequire(ActionDispatch.loadPath, "action_dispatch/middleware/debug_view");
MailersController.prependViewPath(ActionDispatch.DebugView.RESCUES_TEMPLATE_PATHS);

MailersController.aroundAction(":setLocale", { only: ["preview", "download"] });
MailersController.beforeAction(":findPreview", { only: ["preview", "download"] });
MailersController.beforeAction(":requireLocalBang", { unless: ":isShowPreviews" });

MailersController.helperMethod("attachmentUrl", "partQuery", "localeQuery");

MailersController.contentSecurityPolicy(false);

Trails.MailersController = MailersController;

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "trails/mailers/index": Pick<MailersController, "previews" | "pageTitle">;
    "trails/mailers/mailer": Pick<MailersController, "_preview" | "pageTitle">;
    "trails/mailers/email": Pick<
      MailersController,
      | "pageTitle"
      | "_preview"
      | "emailAction"
      | "email"
      | "attachments"
      | "inlineAttachments"
      | "part"
    > & {
      attachmentUrl: MailersController["attachmentUrl"];
      partQuery: MailersController["partQuery"];
      localeQuery: MailersController["localeQuery"];
    };
  }
}
