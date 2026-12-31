import { expect, describe, it } from "vitest";
import { SignatureAlgorithm } from "../../lib/openssl/signature-algorithm.js";

describe("OpenSSL::SignatureAlgorithm", () => {
  it("has a version number", () => {
    expect(SignatureAlgorithm.VERSION).not.toBeNull();
  });
});
