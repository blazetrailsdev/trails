import { ActionController, ActionDispatch } from "@blazetrails/actionpack";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { Pagy } from "../lib/index.js";
import { Pet, useModels } from "./helpers/models.js";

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
