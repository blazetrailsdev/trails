import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { MetaTag } from "../../lib/index.js";
import { withInertiaConfig } from "../support/helper-module.js";
import { ActiveSupportJSON, SafeBuffer } from "@blazetrails/activesupport";
import { ActionController } from "@blazetrails/actionpack";
import { Digest } from "@blazetrails/ruby-compat/digest";

describe("InertiaRails::MetaTag", () => {
  describe("#to_json", () => {
    it("returns the meta tag as JSON", () => {
      const dummyHeadKey = "meta-12345678";
      const expectedJson = ActiveSupportJSON.encode({
        tagName: "meta",
        headKey: dummyHeadKey,
        name: "description",
        content: "Inertia rules",
      });
      const metaTag = new MetaTag({
        headKey: dummyHeadKey,
        name: "description",
        content: "Inertia rules",
      });
      expect(ActiveSupportJSON.encode(metaTag)).toEqual(expectedJson);
    });

    it("transforms snake_case keys to camelCase", () => {
      const dummyHeadKey = "meta-12345678";
      const metaTag = new MetaTag({
        headKey: dummyHeadKey,
        httpEquiv: "content-security-policy",
        content: "default-src 'self'",
      });
      const expectedJson = ActiveSupportJSON.encode({
        tagName: "meta",
        headKey: dummyHeadKey,
        httpEquiv: "content-security-policy",
        content: "default-src 'self'",
      });
      expect(ActiveSupportJSON.encode(metaTag)).toEqual(expectedJson);
    });

    it("handles JSON LD content", () => {
      const dummyHeadKey = "meta-12345678";
      const metaTag = new MetaTag({
        tagName: "script",
        headKey: dummyHeadKey,
        type: "application/ld+json",
        innerContent: { "@context": "https://schema.org" },
      });
      const expectedJson = ActiveSupportJSON.encode({
        tagName: "script",
        headKey: dummyHeadKey,
        type: "application/ld+json",
        innerContent: { "@context": "https://schema.org" },
      });
      expect(ActiveSupportJSON.encode(metaTag)).toEqual(expectedJson);
    });

    it("marks executable script tags with text/plain", () => {
      const dummyHeadKey = "meta-12345678";
      const metaTag = new MetaTag({
        tagName: "script",
        headKey: dummyHeadKey,
        innerContent: '<script>alert("XSS")</script>',
        type: "application/javascript",
      });
      const expectedJson = ActiveSupportJSON.encode({
        tagName: "script",
        headKey: dummyHeadKey,
        type: "text/plain",
        innerContent: '<script>alert("XSS")</script>',
      });
      expect(ActiveSupportJSON.encode(metaTag)).toEqual(expectedJson);
    });
  });

  describe("generated head keys", () => {
    it("generates a headKey of the format {tag name}-{hexdigest of tag content}", () => {
      const metaTag = new MetaTag({ someName: "description", content: "Inertia rules" });
      const expectedHeadKey = `meta-${Digest.SHA256.hexdigest("content=Inertia rules&some_name=description").slice(0, 8)}`;
      expect(metaTag.asJson().headKey).toEqual(expectedHeadKey);
    });

    it("generates the same headKey regardless of hash data order", () => {
      const firstTags = new MetaTag({ someName: "description", content: "Inertia rules" }).asJson();
      const firstHeadKey = firstTags.headKey;
      const secondTags = new MetaTag({
        content: "Inertia rules",
        someName: "description",
      }).asJson();
      const secondHeadKey = secondTags.headKey;
      expect(firstHeadKey).toEqual(secondHeadKey);
    });

    it("generates a different headKey for different content", () => {
      const firstTags = new MetaTag({ someName: "thing", content: "Inertia rules" }).asJson();
      const firstHeadKey = firstTags.headKey;
      const secondTags = new MetaTag({ someName: "thing", content: "Inertia rocks" }).asJson();
      const secondHeadKey = secondTags.headKey;
      expect(firstHeadKey).not.toEqual(secondHeadKey);
    });

    it("respects a user specified head_key", () => {
      const customHeadKey = "blah";
      const metaTag = new MetaTag({
        headKey: customHeadKey,
        name: "description",
        content: "Inertia rules",
      });
      expect(metaTag.asJson().headKey).toEqual(customHeadKey);
    });

    it("generates a head key by the name attribute if no head_key is provided", () => {
      const metaTag = new MetaTag({ name: "description", content: "Inertia rules" });
      expect(metaTag.asJson().headKey).toBe("meta-name-description");
    });

    it("generates a head key by the http_equiv attribute if no head_key is provided", () => {
      const metaTag = new MetaTag({
        httpEquiv: "content-security-policy",
        content: "default-src 'self'",
      });
      expect(metaTag.asJson().headKey).toBe("meta-http_equiv-content-security-policy");
    });

    it("generates a head key by the property attribute if no head_key is provided", () => {
      const metaTag = new MetaTag({ property: "og:title", content: "Inertia Rocks" });
      expect(metaTag.asJson().headKey).toBe("meta-property-og-title");
    });

    describe("with allow_duplicates set to true", () => {
      it("generates a head key with a unique suffix", () => {
        const metaTag = new MetaTag({
          name: "description",
          content: "Inertia rules",
          allowDuplicates: true,
        });
        const expectedHash = Digest.SHA256.hexdigest(
          "content=Inertia rules&name=description",
        ).slice(0, 8);
        expect(metaTag.asJson().headKey).toEqual(`meta-name-description-${expectedHash}`);
      });
    });
  });

  describe("#to_tag", () => {
    it("returns a string meta tag", () => {
      const dummyHeadKey = "meta-12345678";
      const metaTag = new MetaTag({
        headKey: dummyHeadKey,
        name: "description",
        content: "Inertia rules",
      });
      const tagHelper = ActionController.Base.helpers().tag();
      const tag = metaTag.toTag(tagHelper);
      expect(tag).toBeInstanceOf(SafeBuffer);
      expect(String(tag)).toBe(
        '<meta name="description" content="Inertia rules" inertia="meta-12345678">',
      );
    });

    it("defaults to a standalone tag builder when no helper is given", () => {
      const dummyHeadKey = "meta-12345678";
      const metaTag = new MetaTag({
        headKey: dummyHeadKey,
        name: "description",
        content: "Inertia rules",
      });
      const tag = metaTag.toTag();
      expect(String(tag)).toBe(
        '<meta name="description" content="Inertia rules" inertia="meta-12345678">',
      );
    });

    describe("with an explicit inertia_attribute", () => {
      it("marks the tag with the given attribute", () => {
        const dummyHeadKey = "meta-12345678";
        const metaTag = new MetaTag({
          headKey: dummyHeadKey,
          name: "description",
          content: "Inertia rules",
        });
        const tagHelper = ActionController.Base.helpers().tag();
        const tag = metaTag.toTag(tagHelper, { inertiaAttribute: "data-inertia" });
        expect(String(tag)).toBe(
          '<meta name="description" content="Inertia rules" data-inertia="meta-12345678">',
        );
      });

      describe("when the global configuration says otherwise", () => {
        withInertiaConfig({ useDataInertiaHeadAttribute: true });
        it("takes precedence over the global configuration", () => {
          const dummyHeadKey = "meta-12345678";
          const metaTag = new MetaTag({
            headKey: dummyHeadKey,
            name: "description",
            content: "Inertia rules",
          });
          const tagHelper = ActionController.Base.helpers().tag();
          const tag = metaTag.toTag(tagHelper, { inertiaAttribute: "inertia" });
          expect(String(tag)).toBe(
            '<meta name="description" content="Inertia rules" inertia="meta-12345678">',
          );
        });
      });
    });

    it("renders kebab case", () => {
      const dummyHeadKey = "meta-12345678";
      const metaTag = new MetaTag({
        tagName: "meta",
        headKey: dummyHeadKey,
        httpEquiv: "X-UA-Compatible",
        content: "IE=edge",
      });
      const tagHelper = ActionController.Base.helpers().tag();
      const tag = metaTag.toTag(tagHelper);
      expect(String(tag)).toBe(
        '<meta http-equiv="X-UA-Compatible" content="IE=edge" inertia="meta-12345678">',
      );
    });

    describe("with use_data_inertia_head_attribute set to true", () => {
      withInertiaConfig({ useDataInertiaHeadAttribute: true });
      it("returns a string meta tag", () => {
        const dummyHeadKey = "meta-12345678";
        const metaTag = new MetaTag({
          headKey: dummyHeadKey,
          name: "description",
          content: "Inertia rules",
        });
        const tagHelper = ActionController.Base.helpers().tag();
        const tag = metaTag.toTag(tagHelper);
        expect(tag).toBeInstanceOf(SafeBuffer);
        expect(String(tag)).toBe(
          '<meta name="description" content="Inertia rules" data-inertia="meta-12345678">',
        );
      });

      it("renders kebab case", () => {
        const dummyHeadKey = "meta-12345678";
        const metaTag = new MetaTag({
          tagName: "meta",
          headKey: dummyHeadKey,
          httpEquiv: "X-UA-Compatible",
          content: "IE=edge",
        });
        const tagHelper = ActionController.Base.helpers().tag();
        const tag = metaTag.toTag(tagHelper);
        expect(String(tag)).toBe(
          '<meta http-equiv="X-UA-Compatible" content="IE=edge" data-inertia="meta-12345678">',
        );
      });
    });

    describe("script tag rendering", () => {
      it("renders JSON LD content correctly", () => {
        const dummyHeadKey = "meta-12345678";
        const metaTag = new MetaTag({
          tagName: "script",
          headKey: dummyHeadKey,
          type: "application/ld+json",
          innerContent: { "@context": "https://schema.org" },
        });
        const tagHelper = ActionController.Base.helpers().tag();
        const tag = metaTag.toTag(tagHelper);
        expect(String(tag)).toBe(
          '<script type="application/ld+json" inertia="meta-12345678">{"@context":"https://schema.org"}</script>',
        );
      });

      it("adds text/plain and escapes all other script tags", () => {
        const dummyHeadKey = "meta-12345678";
        const metaTag = new MetaTag({
          tagName: "script",
          headKey: dummyHeadKey,
          type: "application/javascript",
          innerContent: 'alert("XSS")',
        });
        const tagHelper = ActionController.Base.helpers().tag();
        const tag = metaTag.toTag(tagHelper);
        expect(String(tag)).toBe(
          '<script type="text/plain" inertia="meta-12345678">alert(&quot;XSS&quot;)</script>',
        );
      });
    });

    describe("rendering unary tags", () => {
      for (const tagName of MetaTag.UNARY_TAGS) {
        it(`renders a content attribute for a ${tagName} tag`, () => {
          const metaTag = new MetaTag({
            tagName,
            headKey: "meta-12345678",
            content: "Inertia rules",
          });
          const tag = metaTag.toTag(ActionController.Base.helpers().tag());
          expect(String(tag)).toContain(
            `<${tagName} content="Inertia rules" inertia="meta-12345678">`,
          );
        });
      }
    });

    it("escapes inner content for non-script tags", () => {
      const dummyHeadKey = "meta-12345678";
      const metaTag = new MetaTag({
        tagName: "div",
        headKey: dummyHeadKey,
        innerContent: '<script>alert("XSS")</script>',
      });
      const tagHelper = ActionController.Base.helpers().tag();
      const tag = metaTag.toTag(tagHelper);
      expect(String(tag)).toBe(
        '<div inertia="meta-12345678">&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;</div>',
      );
    });
  });

  describe("title tag rendering", () => {
    it("renders a title tag if only a title key is provided", () => {
      const dummyHeadKey = "meta-12345678";
      const metaTag = new MetaTag({
        tagName: "title",
        headKey: dummyHeadKey,
        innerContent: "Inertia Page Title",
      });
      const tag = metaTag.toTag(ActionController.Base.helpers().tag());
      expect(String(tag)).toBe('<title inertia="title">Inertia Page Title</title>');
    });

    describe("when only a title key is provided", () => {
      it("renders JSON correctly", () => {
        const titleTag = new MetaTag({ title: "Inertia Is Great", headKey: "title" });
        expect(ActiveSupportJSON.encode(titleTag)).toEqual(
          ActiveSupportJSON.encode({
            tagName: "title",
            headKey: "title",
            innerContent: "Inertia Is Great",
          }),
        );
      });

      it("renders a title tag", () => {
        const titleTag = new MetaTag({ title: "Inertia Is Great", headKey: "title" });
        const tagHelper = ActionController.Base.helpers().tag();
        expect(String(titleTag.toTag(tagHelper))).toBe(
          '<title inertia="title">Inertia Is Great</title>',
        );
      });
    });
  });
});
