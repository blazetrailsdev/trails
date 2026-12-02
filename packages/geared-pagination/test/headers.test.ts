import { beforeEach, describe, expect, it } from "vitest";
import { Headers } from "../lib/headers.js";
import { Recordset } from "../lib/recordset.js";
import { Recording } from "./dummy/app/models/recording.js";
import { createRecordings, useRecordings } from "./test-helper.js";

interface FakeController {
  request: { url: string; format(): { isJson(): boolean } };
  headers: Record<string, string>;
}

function controller(url: string, format: string): FakeController {
  return { request: { url, format: () => ({ isJson: () => format === "json" }) }, headers: {} };
}

describe("GearedPagination::HeadersTest", () => {
  useRecordings();

  let controllerServingJson: FakeController;
  let controllerServingHtml: FakeController;
  let singlePageRecordset: Recordset;
  let manyPageRecordset: Recordset;

  beforeEach(async () => {
    await createRecordings();

    controllerServingJson = controller("http://example.com/recordset.json", "json");
    controllerServingHtml = controller("http://example.com/recordset", "html");

    singlePageRecordset = new Recordset(Recording.all(), { perPage: 1000 });
    manyPageRecordset = new Recordset(Recording.all(), { perPage: 1 });
  });

  it("total count", async () => {
    await new Headers({
      page: manyPageRecordset.page(1),
      controller: controllerServingJson,
    }).apply();
    expect(controllerServingJson.headers["X-Total-Count"]).toBe(
      String(await Recording.all().count()),
    );
  });

  it("no link for html requests", async () => {
    await new Headers({
      page: manyPageRecordset.page(1),
      controller: controllerServingHtml,
    }).apply();
    expect(controllerServingHtml.headers["Link"] == null).toBeTruthy();
  });

  it("no link for json request with single page", async () => {
    await new Headers({
      page: singlePageRecordset.page(1),
      controller: controllerServingJson,
    }).apply();
    expect(controllerServingHtml.headers["Link"] == null).toBeTruthy();
  });

  it("links for json request with multiple pages", async () => {
    await new Headers({
      page: manyPageRecordset.page(1),
      controller: controllerServingJson,
    }).apply();
    expect(controllerServingJson.headers["Link"]).toBe(
      '<http://example.com/recordset.json?page=2>; rel="next"',
    );

    await new Headers({
      page: manyPageRecordset.page(2),
      controller: controllerServingJson,
    }).apply();
    expect(controllerServingJson.headers["Link"]).toBe(
      '<http://example.com/recordset.json?page=3>; rel="next"',
    );
  });

  it("no link for json request with multiple pages on last page", async () => {
    await new Headers({
      page: manyPageRecordset.page(Number(await Recording.all().count())),
      controller: controllerServingJson,
    }).apply();
    expect(controllerServingJson.headers["Link"] == null).toBeTruthy();
  });
});
