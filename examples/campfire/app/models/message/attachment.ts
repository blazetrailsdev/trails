import { ActiveStorage } from "@blazetrails/activestorage";
import { defineModule, extend, included } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import { Trails } from "@blazetrails/trailties";
import type { Message } from "../message.ts";

export const THUMBNAIL_MAX_WIDTH = 1200;
export const THUMBNAIL_MAX_HEIGHT = 800;

// Decoding a picture, or a video's frame, costs in proportion to its pixels, however small the file. The largest
// phone photos have 200 million.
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
      base.hasOneAttached("attachment", (attachable) => {
        attachable.variant("thumb", { resizeToLimit: [THUMBNAIL_MAX_WIDTH, THUMBNAIL_MAX_HEIGHT] });
        attachable.variant("poster", {
          format: "webp",
          resizeToLimit: [THUMBNAIL_MAX_WIDTH, THUMBNAIL_MAX_HEIGHT],
        });
      });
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
    async ensureAttachmentAnalyzed(this: Message): Promise<void> {
      if (this.attachment.isAttached()) await this.attachment.analyze();
    },

    // A file that ffmpeg or libvips can't decode is still the message: post it without a preview.
    async processAttachmentThumbnail(this: Message): Promise<void> {
      if (this.isTooManyPixelsToPreview()) return;

      try {
        if (this.attachment.isVideo()) {
          await this.attachment.preview("poster").processed();
        } else if (this.attachment.isRepresentable()) {
          await this.attachment.representation("thumb").processed();
        }
      } catch (error) {
        const isPreviewError = error instanceof ActiveStorage.PreviewError;
        const isVipsError = (error as Error)?.constructor?.name === "VipsError";
        if (!isPreviewError && !isVipsError) throw error;
        Trails.logger?.warn(
          `Posted ${this.attachment.filename} without a preview: ${(error as Error).constructor.name}: ${String((error as Error).message).split("\n")[0]}`,
        );
      }
    },

    // Without a size, the analyzer couldn't read the file's header, and the previewer wouldn't either.
    isTooManyPixelsToPreview(this: Message): boolean | null {
      if (this.attachment.isImage() || this.attachment.isVideo()) {
        const metadata = this.attachment.metadata as Record<string, number | undefined>;
        const width = metadata["width"];
        const height = metadata["height"];
        return width == null || height == null || width * height > THUMBNAIL_MAX_PIXELS;
      }
      return null;
    },
  },
);
