import { describe, expect, it } from "vitest";
import { MessagePack } from "@blazetrails/activesupport/message-pack";
import { BOUNDARIES, boundariesOf } from "../parity/boundaries.js";
import { readCorpus, replay } from "../parity/corpus.js";
import { EXT_FAMILIES, NATIVE_FAMILIES } from "../parity/generate.js";
import { report } from "../parity/report.js";

const corpus = await readCorpus();
const recorded = [...corpus.values()].flat();
corpus.delete("encryption");
const cases = [...corpus.values()].flat();
const pinned = cases.filter(({ boundary }) => boundary === undefined);
const bytesOf = (base64: string) => Uint8Array.from(Buffer.from(base64, "base64"));

describe("msgpack parity corpus", () => {
  for (const [family, members] of corpus) {
    it(`${family} packs, loads and re-packs as the gem does`, () => {
      const reports = members
        .filter(({ boundary }) => boundary === undefined)
        .flatMap((kase) => {
          const divergence = replay(kase);
          return divergence ? [`${kase.note}\n${report(kase, divergence)}`] : [];
        });
      expect(reports.join("\n\n")).toBe("");
    });
  }

  it("each boundary case still diverges under a receipt boundaries.ts has", () => {
    const receipts = BOUNDARIES.map(({ receipt }) => receipt);
    for (const kase of recorded.filter(({ boundary }) => boundary !== undefined)) {
      expect(receipts, kase.note).toContain(kase.boundary);
      expect(
        boundariesOf(kase).map(({ receipt }) => receipt),
        kase.note,
      ).toContain(kase.boundary);
    }
    const converged = cases.filter((kase) => kase.boundary !== undefined && !replay(kase));
    expect(converged.map(({ note, boundary }) => `${note}: ${boundary}`)).toEqual([]);
  });

  it("each boundary has a case", () => {
    const covered = new Set(
      recorded.flatMap((kase) =>
        boundariesOf(kase).filter(({ receipt }) => receipt === kase.boundary),
      ),
    );
    const missing = BOUNDARIES.filter((boundary) => !covered.has(boundary));
    expect(missing).toEqual(BOUNDARIES.filter(({ nondeterministic }) => nondeterministic));
  });

  it("holds a passing case for each native family and each ext type id", () => {
    const families = new Set(pinned.map(({ family }) => family));
    for (const family of [...Object.keys(NATIVE_FAMILIES), ...Object.keys(EXT_FAMILIES)]) {
      expect(families, family).toContain(family);
    }
    expect(Object.keys(EXT_FAMILIES)).toHaveLength(20);
  });

  it("names the gem version that produced each case", () => {
    expect(new Set(recorded.map(({ gem }) => gem.error?.phase === "build" || gem.msgpack))).toEqual(
      new Set([true, "1.8.0"]),
    );
  });

  it("isSignature is true for each signed payload and false for each bare one", () => {
    const payloads = (surface: string) =>
      cases.filter(
        ({ surface: on, spec, gem }) => on === surface && spec.t !== "packed" && gem.bytes,
      );
    const signed = payloads("serializer");
    expect(signed.length).toBeGreaterThan(0);
    for (const { gem, note } of signed) {
      const bytes = bytesOf(gem.bytes!);
      expect([...bytes.subarray(0, 2)], note).toEqual([0xcc, 0x80]);
      expect(MessagePack.isSignature(bytes), note).toBe(true);
    }
    for (const { gem, note, spec } of payloads("extensions")) {
      if (spec.t === "int" && spec.v === "128") continue;
      expect(MessagePack.isSignature(bytesOf(gem.bytes!)), note).toBe(false);
    }
  });
});
