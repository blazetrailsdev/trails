import { escape, escapePath, unescape } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toA } from "@blazetrails/ruby-compat/array";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { b } from "@blazetrails/ruby-compat/string/b";
import { Hash, eachPair, eachValue } from "@blazetrails/ruby-compat/hash";
import { defineModule, include } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { UploadedFile } from "./uploaded-file.js";
import { END_BOUNDARY, START_BOUNDARY, Session } from "./test.js";

function buildNestedQuery(value: unknown, prefix: string | null = null): string {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return `${prefix ?? ""}[]=`;
    } else {
      if (!unescape(prefix!).endsWith("[]")) prefix = `${prefix}[]`;
      return value.map((v) => buildNestedQuery(v, String(prefix))).join("&");
    }
  } else if (isPlainHash(value) || value instanceof Hash) {
    return (toA(value) as [string, unknown][])
      .map(([k, v]) => buildNestedQuery(v, prefix != null ? `${prefix}[${escape(k)}]` : escape(k)))
      .join("&");
  } else if (value == null) {
    return prefix ?? "";
  } else {
    return `${prefix ?? ""}=${escape(value)}`;
  }
}

function buildMultipart(
  params: unknown,
  _first: boolean = true,
  multipart: boolean = false,
): Uint8Array | null {
  if (!(isPlainHash(params) || params instanceof Hash))
    throw new ArgumentError("value must be a Hash");

  if (!multipart) {
    const query = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(query);
      } else if (isPlainHash(value) || value instanceof Hash) {
        eachValue(value, query);
      } else if (value instanceof UploadedFile) {
        multipart = true;
      }
    };
    eachValue(params, query);
    if (!multipart) return null;
  }

  params = normalizeMultipartParams(params, true);

  const buffer = new StringIO(new Uint8Array(0));
  buildParts(buffer, params as Record<string, unknown>);
  return buffer.string();
}

function normalizeMultipartParams(
  params: Record<string, unknown> | Hash<string, unknown>,
  first: boolean = false,
): Record<string, unknown> {
  const flattenedParams: Record<string, unknown> = {};

  eachPair<unknown>(params, (key, value) => {
    const k = first ? String(key) : `[${key}]`;

    if (Array.isArray(value)) {
      value.map((v) => {
        if (isPlainHash(v) || v instanceof Hash) {
          const nestedParams: Record<string, unknown> = {};
          for (const [subkey, subvalue] of Object.entries(normalizeMultipartParams(v))) {
            nestedParams[subkey] = subvalue;
          }
          ((flattenedParams[`${k}[]`] ??= []) as unknown[]).push(nestedParams);
        } else {
          flattenedParams[`${k}[]`] = value;
        }
      });
    } else if (isPlainHash(value) || value instanceof Hash) {
      for (const [subkey, subvalue] of Object.entries(normalizeMultipartParams(value))) {
        flattenedParams[k + subkey] = subvalue;
      }
    } else {
      flattenedParams[k] = value;
    }
  });

  return flattenedParams;
}

function buildParts(buffer: StringIO<Uint8Array>, parameters: Record<string, unknown>): void {
  _buildParts(buffer, parameters);
  buffer.write(END_BOUNDARY);
}

function _buildParts(buffer: StringIO<Uint8Array>, parameters: Record<string, unknown>): void {
  Object.entries(parameters).map(([name, value]) => {
    if (
      /\[\]\n?$/.test(name) &&
      Array.isArray(value) &&
      value.every((v) => isPlainHash(v) || v instanceof Hash)
    ) {
      value.forEach((hash) => {
        const newValue: Record<string, unknown> = {};
        eachPair(hash, (k, v) => {
          newValue[name + k] = v;
        });
        _buildParts(buffer, newValue);
      });
    } else {
      [value].flat(Infinity).map((v) => {
        if (v != null && typeof v === "object" && "originalFilename" in v) {
          buildFilePart(buffer, name, v as UploadedFile);
        } else {
          buildPrimitivePart(buffer, name, v);
        }
      });
    }
  });
}

function buildPrimitivePart(
  buffer: StringIO<Uint8Array>,
  parameterName: string,
  value: unknown,
): StringIO<Uint8Array> {
  buffer.write(START_BOUNDARY);
  buffer.write('content-disposition: form-data; name="');
  buffer.write(b(String(parameterName)));
  buffer.write('"\r\n\r\n');
  buffer.write(b(value == null ? "" : String(value)));
  buffer.write("\r\n");
  return buffer;
}

/** @missingRailsArgs b — PERMANENT */
function buildFilePart(
  buffer: StringIO<Uint8Array>,
  parameterName: string,
  uploadedFile: UploadedFile,
): StringIO<Uint8Array> {
  buffer.write(START_BOUNDARY);
  buffer.write('content-disposition: form-data; name="');
  buffer.write(b(String(parameterName)));
  buffer.write('"; filename="');
  buffer.write(b(escapePath(uploadedFile.originalFilename ?? "")));
  buffer.write('"\r\ncontent-type: ');
  buffer.write(b(uploadedFile.contentType == null ? "" : String(uploadedFile.contentType)));
  buffer.write("\r\ncontent-length: ");
  buffer.write(b(String(uploadedFile.size())));
  buffer.write("\r\n\r\n");

  if (rbObjRespondTo(uploadedFile, "setEncoding")) {
    uploadedFile.setEncoding(Encoding.BINARY);
    uploadedFile.appendTo(buffer);
  }

  buffer.write("\r\n");
  return buffer;
}

export const Utils = defineModule(
  { buildNestedQuery, buildMultipart },
  {},
  {
    normalizeMultipartParams,
    buildParts,
    _buildParts,
    buildPrimitivePart,
    buildFilePart,
  },
);

include(Session, Utils);
