import { describe, expect, it } from "vitest";

import { Pagy } from "../lib/index.js";
import type { Options } from "../lib/index.js";
import { captureErr } from "./helpers/io.js";
import { ids, Pet, useModels, useTestCase } from "./helpers/models.js";
import { NumericStubPagy } from "./helpers/stub.js";
import type { Vars } from "./helpers/stub.js";
import { local, useZone } from "./helpers/time.js";

const FALSE = false as never;

class PagyClass extends NumericStubPagy {
  constructor(vars: Vars = {}) {
    super({ options: {}, page: 5, last: 50, limit: 10, previous: 4, next: 6, ...vars });
  }

  override composePageUrl(page: unknown, options: Options = {}): string {
    return `/pets?page=${String(page)}&q=${String(options.q)}`;
  }
}

class CalendarPagy extends PagyClass {
  override isCalendar(): boolean {
    return true;
  }

  override pageLabel(page: unknown): string {
    return String(page);
  }
}

describe("Pagy helpers read a false argument as unset", () => {
  useTestCase();

  it("a_lambda renders no attribute for false and one for an empty string", () => {
    const a = new PagyClass().aLambda();

    expect(a(3, "3", { classes: FALSE, ariaLabel: FALSE })).toBe(
      '<a href="/pets?page=3&amp;q=undefined">3</a>',
    );
    expect(a(3, "3", { classes: "", ariaLabel: "" })).toBe(
      '<a href="/pets?page=3&amp;q=undefined" class="" aria-label="">3</a>',
    );
  });

  it("a_lambda reads false classes and counts as unset in a calendar", () => {
    const counts = [0, 5] as never;

    expect(new CalendarPagy({ options: { counts } }).aLambda()(1, "1", { classes: FALSE })).toMatch(
      / class="empty-page"/,
    );
    expect(new CalendarPagy({ options: { counts } }).aLambda()(1, "1", { classes: "" })).toMatch(
      / class=" empty-page"/,
    );
    expect(new CalendarPagy({ options: { counts: FALSE } }).aLambda()(1)).not.toMatch(/title=/);
  });

  it.each([
    ["wrap_series_nav", (p: PagyClass, o: Options) => p.wrapSeriesNav("", "nav", o)],
    ["wrap_series_nav_js", (p: PagyClass, o: Options) => p.wrapSeriesNavJs({}, "nav", o)],
    ["wrap_input_nav_js", (p: PagyClass, o: Options) => p.wrapInputNavJs("", "nav", o)],
    ["info_tag", (p: PagyClass, o: Options) => p.infoTag(o as never)],
    ["limit_tag_js", (p: PagyClass, o: Options) => p.limitTagJs({ ...o, clientLimit: 100 })],
  ])("%s renders no id for false and one for an empty string", (_name, render) => {
    const pagy = new PagyClass();

    expect(render(pagy, { id: false })).not.toMatch(/ id=/);
    expect(render(pagy, { id: "" })).toMatch(/^<\w+ id=""/);
  });

  it.each([
    ["info_tag", (p: PagyClass, o: Options) => p.infoTag(o as never)],
    ["limit_tag_js", (p: PagyClass, o: Options) => p.limitTagJs({ ...o, clientLimit: 100 })],
  ])("%s translates the item name for false and keeps an empty string", (_name, render) => {
    const pagy = new PagyClass({ count: 500, in: 10, from: 41, to: 50 });

    expect(render(pagy, { itemName: false })).toBe(render(pagy, {}));
    expect(render(pagy, { itemName: "" })).not.toBe(render(pagy, {}));
  });

  it.each(["seriesNav", "seriesNavJs", "inputNavJs"] as const)(
    "%s keeps the options after a false style",
    (helper) => {
      const options = { id: "my-nav", q: "cat" };

      expect(new PagyClass()[helper](FALSE, options)).toBe(new PagyClass()[helper](options));
    },
  );

  it.each(["previousTag", "nextTag"] as const)("%s keeps the options after a false a", (helper) => {
    const options = { text: "Go", q: "cat" };
    const tag = new PagyClass()[helper](FALSE, options);

    expect(tag).toBe(new PagyClass()[helper](options));
    expect(tag).toMatch(/q=cat".*>Go</);
  });
});

describe("Pagy helpers read a stored false option as unset", () => {
  useTestCase();

  it("series uses the default slots and keeps 0", () => {
    expect(new PagyClass({ options: { slots: FALSE } }).series()).toEqual(new PagyClass().series());
    expect(new PagyClass({ options: { slots: 0 } }).series()).toEqual([]);
  });

  it("sequels uses the default slots and steps", () => {
    const sequels = new PagyClass().sequels();

    expect(new PagyClass({ options: { slots: FALSE } }).sequels()).toEqual(sequels);
    expect(new PagyClass({ options: { steps: false } }).sequels()).toEqual(sequels);
  });

  it("data_hash uses the default keys", () => {
    class DataPagy extends PagyClass {
      override series(): [] {
        return [];
      }
    }
    const vars = { count: 500, in: 10, from: 41, to: 50 };
    const hash = new DataPagy({ ...vars, options: { dataKeys: false } }).dataHash();

    expect(Object.keys(hash)).toEqual(Object.keys(new DataPagy(vars).dataHash()));
  });

  it("headers_hash uses the default map", () => {
    const headers = new PagyClass({ count: 500, options: { headersMap: false } }).headersHash();

    expect(headers).toEqual(new PagyClass({ count: 500 }).headersHash());
    expect(headers["current-page"]).toBe("5");
  });
});

describe("Pagy::Request reads a stored false option as unset", () => {
  useTestCase();

  const request = (params: Record<string, unknown>, options: Options = {}) =>
    new Pagy.Request({ request: { params }, ...options });

  it("resolve_limit uses the default limit and limit key", () => {
    expect(request({}, { limit: FALSE }).resolveLimit()).toBe(Pagy.DEFAULT.limit);
    expect(request({}, { limit: 0 }).resolveLimit()).toBe(0);
    expect(
      request({ limit: "7" }, { limitKey: FALSE, limit: 10, clientLimit: 50 }).resolveLimit(),
    ).toBe(7);
  });

  it("resolve_page uses the default page key", () => {
    expect(request({ page: "3" }, { pageKey: FALSE }).resolvePage()).toBe(3);
    expect(request({ page: "3" }, { pageKey: FALSE }).resolvePage({ forceInteger: false })).toBe(
      "3",
    );
  });

  it("falls back to the top-level params over a false in the root", () => {
    const nested = request(
      { root: { page: false, limit: false }, page: "3", limit: "7" },
      { rootKey: "root", clientLimit: 50 },
    );

    expect(nested.resolvePage()).toBe(3);
    expect(nested.resolveLimit()).toBe(7);
  });
});

describe("Pagy options read a stored false as unset", () => {
  useModels();

  const without = async <T>(block: () => T | Promise<T>): Promise<T> => {
    let result!: T;
    await captureErr(async () => {
      result = await block();
    });
    return result;
  };

  it("max_pages leaves offset as it is", async () => {
    const pagy = await without(
      () => new Pagy.Offset({ count: 100, limit: 10, page: 6, maxPages: FALSE }),
    );

    expect([pagy.page, pagy.last, pagy.next]).toEqual([6, 10, 7]);
  });

  it("max_pages leaves countless as it is", async () => {
    const pagy = await without(async () => {
      const countless = new Pagy.Offset.Countless({ page: 2, last: 2, limit: 10, maxPages: FALSE });
      await countless.records(Pet.order("id"));
      return countless;
    });

    expect([pagy.page, pagy.last, pagy.next]).toEqual([2, 3, 3]);
  });

  it("max_pages leaves keynav as it is", async () => {
    const pagy = await without(() =>
      Pagy.Keyset.Keynav.new(Pet.order(":id"), {
        page: ["key", 2, 2, [10]],
        limit: 10,
        maxPages: FALSE,
      }),
    );

    expect([pagy.page, pagy.next, pagy.last]).toEqual([2, 3, 3]);
  });

  it("keyset extracts the keyset from the set", async () => {
    const pagy = await Pagy.Keyset.new(Pet.order(":id"), { limit: 5, keyset: false });

    expect(ids(pagy.records)).toEqual([1, 2, 3, 4, 5]);
  });

  it("countless ignores a false last on an empty page", async () => {
    const pagy = new Pagy.Offset.Countless({ page: 20, last: FALSE, limit: 10 });
    await pagy.records(Pet.order("id"));

    expect([pagy.last, pagy.previous]).toEqual([19, 19]);
  });

  it("countless and countish compose page 1 for a false page", () => {
    const countless = new Pagy.Offset.Countless({ page: 1, last: 3 });
    const countish = new Pagy.Offset.Countish({ page: 1, count: 50 });

    expect(String(countless.composePageParam(false))).toBe("1+3");
    expect(String(countish.composePageParam(false))).toBe("1+50");
  });

  it("compose_page_url writes to the top level for a false root key", () => {
    const pagy = new Pagy.Offset({
      count: 50,
      rootKey: FALSE,
      request: new Pagy.Request({ request: { path: "/pets", params: {} } }),
    });

    expect(pagy.composePageUrl(2)).toBe("/pets?page=2");
  });
});

describe("Pagy::Calendar reads a stored false as unset", () => {
  useZone("Etc/UTC");

  const period = () => [local(2021, 10, 21), local(2023, 11, 13)];

  it("quarter uses its own format", () => {
    const quarter = new Pagy.Calendar.Quarter({ period: period() } as never);

    expect(quarter.pageLabel(1, { format: false })).toBe("Q4");
    expect(quarter.pageLabel(1, { format: "" })).toBe("");
  });

  it("init uses the default page key and deletes the top-level offset page", async () => {
    const request = new Pagy.Request({
      request: { path: "/events", params: { page: "4", a: "1" } },
    });
    const [calendar] = await Pagy.Calendar.init(
      { year: {}, offset: { pageKey: FALSE, rootKey: FALSE }, request } as never,
      period() as never,
    );

    expect((calendar as unknown as { _pageKey: string })._pageKey).toBe("page");
    expect(calendar.deleteOffsetPage({ page: "4", a: "1" })).toEqual({ a: "1" });
  });
});
