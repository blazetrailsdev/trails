import type { Json } from "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import { stubSsrSuccess } from "../support/ssr.js";
import { integrationSession, parsedBody } from "../test-helper.js";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { HTTP } from "@blazetrails/ruby-compat/net/http";

describe("rendering inertia meta tags", () => {
  it("returns meta tag data", async () => {
    const t = integrationSession();

    const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
    await t.get(t.basicMetaPath(), { headers: headers });
    expect(parsedBody(t).props._inertia_meta).toContainExactly(
      { tagName: "meta", name: "description", content: "Inertia rules", headKey: "first_head_key" },
      { tagName: "title", innerContent: "The Inertia title", headKey: "title" },
      {
        tagName: "meta",
        httpEquiv: "content-security-policy",
        content: "default-src 'self';",
        headKey: "third_head_key",
      },
    );
  });

  describe("with multiple title tags", () => {
    it("only renders the last title tag", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.multipleTitleTagsMetaPath(), { headers: headers });
      expect(parsedBody(t).props._inertia_meta).toEqual([
        { tagName: "title", innerContent: "The second Inertia title", headKey: "title" },
      ]);
    });
  });

  describe("with a before filter setting meta tags", () => {
    it("returns the meta tag set from the before filter", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.fromBeforeFilterMetaPath(), { headers: headers });
      expect(parsedBody(t).props._inertia_meta).toEqual([
        {
          tagName: "meta",
          name: "description",
          content: "This is a description set from a before filter",
          headKey: "before_filter_tag",
        },
      ]);
    });
  });

  describe("with duplicate head keys", () => {
    it("returns the last meta tag with the same head key", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.withDuplicateHeadKeysMetaPath(), { headers: headers });
      expect(parsedBody(t).props._inertia_meta).toEqual([
        {
          tagName: "meta",
          name: "description2",
          content: "This is another description",
          headKey: "duplicate_key",
        },
      ]);
    });
  });

  describe("with meta tags set from a module", () => {
    it("overrides the meta tag set from the module", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.overrideTagsFromModuleMetaPath(), { headers: headers });
      expect(parsedBody(t).props._inertia_meta).toEqual([
        {
          tagName: "meta",
          name: "meta_tag_from_concern",
          content: "This is overriden by the controller",
          headKey: "meta_tag_from_concern",
        },
      ]);
    });
  });

  describe("automatic deduplication without head_keys", () => {
    it("dedups on :name, :property, :http_equiv, :charset, and :itemprop keys", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.autoDedupMetaPath(), { headers: headers });
      const metaWithoutHeadKeys = parsedBody<{ props: { _inertia_meta: Json[] } }>(
        t,
      ).props._inertia_meta.map(({ headKey: _, ...tag }) => tag);
      expect(metaWithoutHeadKeys).toContainExactly(
        { tagName: "meta", name: "description", content: "Overridden description" },
        {
          tagName: "meta",
          property: "og:description",
          content: "Overridden Open Graph description",
        },
        { tagName: "meta", httpEquiv: "content-security-policy", content: "Overridden CSP" },
        { tagName: "meta", charset: "Overridden charset" },
      );
    });

    it("allows duplicates for specified meta tags", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.allowedDuplicatesMetaPath(), { headers: headers });
      const metaWithoutHeadKeys = parsedBody<{ props: { _inertia_meta: Json[] } }>(
        t,
      ).props._inertia_meta.map(({ headKey: _, ...tag }) => tag);
      expect(metaWithoutHeadKeys).toContainExactly(
        { tagName: "meta", property: "article:author", content: "Cassian Andor" },
        { tagName: "meta", property: "article:author", content: "Tony Gilroy" },
      );
    });
  });

  it("can clear meta tags", async () => {
    const t = integrationSession();

    const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
    await t.get(t.clearedMetaPath(), { headers: headers });
    expect(parsedBody(t).props._inertia_meta).not.toBeTruthy();
  });

  describe("with server_head enabled via per-controller config", () => {
    it("returns meta tags as ready-to-render HTML strings in the head prop", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.serverHeadMetaPath(), { headers: headers });
      expect(parsedBody(t).props).not.toHaveKey("_inertia_meta");
      expect(parsedBody(t).props.head).toEqual([
        '<meta name="description" content="Inertia rules" data-inertia="first_head_key">',
        '<title data-inertia="title">The Inertia title</title>',
        '<meta http-equiv="content-security-policy" content="default-src &#39;self&#39;;" data-inertia="csp_key">',
        '<script type="application/ld+json" data-inertia="ld_json">{"@context":"https://schema.org"}</script>',
      ]);
    });

    it("omits the prop when there are no meta tags", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.serverHeadEmptyMetaPath(), { headers: headers });
      expect(parsedBody(t).props).not.toHaveKey("head");
    });

    it("raises when a prop with the same name already exists", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await expect(async () => {
        await t.get(t.serverHeadCollisionMetaPath(), { headers: headers });
      }).rejects.toThrow(/`head` prop is reserved/);
    });

    it("raises on the conflicting prop even when the page has no meta tags", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await expect(async () => {
        await t.get(t.serverHeadCollisionWithoutMetaPath(), { headers: headers });
      }).rejects.toThrow(/`head` prop is reserved/);
    });

    it("raises for a deferred prop with the same name on the initial load", async () => {
      const t = integrationSession();

      await expect(async () => {
        await t.get(t.serverHeadCollisionDeferredMetaPath(), { headers: { "X-Inertia": true } });
      }).rejects.toThrow(/`head` prop is reserved/);
    });

    it("raises on partial reloads whose `only` filter excludes the conflicting prop", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await expect(async () => {
        await t.get(t.serverHeadCollisionMetaPath(), {
          headers: { ...headers, "X-Inertia-Partial-Data": "unrelated" },
        });
      }).rejects.toThrow(/`head` prop is reserved/);
    });

    it("raises when prop_transformer re-keys props to strings", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await expect(async () => {
        await t.get(t.serverHeadTransformedCollisionMetaPath(), { headers: headers });
      }).rejects.toThrow(/`head` prop is reserved/);
    });

    describe("with a custom prop name", () => {
      it("serializes meta tags into the configured prop, leaving head free", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
        await t.get(t.serverHeadCustomMetaPath(), { headers: headers });
        expect(parsedBody(t).props.head).toBe("no conflict with a custom prop name");
        expect(parsedBody(t).props.custom_meta).toEqual([
          '<meta name="description" content="Inertia rules" data-inertia="first_head_key">',
        ]);
      });
    });

    describe("on the initial (non-Inertia) request", () => {
      it("renders the same strings into the layout head via inertia_meta_tags", async () => {
        const t = integrationSession();
        await t.get(t.serverHeadMetaPath());
        expect(t.response.body).toContain(
          '<meta name="description" content="Inertia rules" data-inertia="first_head_key">\n<title data-inertia="title">The Inertia title</title>\n<meta http-equiv="content-security-policy" content="default-src &#39;self&#39;;" data-inertia="csp_key">\n<script type="application/ld+json" data-inertia="ld_json">{"@context":"https://schema.org"}</script>',
        );
      });

      it("escapes the copy inside the initial page payload so it cannot break out", async () => {
        const t = integrationSession();
        await t.get(t.serverHeadMetaPath());
        expect(t.response.body.split('<script type="application/ld+json"').slice(1).length).toBe(1);
      });
    });

    describe("with SSR enabled", () => {
      it("renders only the SSR-provided head, with nothing from inertia_meta_tags", async () => {
        const t = integrationSession();

        stubSsrSuccess({
          body: "<div>SSR body</div>",
          head: ['<title data-inertia="title">SSR title</title>'],
        });
        await t.get(t.serverHeadSsrMetaPath());
        expect(t.response.body.split('<title data-inertia="title">').slice(1).length).toBe(1);
        expect(t.response.body).toContain("SSR title");
        expect(t.response.body).not.toContain("The Inertia title");
      });

      it("renders only inertia_meta_tags when SSR falls back", async () => {
        const t = integrationSession();

        vi.spyOn(HTTP, "start").mockImplementation(() => {
          throw new Errno.ECONNREFUSED();
        });
        await t.get(t.serverHeadSsrMetaPath());
        expect(
          t.response.body.split('<title data-inertia="title">The Inertia title</title>').slice(1)
            .length,
        ).toBe(1);
      });
    });
  });

  describe("with default rendering", () => {
    it("returns meta tags with default rendering", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.metaWithDefaultRenderPath(), { headers: headers });
      expect(parsedBody(t).props.some).toBe("prop");
      expect(parsedBody(t).props._inertia_meta).toEqual([
        {
          tagName: "meta",
          name: "description",
          content: "default rendering still works",
          headKey: "meta-name-description",
        },
      ]);
    });
  });

  describe("with a title template", () => {
    it("runs in controller context with the current title", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.titleTemplateMetaPath(), { headers: headers });
      expect(parsedBody(t).props._inertia_meta).toEqual([
        { tagName: "title", innerContent: "The Page - Inertia App", headKey: "title" },
      ]);
    });

    it("synthesizes a default title when the page defines none", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.titleTemplateDefaultMetaPath(), { headers: headers });
      expect(parsedBody(t).props._inertia_meta).toEqual([
        { tagName: "title", innerContent: "Inertia App", headKey: "title" },
      ]);
    });

    it("raises when the template is not callable", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await expect(async () => {
        await t.get(t.titleTemplateInvalidMetaPath(), { headers: headers });
      }).rejects.toThrow(/meta_title_template must be callable/);
    });

    describe("with server_head enabled", () => {
      it("applies the template before serializing to HTML strings", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
        await t.get(t.serverHeadTitleTemplateMetaPath(), { headers: headers });
        expect(parsedBody(t).props.head).toEqual([
          '<title data-inertia="title">The Page - Inertia App</title>',
          '<meta name="description" content="Inertia rules" data-inertia="desc_key">',
        ]);
      });

      it("renders the default title into the layout on the initial load", async () => {
        const t = integrationSession();

        await t.get(t.serverHeadTitleTemplateDefaultMetaPath());
        expect(t.response.body).toContain('<title data-inertia="title">Inertia App</title>');
      });
    });
  });
});
