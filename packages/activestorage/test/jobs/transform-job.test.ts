import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertChanges, assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { TestCase } from "@blazetrails/activejob/test-case";
import type { TestHelper } from "@blazetrails/activejob/test-helper";
import "../support/database/setup.js";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { ActiveStorage, Transformers } from "../../lib/active-storage.js";
import type { NullTransformer } from "../../lib/transformers/null-transformer.js";
import type { One } from "../../lib/attached/one.js";
import type { Attachment } from "../../lib/app/models/active-storage/attachment.js";
import type { Blob } from "../../lib/app/models/active-storage/blob.js";
import { createBlob, createFileBlob } from "../support/test-helper.js";
import { TransformJob } from "../../lib/app/jobs/active-storage/transform-job.js";

class TransformJobTest extends TestCase {
  createsVariant(): void {}
}

type Processable = { isProcessed(): Promise<boolean> };

describe("ActiveStorage::TransformJobTest", { timeout: 30_000 }, () => {
  let blob: Blob;
  let t: TestHelper;

  beforeEach(async () => {
    ActiveStorage.verifier = new MessageVerifier("Testing");
    t = new TransformJobTest("createsVariant");
    await t.beforeSetup();
    blob = await createFileBlob();
  });

  afterEach(async () => {
    await t.afterTeardown();
  });

  it("creates variant", async () => {
    const transformations = { resizeToLimit: [100, 100] };

    await assertChanges(
      () => (blob.variant(transformations) as unknown as Processable).isProcessed(),
      null,
      { from: false, to: true },
      async () => {
        await t.performEnqueuedJobs({}, async () => {
          await TransformJob.performLater(blob, transformations);
        });
      },
    );
  });

  it("creates variant for previewable file", async () => {
    blob = await createFileBlob({ filename: "report.pdf", contentType: "application/pdf" });
    const transformations = { resizeToLimit: [100, 100] };

    await assertChanges(
      () => (blob.preview(transformations) as unknown as Processable).isProcessed(),
      null,
      { from: false, to: true },
      async () => {
        await t.performEnqueuedJobs({}, async () => {
          await TransformJob.performLater(blob, transformations);
        });
        await blob.reload();
      },
    );

    const image = blob.preview(transformations).image as One & Pick<Attachment, "variant">;
    await image.load();
    expect(
      await ((await image.variant(transformations)) as unknown as Processable).isProcessed(),
    ).toBeTruthy();
  });

  it("creates variant when untracked", async () => {
    const wasTracking = ActiveStorage.trackVariants;
    ActiveStorage.trackVariants = false;
    const transformations = { resizeToLimit: [100, 100] };

    try {
      await assertChanges(
        () => (blob.variant(transformations) as unknown as Processable).isProcessed(),
        null,
        { from: false, to: true },
        async () => {
          await t.performEnqueuedJobs({}, async () => {
            await TransformJob.performLater(blob, transformations);
          });
        },
      );
    } finally {
      ActiveStorage.trackVariants = wasTracking;
    }
  });

  it("ignores unrepresentable blob", async () => {
    const unrepresentableBlob = await createBlob({ contentType: "text/plain" });
    const transformations = { resizeToLimit: [100, 100] };

    await t.performEnqueuedJobs({}, async () => {
      await assertNothingRaised(async () => {
        await TransformJob.performLater(unrepresentableBlob, transformations);
      });
    });
  });

  it("null transformer returns original file", async () => {
    const wasTransformer = ActiveStorage.variantTransformer;
    await rbFRequire(Transformers.loadPath, "active_storage/transformers/null_transformer");
    ActiveStorage.variantTransformer = Transformers.NullTransformer as typeof NullTransformer;

    try {
      const transformations = { resizeToLimit: [100, 100] };
      await assertChanges(
        () => (blob.variant(transformations) as unknown as Processable).isProcessed(),
        null,
        { from: false, to: true },
        async () => {
          await t.performEnqueuedJobs({}, async () => {
            await TransformJob.performLater(blob, transformations);
          });
        },
      );

      const original = await blob.download();
      const result = await (await blob.variant(transformations).processed()).download();
      expect(result).toEqual(original);
    } finally {
      ActiveStorage.variantTransformer = wasTransformer;
    }
  });
});
