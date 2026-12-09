import { Time as RubyTime } from "@blazetrails/date";
import { describe, expect, it } from "vitest";

import type { Options } from "../../../../../lib/index.js";
import { useTestCase } from "../../../../helpers/models.js";
import { StubPagy } from "../../../../helpers/stub.js";

describe("Pagy#a_lambda", () => {
  useTestCase();

  class PagyClass extends StubPagy {
    constructor(options: Options = {}) {
      super({ options, previous: null, next: null });
    }

    override composePageUrl(page: unknown): string {
      return `https://example.com/foo?&not=%26not&page=${String(page)}`;
    }

    override isCalendar(): boolean {
      return this._options.calendar as boolean;
    }

    startingTimeFor(page: number): RubyTime {
      return RubyTime.utc(2023, 1, page);
    }

    localize(time: RubyTime, opts: Options = {}): string {
      const format = (opts.format as string) || "%Y-%m-%d";
      return time.strftime(format);
    }
  }

  describe("#page_label", () => {
    it("returns page string for standard pagination", () => {
      const p = new PagyClass();
      expect(p.pageLabel(1)).toBe("1");
      expect(p.pageLabel("5")).toBe("5");
    });

    it("returns localized time for calendar pagination", () => {
      const p = new PagyClass({ calendar: true, format: "%B %d" });
      expect(p.pageLabel(1)).toBe("January 01");
      expect(p.pageLabel(2, { format: "%Y-%m-%d" })).toBe("2023-01-02");
    });
  });

  describe("#a_lambda", () => {
    const pagy = () => new PagyClass();

    it("generates a basic link lambda", () => {
      const output = pagy().aLambda()(3);
      expect(output).toBe('<a href="https://example.com/foo?&amp;not=%26not&amp;page=3">3</a>');
    });

    it("supports custom text", () => {
      const output = pagy().aLambda()(3, "Three");
      expect(output).toBe('<a href="https://example.com/foo?&amp;not=%26not&amp;page=3">Three</a>');
    });

    it("supports classes", () => {
      const output = pagy().aLambda()(3, "3", { classes: "my-class" });
      expect(output).toBe(
        '<a href="https://example.com/foo?&amp;not=%26not&amp;page=3" class="my-class">3</a>',
      );
    });

    it("supports aria-label", () => {
      const output = pagy().aLambda()(3, "3", { ariaLabel: "Go to page 3" });
      expect(output).toBe(
        '<a href="https://example.com/foo?&amp;not=%26not&amp;page=3" aria-label="Go to page 3">3</a>',
      );
    });

    it("supports anchor_string injection", () => {
      const outputLambda = pagy().aLambda({ anchorString: 'data-remote="true"' });
      const output = outputLambda(3);
      expect(output).toBe(
        '<a href="https://example.com/foo?&amp;not=%26not&amp;page=3" data-remote="true">3</a>',
      );
    });

    it("reads anchor_string from @options when not passed directly", () => {
      const pagyWithAnchor = new PagyClass({ anchorString: 'data-turbo="true" data-foo="bar"' });
      const output = pagyWithAnchor.aLambda()(3);
      expect(output).toBe(
        '<a href="https://example.com/foo?&amp;not=%26not&amp;page=3" data-turbo="true" data-foo="bar">3</a>',
      );
    });

    it('adds rel="prev" if page is @previous', () => {
      const p = pagy();
      p.previous = 2;
      const output = p.aLambda()(2);
      expect(output).toMatch(/rel="prev"/);
    });

    it('adds rel="next" if page is @next', () => {
      const p = pagy();
      p.next = 4;
      const output = p.aLambda()(4);
      expect(output).toMatch(/rel="next"/);
    });

    describe("with counts (calendar)", () => {
      const pagyCounts = () => new PagyClass({ counts: [10, 0, 5], calendar: true });

      it("adds title attribute for item counts", () => {
        const output = pagyCounts().aLambda()(1);
        expect(output).toMatch(/title="Displaying 10 items"/);
      });

      it("adds empty-page class (appended) and specific title for zero counts", () => {
        const output = pagyCounts().aLambda()(2, { classes: "nav-link" });
        expect(output).toMatch(/class="nav-link empty-page"/);
        expect(output).toMatch(/title="No items found"/);
      });

      it("adds empty-page class (standalone) when no classes provided", () => {
        const output = pagyCounts().aLambda()(2);
        expect(output).toMatch(/class="empty-page"/);
      });
    });
  });
});
