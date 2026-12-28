import "../../support/msgpack-parity.js";
import { describe, expect, it } from "vitest";
import { readCorpus, replay } from "../../../../msgpack/parity/corpus.js";
import { report } from "../../../../msgpack/parity/report.js";

const cases = (await readCorpus()).get("encryption")!;

describe("EncryptionMessagePackCorpusTrailsTest", () => {
  it("messages pack, load and re-pack as in Rails", () => {
    const pinned = cases.filter(({ boundary }) => boundary === undefined);
    expect(pinned.length).toBeGreaterThan(0);
    const reports = pinned.flatMap((kase) => {
      const divergence = replay(kase);
      return divergence ? [`${kase.note}\n${report(kase, divergence)}`] : [];
    });
    expect(reports.join("\n\n")).toBe("");
  });

  it("each boundary case still diverges", () => {
    const converged = cases.filter((kase) => kase.boundary !== undefined && !replay(kase));
    expect(converged.map(({ note, boundary }) => `${note}: ${boundary}`)).toEqual([]);
  });
});
