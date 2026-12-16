import type { VariantWithRecord } from "./variant-with-record.js";
import type { Variant } from "./variant.js";
import type { Variation } from "./variation.js";
import { type Base } from "@blazetrails/activerecord";
import { delegateMissingTo, DelegationError, runLoadHooks } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import "../../../reflection.js";
import { ActiveStorage } from "../../../active-storage.js";
import type { Blob } from "./blob.js";
import type { NamedVariant } from "./named-variant.js";
import { Record } from "./record.js";

type Transformations = string | Variation | { [k: string]: NonNullable<unknown> | null };

interface AttachmentReflection {
  options?: { dependent?: unknown };
  namedVariants?: { [k: string]: NamedVariant };
}

interface AttachedBlob extends Blob {
  isAnalyzed(): unknown;
  analyzeLater(): Promise<void>;
}

type AttachedRecord = Base & {
  attachmentReflections: { [k: string]: AttachmentReflection | undefined };
};

export class Attachment extends Record {
  declare name: string;
  declare blob_id: number | string;
  declare record: AttachedRecord | null | Promise<AttachedRecord | null>;
  declare blob: AttachedBlob | null | Promise<AttachedBlob | null>;
  declare static withAllVariantRecords: () => unknown;

  static {
    this.belongsTo("record", { polymorphic: true, touch: ActiveStorage.touchAttachmentRecords });
    this.belongsTo("blob", { className: "Blob", autosave: true, inverseOf: "attachments" });

    this.afterCreateCommit(":mirrorBlobLater", ":analyzeBlobLater", ":transformVariantsLater");
    this.afterDestroyCommit(":purgeDependentBlob");

    this.scope("withAllVariantRecords", function () {
      return this.includes({
        blob: {
          variantRecords: { imageAttachment: "blob" },
          previewImageAttachment: { blob: { variantRecords: { imageAttachment: "blob" } } },
        },
      });
    });
  }

  async purge(): Promise<void> {
    await this.transaction(async () => {
      await this.delete();
      const record = await this.record;
      if (record?.isPersisted()) await record.touch();
    });
    await (await this.blob)?.purge();
  }

  async purgeLater(): Promise<void> {
    await this.transaction(async () => {
      await this.delete();
      const record = await this.record;
      if (record?.isPersisted()) await record.touch();
    });
    await (await this.blob)?.purgeLater();
  }

  override signedId(options: Parameters<Blob["signedId"]>[0] = {}): string {
    if (this.blob_id != null && !this.association("blob").isLoaded()) {
      const { purpose = "blob_id", expiresIn, expiresAt } = options;
      const klass = ActiveStorage.Blob!;
      return klass.signedIdVerifier.generate(this.blob_id, {
        expiresIn,
        expiresAt,
        purpose: klass.combineSignedIdPurposes(purpose),
      });
    }
    const blob = this.blob as AttachedBlob | null;
    if (blob == null) throw DelegationError.nilTarget("signedId", "blob");
    return blob.signedId(options);
  }

  variant(transformations: Transformations): Variant | VariantWithRecord {
    transformations = this.transformationsByName(transformations);
    return (this.blob as AttachedBlob).variant(transformations);
  }

  preview(transformations: Transformations): unknown {
    transformations = this.transformationsByName(transformations);
    return (this.blob as AttachedBlob).preview(transformations);
  }

  representation(transformations: Transformations): unknown {
    transformations = this.transformationsByName(transformations);
    return (this.blob as AttachedBlob).representation(transformations);
  }

  /** @internal */
  private async analyzeBlobLater(): Promise<void> {
    const blob = (await this.blob)!;
    if (!blob.isAnalyzed()) await blob.analyzeLater();
  }

  /** @internal */
  private async mirrorBlobLater(): Promise<void> {
    await (await this.blob)!.mirrorLater();
  }

  /** @internal */
  private async transformVariantsLater(): Promise<void> {
    const record = await this.record;
    const preprocessedVariations = Object.values(this.namedVariants())
      .filter((namedVariant) => namedVariant.isPreprocessed(record))
      .map((namedVariant) => namedVariant.transformations);

    const blob = (await this.blob)!;
    if (
      (await blob.isPreviewImageNeededBeforeProcessingVariants()) &&
      preprocessedVariations.length > 0
    ) {
      await blob.createPreviewImageLater(preprocessedVariations);
    } else {
      for (const transformations of preprocessedVariations) {
        await blob.preprocessed(transformations);
      }
    }
  }

  /** @internal */
  private async purgeDependentBlob(): Promise<void> {
    const dependent = await this.dependent();
    if (dependent === "purge_later") {
      await (await this.blob)?.purgeLater();
    } else if (dependent === "purge") {
      await (await this.blob)?.purge();
    }
  }

  /** @internal */
  private async dependent(): Promise<unknown> {
    const record = (await this.record)!;
    const options = record.attachmentReflections[this.name]?.options;
    return options == null ? null : fetch(options, "dependent", null);
  }

  /** @internal */
  private namedVariants(): { [k: string]: NamedVariant } {
    const record = this.record as AttachedRecord;
    return record.attachmentReflections[this.name]?.namedVariants ?? {};
  }

  /** @internal */
  private transformationsByName(
    transformations: Transformations,
  ): Exclude<Transformations, string> {
    if (typeof transformations === "string") {
      const variantName = transformations;
      return fetch<NamedVariant>(
        this.namedVariants(),
        variantName,
        block(() => {
          const recordModelName = (this.record as AttachedRecord).toModel().modelName.name;
          throw new ArgumentError(
            `Cannot find variant :${variantName} for ${recordModelName}#${this.name}`,
          );
        }),
      ).transformations;
    } else {
      return transformations;
    }
  }
}

delegateMissingTo.call(Attachment, "blob");

ActiveStorage.Attachment = Attachment;

runLoadHooks("active_storage_attachment", Attachment);
