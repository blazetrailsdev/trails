import type { BaseHelpers } from "@blazetrails/actionpack";
import { TestController } from "@blazetrails/actionview/test-case";
import { Encoding } from "@blazetrails/activesupport/json/encoding";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MetaTag } from "../../lib/index.js";
import "../test-helper.js";
import { withInertiaConfig } from "../support/helper-module.js";
import { htmlSafe, isHtmlSafe } from "@blazetrails/activesupport";

const EMPTY_PAGE = { component: "Test", url: "/", version: null };

describe("InertiaRails::Helper", () => {
  let controller: TestController;
  let helper: BaseHelpers & { tag(): { title(content: string): unknown } };
  beforeEach(async () => {
    controller = await TestController.new();
    helper = controller.viewContext() as unknown as typeof helper;
  });

  describe("#inertia_rendering?", () => {
    describe("when not rendering through Inertia", () => {
      it("returns nil", async () => {
        expect(helper.isInertiaRendering()).toBeNull();
      });
    });

    describe("when rendering through Inertia", () => {
      it("returns true", async () => {
        controller._inertiaRendering = true;
        expect(helper.isInertiaRendering()).toBe(true);
      });
    });
  });

  describe("#inertia_ssr_head", () => {
    it("renders the block when the response was not server-side rendered", async () => {
      const fallback = () => helper.tag().title("Fallback");
      expect(String(await helper.inertiaSsrHead(fallback))).toBe("<title>Fallback</title>");
    });

    it("renders the SSR head instead of the block", async () => {
      controller._inertiaSsrHead = htmlSafe("<title inertia>SSR</title>");
      const fallback = () => helper.tag().title("Fallback");
      expect(String(await helper.inertiaSsrHead(fallback))).toBe("<title inertia>SSR</title>");
    });

    it("skips the block when the SSR head is empty", async () => {
      controller._inertiaSsrHead = htmlSafe("");
      const fallback = () => helper.tag().title("Fallback");
      expect(String(await helper.inertiaSsrHead(fallback))).toBe("");
    });
  });

  describe("#inertia_root", () => {
    function stubContentSecurityPolicyNonce(value: string | null) {
      Object.defineProperty(helper, "contentSecurityPolicyNonce", { value: () => value });
    }

    describe("when using a script element for the initial page", () => {
      withInertiaConfig({ useScriptElementForInitialPage: true });
      it("renders the script tag with the Rails CSP nonce", async () => {
        stubContentSecurityPolicyNonce("test-nonce");
        const page = {
          component: "TestComponent",
          props: { message: "Hello" },
          url: "/test",
          version: null,
        };
        expect(String(helper.inertiaRoot({ page: page }))).toContain(
          '<script data-page="app" type="application/json" nonce="test-nonce">',
        );
      });

      it("does not render a nonce attribute when Rails does not provide a nonce", async () => {
        stubContentSecurityPolicyNonce(null);
        const page = {
          component: "TestComponent",
          props: { message: "Hello" },
          url: "/test",
          version: null,
        };
        expect(String(helper.inertiaRoot({ page: page }))).not.toContain(" nonce=");
      });

      describe("with ActiveSupport.escape_html_entities_in_json off", () => {
        let original: boolean;
        beforeEach(() => {
          original = Encoding.escapeHtmlEntitiesInJson;
          Encoding.escapeHtmlEntitiesInJson = false;
        });
        afterEach(() => {
          Encoding.escapeHtmlEntitiesInJson = original;
        });
        it("keeps prop content inside the script element", async () => {
          const page = {
            component: "TestComponent",
            props: { closer: "</script><script>alert(1)</script>" },
          };
          const json = String(helper.inertiaRoot({ page: page })).match(
            /<script[^>]*>(.*?)<\/script/s,
          )![1];
          expect(JSON.parse(json)).toEqual(page);
        });
      });
    });

    describe("when using a data-page attribute for the initial page", () => {
      withInertiaConfig({ useScriptElementForInitialPage: false });
      it("preserves the existing non-script rendering", async () => {
        stubContentSecurityPolicyNonce("test-nonce");
        const page = {
          component: "TestComponent",
          props: { message: "Hello" },
          url: "/test",
          version: null,
        };
        const result = String(helper.inertiaRoot({ page: page }));
        expect(result).toContain('<div id="app" data-page=');
        expect(result).not.toContain("<script");
        expect(result).not.toContain(" nonce=");
      });
    });
  });

  describe("#inertia_meta_tags", () => {
    describe("when the response was server-side rendered", () => {
      describe("with a non-empty SSR head", () => {
        it("renders nothing, because the tags are delivered through inertia_ssr_head", async () => {
          controller._inertiaPage = {
            ...EMPTY_PAGE,
            props: {
              _inertia_meta: [
                new MetaTag({ name: "description", content: "Inertia rules", headKey: "my_key" }),
              ],
            },
          };
          controller._inertiaSsrHead = htmlSafe('<title inertia="title">SSR Title</title>');
          expect(String(helper.inertiaMetaTags())).toBe("");
        });
      });

      describe("with an empty SSR head", () => {
        it("renders nothing, because SSR is the authority for head content", async () => {
          controller._inertiaPage = {
            ...EMPTY_PAGE,
            props: {
              _inertia_meta: [
                new MetaTag({ name: "description", content: "Inertia rules", headKey: "my_key" }),
              ],
            },
          };
          controller._inertiaSsrHead = htmlSafe("");
          expect(String(helper.inertiaMetaTags())).toBe("");
        });
      });
    });

    describe("basic rendering", () => {
      it("generates a meta tag", async () => {
        controller._inertiaPage = {
          ...EMPTY_PAGE,
          props: {
            _inertia_meta: [
              new MetaTag({ name: "description", content: "Inertia rules", headKey: "my_key" }),
            ],
          },
        };
        expect(String(helper.inertiaMetaTags())).toBe(
          '<meta name="description" content="Inertia rules" inertia="my_key">',
        );
      });

      describe("with use_data_inertia_head_attribute: true", () => {
        withInertiaConfig({ useDataInertiaHeadAttribute: true });
        it("generates a meta tag with data-inertia attribute", async () => {
          controller._inertiaPage = {
            ...EMPTY_PAGE,
            props: {
              _inertia_meta: [
                new MetaTag({ name: "description", content: "Inertia rules", headKey: "my_key" }),
              ],
            },
          };
          expect(String(helper.inertiaMetaTags())).toBe(
            '<meta name="description" content="Inertia rules" data-inertia="my_key">',
          );
        });
      });
    });

    describe("with server_head serialization (HTML strings in the head prop)", () => {
      withInertiaConfig({ serverHead: true });
      it("renders the strings as-is", async () => {
        controller._inertiaPage = {
          ...EMPTY_PAGE,
          props: {
            head: [
              htmlSafe('<meta name="description" content="Inertia rules" data-inertia="my_key">'),
              htmlSafe('<title data-inertia="title">Inertia Page Title</title>'),
            ],
          },
        };
        expect(String(helper.inertiaMetaTags())).toEqual(
          '<meta name="description" content="Inertia rules" data-inertia="my_key">\n<title data-inertia="title">Inertia Page Title</title>',
        );
      });

      it("returns html_safe output", async () => {
        controller._inertiaPage = {
          ...EMPTY_PAGE,
          props: {
            head: [
              htmlSafe('<meta name="description" content="Inertia rules" data-inertia="my_key">'),
              htmlSafe('<title data-inertia="title">Inertia Page Title</title>'),
            ],
          },
        };
        expect(isHtmlSafe(helper.inertiaMetaTags())).toBeTruthy();
      });

      describe("with a custom prop name", () => {
        withInertiaConfig({ serverHead: "custom_meta" });
        it("reads the configured prop", async () => {
          controller._inertiaPage = {
            ...EMPTY_PAGE,
            props: {
              head: [
                htmlSafe('<meta name="description" content="Inertia rules" data-inertia="my_key">'),
                htmlSafe('<title data-inertia="title">Inertia Page Title</title>'),
              ],
            },
          };
          controller._inertiaPage = {
            ...EMPTY_PAGE,
            props: { custom_meta: [htmlSafe('<title data-inertia="title">Custom</title>')] },
          };
          expect(String(helper.inertiaMetaTags())).toBe(
            '<title data-inertia="title">Custom</title>',
          );
        });
      });
    });

    describe("with plain strings in the structured prop", () => {
      it("escapes them", async () => {
        controller._inertiaPage = {
          ...EMPTY_PAGE,
          props: { _inertia_meta: ['<script>alert("XSS")</script>'] },
        };
        expect(String(helper.inertiaMetaTags())).toBe(
          "&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;",
        );
      });
    });

    describe("with multiple meta tags", () => {
      it("generates multiple meta tags", async () => {
        controller._inertiaPage = {
          ...EMPTY_PAGE,
          props: {
            _inertia_meta: [
              new MetaTag({
                tagName: "title",
                innerContent: "Inertia Page Title",
                headKey: "meta-12345678",
              }),
              new MetaTag({
                name: "description",
                content: "Inertia rules",
                headKey: "meta-23456789",
              }),
              new MetaTag({
                tagName: "script",
                type: "application/ld+json",
                innerContent: { "@context": "https://schema.org" },
                headKey: "meta-34567890",
              }),
            ],
          },
        };
        expect(String(helper.inertiaMetaTags())).toInclude(
          '<title inertia="title">Inertia Page Title</title>\n',
          '<meta name="description" content="Inertia rules" inertia="meta-23456789">\n',
          '<script type="application/ld+json" inertia="meta-34567890">{"@context":"https://schema.org"}</script>',
        );
      });

      describe("with use_data_inertia_head_attribute: true", () => {
        withInertiaConfig({ useDataInertiaHeadAttribute: true });
        it("generates multiple meta tags with data-inertia attribute", async () => {
          controller._inertiaPage = {
            ...EMPTY_PAGE,
            props: {
              _inertia_meta: [
                new MetaTag({
                  tagName: "title",
                  innerContent: "Inertia Page Title",
                  headKey: "meta-12345678",
                }),
                new MetaTag({
                  name: "description",
                  content: "Inertia rules",
                  headKey: "meta-23456789",
                }),
                new MetaTag({
                  tagName: "script",
                  type: "application/ld+json",
                  innerContent: { "@context": "https://schema.org" },
                  headKey: "meta-34567890",
                }),
              ],
            },
          };
          expect(String(helper.inertiaMetaTags())).toInclude(
            '<title data-inertia="title">Inertia Page Title</title>\n',
            '<meta name="description" content="Inertia rules" data-inertia="meta-23456789">\n',
            '<script type="application/ld+json" data-inertia="meta-34567890">{"@context":"https://schema.org"}</script>',
          );
        });
      });
    });

    describe("default_title", () => {
      describe("without an Inertia page", () => {
        it("renders the default title as a plain tag", async () => {
          expect(String(helper.inertiaMetaTags({ defaultTitle: "My App" }))).toBe(
            "<title>My App</title>",
          );
        });
      });

      describe("with meta tags but no server-side title", () => {
        it("appends the default title after the meta tags", async () => {
          controller._inertiaPage = {
            ...EMPTY_PAGE,
            props: {
              _inertia_meta: [
                new MetaTag({ name: "description", content: "Inertia rules", headKey: "my_key" }),
              ],
            },
          };
          expect(String(helper.inertiaMetaTags({ defaultTitle: "My App" }))).toBe(
            '<meta name="description" content="Inertia rules" inertia="my_key">\n<title>My App</title>',
          );
        });
      });

      describe("with a server-side title", () => {
        it("does not add the default title", async () => {
          controller._inertiaPage = {
            ...EMPTY_PAGE,
            props: { _inertia_meta: [new MetaTag({ title: "Events" })] },
          };
          expect(String(helper.inertiaMetaTags({ defaultTitle: "My App" }))).toBe(
            '<title inertia="title">Events</title>',
          );
        });
      });

      describe("with an SSR head without a title", () => {
        it("renders only the default title", async () => {
          controller._inertiaSsrHead = htmlSafe('<meta name="description" inertia>');
          expect(String(helper.inertiaMetaTags({ defaultTitle: "My App" }))).toBe(
            "<title>My App</title>",
          );
        });
      });

      describe("with an SSR head with a title", () => {
        it("does not add the default title", async () => {
          controller._inertiaSsrHead = htmlSafe('<title inertia="title">SSR Title</title>');
          expect(String(helper.inertiaMetaTags({ defaultTitle: "My App" }))).toBe("");
        });
      });
    });
  });
});
