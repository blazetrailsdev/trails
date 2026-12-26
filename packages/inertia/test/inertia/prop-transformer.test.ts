import { describe, expect, it } from "vitest";
import { integrationSession, parsedBody } from "../test-helper.js";

describe("props can be transformed", () => {
  describe("props are provided", () => {
    it("transforms the props", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.propTransformerTestPath(), { headers: headers });
      t.expectInertia().toRenderComponent("TestComponent");
      t.expectInertia().toHaveExactProps({
        LOWER_PROP: "lower_value",
        PARENT_HASH: { LOWER_CHILD_PROP: "lower_child_value" },
      });
    });
  });

  describe("props and meta are provided", () => {
    it("transforms the props", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.propTransformerWithMetaTestPath(), { headers: headers });
      t.expectInertia().toRenderComponent("TestComponent");
      t.expectInertia().toHaveProps({ LOWER_PROP: "lower_value" });
    });

    it("does not transform the meta", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.propTransformerWithMetaTestPath(), { headers: headers });
      expect(parsedBody(t).props._inertia_meta).toEqual([
        {
          tagName: "meta",
          name: "description",
          content: "Don't transform me!",
          headKey: "meta-name-description",
        },
      ]);
    });
  });

  describe("no props are provided", () => {
    it("does not error", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true, "X-Inertia-Partial-Component": "TestComponent" };
      await t.get(t.propTransformerNoPropsTestPath(), { headers: headers });
      t.expectInertia().toRenderComponent("TestComponent");
      t.expectInertia().toHaveExactProps({});
    });
  });
});
