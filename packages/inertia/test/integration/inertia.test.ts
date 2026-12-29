import type { Json } from "../test-helper.js";
import { DEFAULT_BEHAVIORS, isPresent } from "@blazetrails/activesupport";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { Trails } from "@blazetrails/trailties";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { InertiaAssertions } from "../../lib/minitest.js";
import type { UrlHelpers } from "../dummy/app/controllers/application-controller.js";

Trails.env = "test";
await import("../dummy/config/environment.js");
const { InertiaRails } = await import("../../lib/index.js");
const { Testing } = await import("../../lib/testing.js");
await import("../../lib/minitest.js");

class InertiaMinitestTest extends IntegrationTest {}
interface InertiaMinitestTest extends UrlHelpers, InertiaAssertions {
  inertiaReloadOnly(...props: string[]): Promise<unknown>;
  inertiaReloadExcept(...props: string[]): Promise<unknown>;
  inertiaLoadDeferredProps(group?: string): Promise<unknown>;
}

describe("InertiaMinitestTest", () => {
  let t: { inertia(): Json } & InertiaMinitestTest;
  beforeEach(async ({ task }) => {
    t = new InertiaMinitestTest(task.name) as typeof t;
    t.app = Trails.application!;
    await t.beforeSetup();
  });
  afterEach(async () => {
    t.assertions += 1;
    await t.afterTeardown();
  });
  it("assert_inertia_response works for inertia responses", async () => {
    await t.get(t.propsPath());
    t.assertInertiaResponse();
  });

  it("refute_inertia_response works for non-inertia responses", async () => {
    await t.get(t.nonInertiafiedPath());
    t.refuteInertiaResponse();
  });

  it("assert_inertia_component works", async () => {
    await t.get(t.propsPath());
    t.assertInertiaComponent("TestComponent");
  });

  it("assert_inertia_props works with partial match", async () => {
    await t.get(t.propsPath());
    t.assertInertiaProps({ name: "Brandon" });
  });

  it("assert_inertia_props_equal works with exact match", async () => {
    await t.get(t.propsPath());
    t.assertInertiaPropsEqual({ name: "Brandon", sport: "hockey" });
  });

  it("refute_inertia_props_equal works when props do not match exactly", async () => {
    await t.get(t.propsPath());
    t.refuteInertiaPropsEqual({ name: "Brandon" });
    t.refuteInertiaPropsEqual({ name: "Brandon", sport: "hockey", extra: "key" });
  });

  it("assert_inertia_props matches nested props with symbol keys", async () => {
    await t.get(t.sharePath());
    t.assertInertiaProps({
      nested: { user: { name: "Brandon", role: "admin" }, settings: { theme: "dark" } },
    });
  });

  it("refute_inertia_props fails when nested value does not match exactly", async () => {
    await t.get(t.sharePath());
    t.refuteInertiaProps({ nested: { user: { name: "Brandon", role: "admin" } } });
  });

  it("refute_inertia_props works when nested props have wrong values", async () => {
    await t.get(t.sharePath());
    t.refuteInertiaProps({ nested: { user: { name: "Wrong" } } });
  });

  it("assert_inertia_props_equal works with nested props", async () => {
    await t.get(t.sharePath());
    t.assertInertiaPropsEqual({
      name: "Brandon",
      sport: "hockey",
      a_hash: "also works",
      position: "center",
      number: 29,
      nested: { user: { name: "Brandon", role: "admin" }, settings: { theme: "dark" } },
    });
  });

  it("assert_inertia_view_data works with partial match", async () => {
    await t.get(t.viewDataPath());
    t.assertInertiaViewData({ name: "Brian" });
  });

  it("assert_inertia_view_data_equal works with exact match", async () => {
    await t.get(t.viewDataPath());
    t.assertInertiaViewDataEqual({ name: "Brian", sport: "basketball" });
  });

  it("refute_inertia_view_data_equal works when view_data does not match exactly", async () => {
    await t.get(t.viewDataPath());
    t.refuteInertiaViewDataEqual({ name: "Brian" });
    t.refuteInertiaViewDataEqual({ name: "Brian", sport: "basketball", extra: "key" });
  });

  it("refute_inertia_view_data works for partial match negation", async () => {
    await t.get(t.viewDataPath());
    t.refuteInertiaViewData({ name: "NotBrian" });
    t.refuteInertiaViewData({ secret: "value" });
  });

  it("assert_no_inertia_prop works", async () => {
    await t.get(t.propsPath());
    t.assertNoInertiaProp("secret");
    t.assertNoInertiaProp("nonexistent");
  });

  it("refute_inertia_props works for partial match negation", async () => {
    await t.get(t.propsPath());
    t.refuteInertiaProps({ name: "NotBrandon" });
    t.refuteInertiaProps({ secret: "value" });
  });

  it("refute_inertia_component works", async () => {
    await t.get(t.propsPath());
    t.refuteInertiaComponent("WrongComponent");
  });

  it("inertia helper returns response directly", async () => {
    await t.get(t.propsPath());
    expect(t.inertia().component).toBe("TestComponent");
    expect(t.inertia().props.name).toBe("Brandon");
    expect(t.inertia().props.sport).toBe("hockey");
  });

  it("sequential inertia request works with symbol keys", async () => {
    await t.get(t.propsPath(), { headers: { "X-Inertia": "true" } });
    t.assertInertiaComponent("TestComponent");
    expect(t.inertia().props.name).toBe("Brandon");
    expect(t.inertia().props.sport).toBe("hockey");
  });

  it("sequential inertia request works with string keys (indifferent access)", async () => {
    await t.get(t.propsPath(), { headers: { "X-Inertia": "true" } });
    t.assertInertiaComponent("TestComponent");
    expect(t.inertia().props.name).toBe("Brandon");
    expect(t.inertia().props.sport).toBe("hockey");
  });

  it("assert_inertia_flash works with partial match", async () => {
    await t.get(t.renderWithInertiaFlashMethodPath());
    t.assertInertiaFlash({ success: "Item saved!" });
  });

  it("assert_inertia_flash_equal works with exact match", async () => {
    await t.get(t.renderWithInertiaFlashMethodPath());
    t.assertInertiaFlashEqual({ success: "Item saved!", notice: "Changes applied" });
  });

  it("refute_inertia_flash_equal works when flash does not match exactly", async () => {
    await t.get(t.renderWithInertiaFlashMethodPath());
    t.refuteInertiaFlashEqual({ success: "Item saved!" });
    t.refuteInertiaFlashEqual({ success: "Item saved!", notice: "Changes applied", extra: "key" });
  });

  it("assert_no_inertia_flash works", async () => {
    await t.get(t.renderWithInertiaFlashMethodPath());
    t.assertNoInertiaFlash("nonexistent");
  });

  it("refute_inertia_flash works for partial match negation", async () => {
    await t.get(t.renderWithInertiaFlashMethodPath());
    t.refuteInertiaFlash({ success: "wrong_value" });
    t.refuteInertiaFlash({ nonexistent: "value" });
  });

  it("inertia.flash returns flash data directly", async () => {
    await t.get(t.renderWithInertiaFlashMethodPath());
    expect(t.inertia().flash.success).toBe("Item saved!");
    expect(t.inertia().flash.notice).toBe("Changes applied");
  });

  it("flash.now data is accessible", async () => {
    await t.get(t.renderWithInertiaFlashNowPath());
    t.assertInertiaFlash({ temporary: "current request only" });
  });

  it("assert_inertia_deferred_props works for presence check", async () => {
    await t.get(t.deferredPropsPath());
    t.assertInertiaDeferredProps();
  });

  it("assert_inertia_deferred_props works for props in default group", async () => {
    await t.get(t.deferredPropsPath());
    t.assertInertiaDeferredProps("level");
    t.assertInertiaDeferredProps("level", "grit");
  });

  it("assert_inertia_deferred_props works with explicit group option", async () => {
    await t.get(t.deferredPropsPath());
    t.assertInertiaDeferredProps("sport", { group: "other" });
  });

  it("refute_inertia_deferred_props works for nonexistent prop", async () => {
    await t.get(t.deferredPropsPath());
    t.refuteInertiaDeferredProps("nonexistent");
  });

  it("refute_inertia_deferred_props works when prop not in group", async () => {
    await t.get(t.deferredPropsPath());
    t.refuteInertiaDeferredProps("sport");
    t.refuteInertiaDeferredProps("level", { group: "other" });
  });

  it("inertia.deferred_props returns deferred props directly", async () => {
    await t.get(t.deferredPropsPath());
    expect(t.inertia().deferredProps.default).toContain("level");
    expect(t.inertia().deferredProps.default).toContain("grit");
    expect(t.inertia().deferredProps.other).toContain("sport");
  });

  it("deferred props are not in regular props on first load", async () => {
    await t.get(t.deferredPropsPath());
    expect(t.inertia().props.sport).toBeNil();
    expect(t.inertia().props.level).toBeNil();
    expect(t.inertia().props.name).toBe("Brian");
  });

  it("assert_inertia_scroll_props works with partial match", async () => {
    await t.get(t.scrollTestPath());
    t.assertInertiaScrollProps({
      users: { pageName: "page", currentPage: 1, nextPage: 2, previousPage: null, reset: false },
    });
  });

  it("assert_inertia_scroll_props checks a single metadata field via block form", async () => {
    await t.get(t.scrollTestPath());
    t.assertInertiaScrollProps(
      (scrollProps: { users?: { nextPage?: unknown } }) => scrollProps.users?.nextPage === 2,
    );
  });

  it("assert_inertia_scroll_props_equal works with exact match", async () => {
    await t.get(t.scrollTestPath());
    t.assertInertiaScrollPropsEqual({
      users: { pageName: "page", currentPage: 1, nextPage: 2, previousPage: null, reset: false },
    });
  });

  it("assert_no_inertia_scroll_prop works for an untouched key", async () => {
    await t.get(t.scrollTestPath());
    t.assertNoInertiaScrollProp("nonexistent");
  });

  it("inertia.scroll_props returns scroll props directly", async () => {
    await t.get(t.scrollTestPath());
    expect(t.inertia().scrollProps.users?.currentPage).toBe(1);
  });

  it("assert_inertia_once_props works with partial match", async () => {
    await t.get(t.oncePropsPath());
    t.assertInertiaOnceProps({ cached_data: { prop: "cached_data" } });
  });

  it("assert_inertia_once_props_equal works with exact match", async () => {
    await t.get(t.oncePropsPath());
    t.assertInertiaOncePropsEqual({ cached_data: { prop: "cached_data" } });
  });

  it("assert_no_inertia_once_prop works for an untouched key", async () => {
    await t.get(t.oncePropsPath());
    t.assertNoInertiaOnceProp("nonexistent");
  });

  it("inertia.once_props returns once props directly", async () => {
    await t.get(t.oncePropsPath());
    expect(t.inertia().onceProps.cached_data.prop).toBe("cached_data");
  });

  it("assert_inertia_live_props works with a block", async () => {
    await t.get(t.livePropsPath());
    t.assertInertiaLiveProps(
      (liveProps: { visitors?: { throttle?: unknown } }) => liveProps.visitors?.throttle === 4000,
    );
  });

  it("assert_no_inertia_live_prop works for a regular prop", async () => {
    await t.get(t.livePropsPath());
    t.assertNoInertiaLiveProp("regular");
  });

  it("inertia.live_props returns live props directly", async () => {
    await t.get(t.livePropsPath());
    expect(t.inertia().liveProps.visitors?.throttle).toBe(4000);
  });

  it("inertia_reload_only reloads only specified props", async () => {
    await t.get(t.deferredPropsPath());
    expect(t.inertia().props.level).toBeNil();
    expect(t.inertia().props.grit).toBeNil();
    await t.inertiaReloadOnly("level");
    expect(t.inertia().props.level).toBe("worse than he believes");
    expect(t.inertia().props.grit).toBeNil();
  });

  it("inertia_reload_only reloads multiple props at once", async () => {
    await t.get(t.deferredPropsPath());
    await t.inertiaReloadOnly("level", "grit");
    expect(t.inertia().props.level).toBe("worse than he believes");
    expect(t.inertia().props.grit).toBe("intense");
  });

  it("inertia_reload_except reloads all props except specified ones", async () => {
    await t.get(t.deferredPropsPath());
    await t.inertiaReloadExcept("level");
    expect(t.inertia().props.name).toBe("Brian");
    expect(t.inertia().props.grit).toBe("intense");
    expect(t.inertia().props.level).toBeNil();
  });

  it("inertia_load_deferred_props loads deferred props from a specific group", async () => {
    await t.get(t.deferredPropsPath());
    await t.inertiaLoadDeferredProps("other");
    expect(t.inertia().props.sport).toBe("basketball");
    expect(t.inertia().props.level).toBeNil();
  });

  it("inertia_load_deferred_props loads all deferred props when no group specified", async () => {
    await t.get(t.deferredPropsPath());
    await t.inertiaLoadDeferredProps();
    expect(t.inertia().props.sport).toBe("basketball");
    expect(t.inertia().props.level).toBe("worse than he believes");
    expect(t.inertia().props.grit).toBe("intense");
  });

  it("inertia_load_deferred_props does nothing when group does not exist", async () => {
    await t.get(t.deferredPropsPath());
    const originalProps = { ...t.inertia().props };
    await t.inertiaLoadDeferredProps("nonexistent_group");
    expect(t.inertia().props).toEqual(originalProps);
  });

  it("evaluate_optional_props includes optional props on first load when enabled", async () => {
    const original = Testing.evaluateOptionalProps;
    try {
      Testing.evaluateOptionalProps = true;
      await t.get(t.optionalPropsPath());
      expect(t.inertia().props.regular).toBe(1);
      expect(t.inertia().props.optional).toBe(1);
      expect(t.inertia().props.another_optional).toBe(1);
    } finally {
      Testing.evaluateOptionalProps = original;
    }
  });

  it("evaluate_optional_props includes deferred props on first load when enabled", async () => {
    const original = Testing.evaluateOptionalProps;
    try {
      Testing.evaluateOptionalProps = true;
      await t.get(t.deferredPropsPath());
      expect(t.inertia().props.name).toBe("Brian");
      expect(t.inertia().props.sport).toBe("basketball");
      expect(t.inertia().props.level).toBe("worse than he believes");
      expect(t.inertia().props.grit).toBe("intense");
    } finally {
      Testing.evaluateOptionalProps = original;
    }
  });

  it("evaluate_optional_props includes deferred scroll props on first load when enabled", async () => {
    const original = Testing.evaluateOptionalProps;
    try {
      Testing.evaluateOptionalProps = true;
      await t.get(t.deferredScrollTestPath());
      expect(t.inertia().props.name).toBe("Brian");
      expect(t.inertia().props.users).toEqual([
        { id: 1, name: "User 1" },
        { id: 2, name: "User 2" },
      ]);
    } finally {
      Testing.evaluateOptionalProps = original;
    }
  });

  it("evaluate_optional_props excludes optional props on first load by default", async () => {
    await t.get(t.optionalPropsPath());
    expect(t.inertia().props.regular).toBe(1);
    expect(t.inertia().props.optional).toBeNil();
    expect(t.inertia().props.another_optional).toBeNil();
  });

  it("assert_inertia_props works with block", async () => {
    await t.get(t.propsPath());
    t.assertInertiaProps(
      (props: Record<string, unknown>) => props.name === "Brandon" && props.sport === "hockey",
    );
  });

  it("assert_inertia_props block fails when block returns false", async () => {
    await t.get(t.propsPath());
    expect(() =>
      t.assertInertiaProps((props: Record<string, unknown>) => props.name === "Wrong"),
    ).toThrow(/props block validation failed/);
  });

  it("refute_inertia_props works with block", async () => {
    await t.get(t.propsPath());
    t.refuteInertiaProps((props: Record<string, unknown>) => props.name === "NotBrandon");
  });

  it("assert_inertia_view_data works with block", async () => {
    await t.get(t.viewDataPath());
    t.assertInertiaViewData((viewData: Record<string, unknown>) => viewData.name === "Brian");
  });

  it("refute_inertia_view_data works with block", async () => {
    await t.get(t.viewDataPath());
    t.refuteInertiaViewData((viewData: Record<string, unknown>) => viewData.name === "NotBrian");
  });

  it("assert_inertia_flash works with block", async () => {
    await t.get(t.renderWithInertiaFlashMethodPath());
    t.assertInertiaFlash((flash: Record<string, unknown>) => flash.success === "Item saved!");
  });

  it("refute_inertia_flash works with block", async () => {
    await t.get(t.renderWithInertiaFlashMethodPath());
    t.refuteInertiaFlash((flash: Record<string, unknown>) => isPresent(flash.nonexistent));
  });

  it("assert_no_inertia_props (plural, deprecated) still works but emits deprecation warning", async () => {
    try {
      await t.get(t.propsPath());
      const warnings: string[] = [];
      InertiaRails.deprecator().behavior = (message: string) => warnings.push(message);
      t.assertNoInertiaProps("secret");
      expect(warnings.length).toBe(1);
      expect(warnings[0]).toMatch(/assert_no_inertia_props.*deprecated.*assert_no_inertia_prop/);
    } finally {
      InertiaRails.deprecator().behavior = DEFAULT_BEHAVIORS.stderr;
    }
  });
});
