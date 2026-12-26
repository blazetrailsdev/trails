import { ActionController, ActionDispatch } from "@blazetrails/actionpack";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { assertQueriesCount } from "@blazetrails/activerecord/testing/query-assertions";
import { beforeEach, describe, expect, it } from "vitest";

import type { Keyset, Offset, Options, Pagy } from "../lib/index.js";
import { assertOutput } from "./helpers/io.js";
import { Event, ids, Pet, rows, useModels, useTestCase } from "./helpers/models.js";
import { StubPagy } from "./helpers/stub.js";
import { Calendar as CalendarApp, MockApp } from "./mocks/app.js";

class PetsController extends ActionController.Base {
  async index(): Promise<void> {
    const [pagy, records] = (await (
      this as unknown as { pagy(p: string, s: unknown): Promise<unknown> }
    ).pagy("offset", Pet.order("id"))) as [
      Pagy & { page: number; count: number },
      { toArray(): Promise<Pet[]> },
    ];
    const pets = await records.toArray();
    await this.render({
      json: { page: pagy.page, count: pagy.count, ids: pets.map((pet) => pet.id) },
    });
  }
}

const routes = new ActionDispatch.Routing.RouteSet();
routes.draw(function () {
  this.resources("pets", { only: ["index"] });
});

class PetsControllerTest extends ControllerTestCase {
  static {
    this.tests(PetsController);
  }

  override setup(): void {
    super.setup();
    this.routes = routes;
  }
}

describe("Pagy::Method in a controller", () => {
  useModels();

  let tc: PetsControllerTest;

  beforeEach(async ({ task }) => {
    tc = new PetsControllerTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("paginates with this.pagy('offset', scope) from the request params", async () => {
    await tc.get("index", { params: { page: 3 } });

    const body = JSON.parse(tc.response.body as string) as { page: number; ids: number[] };
    expect(body.page).toBe(3);
    expect(body.ids).toEqual([41, 42, 43, 44, 45, 46, 47, 48, 49, 50]);
  });
});

describe("Pagy::CountlessPaginator headless", () => {
  useModels();

  it("returns the lazy relation", async () => {
    const { Pagy: PagyClass } = await import("../lib/index.js");
    const request = new PagyClass.Request({
      request: { baseUrl: "http://example.com", path: "/pets", params: {} },
    });
    const [, records] = await PagyClass.CountlessPaginator.paginate(Pet.all(), {
      request,
      headless: true,
    });

    expect(Array.isArray(records)).toBe(false);
    expect(await (records as { toArray(): Promise<Pet[]> }).toArray()).toHaveLength(20);
  });
});

describe("Pagy options ||= over a stored false", () => {
  useModels();

  it.each(["offset", "countish"] as const)("%s runs the count query", async (paginator) => {
    const app = new MockApp({ params: {} });
    const [pagy] = (await assertQueriesCount(1, () =>
      app.pagy(paginator, Pet.order("id"), { count: false as never }),
    )) as [Offset];

    expect(pagy.count).toBe(50);
  });

  it("keeps a stored count of 0", async () => {
    const app = new MockApp({ params: {} });
    const [pagy] = (await assertQueriesCount(0, () =>
      app.pagy("offset", Pet.order("id"), { count: 0 }),
    )) as [Offset];

    expect(pagy.count).toBe(0);
  });

  it.each(["offset", "countish", "countless"] as const)(
    "%s resolves the page from the request",
    async (paginator) => {
      const app = new MockApp({ params: { page: "2" } });
      const [pagy, records] = (await app.pagy(paginator, Pet.order("id"), {
        page: false,
        limit: 5,
      })) as [Offset, unknown];

      expect(pagy.page).toBe(2);
      expect(ids(await rows(records))).toEqual([6, 7, 8, 9, 10]);
    },
  );

  it("keyset resolves the page from the request", async () => {
    const [first] = (await new MockApp({ params: {} }).pagy("keyset", Pet.order(":id"), {
      limit: 5,
    })) as [Keyset];
    const app = new MockApp({ params: { page: first.next } });
    const [, records] = (await app.pagy("keyset", Pet.order(":id"), {
      page: false,
      limit: 5,
    })) as [Keyset, unknown];

    expect(ids(await rows(records))).toEqual([6, 7, 8, 9, 10]);
  });

  it("falls back to the host's request", async () => {
    const app = new MockApp({ params: { page: "2" } });
    const [pagy] = (await app.pagy("offset", Pet.order("id"), { request: false })) as [Offset];

    expect(pagy.page).toBe(2);
  });

  it("calendar stores default offset options", async () => {
    const { Pagy: PagyClass } = await import("../lib/index.js");
    const app = new CalendarApp({ params: {} });
    const config = { disabled: true, offset: false } as never;
    await PagyClass.CalendarPaginator.paginate(app as never, Event.all(), config);

    expect(config).toEqual({ disabled: true, offset: {} });
  });

  it("pageLabel uses the calendar's format", () => {
    const formats: unknown[] = [];
    class CalendarPagy extends StubPagy {
      override isCalendar(): boolean {
        return true;
      }
      startingTimeFor(page: number): number {
        return page;
      }
      localize(_time: unknown, options: { format?: unknown }): string {
        formats.push(options.format);
        return "";
      }
    }
    const pagy = new CalendarPagy({ options: { format: "%Y" } });
    pagy.pageLabel(1, { format: false });
    pagy.pageLabel(1, { format: "" });

    expect(formats).toEqual(["%Y", ""]);
  });
});

describe("Pagy::Deprecated.client_max_limit ||= over a stored false", () => {
  it.each([
    [{ clientLimit: false, clientMaxLimit: 50 }, 50],
    [{ clientLimit: false, maxLimit: 40, clientMaxLimit: 50 }, 40],
    [{ maxLimit: false, clientMaxLimit: 50 }, 50],
    [{ clientLimit: 0, clientMaxLimit: 50 }, 0],
    [{ maxLimit: 0, clientMaxLimit: 50 }, 0],
  ])("%j stores a clientLimit of %j", async (stored, clientLimit) => {
    const { Pagy: PagyClass } = await import("../lib/index.js");
    const options = { ...stored } as Options;
    await assertOutput(null, /use :clientLimit instead/, () => {
      PagyClass.Deprecated!.clientMaxLimit(options);
    });

    expect(options).toEqual({ clientLimit });
  });
});

describe("Pagy#nav_aria_label_attribute ||= over a stored false", () => {
  useTestCase();

  it("replaces false with the I18n default and keeps an empty string", () => {
    const pagy = new StubPagy({ last: 5 });

    expect(pagy.navAriaLabelAttribute({ ariaLabel: false as never })).toBe('aria-label="Pages"');
    expect(pagy.navAriaLabelAttribute({ ariaLabel: "" })).toBe('aria-label=""');
  });
});
