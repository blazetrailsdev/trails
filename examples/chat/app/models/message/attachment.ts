import { rbModName } from "@blazetrails/ruby-compat/object";
import { ActiveStorage } from "@blazetrails/activestorage";
import { defineModule, extend, included } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import { Trails } from "@blazetrails/trailties";
import type { Message } from "../message.ts";

export const THUMBNAIL_MAX_WIDTH = 1200;
export const THUMBNAIL_MAX_HEIGHT = 800;

export const THUMBNAIL_MAX_PIXELS = 250_000_000;

export const ClassMethods = {
  async createWithAttachmentBang(
    this: typeof Base,
    attributes: Record<string, unknown>,
  ): Promise<Message> {
    const message = (await this.createBang(attributes)) as Message;
    await message.processAttachment();
    return message;
  },
};

export const Attachment = defineModule(
  {
    THUMBNAIL_MAX_WIDTH,
    THUMBNAIL_MAX_HEIGHT,
    THUMBNAIL_MAX_PIXELS,

    [included](base: typeof Base): void {
      base.hasOneAttached(
        "attachment",
        undefined,
        (attachable: { variant(name: string, options: object): void }) => {
          attachable.variant("thumb", {
            resizeToLimit: [THUMBNAIL_MAX_WIDTH, THUMBNAIL_MAX_HEIGHT],
          });
          attachable.variant("poster", {
            format: "webp",
            resizeToLimit: [THUMBNAIL_MAX_WIDTH, THUMBNAIL_MAX_HEIGHT],
          });
        },
      );
      extend(base, ClassMethods);
    },

    isAttachment(this: Message): boolean {
      return this.attachment.isAttached();
    },

    async processAttachment(this: Message): Promise<void> {
      await this.ensureAttachmentAnalyzed();
      await this.processAttachmentThumbnail();
    },
  },
  undefined,
  {
    /** @internal */
    async ensureAttachmentAnalyzed(this: Message): Promise<void> {
      await this.attachment.load();
      await this.attachment.analyze();
    },

    /** @internal */
    async processAttachmentThumbnail(this: Message): Promise<void> {
      if (this.isTooManyPixelsToPreview()) return;

      try {
        if (this.attachment.isVideo()) {
          await (
            this.attachment.preview("poster") as { processed(): Promise<unknown> }
          ).processed();
        } else if (this.attachment.isRepresentable()) {
          await (
            this.attachment.representation("thumb") as { processed(): Promise<unknown> }
          ).processed();
        }
      } catch (error) {
        const isPreviewError = error instanceof ActiveStorage.PreviewError;
        const isVipsError =
          error instanceof
          (globalThis as unknown as { WebAssembly: { Exception: typeof Error } }).WebAssembly
            .Exception;
        if (!isPreviewError && !isVipsError) throw error;
        Trails.logger?.warn(
          `Posted ${this.attachment.filename} without a preview: ${isVipsError ? "Vips::Error" : rbModName((error as Error).constructor)}: ${String([Reflect.get(error, "message")].flat().at(-1)).split("\n")[0]}`,
        );
      }
    },

    /** @internal */
    isTooManyPixelsToPreview(this: Message): boolean | null {
      if (this.attachment.isImage() || this.attachment.isVideo()) {
        const [width, height] = (
          this.attachment.metadata as unknown as {
            valuesAt(...keys: string[]): (number | undefined)[];
          }
        ).valuesAt("width", "height");
        return width == null || height == null || width * height > Attachment.THUMBNAIL_MAX_PIXELS;
      }
      return null;
    },
  },
);
