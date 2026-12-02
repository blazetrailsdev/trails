import "../constants.azure-storage-service.generated.js";
import {
  BlobSASPermissions,
  BlobServiceClient,
  generateBlobSASQueryParameters,
  RestError,
  SASQueryParameters,
  StorageSharedKeyCredential,
  type BlobSASSignatureValues,
  type BlobDownloadResponseParsed,
  type AppendBlobCreateResponse,
  type BlobGetPropertiesResponse,
  type ListBlobsFlatSegmentResponse,
  type UserDelegationKey,
} from "@azure/storage-blob";
import type { TokenCredential } from "@azure/identity";
import { isPresent, squish } from "@blazetrails/activesupport";
import { Numeric } from "@blazetrails/activesupport/core-ext/numeric/bytes";
import { Time } from "@blazetrails/date";
import { ArgumentError, type Range, RuntimeError } from "@blazetrails/ruby-compat";
import { ActiveStorage } from "../active-storage.js";
import "../deprecator.js";
import { FileNotFoundError, IntegrityError } from "../errors.js";
import type { Filename } from "../app/models/active-storage/filename.js";
import { Service } from "../service.js";

type UploadableIO = { read(): string | Uint8Array | null };
type UserDelegationSigner = { accountName: string; client: BlobServiceClient };

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
async function _forceEncodingBinary(response: BlobDownloadResponseParsed): Promise<Uint8Array> {
  if (response.blobBody !== undefined) {
    return new Uint8Array(await (await response.blobBody).arrayBuffer());
  }
  const chunks: Uint8Array[] = [];
  for await (const chunk of response.readableStreamBody as unknown as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
  }
  return new Uint8Array(await new globalThis.Blob(chunks as BlobPart[]).arrayBuffer());
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _defaultAzureCredential(): TokenCredential {
  let credential: TokenCredential | undefined;
  return {
    async getToken(scopes, options) {
      if (credential === undefined) {
        try {
          credential = new (await import("@azure/identity")).DefaultAzureCredential();
        } catch (error) {
          if ((error as { code?: unknown }).code !== "ERR_MODULE_NOT_FOUND") throw error;
          throw new RuntimeError(
            'Missing "@azure/identity", which an AzureStorage service without storage_access_key needs',
          );
        }
      }
      return await credential.getToken(scopes, options);
    },
  };
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _userDelegationKeys = new WeakMap<BlobServiceClient, UserDelegationKey>();

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
async function _userDelegationKey(
  client: BlobServiceClient,
  expiresOn: Date,
): Promise<UserDelegationKey> {
  let key = _userDelegationKeys.get(client);
  if (key === undefined || key.signedExpiresOn < expiresOn) {
    const startsOn = new Date();
    key = await client.getUserDelegationKey(
      startsOn,
      new Date(Math.max(expiresOn.getTime(), startsOn.getTime() + 24 * 60 * 60 * 1000)),
    );
    _userDelegationKeys.set(client, key);
  }
  return key;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
async function _signedQuery(
  values: Omit<BlobSASSignatureValues, "expiresOn"> & { expiresOn: string | null },
  signer: StorageSharedKeyCredential | UserDelegationSigner,
): Promise<string> {
  if (!(signer instanceof StorageSharedKeyCredential)) {
    if (values.expiresOn == null)
      throw new ArgumentError(
        "expires_in is required without storage_access_key: a user delegation key signs no SAS without an expiry",
      );
    const expiresOn = new Date(values.expiresOn);
    return generateBlobSASQueryParameters(
      { ...values, expiresOn: expiresOn },
      await _userDelegationKey(signer.client, expiresOn),
      signer.accountName,
    ).toString();
  }
  if (values.expiresOn != null) {
    return generateBlobSASQueryParameters(
      { ...values, expiresOn: new Date(values.expiresOn) },
      signer,
    ).toString();
  }
  const version = "2020-12-06";
  const permissions = values.permissions!.toString();
  const stringToSign = [
    permissions,
    "",
    "",
    `/blob/${signer.accountName}/${values.containerName}/${values.blobName}`,
    "",
    "",
    "",
    version,
    "b",
    "",
    "",
    "",
    values.contentDisposition ?? "",
    "",
    "",
    values.contentType ?? "",
  ].join("\n");
  return new SASQueryParameters(
    version,
    signer.computeHMACSHA256(stringToSign),
    permissions,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    "b",
    undefined,
    values.contentDisposition,
    undefined,
    undefined,
    values.contentType,
  ).toString();
}

export class AzureStorageService extends Service {
  readonly client: BlobServiceClient;
  readonly container: string;
  readonly signer: StorageSharedKeyCredential | UserDelegationSigner;

  constructor({
    storageAccountName,
    storageAccessKey,
    container,
    public: public_ = false,
    ...options
  }: Record<string, unknown>) {
    super();
    ActiveStorage.deprecator().warn(
      squish(`
        \`ActiveStorage::Service::AzureStorageService\` is deprecated and will be
        removed in Rails 8.1.
        Please try the \`azure-blob\` gem instead.
        This gem is not maintained by the Rails team, so please test your applications before deploying to production.
      `),
    );

    const { storageBlobHost } = options;
    this.client = new BlobServiceClient(
      (storageBlobHost as string | undefined) ??
        `https://${storageAccountName as string}.blob.core.windows.net`,
      storageAccessKey == null
        ? _defaultAzureCredential()
        : new StorageSharedKeyCredential(storageAccountName as string, storageAccessKey as string),
    );
    this.signer =
      storageAccessKey == null
        ? { accountName: storageAccountName as string, client: this.client }
        : new StorageSharedKeyCredential(storageAccountName as string, storageAccessKey as string);
    this.container = container as string;
    this.public = public_ as boolean;
  }

  override async upload(
    key: string,
    io: UploadableIO,
    {
      checksum = null,
      filename = null,
      contentType = null,
      disposition = null,
      customMetadata = {},
    }: {
      checksum?: string | null;
      filename?: Filename | null;
      contentType?: string | null;
      disposition?: string | null;
      customMetadata?: Record<string, string>;
      [k: string]: unknown;
    } = {},
  ): Promise<void> {
    await this.instrument("upload", { key: key, checksum: checksum }, async () => {
      await this.handleErrors(async () => {
        let contentDisposition: string | undefined;
        if (disposition != null && filename != null)
          contentDisposition = this.contentDispositionWith({
            filename: filename,
            type: disposition,
          });

        const data = io.read() ?? "";
        const body = typeof data === "string" ? new TextEncoder().encode(data) : data;
        await this.client
          .getContainerClient(this.container)
          .getBlockBlobClient(key)
          .upload(body, body.length, {
            transactionalContentMD5:
              checksum == null
                ? undefined
                : Uint8Array.from(atob(checksum), (c) => c.charCodeAt(0)),
            blobHTTPHeaders: {
              blobContentType: contentType ?? undefined,
              blobContentDisposition: contentDisposition,
            },
            metadata: customMetadata,
          });
      });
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
        return await this.handleErrors(async () => {
          const io = await this.client
            .getContainerClient(this.container)
            .getBlobClient(key)
            .download();
          return await _forceEncodingBinary(io);
        });
      });
    }
  }

  override async downloadChunk(key: string, range: Range<number>): Promise<Uint8Array> {
    return await this.instrument("download_chunk", { key: key, range: range }, async () => {
      return await this.handleErrors(async () => {
        const endRange = range.excludeEnd ? range.end! - 1 : range.end!;
        const io = await this.client
          .getContainerClient(this.container)
          .getBlobClient(key)
          .download(range.begin!, endRange - range.begin! + 1);
        return await _forceEncodingBinary(io);
      });
    });
  }

  /** @missingRailsArgs delete_blob — PERMANENT */
  override async delete(key: string): Promise<void> {
    await this.instrument("delete", { key: key }, async () => {
      try {
        await this.client.getContainerClient(this.container).deleteBlob(key);
      } catch (e) {
        if (!(e instanceof RestError && e.code === "BlobNotFound")) throw e;
      }
    });
  }

  /** @missingRailsArgs delete_blob — PERMANENT */
  override async deletePrefixed(prefix: string): Promise<void> {
    await this.instrument("delete_prefixed", { prefix: prefix }, async () => {
      const containerClient = this.client.getContainerClient(this.container);
      let marker: string | undefined = undefined;

      while (true) {
        const results: ListBlobsFlatSegmentResponse = (
          await containerClient
            .listBlobsFlat({ prefix: prefix })
            .byPage({ continuationToken: marker })
            .next()
        ).value;

        for (const blob of results.segment.blobItems) {
          await containerClient.deleteBlob(blob.name);
        }

        if (!isPresent((marker = results.continuationToken))) break;
      }
    });
  }

  override async isExist(key: string): Promise<boolean> {
    return await this.instrument("exist", { key: key }, async (payload) => {
      const answer = isPresent(await this.blobFor(key));
      payload.exist = answer;
      return answer;
    });
  }

  override async urlForDirectUpload(
    key: string,
    {
      expiresIn,
    }: {
      expiresIn: unknown;
      contentType: string;
      contentLength: number;
      checksum: string;
      customMetadata?: Record<string, unknown>;
    },
  ): Promise<string> {
    return await this.instrument("url", { key: key }, async (payload) => {
      const generatedUrl = `${this.uriFor(key)}?${new URLSearchParams(
        await _signedQuery(
          {
            containerName: this.container,
            blobName: key,
            permissions: BlobSASPermissions.parse("rw"),
            expiresOn: this.formatExpiry(expiresIn),
          },
          this.signer,
        ),
      ).toString()}`;

      payload.url = generatedUrl;

      return generatedUrl;
    });
  }

  override headersForDirectUpload(
    _key: string,
    {
      contentType,
      checksum,
      filename = null,
      disposition = null,
      customMetadata = {},
    }: {
      contentType: string;
      checksum: string;
      filename?: Filename | null;
      disposition?: string | null;
      customMetadata?: Record<string, unknown>;
      [k: string]: unknown;
    },
  ): Record<string, string> {
    let contentDisposition: string | undefined;
    if (filename != null)
      contentDisposition = this.contentDispositionWith({
        type: disposition ?? undefined,
        filename: filename,
      });

    return {
      "Content-Type": contentType,
      "Content-MD5": checksum,
      "x-ms-blob-content-disposition": contentDisposition!,
      "x-ms-blob-type": "BlockBlob",
      ...this.customMetadataHeaders(customMetadata),
    };
  }

  override async compose(
    sourceKeys: string[],
    destinationKey: string,
    {
      filename = null,
      contentType = null,
      disposition = null,
      customMetadata = {},
    }: {
      filename?: Filename | null;
      contentType?: string | null;
      disposition?: string | null;
      customMetadata?: Record<string, string>;
    } = {},
  ): Promise<AppendBlobCreateResponse> {
    let contentDisposition: string | undefined;
    if (disposition != null && filename != null)
      contentDisposition = this.contentDispositionWith({ type: disposition, filename: filename });

    const appendBlob = this.client
      .getContainerClient(this.container)
      .getAppendBlobClient(destinationKey);
    const blob = await appendBlob.create({
      blobHTTPHeaders: {
        blobContentType: contentType ?? undefined,
        blobContentDisposition: contentDisposition,
      },
      metadata: customMetadata,
    });
    for (const sourceKey of sourceKeys) {
      await this.stream(sourceKey, async (chunk) => {
        await this.client
          .getContainerClient(this.container)
          .getAppendBlobClient(appendBlob.name)
          .appendBlock(chunk, chunk.length);
      });
    }
    return blob;
  }

  /** @internal */
  protected override async privateUrl(
    key: string,
    {
      expiresIn,
      filename,
      disposition,
      contentType,
    }: {
      expiresIn?: unknown;
      filename?: Filename;
      disposition?: string;
      contentType?: string | null;
      [k: string]: unknown;
    },
  ): Promise<string> {
    return `${this.uriFor(key)}?${new URLSearchParams(
      await _signedQuery(
        {
          containerName: this.container,
          blobName: key,
          permissions: BlobSASPermissions.parse("r"),
          expiresOn: this.formatExpiry(expiresIn),
          contentDisposition: this.contentDispositionWith({
            type: disposition,
            filename: filename!,
          }),
          contentType: contentType ?? undefined,
        },
        this.signer,
      ),
    ).toString()}`;
  }

  /** @internal */
  protected override async publicUrl(key: string): Promise<string> {
    return this.uriFor(key);
  }

  /** @internal */
  private uriFor(key: string): string {
    return this.client.getContainerClient(this.container).getBlobClient(key).url;
  }

  /** @internal */
  private async blobFor(key: string): Promise<BlobGetPropertiesResponse | false> {
    try {
      return await this.client
        .getContainerClient(this.container)
        .getBlobClient(key)
        .getProperties();
    } catch (e) {
      if (!(e instanceof RestError)) throw e;
      return false;
    }
  }

  /** @internal */
  private formatExpiry(expiresIn: unknown): string | null {
    return expiresIn != null && expiresIn !== false
      ? Time.now()
          .utc()
          .advance({ seconds: Number(expiresIn) })
          .iso8601()
      : null;
  }

  /** @internal */
  private async stream(key: string, block: (chunk: Uint8Array) => unknown): Promise<void> {
    const blob = await this.blobFor(key);

    const chunkSize = Numeric.megabytes(5);
    let offset = 0;

    if (!isPresent(blob)) throw new FileNotFoundError();

    while (offset < (blob as BlobGetPropertiesResponse).contentLength!) {
      const chunk = await this.client
        .getContainerClient(this.container)
        .getBlobClient(key)
        .download(offset, chunkSize);
      await block(await _forceEncodingBinary(chunk));
      offset += chunkSize;
    }
  }

  /** @internal */
  private async handleErrors<T>(block: () => Promise<T>): Promise<T> {
    try {
      return await block();
    } catch (e) {
      if (e instanceof RestError) {
        switch (e.code) {
          case "BlobNotFound":
            throw new FileNotFoundError();
          case "Md5Mismatch":
            throw new IntegrityError();
          default:
            throw e;
        }
      }
      throw e;
    }
  }

  /** @internal */
  protected override customMetadataHeaders(
    metadata: Record<string, unknown>,
  ): Record<string, string> {
    return Object.fromEntries(
      Object.entries(metadata).map(([key, value]) => [`x-ms-meta-${key}`, value as string]),
    );
  }
}

Service.AzureStorageService = AzureStorageService;
