import { describe, expect, it } from "vitest";

import { HTML5 } from "@blazetrails/nokogiri";

import { ScrubBehavior } from "../../../lib/loofah/concerns.js";
import { ScrubberNotFound } from "../../../lib/loofah/scrubber.js";

describe("UnitTestScrubbers", () => {
  describe("bad scrub method", () => {
    it("raise a ScrubberNotFound exception", () => {
      const doc = HTML5.Document.parse("<p>foo</p>");
      expect(() => ScrubBehavior.Node.scrubBang.call(doc, "frippery")).toThrow(ScrubberNotFound);
    });
  });
});
