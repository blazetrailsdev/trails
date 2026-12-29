import { isBlank, TopLevel, type Duration } from "@blazetrails/activesupport";
import { Numeric } from "@blazetrails/activesupport/core-ext/numeric/bytes";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { IO } from "@blazetrails/ruby-compat/io";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type { Range } from "@blazetrails/ruby-compat/range";
import { ActiveStorage } from "../active-storage.js";
import { Current } from "../app/models/active-storage/current.js";
import { FileNotFoundError, IntegrityError, InvalidKeyError } from "../errors.js";
import type { Filename } from "../app/models/active-storage/filename.js";
import { Service } from "../service.js";

type UrlHelpers = Record<`${string}Url`, (...args: unknown[]) => string>;

export class DiskService extends Service {
  root: string;
  /** @internal */
  private _urlHelpers: UrlHelpers | undefined;

  constructor({ root, public: public_ = false }: Record<string, unknown>) {
    super();
    this.root = root as string;
    this.public = public_ as boolean;
  }

  override async upload(
    key: string,
    io: { read(): string | Uint8Array },
    { checksum = null }: { checksum?: string | null; [k: string]: unknown } = {},
  ): Promise<void> {
    await this.instrument("upload", { key: key, checksum: checksum }, async () => {
      await IO.copyStreamAsync(io, await this.makePathFor(key));
      if (checksum != null) await this.ensureIntegrityOf(key, checksum);
    });
  }

  override async download(key: string): Promise<Uint8Array>;
  override async download(key: string, block: (chunk: Uint8Array) => unknown): Promise<void>;
  override async download(
    key: string,
    block?: (chunk: Uint8Array) => unknown,
  ): Promise<Uint8Array | void>;
  override async download(
    key: string,
    block?: (chunk: Uint8Array) => unknown,
  ): Promise<Uint8Array | void> {
    if (block !== undefined) {
      return await this.instrument("streaming_download", { key: key }, async () => {
        await this.stream(key, block);
      });
    } else {
      return await this.instrument("download", { key: key }, async () => {
        try {
          return await IO.binreadAsync(this.pathFor(key));
        } catch (error) {
          if (error instanceof Errno.ENOENT) throw new FileNotFoundError();
          throw error;
        }
      });
    }
  }

  override async downloadChunk(key: string, range: Range<number>): Promise<Uint8Array> {
    return await this.instrument("download_chunk", { key: key, range: range }, async () => {
      try {
        return await File.openAsync(this.pathFor(key), "rb", async (file) => {
          file.seek(range.begin!);
          return (await file.readAsync(Number(range.size())))!;
        });
      } catch (error) {
        if (error instanceof Errno.ENOENT) throw new FileNotFoundError();
        throw error;
      }
    });
  }

  override async delete(key: string): Promise<void> {
    await this.instrument("delete", { key: key }, async () => {
      try {
        await File.deleteAsync(this.pathFor(key));
      } catch (error) {
        if (!(error instanceof Errno.ENOENT)) throw error;
      }
    });
  }

  override async deletePrefixed(prefix: string): Promise<void> {
    await this.instrument("delete_prefixed", { prefix: prefix }, async () => {
      let prefixPath = this.pathFor(prefix);

      if (prefix.endsWith("/")) prefixPath += "/";

      const escaped = this.escapeGlobMetacharacters(prefixPath);
      for (const path of await Dir.globAsync(`${escaped}*`)) {
        await FileUtils.rmRfAsync(path);
      }
    });
  }

  override async isExist(key: string): Promise<boolean> {
    return await this.instrument("exist", { key: key }, async (payload) => {
      const answer = await File.isExistAsync(this.pathFor(key));
      payload.exist = answer;
      return answer;
    });
  }

  override async urlForDirectUpload(
    key: string,
    {
      expiresIn,
      contentType,
      contentLength,
      checksum,
    }: {
      expiresIn: unknown;
      contentType: string;
      contentLength: number;
      checksum: string;
      customMetadata?: Record<string, unknown>;
    },
  ): Promise<string> {
    return await this.instrument("url", { key: key }, async (payload) => {
      const verifiedTokenWithExpiration = ActiveStorage.verifier.generate(
        {
          key: key,
          content_type: contentType,
          content_length: contentLength,
          checksum: checksum,
          service_name: this.name,
        },
        { expiresIn: expiresIn as Duration | null, purpose: "blob_token" },
      );

      const generatedUrl = this.urlHelpers().updateTrailsDiskServiceUrl(
        verifiedTokenWithExpiration,
        this.urlOptions(),
      );
      payload.url = generatedUrl;
      return generatedUrl;
    });
  }

  override headersForDirectUpload(
    _key: string,
    { contentType }: { contentType: string; [k: string]: unknown },
  ): Record<string, string> {
    return { "Content-Type": contentType };
  }

  /**
   * @internal
   * @missingRailsRaise InvalidKeyError — PERMANENT
   */
  pathFor(key: string): string {
    if (isBlank(key)) {
      throw new InvalidKeyError("key is blank");
    }

    if (key.split("/").some((segment) => segment === "." || segment === "..")) {
      throw new InvalidKeyError("key has path traversal segments");
    }

    let path: string;
    try {
      path = File.expandPath(File.join(this.root, this.folderFor(key), key));
    } catch (error) {
      if (!(error instanceof ArgumentError)) throw error;
      throw new InvalidKeyError("key is an invalid string");
    }

    if (!path.startsWith(File.expandPath(this.root) + "/")) {
      throw new InvalidKeyError("key is outside of disk service root");
    }

    return path;
  }

  override async compose(
    sourceKeys: string[],
    destinationKey: string,
    _options: Record<string, unknown> = {},
  ): Promise<void> {
    await File.openAsync(await this.makePathFor(destinationKey), "w", async (destinationFile) => {
      for (const sourceKey of sourceKeys) {
        await File.openAsync(this.pathFor(sourceKey), "rb", async (sourceFile) => {
          await IO.copyStreamAsync(sourceFile, destinationFile);
        });
      }
    });
  }

  /** @internal */
  protected override privateUrl(
    key: string,
    {
      expiresIn,
      filename,
      contentType,
      disposition,
    }: {
      expiresIn?: unknown;
      filename?: Filename;
      contentType?: string | null;
      disposition?: string;
      [k: string]: unknown;
    },
  ): string {
    return this.generateUrl(key, {
      expiresIn: expiresIn,
      filename: filename!,
      contentType: contentType ?? null,
      disposition: disposition,
    });
  }

  /** @internal */
  protected override publicUrl(
    key: string,
    {
      filename,
      contentType = null,
      disposition = "attachment",
    }: {
      filename?: Filename;
      contentType?: string | null;
      disposition?: string;
      [k: string]: unknown;
    } = {},
  ): string {
    return this.generateUrl(key, {
      expiresIn: null,
      filename: filename!,
      contentType: contentType,
      disposition: disposition,
    });
  }

  /** @internal */
  private generateUrl(
    key: string,
    {
      expiresIn,
      filename,
      contentType,
      disposition,
    }: {
      expiresIn: unknown;
      filename: Filename;
      contentType: string | null;
      disposition: string | undefined;
    },
  ): string {
    const contentDisposition = this.contentDispositionWith({
      type: disposition,
      filename: filename,
    });
    const verifiedKeyWithExpiration = ActiveStorage.verifier.generate(
      {
        key: key,
        disposition: contentDisposition,
        content_type: contentType,
        service_name: this.name,
      },
      { expiresIn: expiresIn as Duration | null, purpose: "blob_key" },
    );

    if (isBlank(this.urlOptions())) {
      throw new ArgumentError(
        `Cannot generate URL for ${filename} using Disk service, please set ActiveStorage::Current.url_options.`,
      );
    }

    return this.urlHelpers().trailsDiskServiceUrl(verifiedKeyWithExpiration, {
      filename: filename,
      ...this.urlOptions(),
    });
  }

  /** @internal */
  private async stream(key: string, block: (chunk: Uint8Array) => unknown): Promise<void> {
    try {
      await File.openAsync(this.pathFor(key), "rb", async (file) => {
        let data: Uint8Array | null;
        while ((data = await file.readAsync(Numeric.megabytes(5))) != null) {
          await block(data);
        }
      });
    } catch (error) {
      if (error instanceof Errno.ENOENT) throw new FileNotFoundError();
      throw error;
    }
  }

  /** @internal */
  private folderFor(key: string): string {
    return [key.slice(0, 2), key.slice(2, 4)].join("/");
  }

  /** @internal */
  private escapeGlobMetacharacters(path: string): string {
    return path.replace(/[[\]*?{}\\]/g, (c) => `\\${c}`);
  }

  /** @internal */
  private async makePathFor(key: string): Promise<string> {
    const path = this.pathFor(key);
    await FileUtils.mkdirPAsync(File.dirname(path));
    return path;
  }

  /** @internal */
  private async ensureIntegrityOf(key: string, checksum: string): Promise<void> {
    if ((await OpenSSL.Digest.MD5.file(this.pathFor(key))).base64digest() !== checksum) {
      await this.delete(key);
      throw new IntegrityError();
    }
  }

  /** @internal */
  private urlHelpers(): UrlHelpers {
    return (this._urlHelpers ??= TopLevel.Trails!.application!.routes().urlHelpers());
  }

  /** @internal */
  private urlOptions(): Record<string, unknown> | null {
    return Current.urlOptions;
  }
}

Service.DiskService = DiskService;
