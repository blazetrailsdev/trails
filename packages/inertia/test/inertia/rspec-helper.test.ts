import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveStream } from "../../lib/index.js";
import { RSpec } from "../../lib/rspec.js";
import { Testing } from "../../lib/testing.js";
import { integrationSession } from "../test-helper.js";
import { isPresent } from "@blazetrails/activesupport";
import { rbObjDup } from "@blazetrails/ruby-compat/include";

describe("InertiaRails::RSpec", () => {
  describe("auto-detected inertia tests (no flag needed)", () => {
    describe("with props", () => {
      it("has props", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        t.expectInertia().toHaveExactProps({ name: "Brandon", sport: "hockey" });
      });

      it("has props using have_props matcher", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        t.expectInertia().toHaveProps({ sport: "hockey" });
      });

      it("can retrieve props with symbol keys", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia().props.name).toBe("Brandon");
      });

      it("can retrieve props with string keys (indifferent access)", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia().props.name).toBe("Brandon");
      });
    });

    describe("with props during sequential request", () => {
      it("has props (symbol keys work)", async () => {
        const t = integrationSession();
        await t.get(t.propsPath(), { headers: { "X-Inertia": true } });
        t.expectInertia().toHaveExactProps({ name: "Brandon", sport: "hockey" });
      });

      it("has props (string keys also work)", async () => {
        const t = integrationSession();
        await t.get(t.propsPath(), { headers: { "X-Inertia": true } });
        t.expectInertia().toHaveExactProps({ name: "Brandon", sport: "hockey" });
      });

      it("can retrieve props with symbol keys", async () => {
        const t = integrationSession();
        await t.get(t.propsPath(), { headers: { "X-Inertia": true } });
        expect(t.inertia().props.name).toBe("Brandon");
      });

      it("can retrieve props with string keys (indifferent access)", async () => {
        const t = integrationSession();
        await t.get(t.propsPath(), { headers: { "X-Inertia": true } });
        expect(t.inertia().props.name).toBe("Brandon");
      });
    });

    describe("with view data", () => {
      it("has view data", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        t.expectInertia().toHaveExactViewData({ name: "Brian", sport: "basketball" });
      });

      it("has view data using have_view_data matcher", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        t.expectInertia().toHaveViewData({ sport: "basketball" });
      });

      it("can retrieve view data", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        expect(t.inertia().viewData.name).toBe("Brian");
      });
    });

    describe("with component name", () => {
      it("has the component name", async () => {
        const t = integrationSession();
        await t.get(t.componentPath());
        t.expectInertia().toRenderComponent("TestComponent");
      });

      it("can retrieve the component name", async () => {
        const t = integrationSession();
        await t.get(t.componentPath());
        expect(t.inertia().component).toBe("TestComponent");
      });
    });

    describe("with _inertia_meta", () => {
      it("has _inertia_meta prop", async () => {
        const t = integrationSession();
        await t.get(t.basicMetaPath());
        t.expectInertia().toHaveProps({
          _inertia_meta: [
            {
              tagName: "meta",
              name: "description",
              content: "Inertia rules",
              headKey: "first_head_key",
            },
            { tagName: "title", innerContent: "The Inertia title", headKey: "title" },
            {
              tagName: "meta",
              httpEquiv: "content-security-policy",
              content: "default-src 'self';",
              headKey: "third_head_key",
            },
          ],
        });
      });
    });

    describe("with _inertia_meta during sequential request", () => {
      it("has _inertia_meta prop", async () => {
        const t = integrationSession();
        await t.get(t.basicMetaPath(), { headers: { "X-Inertia": true } });
        t.expectInertia().toHaveProps({
          _inertia_meta: [
            {
              tagName: "meta",
              name: "description",
              content: "Inertia rules",
              headKey: "first_head_key",
            },
            { tagName: "title", innerContent: "The Inertia title", headKey: "title" },
            {
              tagName: "meta",
              httpEquiv: "content-security-policy",
              content: "default-src 'self';",
              headKey: "third_head_key",
            },
          ],
        });
      });
    });
  });

  describe("deprecated inertia: true flag", { meta: { inertia: true } }, () => {
    it("still works for backwards compatibility", async () => {
      const t = integrationSession();
      await t.get(t.propsPath());
      t.expectInertia().toHaveExactProps({ name: "Brandon", sport: "hockey" });
    });
  });

  describe("deprecated matchers", () => {
    it("include_props still works but is deprecated", async () => {
      const t = integrationSession();
      await t.get(t.propsPath());
      t.expectInertia().includeProps({ sport: "hockey" });
    });
  });

  describe("be_inertia_response matcher", () => {
    it("matches when response is an Inertia response", async () => {
      const t = integrationSession();

      await t.get(t.propsPath());
      expect(t.inertia()).toBeInertiaResponse();
    });

    it("does not match when response is not an Inertia response", async () => {
      const t = integrationSession();

      await t.get(t.nonInertiafiedPath());
      expect(t.inertia()).not.toBeInertiaResponse();
    });

    it("fails with helpful message when given unexpected type", async () => {
      const t = integrationSession();

      await t.get(t.propsPath());
      expect(t.response).not.toBeInertiaResponse();
      expect(() => {
        expect(t.response).toBeInertiaResponse();
      }).toThrow(/expected `inertia` helper/);
    });
  });

  describe("expecting inertia on a non inertia route", { meta: { inertia: true } }, () => {
    it("does not complain about test helpers", async () => {
      const t = integrationSession();
      await t.get(t.nonInertiafiedPath());
      const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
      expect(() => {
        t.expectInertia();
      }).not.toThrow();
      write.mockRestore();
    });

    it("warns that the renderer was never created", async () => {
      const t = integrationSession();
      await t.get(t.nonInertiafiedPath());
      const warnMessage =
        "WARNING: the test never created an Inertia renderer. " +
        "Maybe the code wasn't able to reach a `render inertia:` call? If this was intended, " +
        "or you don't want to see this message, set " +
        "::RSpec.configuration.inertia[:skip_missing_renderer_warnings] = true";
      const messages: string[] = [];
      vi.spyOn(stderr, "write").mockImplementation((chunk) => messages.push(String(chunk)) > 0);
      t.expectInertia();
      expect(messages[0].trimEnd()).toBe(warnMessage);
    });

    describe("with the :skip_missing_renderer_warnings setting set to true", () => {
      let original: boolean;
      afterEach(() => {
        RSpec.configuration.inertia["skipMissingRendererWarnings"] = original;
      });
      it("skips the warning", async () => {
        const t = integrationSession();
        await t.get(t.nonInertiafiedPath());
        original = RSpec.configuration.inertia.skipMissingRendererWarnings;
        RSpec.configuration.inertia["skipMissingRendererWarnings"] = true;
        const messages: string[] = [];
        vi.spyOn(stderr, "write").mockImplementation((chunk) => messages.push(String(chunk)) > 0);
        t.expectInertia();
        expect(messages).toBeEmpty();
      });
    });
  });

  describe(".have_exact_props", () => {
    describe("when shared props are wrapped in a callable", () => {
      it("compares props with either string or symbol keys", async () => {
        const t = integrationSession();

        await t.get(t.lamdaSharedPropsPath());
        t.expectInertia().toHaveExactProps({
          someProperty: { property_a: "some value", property_b: "this value" },
          property_c: "some other value",
        });
      });
    });
  });

  describe("block-based matchers", () => {
    describe("with props", () => {
      it("passes when block returns true", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).toHaveProps((props) => props.name === "Brandon");
      });

      it("fails when block returns false", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(() => {
          expect(t.inertia()).toHaveProps((props) => props.name === "Wrong");
        }).toThrow(/props block validation failed/);
      });

      it("works with negation", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).not.toHaveProps((props) => props.name === "NotBrandon");
      });

      it("allows complex validation logic", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).toHaveProps(
          (props) => typeof props.name === "string" && isPresent(props.sport),
        );
      });
    });

    describe("with view_data", () => {
      it("passes when block returns true", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        expect(t.inertia()).toHaveViewData((viewData) => viewData.name === "Brian");
      });

      it("works with negation", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        expect(t.inertia()).not.toHaveViewData((viewData) => viewData.name === "NotBrian");
      });
    });

    describe("with flash", () => {
      it("passes when block returns true", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia()).toHaveFlash((flash) => flash.success === "Item saved!");
      });

      it("works with negation", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia()).not.toHaveFlash((flash) => isPresent(flash.nonexistent));
      });
    });
  });

  describe("negative matchers", () => {
    describe("have_no_prop", () => {
      it("passes when prop does not exist", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).toHaveNoProp("nonexistent");
      });

      it("fails when prop exists", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).not.toHaveNoProp("name");
      });
    });

    describe("negated have_props", () => {
      it("passes when props do not match", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).not.toHaveProps({ name: "NotBrandon" });
      });

      it("passes when key does not exist", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).not.toHaveProps({ nonexistent: "value" });
      });
    });

    describe("negated have_exact_props", () => {
      it("passes when props do not match exactly", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).not.toHaveExactProps({ name: "Brandon" });
      });
    });

    describe("nested props matching", () => {
      it("matches nested props with symbol keys using have_props", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        await t.get(t.sharePath());
        expect(t.inertia()).toHaveProps({
          nested: { user: { name: "Brandon", role: "admin" }, settings: { theme: "dark" } },
        });
      });

      it("fails when nested props value does not match exactly", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        await t.get(t.sharePath());
        expect(t.inertia()).not.toHaveProps({
          nested: { user: { name: "Brandon", role: "admin" } },
        });
      });

      it("fails when nested props have wrong values", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        await t.get(t.sharePath());
        expect(t.inertia()).not.toHaveProps({ nested: { user: { name: "Wrong" } } });
      });

      it("matches nested props with have_exact_props", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        await t.get(t.sharePath());
        expect(t.inertia()).toHaveExactProps({
          name: "Brandon",
          sport: "hockey",
          a_hash: "also works",
          position: "center",
          number: 29,
          nested: { user: { name: "Brandon", role: "admin" }, settings: { theme: "dark" } },
        });
      });
    });
  });

  describe("negative view_data matchers", () => {
    describe("have_no_view_data", () => {
      it("passes when view_data key does not exist", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        expect(t.inertia()).toHaveNoViewData("nonexistent");
      });

      it("fails when view_data key exists", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        expect(t.inertia()).not.toHaveNoViewData("name");
      });
    });

    describe("negated have_view_data", () => {
      it("passes when view_data does not match", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        expect(t.inertia()).not.toHaveViewData({ name: "NotBrian" });
      });
    });

    describe("negated have_exact_view_data", () => {
      it("passes when view_data does not match exactly", async () => {
        const t = integrationSession();
        await t.get(t.viewDataPath());
        expect(t.inertia()).not.toHaveExactViewData({ name: "Brian" });
      });
    });
  });

  describe("negative flash matchers", () => {
    describe("have_no_flash", () => {
      it("passes when flash key does not exist", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia()).toHaveNoFlash("nonexistent");
      });

      it("fails when flash key exists", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia()).not.toHaveNoFlash("success");
      });
    });

    describe("negated have_flash", () => {
      it("passes when flash does not match", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia()).not.toHaveFlash({ success: "wrong_value" });
      });
    });

    describe("negated have_exact_flash", () => {
      it("passes when flash does not match exactly", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia()).not.toHaveExactFlash({ success: "Item saved!" });
      });
    });
  });

  describe("negated deferred props matchers", () => {
    describe("without deferred props", () => {
      it("passes negated have_deferred_props", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia()).not.toHaveDeferredProps();
      });
    });

    describe("with deferred props", () => {
      it("passes negated have_deferred_props for nonexistent prop", async () => {
        const t = integrationSession();
        await t.get(t.deferredPropsPath());
        expect(t.inertia()).not.toHaveDeferredProps("nonexistent");
      });

      it("passes negated have_deferred_props when prop not in group", async () => {
        const t = integrationSession();
        await t.get(t.deferredPropsPath());
        expect(t.inertia()).not.toHaveDeferredProps("sport");
        expect(t.inertia()).not.toHaveDeferredProps("level", { group: "other" });
      });
    });
  });

  describe("flash matchers", () => {
    describe("with flash data", () => {
      it("has flash", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia()).toHaveFlash({ success: "Item saved!" });
      });

      it("has exact flash", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia()).toHaveExactFlash({ success: "Item saved!", notice: "Changes applied" });
      });

      it("can retrieve flash directly", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashMethodPath());
        expect(t.inertia().flash.success).toBe("Item saved!");
      });
    });

    describe("with flash.now data", () => {
      it("has flash", async () => {
        const t = integrationSession();
        await t.get(t.renderWithInertiaFlashNowPath());
        expect(t.inertia()).toHaveFlash({ temporary: "current request only" });
      });
    });
  });

  describe("deferred props matchers", () => {
    describe("with deferred props", () => {
      it("has deferred props", async () => {
        const t = integrationSession();
        await t.get(t.deferredPropsPath());
        expect(t.inertia()).toHaveDeferredProps();
      });

      it("has specific deferred props in default group", async () => {
        const t = integrationSession();
        await t.get(t.deferredPropsPath());
        expect(t.inertia()).toHaveDeferredProps("level");
        expect(t.inertia()).toHaveDeferredProps("level", "grit");
      });

      it("has specific deferred props in explicit group", async () => {
        const t = integrationSession();
        await t.get(t.deferredPropsPath());
        expect(t.inertia()).toHaveDeferredProps("sport", { group: "other" });
      });

      it("can retrieve deferred props directly", async () => {
        const t = integrationSession();
        await t.get(t.deferredPropsPath());
        expect(t.inertia().deferredProps.default).toInclude("level", "grit");
      });

      it("does not include deferred props in regular props on first load", async () => {
        const t = integrationSession();
        await t.get(t.deferredPropsPath());
        expect(t.inertia().props.sport).toBeNil();
        expect(t.inertia().props.level).toBeNil();
      });
    });
  });

  describe("scroll props matchers", () => {
    describe("with scroll props", () => {
      it("has scroll props", async () => {
        const t = integrationSession();
        await t.get(t.scrollTestPath());
        expect(t.inertia()).toHaveScrollProps({
          users: {
            pageName: "page",
            currentPage: 1,
            nextPage: 2,
            previousPage: null,
            reset: false,
          },
        });
      });

      it("checks a single metadata field via block form", async () => {
        const t = integrationSession();
        await t.get(t.scrollTestPath());
        expect(t.inertia()).toHaveScrollProps((scrollProps) => scrollProps.users.nextPage === 2);
      });

      it("has exact scroll props", async () => {
        const t = integrationSession();
        await t.get(t.scrollTestPath());
        expect(t.inertia()).toHaveExactScrollProps({
          users: {
            pageName: "page",
            currentPage: 1,
            nextPage: 2,
            previousPage: null,
            reset: false,
          },
        });
      });

      it("has no scroll prop for an untouched key", async () => {
        const t = integrationSession();
        await t.get(t.scrollTestPath());
        expect(t.inertia()).toHaveNoScrollProp("nonexistent");
      });

      it("can retrieve scroll props directly", async () => {
        const t = integrationSession();
        await t.get(t.scrollTestPath());
        expect(t.inertia().scrollProps.users.currentPage).toBe(1);
      });
    });

    describe("without scroll props", () => {
      it("has no scroll props", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia().scrollProps).toBeEmpty();
      });
    });
  });

  describe("once props matchers", () => {
    describe("with once props", () => {
      it("has once props", async () => {
        const t = integrationSession();
        await t.get(t.oncePropsPath());
        expect(t.inertia()).toHaveOnceProps({ cached_data: { prop: "cached_data" } });
      });

      it("has exact once props", async () => {
        const t = integrationSession();
        await t.get(t.oncePropsPath());
        expect(t.inertia()).toHaveExactOnceProps({ cached_data: { prop: "cached_data" } });
      });

      it("has no once prop for an untouched key", async () => {
        const t = integrationSession();
        await t.get(t.oncePropsPath());
        expect(t.inertia()).toHaveNoOnceProp("nonexistent");
      });

      it("can retrieve once props directly", async () => {
        const t = integrationSession();
        await t.get(t.oncePropsPath());
        expect(t.inertia().onceProps.cached_data.prop).toBe("cached_data");
      });
    });

    describe("without once props", () => {
      it("has no once props", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia().onceProps).toBeEmpty();
      });
    });
  });

  describe("live props matchers", () => {
    describe("with live props", () => {
      it("has live props", async () => {
        const t = integrationSession();
        await t.get(t.livePropsPath());
        const visitors = {
          listeners: [
            {
              channel: { name: LiveStream.signed("inertia:exhibit"), type: "public" },
              events: ["refresh"],
            },
          ],
          throttle: 4000,
        };
        expect(t.inertia()).toHaveLiveProps({ visitors: visitors });
      });

      it("has exact live props", async () => {
        const t = integrationSession();
        await t.get(t.livePropsPath());
        const visitors = {
          listeners: [
            {
              channel: { name: LiveStream.signed("inertia:exhibit"), type: "public" },
              events: ["refresh"],
            },
          ],
          throttle: 4000,
        };
        expect(t.inertia()).toHaveExactLiveProps({ visitors: visitors });
      });

      it("has no live prop for a regular prop", async () => {
        const t = integrationSession();
        await t.get(t.livePropsPath());
        expect(t.inertia()).toHaveNoLiveProp("regular");
      });

      it("can retrieve live props directly", async () => {
        const t = integrationSession();
        await t.get(t.livePropsPath());
        expect(t.inertia().liveProps.visitors.throttle).toBe(4000);
      });
    });

    describe("without live props", () => {
      it("has no live props", async () => {
        const t = integrationSession();
        await t.get(t.propsPath());
        expect(t.inertia().liveProps).toBeEmpty();
      });
    });
  });

  describe("evaluate_optional_props setting", () => {
    describe("when enabled", () => {
      let original: boolean;
      afterEach(() => {
        Testing.evaluateOptionalProps = original;
      });
      it("includes optional props in first load", async () => {
        const t = integrationSession();
        original = Testing.evaluateOptionalProps;
        Testing.evaluateOptionalProps = true;
        await t.get(t.optionalPropsPath());
        expect(t.inertia().props.regular).toBe(1);
        expect(t.inertia().props.optional).toBe(1);
        expect(t.inertia().props.another_optional).toBe(1);
      });

      it("includes deferred props in first load", async () => {
        const t = integrationSession();
        original = Testing.evaluateOptionalProps;
        Testing.evaluateOptionalProps = true;
        await t.get(t.deferredPropsPath());
        expect(t.inertia().props.name).toBe("Brian");
        expect(t.inertia().props.sport).toBe("basketball");
        expect(t.inertia().props.level).toBe("worse than he believes");
        expect(t.inertia().props.grit).toBe("intense");
      });

      it("includes deferred scroll props in first load", async () => {
        const t = integrationSession();
        original = Testing.evaluateOptionalProps;
        Testing.evaluateOptionalProps = true;
        await t.get(t.deferredScrollTestPath());
        expect(t.inertia().props.name).toBe("Brian");
        expect(t.inertia().props.users).toEqual([
          { id: 1, name: "User 1" },
          { id: 2, name: "User 2" },
        ]);
      });
    });

    describe("when disabled (default)", () => {
      it("excludes optional props on first load", async () => {
        const t = integrationSession();

        await t.get(t.optionalPropsPath());
        expect(t.inertia().props.regular).toBe(1);
        expect(t.inertia().props.optional).toBeNil();
        expect(t.inertia().props.another_optional).toBeNil();
      });

      it("excludes deferred props on first load", async () => {
        const t = integrationSession();

        await t.get(t.deferredPropsPath());
        expect(t.inertia().props.name).toBe("Brian");
        expect(t.inertia().props.sport).toBeNil();
        expect(t.inertia().props.level).toBeNil();
      });
    });
  });

  describe("partial reload helpers", () => {
    describe("inertia_reload_only", () => {
      it("reloads only specified props", async () => {
        const t = integrationSession();

        await t.get(t.deferredPropsPath());
        expect(t.inertia().props.level).toBeNil();
        expect(t.inertia().props.grit).toBeNil();
        await t.inertiaReloadOnly("level");
        expect(t.inertia().props.level).toBe("worse than he believes");
        expect(t.inertia().props.grit).toBeNil();
      });

      it("reloads multiple props at once", async () => {
        const t = integrationSession();

        await t.get(t.deferredPropsPath());
        await t.inertiaReloadOnly("level", "grit");
        expect(t.inertia().props.level).toBe("worse than he believes");
        expect(t.inertia().props.grit).toBe("intense");
      });
    });

    describe("inertia_reload_except", () => {
      it("reloads all props except specified ones", async () => {
        const t = integrationSession();

        await t.get(t.deferredPropsPath());
        await t.inertiaReloadExcept("level");
        expect(t.inertia().props.name).toBe("Brian");
        expect(t.inertia().props.grit).toBe("intense");
        expect(t.inertia().props.level).toBeNil();
      });
    });

    describe("inertia_load_deferred_props", () => {
      it("loads deferred props from a specific group", async () => {
        const t = integrationSession();

        await t.get(t.deferredPropsPath());
        await t.inertiaLoadDeferredProps("other");
        expect(t.inertia().props.sport).toBe("basketball");
        expect(t.inertia().props.level).toBeNil();
      });

      it("loads all deferred props when no group specified", async () => {
        const t = integrationSession();

        await t.get(t.deferredPropsPath());
        await t.inertiaLoadDeferredProps();
        expect(t.inertia().props.sport).toBe("basketball");
        expect(t.inertia().props.level).toBe("worse than he believes");
        expect(t.inertia().props.grit).toBe("intense");
      });

      it("does nothing when group does not exist", async () => {
        const t = integrationSession();

        await t.get(t.deferredPropsPath());
        const originalProps = rbObjDup(t.inertia().props);
        await t.inertiaLoadDeferredProps("nonexistent_group");
        expect(t.inertia().props).toEqual(originalProps);
      });
    });
  });
});
