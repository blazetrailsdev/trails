import { beforeEach, describe, it } from "vitest";
import { assertQueriesMatch } from "@blazetrails/activerecord/testing/query-assertions";
import { useIntegrationTest } from "../../test-helper.ts";

describe("Users::SidebarsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("show orders the direct placeholders by the quoted column", async () => {
    await assertQueriesMatch(/ORDER BY "users"\."created_at" ASC/, { count: 1 }, async () => {
      await t().get(t().userSidebarUrl());
    });
    t().assertResponse(":success");
  });
});
