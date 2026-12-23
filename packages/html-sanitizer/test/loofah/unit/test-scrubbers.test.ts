import "../helper.js";
import { describe, expect, it } from "vitest";

import { Loofah } from "../../../lib/loofah.js";
import { ScrubberNotFound } from "../../../lib/loofah/scrubber.js";

describe("UnitTestScrubbers", () => {
  describe("bad scrub method", () => {
    it("raise a ScrubberNotFound exception", () => {
      const doc = Loofah.HTML5.Document.parse("<p>foo</p>");
      expect(() => doc.scrubBang("frippery")).toThrow(ScrubberNotFound);
    });
  });
});
