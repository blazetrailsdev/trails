import { describe, expect, it } from "vitest";
import { cos, sin } from "../lib/s-sin.js";

const view = new DataView(new ArrayBuffer(8));

function fromBits(hex: string): number {
  view.setBigUint64(0, BigInt(`0x${hex}`));
  return view.getFloat64(0);
}

function toBits(x: number): bigint {
  view.setFloat64(0, x);
  return view.getBigUint64(0);
}

const GLIBC_ROUNDING: readonly (readonly [string, string, string])[] = [
  ["40202308a4c4ba42", "3fef445c96bd048d", "bfcb3d286ab0a5d2"],
  ["401baffc93718e64", "3fe3138675105e59", "3fe9b13ca63a153c"],
  ["3ff695091a0d204e", "3fef982235461170", "3fc451796e7105d6"],
  ["3fe8d68a058cdc34", "3fe66b0723b15d2c", "3fe6d5b7e50cf3ec"],
  ["3fb5427acec6cc84", "3fb53c39e3545e9e", "3fefe3c491201302"],
  ["3ffc6d1c68038a26", "3fef530f79b4cd40", "bfca29809070b20e"],
  ["c0077bc1391b8c44", "bfca33e04790d250", "bfef5284bc41bfdb"],
  ["c01cd80e17c0c6ca", "bfe99c1c08aed84c", "3fe32fda2a631bf8"],
  ["3fdc42d9eec5a71a", "3fdb5a023819c7fb", "3fecee33ca90b172"],
  ["3fccc7182dc29e78", "3fcc892ffb1aedc2", "3fef31d4d9452be8"],
  ["4029fd98834945ec", "3fda9e2038538bc6", "3fed19e28df3619a"],
  ["3fc89ec8fef20528", "3fc877fe39bafd94", "3fef68ed69fc6ce0"],
  ["40136bca555a679c", "bfefac878330a6f3", "3fc239d14c8de1c8"],
  ["bfc327b2a2e09f08", "bfc3156a5640680c", "3fefa4711f97e8ba"],
  ["40139706bed87e7e", "bfef741107741812", "3fc78eb4d907d87a"],
  ["bff5d43519ed7540", "bfef51fa3d5642c7", "3fca3e370d0407ea"],
  ["40050c2e92dd2ea8", "3fdf478262bd2ae4", "bfebeaf1bcb8c6a2"],
  ["3fc1d32c1a673b86", "3fc1c47021dd1978", "3fefb0b253c77ada"],
  ["bfdc9b88f0c2e310", "bfdbaa152306c076", "3fecdb24c3434606"],
  ["c0144dc438fb776a", "3fede88f43d98c95", "3fd6c2223e14b9b8"],
  ["c04e5d024dbe2fd4", "3feb89b9b4cbd8ca", "bfe04c8eb4419ed8"],
  ["3fe4bc754755c390", "3fe350aaecac5654", "3fe98365378cd35e"],
  ["c0463b8b10156fc6", "bfddb7ac6056c90a", "3fec57525015a4f2"],
  ["bfdc42955b674728", "bfdb59c438a075b2", "3fecee4271ceccdb"],
  ["c0146ce30f7fd0fc", "3fed8c81a5515791", "3fd890c1015c8816"],
  ["c01444bcea054102", "3fee01f22f5f32f7", "3fd63ae4e83f5afa"],
  ["3fb546b71d62d3b8", "3fb54072748f379a", "3fefe3b951d0b894"],
  ["c03858772607a914", "3fe6aae43b9c2d08", "3fe69653e5531010"],
  ["c01ded2d09a8faaa", "bfedce99886e6077", "3fd748cf2903b868"],
  ["bfc09ed415db7fc0", "bfc092e1dd3e045a", "3fefbb0990197094"],
  ["3fdcbd5ff166a138", "3fdbc895227b10ea", "3fecd3d069b421b3"],
  ["bff0f78bbba09894", "bfebec14de679821", "3fdf4372aa1554be"],
  ["c02293262de6c3d4", "bfc1876ef2857840", "bfefb2d1d42ad1e5"],
  ["bfd3d07baba88478", "bfd37fd5ffa45d40", "3fee7a841f3288d1"],
];

describe("s_sin.c", () => {
  it("sin and cos round as glibc does where it is not correctly rounded", () => {
    for (const [x, s, c] of GLIBC_ROUNDING) {
      expect(toBits(sin(fromBits(x))), x).toBe(BigInt(`0x${s}`));
      expect(toBits(cos(fromBits(x))), x).toBe(BigInt(`0x${c}`));
    }
  });

  it("sin and cos match MRI on a seeded 100k sweep", () => {
    const M = 2n ** 64n;
    let s = 2026n;
    let sum = 0n;
    for (let i = 0; i < 100_000; i++) {
      s = (s * 6364136223846793005n + 1442695040888963407n) % M;
      const bits =
        ((s >> 63n) << 63n) | ((993n + ((s >> 52n) % 1053n)) << 52n) | (s & (2n ** 52n - 1n));
      view.setBigUint64(0, bits);
      const x = view.getFloat64(0);
      for (const v of [sin(x), cos(x)]) sum = (sum * 31n + toBits(v)) % M;
    }
    expect(sum.toString(16)).toBe("e59d5eaf47dfd88a");
  }, 60_000);

  it("sin and cos of a special value", () => {
    expect(Object.is(sin(-0), -0)).toBe(true);
    expect(cos(-0)).toBe(1);
    expect(sin(Infinity)).toBeNaN();
    expect(cos(NaN)).toBeNaN();
  });
});
