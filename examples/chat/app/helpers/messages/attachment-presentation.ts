import { type SafeBuffer } from "@blazetrails/activesupport";
import { safeJoin } from "@blazetrails/actionview";
import type { Message } from "../../models/message.ts";
import { THUMBNAIL_MAX_HEIGHT, THUMBNAIL_MAX_WIDTH } from "../../models/message/attachment.ts";

type Processable = { isProcessed(): Promise<boolean> };

interface Context {
  tag(): Record<
    string,
    {
      (...args: [...unknown[], (...a: never[]) => unknown]): Promise<SafeBuffer>;
      (...args: unknown[]): SafeBuffer;
    }
  >;
  linkTo: {
    (...args: [...unknown[], (...a: never[]) => unknown]): Promise<SafeBuffer>;
    (...args: unknown[]): SafeBuffer;
  };
  broadcastImageTag(image: unknown, options: Record<string, unknown>): Promise<SafeBuffer>;
  trailsBlobPath(blob: unknown, options?: Record<string, unknown>): string;
  urlFor(options: unknown): string;
}

export class AttachmentPresentation {
  private readonly message: Message;
  private readonly context: Context;

  constructor(message: Message, { context }: { context: Context }) {
    this.message = message;
    this.context = context;
  }

  async render(): Promise<SafeBuffer | null> {
    if (this.message.attachment.isAttached()) {
      if (this.message.attachment.isPreviewable() || this.message.attachment.isVariable()) {
        return await this.renderPreview();
      } else {
        return this.renderLink();
      }
    }
    return null;
  }

  private tag() {
    return this.context.tag();
  }

  private async renderPreview(): Promise<SafeBuffer> {
    if (this.message.attachment.isVideo()) {
      return await this.videoPreviewTag();
    } else if (
      await (this.message.attachment.representation("thumb") as Processable).isProcessed()
    ) {
      return this.lightboxedImagePreviewTag();
    } else {
      return this.renderLink();
    }
  }

  private async videoPreviewTag(): Promise<SafeBuffer> {
    const [width, height] = this.previewDimensions();
    const poster = await this.videoPosterUrl();

    return this.inlineMediaDimensionConstraints(width, height, () =>
      this.tag().video({
        src: this.context.trailsBlobPath(this.message.attachment),
        poster,
        controls: true,
        preload: "none",
        width: "100%",
        height: "100%",
        class: "message__attachment",
      }),
    );
  }

  private async videoPosterUrl(): Promise<string | null> {
    const poster = this.message.attachment.preview("poster") as Processable & {
      image: { variant(v: unknown): Processable };
      variation: unknown;
    };
    if (
      (await poster.isProcessed()) &&
      (await poster.image.variant(poster.variation).isProcessed())
    ) {
      return this.context.urlFor(poster);
    }
    return null;
  }

  private lightboxedImagePreviewTag(): Promise<SafeBuffer> {
    const [width, height] = this.previewDimensions();

    return this.inlineMediaDimensionConstraints(width, height, () =>
      this.lightboxLink(() =>
        this.context.broadcastImageTag(this.message.attachment.representation("thumb"), {
          width,
          height,
          class: "message__attachment",
          loading: "lazy",
        }),
      ),
    );
  }

  private inlineMediaDimensionConstraints(
    width: number | null,
    height: number | null,
    block: () => unknown,
  ): Promise<SafeBuffer> {
    if (width && height) {
      const aspectRatio = width / height;

      return this.tag().div(
        {
          class: "max-inline-size center flex overflow-clip",
          style: `width: ${width / 2}px; aspect-ratio: ${aspectRatio};`,
        },
        block,
      );
    } else {
      return this.tag().div({ class: "max-inline-size center overflow-clip" }, block);
    }
  }

  private previewDimensions(): [number | null, number | null] {
    const metadata = this.message.attachment.metadata as unknown as {
      get(key: string): number | undefined;
    };
    const width = metadata.get("width");
    const height = metadata.get("height");

    if (width == null || height == null) {
      return [null, null];
    } else if (width <= THUMBNAIL_MAX_WIDTH && height <= THUMBNAIL_MAX_HEIGHT) {
      return [width, height];
    } else {
      const widthFactor = THUMBNAIL_MAX_WIDTH / width;
      const heightFactor = THUMBNAIL_MAX_HEIGHT / height;
      const scaleFactor = Math.min(widthFactor, heightFactor);

      return [width * scaleFactor, height * scaleFactor];
    }
  }

  private async renderLink(): Promise<SafeBuffer> {
    return await this.tag().div({ class: "flex-inline align-center gap-half" }, async () =>
      safeJoin([
        await this.context.broadcastImageTag("common-file-text.svg", {
          size: 22,
          class: "colorize--black",
          aria: { hidden: "true" },
        }),
        this.tag().span(this.filename()),
        await this.downloadLink(),
        await this.shareButton(),
      ]),
    );
  }

  private lightboxLink(block: () => unknown): Promise<SafeBuffer> {
    return this.context.linkTo(
      this.context.trailsBlobPath(this.message.attachment),
      {
        class: "flex",
        data: {
          lightboxTarget: "image",
          action: "lightbox#open",
          lightboxUrlValue: this.downloadUrl(),
        },
      },
      null,
      block,
    );
  }

  private async downloadLink(): Promise<SafeBuffer> {
    return await this.context.linkTo(
      this.downloadUrl(),
      { class: "btn message__action-btn hide-in-ios-pwa", style: "--width: auto;" },
      null,
      async () =>
        safeJoin([
          await this.context.broadcastImageTag("download.svg", {
            aria: { hidden: "true" },
            size: 20,
          }),
          this.tag().span(`Download ${this.filename()}`, { class: "for-screen-reader" }),
        ]),
    );
  }

  private async shareButton(): Promise<SafeBuffer> {
    return await this.tag().button(
      {
        class: "btn message__action-btn",
        style: "--width: auto;",
        data: {
          controller: "web-share",
          action: "web-share#share",
          webShareFilesValue: this.downloadUrl(),
        },
      },
      async () =>
        safeJoin([
          await this.context.broadcastImageTag("share.svg", {
            aria: { hidden: "true" },
            size: 20,
          }),
          this.tag().span(`Share ${this.filename()}`, { class: "for-screen-reader" }),
        ]),
    );
  }

  private filename(): string {
    return String(this.message.attachment.filename);
  }

  private downloadUrl(): string {
    return this.context.trailsBlobPath(this.message.attachment, {
      disposition: "attachment",
      onlyPath: true,
    });
  }
}
