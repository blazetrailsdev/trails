import { flatten } from "@blazetrails/ruby-compat/array";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { IO } from "@blazetrails/ruby-compat/io";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { type Info, MiniMime } from "@blazetrails/mini-mime";
import { Encodings } from "./encodings.js";
import { Mail } from "./mail.js";
import type { PartsListPart } from "./parts-list.js";

export class AttachmentsList extends Array<PartsListPart> {
  /** @noRailsEquivalent PERMANENT */
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  /** @internal */
  private _partsList: PartsListPart[];
  /** @internal */
  private _contentDispositionType: string;
  /** @internal */
  private _mimeType: Info | null = null;

  constructor(partsList: PartsListPart[]) {
    super();
    this._partsList = partsList;
    this._contentDispositionType = "attachment";
    const found = Array.from(partsList).map((p) => {
      if (p.mimeType() === "message/rfc822") {
        const parts: PartsListPart[] = [];
        if (p.isAttachment()) parts.push(p);
        return parts.concat(Mail.new(p.body().encoded()).attachments());
      } else if (p.parts.length === 0) {
        return p.isAttachment() ? p : null;
      } else {
        return p.attachments();
      }
    });
    for (const a of flatten(found)) {
      if (a != null) this.push(a as PartsListPart);
    }
  }

  inline(): this {
    this._contentDispositionType = "inline";
    return this;
  }

  get(indexValue: number | string): PartsListPart | null {
    if (typeof indexValue === "number") {
      const index = indexValue < 0 ? indexValue + this.length : indexValue;
      if (index < 0 || index >= this.length) {
        throw new IndexError(
          `index ${indexValue} outside of array bounds: ${-this.length}...${this.length}`,
        );
      }
      return this[index];
    } else {
      return this.find((a) => a.filename() === indexValue) ?? null;
    }
  }

  async set(name: string, value: unknown): Promise<unknown> {
    const encodedName = Encodings.decodeEncode(name, "encode");
    const defaultValues: Record<string, unknown> = {
      contentType: `${this.setMimeType(name)}; filename="${encodedName}"`,
      contentTransferEncoding: `${this.guessEncoding()}`,
      contentDisposition: `${this._contentDispositionType}; filename="${encodedName}"`,
    };

    let hash: Record<string, unknown>;
    if (isPlainHash(value)) {
      const options = value;
      const path = options.filename;
      delete options.filename;
      if (path != null && path !== false) {
        options.content ??= await IO.binreadAsync(path as string);
      }

      if (options.content != null) {
        defaultValues.body = options.content;
        delete options.content;
      }

      if (options.data != null) {
        defaultValues.body = options.data;
        delete options.data;
      }

      let encoding = options.transferEncoding;
      delete options.transferEncoding;
      if (encoding == null || encoding === false) {
        encoding = options.encoding;
        delete options.encoding;
      }
      if (encoding != null) {
        if (Encodings.isDefined(encoding as string)) {
          defaultValues.contentTransferEncoding = encoding;
        } else {
          throw new RuntimeError(
            `Do not know how to handle Content Transfer Encoding ${encoding}, please choose either quoted-printable or base64`,
          );
        }
      }

      if (options.mimeType != null) {
        defaultValues.contentType = options.mimeType;
        delete options.mimeType;
        this._mimeType = MiniMime.lookupByContentType(defaultValues.contentType as string);
        defaultValues.contentTransferEncoding ??= this.guessEncoding();
      }

      hash = { ...defaultValues, ...options };
    } else {
      defaultValues.body = value;
      hash = defaultValues;
    }

    const attachment = new Mail.Part(hash);
    attachment.addContentId(hash.contentId ?? null);

    return this._partsList.push(attachment);
  }

  guessEncoding(): string {
    if (this._mimeType != null && !this._mimeType.isBinary()) {
      return "7bit";
    } else {
      return "binary";
    }
  }

  setMimeType(filename: string): string | null {
    this._mimeType = MiniMime.lookupByFilename(filename);
    return this._mimeType?.contentType ?? null;
  }
}
