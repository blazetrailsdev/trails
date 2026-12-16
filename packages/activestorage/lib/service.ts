import { Notifications, isPresent, presenceIn } from "@blazetrails/activesupport";
import { ContentDisposition } from "@blazetrails/actionpack";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbInspect, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import type { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import "./structured-event-subscriber.js";
import { Downloader } from "./downloader.js";
import { ActiveStorage } from "./active-storage.js";
import type { Filename } from "./app/models/active-storage/filename.js";
import type { Configurator } from "./service/configurator.js";
import type { DiskService } from "./service/disk-service.js";
import type { GCSService } from "./service/gcs-service.js";
import type { MirrorService } from "./service/mirror-service.js";
import type { S3Service } from "./service/s3-service.js";

export class Service {
  declare static Configurator: typeof Configurator;
  declare static DiskService: typeof DiskService;
  declare static MirrorService: typeof MirrorService;
  declare static GCSService: typeof GCSService;
  declare static S3Service: typeof S3Service;

  name: string | null = null;
  protected public: boolean | undefined;

  static configure(
    serviceName: string,
    configurations: Record<string, Record<string, unknown>>,
  ): Service {
    return Service.Configurator.build(serviceName, configurations);
  }

  /** @internal */
  static build(
    this: new (config: Record<string, unknown>) => Service,
    {
      configurator: _configurator,
      name,
      service: _service = null,
      ...serviceConfig
    }: { configurator: Configurator; name: string; service?: unknown; [k: string]: unknown },
  ): Service {
    const serviceInstance = new this(serviceConfig);
    serviceInstance.name = name;
    return serviceInstance;
  }

  async upload(
    _key: string,
    _io: unknown,
    _options: { checksum?: string | null; [k: string]: unknown } = {},
  ): Promise<void> {
    throw new NotImplementedError();
  }

  async updateMetadata(_key: string, _metadata: Record<string, unknown> = {}): Promise<void> {}

  async download(_key: string): Promise<Uint8Array>;
  async download(_key: string, _block: (chunk: Uint8Array) => unknown): Promise<void>;
  async download(_key: string, _block?: (chunk: Uint8Array) => unknown): Promise<Uint8Array | void>;
  async download(
    _key: string,
    _block?: (chunk: Uint8Array) => unknown,
  ): Promise<Uint8Array | void> {
    throw new NotImplementedError();
  }

  async downloadChunk(_key: string, _range: unknown): Promise<Uint8Array> {
    throw new NotImplementedError();
  }

  async open<T>(
    key: string,
    options: Parameters<Downloader["open"]>[1],
    block: (file: Tempfile) => T,
  ): Promise<Awaited<T>> {
    return await new Downloader(this).open(key, options, block);
  }

  async compose(
    _sourceKeys: string[],
    _destinationKey: string,
    _options: {
      filename?: Filename | null;
      contentType?: string | null;
      disposition?: string | null;
      customMetadata?: Record<string, unknown>;
    } = {},
  ): Promise<unknown> {
    throw new NotImplementedError();
  }

  async delete(_key: string): Promise<void> {
    throw new NotImplementedError();
  }

  async deletePrefixed(_prefix: string): Promise<void> {
    throw new NotImplementedError();
  }

  async isExist(_key: string): Promise<boolean> {
    throw new NotImplementedError();
  }

  async url(key: string, options: Record<string, unknown> = {}): Promise<string> {
    return await this.instrument("url", { key: key }, async (payload) => {
      let generatedUrl: string;
      if (this.isPublic()) {
        generatedUrl = await this.publicUrl(key, options);
      } else {
        generatedUrl = await this.privateUrl(key, options);
      }

      payload.url = generatedUrl;

      return generatedUrl;
    });
  }

  async urlForDirectUpload(
    _key: string,
    _options: {
      expiresIn: unknown;
      contentType: string;
      contentLength: number;
      checksum: string;
      customMetadata?: Record<string, unknown>;
    },
  ): Promise<string> {
    throw new NotImplementedError();
  }

  headersForDirectUpload(
    _key: string,
    _options: {
      filename: Filename;
      contentType: string;
      contentLength: number;
      checksum: string;
      customMetadata?: Record<string, unknown>;
    },
  ): Record<string, string> {
    return {};
  }

  isPublic(): boolean | undefined {
    return this.public;
  }

  /** @internal */
  inspect(): string {
    return `#<${rbModName(rbObjClass(this))}${isPresent(this.name) ? ` name=${rbInspect(this.name)}` : ""}>`;
  }

  /** @internal */
  protected privateUrl(_key: string, _options: Record<string, unknown>): string | Promise<string> {
    throw new NotImplementedError();
  }

  /** @internal */
  protected publicUrl(
    _key: string,
    _options: Record<string, unknown> = {},
  ): string | Promise<string> {
    throw new NotImplementedError();
  }

  /** @internal */
  protected customMetadataHeaders(_metadata: Record<string, unknown>): Record<string, string> {
    throw new NotImplementedError();
  }

  /** @internal */
  protected instrument<T>(
    operation: string,
    payload: Record<string, unknown> = {},
    block?: (payload: Record<string, unknown>) => T,
  ): T {
    return Notifications.instrument(
      `service_${operation}.active_storage`,
      { ...payload, service: this.serviceName() },
      block,
    ) as T;
  }

  /** @internal */
  protected serviceName(): string {
    return rbModName(this.constructor)!.split("::")[2].replaceAll("Service", "");
  }

  /** @internal */
  protected contentDispositionWith({
    type = "inline",
    filename,
  }: {
    type?: string;
    filename: Filename;
  }): string {
    const disposition = presenceIn(String(type), ["attachment", "inline"]) ?? "inline";
    return ContentDisposition.format({ disposition: disposition, filename: filename.sanitized() });
  }
}

ActiveStorage.Service = Service;
