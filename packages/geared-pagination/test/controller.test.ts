import { Digest } from "@blazetrails/activesupport/digest";
import { expandCacheKey } from "@blazetrails/activesupport/cache";
import { ActionDispatch } from "@blazetrails/actionpack";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { RecordingsController } from "./dummy/app/controllers/recordings-controller.js";
import { createRecordings, useRecordings } from "./test-helper.js";

const routes = new ActionDispatch.Routing.RouteSet();
routes.draw(function () {
  this.resources("recordings", function () {
    this.get("unpaged", { on: "collection" });
  });
});

class ControllerTest extends ControllerTestCase {
  static {
    this.tests(RecordingsController);
  }

  override setup(): void {
    super.setup();
    this.routes = routes;
  }
}

function etagFor(...keys: unknown[]): string {
  return `W/"${Digest.hexdigest(expandCacheKey(keys))}"`;
}

describe("GearedPagination::ControllerTest", () => {
  useRecordings();

  let tc: ControllerTest;

  beforeEach(async ({ task }) => {
    tc = new ControllerTest(task.name);
    await tc.beforeSetup();
    tc.setup();
    await createRecordings();
  });

  it("ETag includes the current page and gearing", async () => {
    await tc.get("index", { params: { per_page: [1, 2] } });
    expect(tc.response.etag).toBe(etagFor("placeholder", "page/1:1-2"));
    const etagBeforeGearingChange = tc.response.etag;

    await tc.get("index", { params: { page: 2, per_page: [1, 2] } });
    expect(tc.response.etag).toBe(etagFor("placeholder", "page/2:1-2"));

    await tc.get("index", { params: { page: 1, per_page: [1, 2] } });
    expect(tc.response.etag).toBe(etagBeforeGearingChange);

    await tc.get("index", { params: { page: 1, per_page: [1, 3] } });
    expect(tc.response.etag).not.toBe(etagBeforeGearingChange);
  });

  it("ETag is ignored when @page is not a geared page", async () => {
    await tc.get("unpaged");
    expect(tc.response.etag).toBe(etagFor("placeholder"));
  });

  it("Link headers on JSON requests", async () => {
    await tc.get("index", { format: "json" });
    expect(tc.response.headers.get("X-Total-Count")).toBe("120");
    expect(tc.response.headers.get("Link")).toBe(
      '<http://test.host/recordings.json?page=2>; rel="next"',
    );
  });

  it("no Link headers on non-JSON requests", async () => {
    await tc.get("index");
    expect(tc.response.headers.get("Link") ?? null).toBeNull();
  });
});
