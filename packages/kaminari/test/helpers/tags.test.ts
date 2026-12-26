import { beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionview/test-case";
import { Kaminari } from "../../lib/index.js";
import { PageProxy } from "../../lib/helpers/paginator.js";
import { Gap, Page, Tag } from "../../lib/helpers/tags.js";
import "../test-helper.js";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the test case answers for a template. */
type Any = any;

class TagTest extends TestCase {}

describe("TagTest", () => {
  let tc: Any;

  beforeEach(async ({ task }) => {
    tc = new TagTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  describe("#page_url_for", () => {
    beforeEach(() => {
      tc.controller.params.set("controller", "users");
      tc.controller.params.set("action", "index");
    });

    describe("for first page", () => {
      it("by default", () => {
        expect(new Tag(tc).pageUrlFor(1)).toBe("/users");
      });

      it("config.params_on_first_page == true", () => {
        try {
          Kaminari.config().paramsOnFirstPage = true;
          expect(new Tag(tc).pageUrlFor(1)).toBe("/users?page=1");
        } finally {
          Kaminari.config().paramsOnFirstPage = false;
        }
      });
    });

    describe("with a friendly route setting", () => {
      beforeEach(() => {
        tc.controller.params.set("controller", "addresses");
        tc.controller.params.set("action", "index");
        tc.controller.params.set("page", 3);
      });

      describe("for first page", () => {
        it("by default", () => {
          expect(new Tag(tc).pageUrlFor(1)).toBe("/addresses");
        });

        it("config.params_on_first_page == true", () => {
          try {
            Kaminari.config().paramsOnFirstPage = true;
            expect(new Tag(tc).pageUrlFor(1)).toBe("/addresses/page/1");
          } finally {
            Kaminari.config().paramsOnFirstPage = false;
          }
        });
      });

      it("for other page", () => {
        expect(new Tag(tc).pageUrlFor(5)).toBe("/addresses/page/5");
      });
    });

    describe("with param_name = 'user[page]' option", () => {
      beforeEach(() => {
        tc.controller.params.set("user", { page: "3", scope: "active" });
      });

      it("for first page", () => {
        expect(new Tag(tc, { paramName: "user[page]" }).pageUrlFor(1)).not.toMatch(
          /user%5Bpage%5D=\d+/,
        );
        expect(new Tag(tc, { paramName: "user[page]" }).pageUrlFor(1)).toMatch(
          /user%5Bscope%5D=active/,
        );
      });

      it("for other page", () => {
        expect(new Tag(tc, { paramName: "user[page]" }).pageUrlFor(2)).toMatch(/user%5Bpage%5D=2/);
        expect(new Tag(tc, { paramName: "user[page]" }).pageUrlFor(2)).toMatch(
          /user%5Bscope%5D=active/,
        );
      });
    });

    describe("with param_name = 'foo.page' option", () => {
      beforeEach(() => {
        tc.controller.params.set("foo.page", 2);
      });

      it("for first page", () => {
        expect(new Tag(tc, { paramName: "foo.page" }).pageUrlFor(1)).not.toMatch(/foo\.page=\d+/);
      });

      it("for other page", () => {
        expect(new Tag(tc, { paramName: "foo.page" }).pageUrlFor(2)).toMatch(/foo\.page=\d+/);
      });
    });

    describe("with param_name = :symbol_param option", () => {
      it("using a symbol as param_name", () => {
        expect(new Tag(tc, { paramName: "symbol_param" }).pageUrlFor(2)).toMatch(
          /symbol_param=\d+/,
        );
      });
    });
  });
});

describe("PaginatorTest", () => {
  it("#current?", () => {
    expect(new PageProxy({ currentPage: 26 }, 26, null).isCurrent()).toBe(true);
    expect(new PageProxy({ currentPage: 13 }, 26, null).isCurrent()).toBe(false);
  });

  it("#first?", () => {
    expect(new PageProxy({ currentPage: 26 }, 1, null).isFirst()).toBe(true);
    expect(new PageProxy({ currentPage: 13 }, 2, null).isFirst()).toBe(false);
  });

  it("#last?", () => {
    expect(new PageProxy({ totalPages: 39 }, 39, null).isLast()).toBe(true);
    expect(new PageProxy({ totalPages: 39 }, 38, null).isLast()).toBe(false);
  });

  it("#next?", () => {
    expect(new PageProxy({ currentPage: 52 }, 53, null).isNext()).toBe(true);
    expect(new PageProxy({ currentPage: 52 }, 77, null).isNext()).toBe(false);
  });

  it("#prev?", () => {
    expect(new PageProxy({ currentPage: 77 }, 76, null).isPrev()).toBe(true);
    expect(new PageProxy({ currentPage: 77 }, 80, null).isPrev()).toBe(false);
  });

  it("#rel", () => {
    expect(new PageProxy({ currentPage: 77 }, 76, null).rel()).toBe("prev");
    expect(new PageProxy({ currentPage: 78 }, 78, null).rel()).toBeNull();
    expect(new PageProxy({ currentPage: 52 }, 53, null).rel()).toBe("next");
  });

  it("#left_outer?", () => {
    expect(new PageProxy({ left: 3 }, 3, null).isLeftOuter()).toBe(true);
    expect(new PageProxy({ left: 3 }, 4, null).isLeftOuter()).toBe(false);
    expect(new PageProxy({ left: 3 }, 5, null).isLeftOuter()).toBe(false);
  });

  it("#right_outer?", () => {
    expect(new PageProxy({ totalPages: 10, right: 3 }, 6, null).isRightOuter()).toBe(false);
    expect(new PageProxy({ totalPages: 10, right: 3 }, 7, null).isRightOuter()).toBe(false);
    expect(new PageProxy({ totalPages: 10, right: 3 }, 8, null).isRightOuter()).toBe(true);
  });

  describe("#inside_window?", () => {
    it("page > current_page", () => {
      expect(new PageProxy({ currentPage: 4, window: 5 }, 10, null).isInsideWindow()).toBe(false);
      expect(new PageProxy({ currentPage: 4, window: 6 }, 10, null).isInsideWindow()).toBe(true);
      expect(new PageProxy({ currentPage: 4, window: 7 }, 10, null).isInsideWindow()).toBe(true);
    });

    it("current_page > page", () => {
      expect(new PageProxy({ currentPage: 15, window: 4 }, 10, null).isInsideWindow()).toBe(false);
      expect(new PageProxy({ currentPage: 15, window: 5 }, 10, null).isInsideWindow()).toBe(true);
      expect(new PageProxy({ currentPage: 15, window: 6 }, 10, null).isInsideWindow()).toBe(true);
    });
  });

  describe("#was_truncated?", () => {
    const template = { options: {}, params: {} };

    it("last.is_a? Gap", () => {
      expect(new PageProxy({}, 10, new Gap(template)).wasTruncated()).toBe(true);
    });

    it("last.is not a Gap", () => {
      expect(new PageProxy({}, 10, new Page(template)).wasTruncated()).toBe(false);
    });
  });

  describe("#single_gap?", () => {
    let windowOptions: Record<string, number>;

    beforeEach(() => {
      windowOptions = { left: 1, window: 1, right: 1, totalPages: 9 };
    });

    const gapFor = (page: number) => new PageProxy(windowOptions, page, null);

    it("in case of '1 ... 4 5 6 ... 9'", () => {
      windowOptions.currentPage = 5;

      expect(gapFor(2).isSingleGap()).toBe(false);
      expect(gapFor(3).isSingleGap()).toBe(false);
      expect(gapFor(7).isSingleGap()).toBe(false);
      expect(gapFor(8).isSingleGap()).toBe(false);
    });

    it("in case of '1 ... 3 4 5 ... 9'", () => {
      windowOptions.currentPage = 4;

      expect(gapFor(2).isSingleGap()).toBe(true);
      expect(gapFor(6).isSingleGap()).toBe(false);
      expect(gapFor(8).isSingleGap()).toBe(false);
    });

    it("in case of '1 ... 3 4 5 ... 7'", () => {
      windowOptions.currentPage = 4;
      windowOptions.totalPages = 7;

      expect(gapFor(2).isSingleGap()).toBe(true);
      expect(gapFor(6).isSingleGap()).toBe(true);
    });

    it("in case of '1 ... 5 6 7 ... 9'", () => {
      windowOptions.currentPage = 6;

      expect(gapFor(2).isSingleGap()).toBe(false);
      expect(gapFor(4).isSingleGap()).toBe(false);
      expect(gapFor(8).isSingleGap()).toBe(true);
    });
  });

  it("#out_of_range?", () => {
    expect(new PageProxy({ totalPages: 5 }, 4, null).isOutOfRange()).toBe(false);
    expect(new PageProxy({ totalPages: 5 }, 5, null).isOutOfRange()).toBe(false);
    expect(new PageProxy({ totalPages: 5 }, 6, null).isOutOfRange()).toBe(true);
  });
});
