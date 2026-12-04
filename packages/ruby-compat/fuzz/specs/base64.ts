import { Base64 } from "../../lib/base64.js";
import { gen, type Gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/-_=\n ";
const encoded: Gen = {
  edges: ["", "YQ==", "YQ", "YWI=", "YWJj", "YW Jj", "YWJj\n", "Y", "====", "_-8=", "+/8="].map(
    (v): Wire => ({ t: "str", v }),
  ),
  sample: (r) => ({
    t: "str",
    v: Array.from(
      { length: Math.floor(r() * 16) },
      () => ALPHABET[Math.floor(r() * ALPHABET.length)],
    ).join(""),
  }),
};

const METHODS = {
  encode64: (s: string) => Base64.encode64(s),
  strict_encode64: (s: string) => Base64.strictEncode64(s),
  urlsafe_encode64: (s: string) => Base64.urlsafeEncode64(s),
  decode64: (s: string) => Base64.decode64(s),
  strict_decode64: (s: string) => Base64.strictDecode64(s),
  urlsafe_decode64: (s: string) => Base64.urlsafeDecode64(s),
} as const;
const sym = (v: keyof typeof METHODS): Wire => ({ t: "str", v });

export default defineSpec({
  name: "Base64",
  ts: (m: keyof typeof METHODS, s: string) => METHODS[m](s),
  rb: "->(m, s) { Base64.public_send(m, s) }",
  rbSetup: 'require "base64"',
  args: [
    gen.constant(...(Object.keys(METHODS) as (keyof typeof METHODS)[]).map(sym)),
    gen.oneOf(encoded, gen.string({ charset: "any", maxLen: 40 })),
  ],
});
