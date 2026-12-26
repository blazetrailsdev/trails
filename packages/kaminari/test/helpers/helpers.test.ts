import { beforeEach, describe, expect, it } from "vitest";
import { OutputBuffer } from "@blazetrails/actionview/buffers";
import { toQuery } from "@blazetrails/activesupport";
import { Paginator } from "../../lib/index.js";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reads a tag's private fields. */
type Any = any;

const template = (overrides: object = {}): Any => ({
  render: () => null,
  params: {},
  options: {},
  urlFor: (h: { page: unknown }) => `/foo?page=${h.page}`,
  linkTo: () => "<a href='#'>link</a>",
  outputBuffer: new OutputBuffer(),
  t: (...args: unknown[]) => args,
  ...overrides,
});

describe("PaginatorHelperTest", () => {
  it("view helper methods delegated to template", () => {
    const paginator = new Paginator(template(), { params: {} }) as Any;
    expect(paginator.linkTo("link", "#")).toBe("<a href='#'>link</a>");
  });

  it("view helper methods delegated to template with kwargs work correctly", () => {
    const paginator = new Paginator(template(), { params: {} }) as Any;
    expect(paginator.t("positional", { keyword: "value" })).toEqual([
      "positional",
      { keyword: "value" },
    ]);
  });

  describe("#params", () => {
    let paginator: Any;

    beforeEach(() => {
      paginator = new Paginator(template(), { params: { controller: "foo", action: "bar" } });
    });

    it("when params has no form params", () => {
      expect(paginator.pageTag(template())._params.toHash()).toEqual({
        controller: "foo",
        action: "bar",
      });
    });

    it("when params has form params", () => {
      paginator = new Paginator(
        template({
          params: { authenticity_token: "token", commit: "submit", utf8: "true", _method: "patch" },
        }),
        { params: { controller: "foo", action: "bar" } },
      );

      expect(paginator.pageTag(template())._params.toHash()).toEqual({
        controller: "foo",
        action: "bar",
      });
    });

    it("page_url_for excludes route constraint params", () => {
      const tmpl = template({
        params: { controller: "foo", action: "bar", subdomain: "admin", domain: "example.com" },
        urlFor: (h: Record<string, unknown>) => toQuery(h),
      });

      const url = (new Paginator(tmpl, { params: {} }) as Any).pageTag(tmpl).pageUrlFor(2);

      expect(url).toMatch(/page=2/);
      expect(url).not.toMatch(/subdomain/);
      expect(url).not.toMatch(/domain/);
    });
  });

  it("#param_name", () => {
    const paginator = new Paginator(template(), { paramName: "pagina" }) as Any;
    expect(paginator.pageTag(template())._paramName).toBe("pagina");
  });
});
