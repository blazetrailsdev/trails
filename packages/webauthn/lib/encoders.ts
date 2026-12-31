import { pack, unpack1 } from "@blazetrails/ruby-compat/array";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { WebAuthn } from "./namespaces.js";

export type Encoding = "base64" | "base64url" | null | false;

export interface EncoderClass {
  encode(data: string | Uint8Array): string;
  decode(data: string): Uint8Array;
}

export function standardEncoder(): EncoderClass {
  return (WebAuthn._standardEncoder ??= Encoders.lookup(WebAuthn.Encoder.STANDARD_ENCODING));
}

export function lookup(encoding: Encoding): EncoderClass {
  switch (encoding) {
    case "base64":
      return Base64Encoder;
    case "base64url":
      return Base64UrlEncoder;
    case null:
    case false:
      return NullEncoder;
    default:
      throw new RuntimeError(`Unsupported or unknown encoding: ${String(encoding)}`);
  }
}

export class Base64Encoder {
  static encode(data: string | Uint8Array): string {
    return pack([data], "m0");
  }

  static decode(data: string): Uint8Array {
    return unpack1(data, "m0")!;
  }
}

export class Base64UrlEncoder {
  static encode(data: string | Uint8Array): string {
    return pack([data], "m0")
      .replace(/={1,2}$/, "")
      .replaceAll("+", "-")
      .replaceAll("/", "_");
  }

  static decode(data: string): Uint8Array {
    if (!data.endsWith("=") && data.length % 4 !== 0) {
      data = data.padEnd((data.length + 3) & ~3, "=");
    }

    data = data.replaceAll("-", "+").replaceAll("_", "/");
    return unpack1(data, "m0")!;
  }
}

export class NullEncoder {
  static encode(data: string | Uint8Array): string {
    return data as string;
  }

  static decode(data: string | Uint8Array): Uint8Array {
    return data as Uint8Array;
  }
}

export const Encoders = {
  name: "WebAuthn::Encoders",
  lookup,
  Base64Encoder,
  Base64UrlEncoder,
  NullEncoder,
} as const;

WebAuthn.Encoders = Encoders;
WebAuthn.standardEncoder = standardEncoder;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Encoders, null, "WebAuthn::Encoders"],
  [() => Base64Encoder, null, "WebAuthn::Encoders::Base64Encoder"],
  [() => Base64UrlEncoder, null, "WebAuthn::Encoders::Base64UrlEncoder"],
  [() => NullEncoder, null, "WebAuthn::Encoders::NullEncoder"],
]);
