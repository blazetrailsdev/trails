import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import type { Result, RigError } from "./surfaces.js";

export type DivergenceKind = "build" | "dump" | "load" | "reload" | "error";

export interface Divergence {
  kind: DivergenceKind;
  bytes: boolean;
  gem?: string;
  trails?: string;
}

const INLINE_LIMIT = 1024;

const CODER_HEADER = 15;

export function digest(text: string): string {
  if (text.length <= INLINE_LIMIT || text.startsWith("sha256:")) return text;
  return `sha256:${createHash("sha256").update(text).digest("hex")}:${text.length}`;
}

function inflated(base64: string | undefined): string | undefined {
  if (base64 === undefined) return base64;
  const bytes = Buffer.from(base64, "base64");
  if (bytes[0] !== 0x00 || bytes[1] !== 0x11 || !(bytes[2] & 0x80)) return base64;
  const start = CODER_HEADER + Math.max(bytes.readInt32LE(CODER_HEADER - 4), 0);
  return Buffer.concat([bytes.subarray(0, start), inflateSync(bytes.subarray(start))]).toString(
    "base64",
  );
}

function errorText(error: RigError | undefined): string | undefined {
  return error && `${error.phase}: ${error.class}: ${error.message}`;
}

const UNDEFINED_METHOD = /undefined method [`'](\w+)([?!]?)'/g;

function translated(text: string | undefined): string | undefined {
  return text?.replace(UNDEFINED_METHOD, (_match, name: string, suffix: string) => {
    const camel = name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
    return `undefined method '${camel}${suffix}'`;
  });
}

function sameError(gem: RigError | undefined, trails: RigError | undefined): boolean {
  if (!gem || !trails) return gem === trails;
  const name = trails.class.includes("::") ? gem.class : gem.class.split("::").at(-1)!;
  const message = gem.message === gem.class ? name : gem.message;
  return translated(errorText({ ...gem, class: name, message })) === translated(errorText(trails));
}

function sameText(gem: string | undefined, trails: string | undefined): boolean {
  if (gem === undefined || trails === undefined) return gem === trails;
  return gem === trails || digest(gem) === digest(trails);
}

function samePayload(gem: string | undefined, trails: string | undefined): boolean {
  return sameText(gem, trails) || sameText(inflated(gem), inflated(trails));
}

export function compare(gem: Result, trails: Result): Divergence | null {
  if (gem.built !== undefined && trails.built !== undefined && !sameText(gem.built, trails.built)) {
    return { kind: "build", bytes: false, gem: gem.built, trails: trails.built };
  }
  if (gem.bytes !== undefined && trails.bytes !== undefined) {
    if (!samePayload(gem.bytes, trails.bytes)) {
      return { kind: "dump", bytes: true, gem: gem.bytes, trails: trails.bytes };
    }
  }
  if (!sameError(gem.error, trails.error)) {
    return {
      kind: "error",
      bytes: false,
      gem: errorText(gem.error) ?? gem.loaded ?? gem.bytes,
      trails: errorText(trails.error) ?? trails.loaded ?? trails.bytes,
    };
  }
  if (!sameText(gem.loaded, trails.loaded)) {
    return { kind: "load", bytes: false, gem: gem.loaded, trails: trails.loaded };
  }
  if (!samePayload(gem.repacked ?? gem.bytes, trails.repacked ?? gem.bytes)) {
    return {
      kind: "reload",
      bytes: true,
      gem: gem.repacked ?? gem.bytes,
      trails: trails.repacked ?? gem.bytes,
    };
  }
  return null;
}
