import { describe, expect, it } from "vitest";
import { integrationSession } from "../test-helper.js";

describe("rendering when mimicking rails behavior", () => {
  describe("the props are provided by instance variables", () => {
    it("has the props", async () => {
      const t = integrationSession();

      await t.get(t.instancePropsTestPath());
      t.expectInertia().toHaveExactProps({ name: "Brandon", sport: "hockey" });
    });
  });

  describe("props are explicitly provided", () => {
    it("only includes the provided props", async () => {
      const t = integrationSession();

      await t.get(t.providedPropsTestPath());
      t.expectInertia().toHaveExactProps({ sport: "basketball" });
    });
  });

  describe("no component name is provided", () => {
    it("has the correct derived component name", async () => {
      const t = integrationSession();

      await t.get(t.defaultComponentTestPath());
      t.expectInertia().toRenderComponent("inertia_rails_mimic/default-component-test");
    });

    it("has the correct derived component with props", async () => {
      const t = integrationSession();

      await t.get(t.defaultComponentWithPropsTestPath());
      t.expectInertia().toRenderComponent("inertia_rails_mimic/default-component-with-props-test");
      t.expectInertia().toHaveExactProps({ my: "props" });
    });

    it("raises an error when props as properties are provided", async () => {
      const t = integrationSession();

      await expect(async () => {
        await t.get(t.defaultComponentWithDuplicatedPropsTestPath());
      }).rejects.toThrow(
        "Parameter `props` is not allowed when passing a Hash as the first argument",
      );
    });
  });

  describe("no render is done at all and default_render is enabled", () => {
    it("renders via inertia", async () => {
      const t = integrationSession();

      await t.get(t.defaultRenderTestPath());
      t.expectInertia().toRenderComponent("inertia_rails_mimic/default-render-test");
      t.expectInertia().toHaveProps({ name: "Brian" });
    });

    describe("a rendering transformation is provided", () => {
      it("renders based on the transformation", async () => {
        const t = integrationSession();

        await t.get(t.transformedDefaultRenderTestPath());
        t.expectInertia().toRenderComponent("TransformedInertiaRailsMimic/RenderTest");
      });
    });
  });
});
