import { beforeEach, describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import { TestCase } from "@blazetrails/actionpack/testing";
import { include } from "@blazetrails/ruby-compat/include";
import { HttpCacheResponder as HttpCacheResponderModule, Responder } from "../../lib/index.js";
import { Address, ApplicationController, Routes } from "../test-helper.js";

const utc = (year: number, month = 1) => Time.utc(year, month);

class HttpCacheResponder extends Responder {
  static {
    include(this, HttpCacheResponderModule);
  }
}

class HttpCacheController extends ApplicationController {
  static {
    this.responder = HttpCacheResponder;
  }

  static readonly HTTP_CACHE_PARAM_VALUES: Record<string, boolean> = { false: false };

  async single() {
    const httpCache =
      HttpCacheController.HTTP_CACHE_PARAM_VALUES[String(this.params.get("http_cache") ?? "")] ??
      null;

    if (this.params.get("last_modified") != null) this.response.lastModified = utc(2008);
    await this.respondWith(new Address(utc(2009)), { httpCache });
  }

  async nested() {
    await this.respondWith(new Address(utc(2009)), new Address(utc(2008)));
  }

  async collection() {
    await this.respondWith([new Address(utc(2009)), new Address(utc(2008))]);
  }

  async notPersisted() {
    const model = new Address(utc(2009));
    model.persisted = false;
    await this.respondWith(model);
  }

  async empty() {
    await this.respondWith([]);
  }
}

class HttpCacheResponderTest extends TestCase {
  declare controller: HttpCacheController;

  static {
    this.tests(HttpCacheController);
  }
}

describe("HttpCacheResponderTest", () => {
  let tc: HttpCacheResponderTest;

  beforeEach(async ({ task }) => {
    tc = new HttpCacheResponderTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
    tc.request.accept = "application/xml";
    Object.defineProperty(tc.controller, "polymorphicUrl", {
      value: () => "/",
      configurable: true,
    });
  });

  it("last modified at is set with single resource on get", async () => {
    await tc.get("single");
    expect(tc.response.headers.get("Last-Modified")).toBe(utc(2009).httpdate());
    expect(tc.response.body).toBe("<xml />");
    expect(tc.response.status).toBe(200);
  });

  it("returns not modified if return is cache is still valid", async () => {
    tc.request.env["HTTP_IF_MODIFIED_SINCE"] = utc(2009, 6).httpdate();
    await tc.get("single");
    expect(tc.response.status).toBe(304);
    expect(" ").toContain(tc.response.body);
  });

  it("refreshes last modified if cache is expired", async () => {
    tc.request.env["HTTP_IF_MODIFIED_SINCE"] = utc(2008, 6).httpdate();
    await tc.get("single");
    expect(tc.response.headers.get("Last-Modified")).toBe(utc(2009).httpdate());
    expect(tc.response.body).toBe("<xml />");
    expect(tc.response.status).toBe(200);
  });

  it("does not set cache unless get requests", async () => {
    await tc.post("single");
    expect(tc.response.headers.get("Last-Modified") ?? null).toBeNull();
    expect(tc.response.status).toBe(201);
  });

  it("does not use cache unless get requests", async () => {
    tc.request.env["HTTP_IF_MODIFIED_SINCE"] = utc(2009, 6).httpdate();
    await tc.post("single");
    expect(tc.response.status).toBe(201);
  });

  it("does not set cache if http cache is false", async () => {
    await tc.get("single", { params: { http_cache: false } });
    expect(tc.response.headers.get("Last-Modified") ?? null).toBeNull();
    expect(tc.response.status).toBe(200);
  });

  it("does not use cache if http cache is false", async () => {
    tc.request.env["HTTP_IF_MODIFIED_SINCE"] = utc(2009, 6).httpdate();
    await tc.get("single", { params: { http_cache: false } });
    expect(tc.response.status).toBe(200);
  });

  it("does not set cache for collection", async () => {
    await tc.get("collection");
    expect(tc.response.headers.get("Last-Modified") ?? null).toBeNull();
    expect(tc.response.status).toBe(200);
  });

  it("works for nested resources", async () => {
    await tc.get("nested");
    expect(tc.response.headers.get("Last-Modified")).toBe(utc(2009).httpdate());
    expect(tc.response.body).toMatch(/xml/);
    expect(tc.response.status).toBe(200);
  });

  it("work with an empty array", async () => {
    await tc.get("empty");
    expect(tc.response.headers.get("Last-Modified") ?? null).toBeNull();
    expect(tc.response.body).toMatch(/xml/);
    expect(tc.response.status).toBe(200);
  });

  it("it does not set body etag for single resource", async () => {
    await tc.get("single");
    expect(tc.response.headers.get("ETag") ?? null).toBeNull();
  });

  it("does not set cache for new records", async () => {
    await tc.get("notPersisted");
    expect(tc.response.headers.get("Last-Modified") ?? null).toBeNull();
    expect(tc.response.body).toBe("<xml />");
    expect(tc.response.status).toBe(200);
  });
});
