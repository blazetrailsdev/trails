import { Base } from "@blazetrails/activerecord";
import { writingRole } from "@blazetrails/activerecord/active-record";
import { isPresent } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { ActiveStorage } from "../../../active-storage.js";
import type { One } from "../../../attached/one.js";
import { Servable } from "./blob/servable.js";
import type { Blob } from "./blob.js";
import type { Filename } from "./filename.js";
import type { Variant } from "./variant.js";
import type { VariantWithRecord } from "./variant-with-record.js";
import { Variation } from "./variation.js";

class UnprocessedError extends StandardError {}

interface Presented {
  filename: Filename;
  contentType: string | null;
  key: string | null | Promise<string | null>;
  url(options?: Parameters<Blob["url"]>[0]): unknown;
  contentTypeForServing(): string | null;
  forcedDispositionForServing(): "attachment" | undefined;
  forciblyServeAsBinary(): boolean;
  isAllowedInline(): boolean;
  download(block?: (chunk: Uint8Array) => unknown): Promise<Uint8Array | void | null>;
}

export class Preview {
  static readonly UnprocessedError = UnprocessedError;

  readonly blob: Blob;
  readonly variation: Variation;

  constructor(blob: Blob, variationOrVariationKey: Parameters<typeof Variation.wrap>[0]) {
    this.blob = blob;
    this.variation = Variation.wrap(variationOrVariationKey);
  }

  get filename(): Promise<Filename> {
    return this.presentation().then((presentation) => presentation.filename);
  }

  get contentType(): Promise<string | null> {
    return this.presentation().then((presentation) => presentation.contentType);
  }

  async processed(): Promise<this> {
    if (!(await this.isProcessed())) await this.process();
    if (this.isVariant()) await this.variant().processed();
    return this;
  }

  get image(): One {
    return this.blob.previewImage;
  }

  async url(options: Parameters<Blob["url"]>[0] = {}): Promise<unknown> {
    if (await this.isProcessed()) {
      return await (await this.presentation()).url(options);
    } else {
      throw new UnprocessedError();
    }
  }

  async key(): Promise<string | null> {
    if (await this.isProcessed()) {
      return await (
        await this.presentation()
      ).key;
    } else {
      throw new UnprocessedError();
    }
  }

  async download(block?: (chunk: Uint8Array) => unknown): Promise<Uint8Array | void | null> {
    if (await this.isProcessed()) {
      return await (await this.presentation()).download(block);
    } else {
      throw new UnprocessedError();
    }
  }

  /**
   * @internal
   * @inventedArm load — PERMANENT
   */
  private async isProcessed(): Promise<boolean> {
    await this.image.load();
    await (
      await this.image.attachment
    )?.blob;
    return this.image.isAttached();
  }

  /** @internal */
  private async process(): Promise<void> {
    await this.previewer().preview({ serviceName: this.blob.service_name }, async (attachable) => {
      await Base.connectedTo({ role: writingRole() }, async () => {
        await this.image.attach(attachable);
      });
    });
  }

  /** @internal */
  private variant(): Variant | VariantWithRecord {
    return this.image.variant(this.variation)!;
  }

  async contentTypeForServing(): Promise<string | null> {
    return (await this.presentation()).contentTypeForServing();
  }

  async forcedDispositionForServing(): Promise<"attachment" | undefined> {
    return (await this.presentation()).forcedDispositionForServing();
  }

  /** @internal */
  async forciblyServeAsBinary(): Promise<boolean> {
    return (await this.presentation()).forciblyServeAsBinary();
  }

  /** @internal */
  async isAllowedInline(): Promise<boolean> {
    return (await this.presentation()).isAllowedInline();
  }

  /** @internal */
  private isVariant(): boolean {
    return isPresent(this.variation.transformations);
  }

  /**
   * @internal
   * @inventedArm load — PERMANENT
   */
  private async presentation(): Promise<Presented> {
    await this.image.load();
    await (
      await this.image.attachment
    )?.blob;
    return this.isVariant() ? await this.variant().processed() : (this.image as One & Presented);
  }

  /** @internal */
  private previewer() {
    return new (this.previewerClass())(this.blob);
  }

  /** @internal */
  private previewerClass() {
    return ActiveStorage.previewers.find((klass) => klass.isAccept(this.blob))!;
  }
}

include(Preview, Servable);
