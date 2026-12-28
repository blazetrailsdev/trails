import { Buffer } from "node:buffer";
import type { Divergence } from "./compare.js";
import type { Case } from "./value-spec.js";

interface Token {
  offset: number;
  opcode: string;
  length: number;
}

const FIXED: Record<number, [string, number]> = {
  0xc0: ["nil", 0],
  0xc1: ["never used", 0],
  0xc2: ["false", 0],
  0xc3: ["true", 0],
  0xca: ["float 32", 4],
  0xcb: ["float 64", 8],
  0xcc: ["uint 8", 1],
  0xcd: ["uint 16", 2],
  0xce: ["uint 32", 4],
  0xcf: ["uint 64", 8],
  0xd0: ["int 8", 1],
  0xd1: ["int 16", 2],
  0xd2: ["int 32", 4],
  0xd3: ["int 64", 8],
  0xd4: ["fixext 1", 2],
  0xd5: ["fixext 2", 3],
  0xd6: ["fixext 4", 5],
  0xd7: ["fixext 8", 9],
  0xd8: ["fixext 16", 17],
  0xdc: ["array 16", 2],
  0xdd: ["array 32", 4],
  0xde: ["map 16", 2],
  0xdf: ["map 32", 4],
};

const SIZED: Record<number, [string, number, number]> = {
  0xc4: ["bin 8", 1, 0],
  0xc5: ["bin 16", 2, 0],
  0xc6: ["bin 32", 4, 0],
  0xc7: ["ext 8", 1, 1],
  0xc8: ["ext 16", 2, 1],
  0xc9: ["ext 32", 4, 1],
  0xd9: ["str 8", 1, 0],
  0xda: ["str 16", 2, 0],
  0xdb: ["str 32", 4, 0],
};

function token(bytes: Buffer, offset: number): Token {
  const head = bytes[offset];
  if (head < 0x80) return { offset, opcode: "positive fixint", length: 1 };
  if (head < 0x90) return { offset, opcode: "fixmap", length: 1 };
  if (head < 0xa0) return { offset, opcode: "fixarray", length: 1 };
  if (head < 0xc0) return { offset, opcode: "fixstr", length: 1 + (head & 0x1f) };
  if (head >= 0xe0) return { offset, opcode: "negative fixint", length: 1 };
  if (head in FIXED) {
    const [opcode, size] = FIXED[head];
    return { offset, opcode, length: 1 + size };
  }
  const [opcode, width, extra] = SIZED[head];
  const size = offset + 1 + width <= bytes.length ? bytes.readUIntBE(offset + 1, width) : 0;
  return { offset, opcode, length: 1 + width + extra + size };
}

export function opcodeAt(bytes: Buffer, offset: number): string {
  if (offset >= bytes.length) return "end of payload";
  let at = token(bytes, 0);
  while (at.offset + at.length <= offset) at = token(bytes, at.offset + at.length);
  const inside = offset === at.offset ? "" : ` at ${at.offset}, byte ${offset - at.offset} of it`;
  return `${at.opcode}${inside} (0x${bytes[offset].toString(16).padStart(2, "0")})`;
}

export function firstDifference(a: Buffer, b: Buffer): number {
  const shorter = Math.min(a.length, b.length);
  for (let i = 0; i < shorter; i++) if (a[i] !== b[i]) return i;
  return shorter;
}

const clip = (text: string): string =>
  text.length > 400 ? `${text.slice(0, 400)}… (${text.length} characters)` : text;

export function byteDiff(gem: string, trails: string): string {
  if (gem.startsWith("sha256:") || trails.startsWith("sha256:")) {
    return `  gem:    ${gem}\n  trails: ${trails}`;
  }
  const [g, t] = [Buffer.from(gem, "base64"), Buffer.from(trails, "base64")];
  const offset = firstDifference(g, t);
  return [
    `  first difference at byte ${offset}`,
    `  gem:    ${opcodeAt(g, offset)}`,
    `          ${clip(gem)}`,
    `  trails: ${opcodeAt(t, offset)}`,
    `          ${clip(trails)}`,
  ].join("\n");
}

export function report({ surface, spec }: Case, divergence: Divergence): string {
  const { kind, gem, trails } = divergence;
  const detail =
    divergence.bytes && gem !== undefined && trails !== undefined
      ? byteDiff(gem, trails)
      : `  gem:    ${clip(gem ?? "(none)")}\n  trails: ${clip(trails ?? "(none)")}`;
  return `${kind} divergence on ${surface}\n  spec:   ${clip(JSON.stringify(spec))}\n${detail}`;
}
