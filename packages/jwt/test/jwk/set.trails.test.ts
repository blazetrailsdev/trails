import { Base64 } from "@blazetrails/ruby-compat/base64";
import type { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { describe, expect, it } from "vitest";
import { JWK } from "../../lib/jwk.js";
import type { KeyBase } from "../../lib/jwk/key-base.js";
import { Set } from "../../lib/jwk/set.js";

const octKey = (k: string) => JWK.new({ kty: "oct", k: Base64.strictEncode64(k) });

describe("JWT::JWK::Set blockless select! / reject!", () => {
  it("select! answers an enumerator that keeps the keys its block selects", () => {
    const keep = octKey("keep");
    const jwks = new Set([keep, octKey("drop")]);
    const enumerator = jwks.selectBang() as Enumerator<KeyBase>;
    enumerator.each((k: KeyBase) => k.kid() === keep.kid());
    expect(jwks.keys.map((k) => k.kid())).toEqual([keep.kid()]);
  });

  it("reject! answers an enumerator that removes the keys its block selects", () => {
    const keep = octKey("keep");
    const drop = octKey("drop");
    const jwks = new Set([keep, drop]);
    const enumerator = jwks.rejectBang() as Enumerator<KeyBase>;
    enumerator.each((k: KeyBase) => k.kid() === drop.kid());
    expect(jwks.keys.map((k) => k.kid())).toEqual([keep.kid()]);
  });
});
