import { describe, expect, it } from "vitest";
import {
  assertEventReported,
  withDebugEventReporting,
} from "@blazetrails/activesupport/testing/event-reporter-assertions";
import { Dir, StringIO } from "@blazetrails/ruby-compat";
import "./support/database/setup.js";
import type { Attachment } from "../lib/app/models/active-storage/attachment.js";
import type { Blob } from "../lib/app/models/active-storage/blob.js";
import type { Preview } from "../lib/app/models/active-storage/preview.js";
import type { One } from "../lib/attached/one.js";
import "../lib/structured-event-subscriber.js";
import { Service } from "../lib/service.js";
import "../lib/service/configurator.js";
import type { MirrorService } from "../lib/service/mirror-service.js";
import { User, createBlob, createFileBlob } from "./support/test-helper.js";

const blobOf = async (one: One): Promise<Blob> => (await (await one.attachment)!.blob)!;
const durationMs = (event: unknown) =>
  (event as { payload: { duration_ms: number } }).payload.duration_ms;

describe("ActiveStorage::StructuredEventSubscriberTest", { timeout: 30_000 }, () => {
  it("service_upload", async () => {
    const event = await assertEventReported(
      "active_storage.service_upload",
      { payload: { key: /.*/, checksum: /.*/ } },
      async () => {
        await User.createBang({
          name: "Test",
          avatar: { io: new StringIO(), filename: "avatar.jpg" },
        });
      },
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });

  it("service_download", async () => {
    const blob = await createBlob({ filename: "avatar.jpg" });
    const user = await User.createBang({ name: "Test", avatar: blob });

    const event = await assertEventReported(
      "active_storage.service_download",
      { payload: { key: (await blobOf(user.avatar)).key } },
      async () => {
        await (await blobOf(user.avatar)).download();
      },
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });

  it("service_streaming_download", async () => {
    const blob = await createBlob({ filename: "avatar.jpg" });
    const user = await User.createBang({ name: "Test", avatar: blob });

    const event = await assertEventReported(
      "active_storage.service_streaming_download",
      { payload: { key: (await blobOf(user.avatar)).key } },
      async () => {
        await (await blobOf(user.avatar)).download(() => {});
      },
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });

  it("preview", async () => {
    const blob = await createFileBlob({ filename: "cropped.pdf", contentType: "application/pdf" });
    const user = await User.createBang({ name: "Test", avatar: blob });
    const attachment = (await user.avatar.attachment) as Attachment;

    const event = await assertEventReported(
      "active_storage.preview",
      { payload: { key: (await blobOf(user.avatar)).key } },
      async () => {
        await (attachment.preview({ resizeToLimit: [640, 280] }) as Preview).processed();
      },
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });

  it("service_delete", async () => {
    const blob = await createBlob({ filename: "avatar.jpg" });
    const user = await User.createBang({ name: "Test", avatar: blob });

    const event = await assertEventReported(
      "active_storage.service_delete",
      { payload: { key: (await blobOf(user.avatar)).key } },
      async () => {
        await user.avatar.purge();
      },
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });

  it("service_delete_prefixed", async () => {
    const blob = await createFileBlob({ fixture: "colors.bmp" });
    const user = await User.createBang({ name: "Test", avatar: blob });

    const event = await assertEventReported(
      "active_storage.service_delete_prefixed",
      { payload: { prefix: /variants\/.*/ } },
      async () => {
        await user.avatar.purge();
      },
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });

  it("service_exist", async () => {
    const blob = await createBlob({ filename: "avatar.jpg" });
    const user = await User.createBang({ name: "Test", avatar: blob });
    const avatar = await blobOf(user.avatar);

    const event = await withDebugEventReporting(() =>
      assertEventReported(
        "active_storage.service_exist",
        { payload: { key: /.*/, exist: true } },
        async () => {
          await avatar.service.isExist(avatar.key);
        },
      ),
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });

  it("service_url", async () => {
    const blob = await createBlob({ filename: "avatar.jpg" });
    const user = await User.createBang({ name: "Test", avatar: blob });
    const avatar = await blobOf(user.avatar);

    const event = await withDebugEventReporting(() =>
      assertEventReported(
        "active_storage.service_url",
        { payload: { key: /.*/, url: /.*/ } },
        async () => {
          await avatar.url();
        },
      ),
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });

  it("service_mirror", async () => {
    const blob = await createBlob({ filename: "avatar.jpg" });

    const mirrorConfig = Object.fromEntries(
      [1, 2, 3].map((i) => [
        `mirror_${i}`,
        { service: "Disk", root: Dir.mktmpdir(`active_storage_tests_mirror_${i}`) },
      ]),
    );

    const config = {
      ...mirrorConfig,
      mirror: { service: "Mirror", primary: "primary", mirrors: Object.keys(mirrorConfig) },
      primary: { service: "Disk", root: Dir.mktmpdir("active_storage_tests_primary") },
    };

    const service = Service.configure("mirror", config) as MirrorService;
    await service.upload(blob.key, new StringIO(await blob.download()), {
      checksum: blob.checksum,
    });

    const event = await withDebugEventReporting(() =>
      assertEventReported(
        "active_storage.service_mirror",
        { payload: { key: /.*/, url: /.*/ } },
        async () => {
          await service.mirror(blob.key, { checksum: blob.checksum });
        },
      ),
    );

    expect(durationMs(event) > 0).toBeTruthy();
  });
});
