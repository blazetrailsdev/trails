import { describe, expect, it } from "vitest";
import { integrationSession } from "../test-helper.js";

describe("conditionally shared data in a controller", () => {
  describe("when there is data inside inertia_share only applicable to a single action", () => {
    it("does not leak the data between requests", async () => {
      const t = integrationSession();

      await t.get(t.conditionalShareShowPath(), { headers: { "X-Inertia": true } });
      const showOnlyProps = { show_only_prop: 1, conditionally_shared_show_prop: 1 };
      expect(JSON.parse(t.response.body).props).toEqual({
        ...showOnlyProps,
        normal_shared_prop: 1,
      });
      await t.get(t.conditionalShareIndexPath(), { headers: { "X-Inertia": true } });
      const indexOnlyProps = { index_only_prop: 1 };
      expect(JSON.parse(t.response.body).props).toEqual({
        ...indexOnlyProps,
        normal_shared_prop: 1,
      });
      await t.get(t.conditionalShareEditPath(), { headers: { "X-Inertia": true } });
      const editOnlyProps = {
        edit_only_only_block_prop: 1,
        edit_only_except_block_prop: 1,
        edit_only_if_proc_prop: 1,
        edit_only_unless_proc_prop: 1,
        edit_only_only_prop: 1,
        edit_only_if_prop: 1,
        edit_only_unless_prop: 1,
        edit_only_only_if_prop: 1,
        edit_only_except_if_prop: 1,
        edit_only_prop: 1,
      };
      expect(JSON.parse(t.response.body).props).toEqual({
        ...editOnlyProps,
        normal_shared_prop: 1,
      });
    });
  });

  describe("when there is conditional data shared via before_action", () => {
    it("works without raising an error", async () => {
      const t = integrationSession();

      await t.get(t.conditionalShareShowWithAProblemPath(), { headers: { "X-Inertia": true } });
      const props = JSON.parse(t.response.body).props;
      expect(props).toInclude({ incorrectly_conditionally_shared_prop: 1 });
    });
  });
});
