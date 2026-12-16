import { Notifications } from "@blazetrails/activesupport";
import { UploadedFile } from "@blazetrails/rack-test";
import { ActionController } from "@blazetrails/actionpack";
import { Image } from "@blazetrails/mini-magick/image";
import {
  File,
  OpenSSL,
  StringIO,
  type Pathname,
  constSet,
  TopLevel,
} from "@blazetrails/ruby-compat";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { ActiveStorage, Transformers } from "../../lib/active-storage.js";
import type { ImageMagick as ImageMagickTransformer } from "../../lib/transformers/image-magick.js";
import type { Vips as VipsTransformer } from "../../lib/transformers/vips.js";
import type { Attachment } from "../../lib/app/models/active-storage/attachment.js";
import type { Many } from "../../lib/attached/many.js";
import type { One } from "../../lib/attached/one.js";
import { Blob } from "../../lib/app/models/active-storage/blob.js";
import { FixtureSet } from "../../lib/fixture-set.js";
import { Service } from "../../lib/service.js";
import type { DiskService } from "../../lib/service/disk-service.js";
import {
  gcsConfiguration,
  s3Configuration,
  SERVICE_CONFIGURATIONS,
} from "./service-configurations.js";
import { Base } from "@blazetrails/activerecord";
import type { AssociationProxy } from "@blazetrails/activerecord/associations/collection-proxy";

if (ActiveStorage.variantProcessor === "vips") {
  await rbFRequire(Transformers.loadPath, "active_storage/transformers/vips");
  ActiveStorage.variantTransformer = Transformers.Vips as typeof VipsTransformer;
} else {
  await rbFRequire(Transformers.loadPath, "active_storage/transformers/image_magick");
  ActiveStorage.variantTransformer = Transformers.ImageMagick as typeof ImageMagickTransformer;
}

export class User extends Base {
  declare name: string | null;
  declare private _recordCallbacks: boolean | undefined;
  declare callbackCounter: number | undefined;
  notificationSent: boolean | undefined;

  declare avatar: One & Pick<Attachment, "signedId" | "blob">;
  declare icon: One;
  declare coverPhoto: One;
  declare avatarAttachment: Attachment | null | Promise<Attachment | null>;
  declare avatarBlob: Blob | null | Promise<Blob | null>;
  declare avatarWithVariants: One;
  declare avatarWithPreprocessed: One;
  declare avatarWithConditionalPreprocessed: One;
  declare introVideo: One;
  declare namePronunciationAudio: One;
  declare resume: One;
  declare resumeWithPreprocessing: One;
  declare highlightsWithVariants: Many;
  declare highlightsWithPreprocessed: Many;
  declare highlightsWithConditionalPreprocessed: Many;
  declare setAvatar: (attachable: unknown) => Promise<void>;
  declare setCoverPhoto: (attachable: unknown) => Promise<void>;
  declare highlights: Many & Pick<AssociationProxy<Attachment>, "findBy">;
  declare favorites: Many;
  declare vlogs: Many;
  declare highlightsAttachments: Attachment[] | Promise<Attachment[]>;
  declare highlightsBlobs: { count(): Promise<number> };
  declare setHighlights: (attachables: unknown) => Promise<void>;
  declare setVlogs: (attachables: unknown) => Promise<void>;
  declare attachmentChanges: { [k: string]: unknown };

  static {
    this.validates("name", { presence: true });

    this.hasOneAttached("avatar");
    this.hasOneAttached("icon", { dependent: "purge" });
    this.hasOneAttached("coverPhoto", { dependent: false, service: "local" });
    this.hasOneAttached("avatarWithVariants", {}, (attachable) => {
      attachable.variant("thumb", { resizeToLimit: [100, 100] });
    });
    this.hasOneAttached("avatarWithPreprocessed", {}, (attachable) => {
      attachable.variant("bool", { resizeToLimit: [1, 1], preprocessed: true });
    });
    this.hasOneAttached("avatarWithConditionalPreprocessed", {}, (attachable) => {
      attachable.variant("proc", {
        resizeToLimit: [2, 2],
        preprocessed: (user: User) => user.name === "transform via proc",
      });
      attachable.variant("method", {
        resizeToLimit: [3, 3],
        preprocessed: ":isShouldPreprocessed",
      });
    });
    this.hasOneAttached("introVideo");
    this.hasOneAttached("namePronunciationAudio");

    this.hasManyAttached("highlights");
    this.hasManyAttached("favorites", { dependent: "purge" });
    this.hasManyAttached("vlogs", { dependent: false, service: "local" });
    this.hasManyAttached("highlightsWithVariants", {}, (attachable) => {
      attachable.variant("thumb", { resizeToLimit: [100, 100] });
    });
    this.hasManyAttached("highlightsWithPreprocessed", {}, (attachable) => {
      attachable.variant("bool", { resizeToLimit: [1, 1], preprocessed: true });
    });
    this.hasManyAttached("highlightsWithConditionalPreprocessed", {}, (attachable) => {
      attachable.variant("proc", {
        resizeToLimit: [2, 2],
        preprocessed: (user: User) => user.name === "transform via proc",
      });
      attachable.variant("method", {
        resizeToLimit: [3, 3],
        preprocessed: ":isShouldPreprocessed",
      });
    });
    this.hasOneAttached("resume", {}, (attachable) => {
      attachable.variant("preview", { resizeToFill: [400, 400] });
    });
    this.hasOneAttached("resumeWithPreprocessing", {}, (attachable) => {
      attachable.variant("preview", { resizeToFill: [400, 400], preprocessed: true });
    });

    this.afterCommit((user: User) => user.incrementCallbackCounter());
    this.afterUpdateCommit((user: User) => user.notify());

    this.acceptsNestedAttributesFor("highlightsAttachments", { allowDestroy: true });
  }

  get recordCallbacks(): boolean | undefined {
    return this._recordCallbacks;
  }

  set recordCallbacks(value: boolean | undefined) {
    this._recordCallbacks = value;
  }

  isShouldPreprocessed(): boolean {
    return this.name === "transform via method";
  }

  incrementCallbackCounter(): void {
    if (this.recordCallbacks) {
      this.callbackCounter ??= 0;
      this.callbackCounter += 1;
    }
  }

  async notify(): Promise<void> {
    if ((await this.highlightsAttachments).some((a) => a.isPreviouslyNewRecord())) {
      this.notificationSent = true;
    }
  }
}
constSet(TopLevel, "User", User);

export class SpecialUser extends User {}
constSet(TopLevel, "SpecialUser", SpecialUser);

export class Group extends Base {
  declare avatar: One;
  declare users: AssociationProxy<User>;

  static {
    this.hasOneAttached("avatar");
    this.hasMany("users", { autosave: true });

    this.acceptsNestedAttributesFor("users");
  }
}
constSet(TopLevel, "Group", Group);

export { SERVICE_CONFIGURATIONS };

FixtureSet.fileFixturePath = File.expandPath("../fixtures/files", import.meta.dirname);

/** @noRailsEquivalent PERMANENT */
export function offlineServiceConfigurations(): Record<string, Record<string, unknown>> {
  return {
    s3: s3Configuration("trails-private"),
    gcs: gcsConfiguration("trails-private"),
  };
}

export function fileFixture(fixtureName: string): Pathname {
  return new FixtureSet().fileFixture(fixtureName);
}

export async function createBlob({
  key = null,
  data = "Hello world!",
  filename = "hello.txt",
  contentType = "text/plain",
  identify = true,
  serviceName = null,
  record = null,
}: {
  key?: string | null;
  data?: string;
  filename?: string;
  contentType?: string | null;
  identify?: boolean;
  serviceName?: string | null;
  record?: unknown;
} = {}): Promise<Blob> {
  return await Blob.createAndUploadBang({
    key: key,
    io: new StringIO(data),
    filename: filename,
    contentType: contentType,
    identify: identify,
    serviceName: serviceName,
    record: record,
  });
}

export function buildBlobAfterUnfurling({
  key = null,
  data = "Hello world!",
  filename = "hello.txt",
  contentType = "text/plain",
  identify = true,
  record = null,
}: {
  key?: string | null;
  data?: string;
  filename?: string;
  contentType?: string | null;
  identify?: boolean;
  record?: unknown;
} = {}): Blob {
  return Blob.buildAfterUnfurling({
    key: key,
    io: new StringIO(data),
    filename: filename,
    contentType: contentType,
    identify: identify,
    record: record,
  });
}

export async function createFileBlob({
  filename = "racecar.jpg",
  fixture = filename,
  contentType = "image/jpeg",
  identify = true,
  metadata = null,
  serviceName = null,
  record = null,
}: {
  key?: string | null;
  filename?: string;
  fixture?: string;
  contentType?: string | null;
  identify?: boolean;
  metadata?: { [k: string]: unknown } | null;
  serviceName?: string | null;
  record?: unknown;
} = {}): Promise<Blob> {
  return await Blob.createAndUploadBang({
    io: fileFixture(fixture).open(),
    filename: filename,
    contentType: contentType,
    identify: identify,
    metadata: metadata,
    serviceName: serviceName,
    record: record,
  });
}

export async function createPlaylistBlob({
  referencing,
  filename,
  contentType,
}: {
  referencing: string;
  filename: string;
  contentType: string;
}): Promise<Blob> {
  const playlist = `#EXTM3U
#EXT-X-TARGETDURATION:10
#EXTINF:10,
file://${File.realpath(fileFixture(referencing).toString())}
#EXT-X-ENDLIST
`;

  return await createBlob({
    data: playlist,
    filename: filename,
    contentType: contentType,
    identify: false,
  });
}

export async function createBlobBeforeDirectUpload({
  key = null,
  filename = "hello.txt",
  byteSize,
  checksum,
  contentType = "text/plain",
  record = null,
}: {
  key?: string | null;
  filename?: string;
  byteSize: number;
  checksum: string;
  contentType?: string | null;
  record?: unknown;
}): Promise<Blob> {
  return await Blob.createBeforeDirectUploadBang({
    key: key,
    filename: filename,
    byteSize: byteSize,
    checksum: checksum,
    contentType: contentType,
    record: record,
  });
}

export async function directlyUploadFileBlob({
  filename = "racecar.jpg",
  contentType = "image/jpeg",
  record = null,
}: { filename?: string; contentType?: string | null; record?: unknown } = {}): Promise<Blob> {
  const file = fileFixture(filename);
  const byteSize = file.size();
  const checksum = (await OpenSSL.Digest.MD5.file(file)).base64digest();

  const blob = await createBlobBeforeDirectUpload({
    filename: filename,
    byteSize: byteSize,
    checksum: checksum,
    contentType: contentType,
    record: record,
  });
  const service = (Blob.service as (Service & { primary?: Service }) | null)!;
  await (service.primary ?? service).upload(blob.key, file.open());
  return blob;
}

export async function readImage(blobOrVariant: {
  service: Service;
  key: string | Promise<string | null>;
}) {
  return await Image.open(
    (blobOrVariant.service as DiskService).pathFor((await blobOrVariant.key)!),
  );
}

export async function extractMetadataFrom(blob: Blob) {
  await blob.analyze();
  return blob.metadata;
}

export function fixtureFileUpload(filename: string): UploadedFile {
  return new UploadedFile(fileFixture(filename));
}

export async function withService<T>(
  serviceName: string | null,
  block: () => T | Promise<T>,
): Promise<T> {
  const previousService = Blob.service;
  try {
    Blob.service = serviceName ? Blob.services.fetch(serviceName) : null;

    return await block();
  } finally {
    Blob.service = previousService;
  }
}

export async function withStrictLoadingByDefault<T>(block: () => T | Promise<T>): Promise<T> {
  const strictLoadingWas = Base.strictLoadingByDefault;
  try {
    Base.strictLoadingByDefault = true;
    return await block();
  } finally {
    Base.strictLoadingByDefault = strictLoadingWas;
  }
}

export async function withoutVariantTracking<T>(block: () => T | Promise<T>): Promise<T> {
  const variantTrackingWas = ActiveStorage.trackVariants;
  try {
    ActiveStorage.trackVariants = false;
    return await block();
  } finally {
    ActiveStorage.trackVariants = variantTrackingWas;
  }
}

export async function withRaiseOnOpenRedirects<T>(
  service: string,
  block: () => T | Promise<T>,
): Promise<T> {
  const oldRaiseOnOpenRedirects = ActionController.Base.raiseOnOpenRedirects;
  const oldService = Blob.service;
  try {
    ActionController.Base.raiseOnOpenRedirects = true;
    Blob.service = Service.configure(service, SERVICE_CONFIGURATIONS);
    return await block();
  } finally {
    ActionController.Base.raiseOnOpenRedirects = oldRaiseOnOpenRedirects;
    Blob.service = oldService;
  }
}

export function subscribeEventsFrom(name: string): unknown[] {
  const events: unknown[] = [];
  Notifications.subscribe(name, (event: unknown) => events.push(event));
  return events;
}

export const VIPS_MAGICK_LOADERS = Object.freeze([
  "VipsForeignLoadMagick",
  "VipsForeignLoadMagick7",
]);
export const VIPS_SVG_LOADERS = Object.freeze(["VipsForeignLoadSvg"]);

const { vips: Vips } = await import("@blazetrails/image-processing/vips");

export const VIPS_LOADERS_DISABLED_AT_BOOT = (() => {
  try {
    Vips.Image.newFromFile(File.expandPath("../fixtures/files/colors.bmp", import.meta.dirname));
    return false;
  } catch {
    return true;
  }
})();

export async function withVipsLoadersEnabled<T>(
  classNames: readonly string[],
  block: () => T | Promise<T>,
): Promise<T> {
  for (const className of classNames) Vips.operationBlock(className, false);

  try {
    return await block();
  } finally {
    for (const className of classNames) {
      Vips.operationBlock(className, VIPS_LOADERS_DISABLED_AT_BOOT);
    }
  }
}
