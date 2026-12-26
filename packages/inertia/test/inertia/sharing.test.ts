import { describe, expect, it, vi } from "vitest";
import { integrationSession } from "../test-helper.js";
import { withInertiaConfig } from "../support/helper-module.js";
import { ActionDispatch } from "@blazetrails/actionpack";

describe("using inertia share when rendering views", () => {
  describe("using inertia share", () => {
    it("is expected to eq props", async () => {
      const t = integrationSession();
      await t.get(t.sharePath(), { headers: { "X-Inertia": true } });
      const props = {
        name: "Brandon",
        sport: "hockey",
        position: "center",
        number: 29,
        a_hash: "also works",
        nested: { user: { name: "Brandon", role: "admin" }, settings: { theme: "dark" } },
      };
      expect(JSON.parse(t.response.body).props).toEqual(props);
    });
  });

  describe("inertia share across requests", () => {
    it("is expected to eq({})", async () => {
      const t = integrationSession();
      await t.get(t.sharePath(), { headers: { "X-Inertia": true } });
      await t.get(t.emptyTestPath(), { headers: { "X-Inertia": true } });
      expect(JSON.parse(t.response.body).props).toEqual({});
    });
  });

  describe("using inertia share in subsequent requests", () => {
    it("is expected to eq props", async () => {
      const t = integrationSession();
      await t.get(t.sharePath(), { headers: { "X-Inertia": true } });
      await t.get(t.sharePath(), { headers: { "X-Inertia": true } });
      const props = {
        name: "Brandon",
        sport: "hockey",
        position: "center",
        number: 29,
        a_hash: "also works",
        nested: { user: { name: "Brandon", role: "admin" }, settings: { theme: "dark" } },
      };
      expect(JSON.parse(t.response.body).props).toEqual(props);
    });
  });

  describe("using inertia share with inheritance", () => {
    it("is expected to eq props", async () => {
      const t = integrationSession();
      await t.get(t.shareWithInheritedPath(), { headers: { "X-Inertia": true } });
      const props = {
        name: "No Longer Brandon",
        sport: "hockey",
        position: "center",
        number: 29,
        a_hash: "also works",
        nested: { user: { name: "Brandon", role: "admin" }, settings: { theme: "dark" } },
      };
      expect(JSON.parse(t.response.body).props).toEqual(props);
    });
  });

  describe("with errors", () => {
    it("is expected to eq props.merge({ errors: errors })", async () => {
      const t = integrationSession();
      const errors = "rearview mirror is present";
      vi.spyOn(ActionDispatch.Request.prototype, "session", "get").mockReturnValue({
        get: async (key: unknown) => (key === "inertia_errors" ? errors : null),
        delete: async () => null,
        isKey: async () => false,
        isLoaded: () => false,
        isEnabled: () => true,
      } as never);
      await t.get(t.sharePath(), { headers: { "X-Inertia": true } });
      const props = {
        name: "Brandon",
        sport: "hockey",
        position: "center",
        number: 29,
        a_hash: "also works",
        nested: { user: { name: "Brandon", role: "admin" }, settings: { theme: "dark" } },
      };
      expect(JSON.parse(t.response.body).props).toEqual({ ...props, errors: errors });
    });
  });

  describe("sharedProps metadata", () => {
    it("includes top-level keys from multiple inertia_share calls", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.sharePath(), { headers: headers });
      const page = JSON.parse(t.response.body);
      expect(page.sharedProps).toContainExactly(
        "name",
        "sport",
        "a_hash",
        "position",
        "number",
        "nested",
      );
    });

    it("includes shared lambda prop keys but not page-specific keys", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.lamdaSharedPropsPath(), { headers: headers });
      const page = JSON.parse(t.response.body);
      expect(page.sharedProps).toEqual(["someProperty"]);
      expect(page.props).toHaveKey("property_c");
    });

    it("includes shared key even when page props override it", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.mergeSharedPath(), { headers: headers });
      const page = JSON.parse(t.response.body);
      expect(page.sharedProps).toEqual(["nested"]);
    });

    it("includes shared once prop keys", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.sharedOncePropsPath(), { headers: headers });
      const page = JSON.parse(t.response.body);
      expect(page.sharedProps).toEqual(["shared_cached"]);
    });

    it("includes shared deferred prop keys", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.sharedDeferredPropsPath(), { headers: headers });
      const page = JSON.parse(t.response.body);
      expect(page.sharedProps).toEqual(["grit"]);
    });

    it("omits sharedProps when there are no shared props", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.emptyTestPath(), { headers: headers });
      const page = JSON.parse(t.response.body);
      expect(page).not.toHaveKey("sharedProps");
    });

    describe("when disabled", () => {
      withInertiaConfig({ exposeSharedPropKeys: false });
      it("does not include sharedProps", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true };
        await t.get(t.sharePath(), { headers: headers });
        const page = JSON.parse(t.response.body);
        expect(page).not.toHaveKey("sharedProps");
      });
    });
  });

  describe("deep or shallow merging shared data", () => {
    describe("with default settings (shallow merge)", () => {
      describe("shallow merging by default", () => {
        it("is expected to eq props", async () => {
          const t = integrationSession();
          await t.get(t.mergeSharedPath(), { headers: { "X-Inertia": true } });
          const props = { nested: { assists: 200 } };
          expect(JSON.parse(t.response.body).props).toEqual(props);
        });
      });

      describe("with deep merge added to the renderer", () => {
        it("is expected to eq props", async () => {
          const t = integrationSession();
          await t.get(t.deepMergeSharedPath(), { headers: { "X-Inertia": true } });
          const props = { nested: { goals: 100, assists: 300 } };
          expect(JSON.parse(t.response.body).props).toEqual(props);
        });
      });
    });

    describe("with deep merge configured as the default", () => {
      withInertiaConfig({ deepMergeSharedData: true });
      describe("deep merging by default", () => {
        it("is expected to eq props", async () => {
          const t = integrationSession();
          await t.get(t.mergeSharedPath(), { headers: { "X-Inertia": true } });
          const props = { nested: { goals: 100, assists: 200 } };
          expect(JSON.parse(t.response.body).props).toEqual(props);
        });
      });

      describe("overriding deep merge in a specific action", () => {
        it("is expected to eq props", async () => {
          const t = integrationSession();
          await t.get(t.shallowMergeSharedPath(), { headers: { "X-Inertia": true } });
          const props = { nested: { assists: 200 } };
          expect(JSON.parse(t.response.body).props).toEqual(props);
        });
      });
    });

    describe("merging with instance props", () => {
      it("is expected to eq props", async () => {
        const t = integrationSession();
        await t.get(t.mergeInstancePropsPath(), { headers: { "X-Inertia": true } });
        const props = { nested: { points: 100, rebounds: 10 } };
        expect(JSON.parse(t.response.body).props).toEqual(props);
      });
    });
  });
});
