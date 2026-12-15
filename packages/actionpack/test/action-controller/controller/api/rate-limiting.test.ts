import { Duration, MemoryStore } from "@blazetrails/activesupport";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import { beforeEach, describe, it } from "vitest";
import "../../../support/abstract-unit.js";
import { API } from "../../../../lib/action-controller/api.js";
import { TooManyRequests } from "../../../../lib/action-controller/metal/exceptions.js";
import { TestCase } from "../../../../lib/action-controller/test-case.js";

type CacheStoreHost = { cacheStore: MemoryStore };

class ApiRateLimitedController extends API {
  static {
    (this as unknown as CacheStoreHost).cacheStore = new MemoryStore();
    this.rateLimit({ to: 2, within: Duration.seconds(2), only: "limitedToTwo" });
  }

  async limitedToTwo() {
    await this.head(":ok");
  }
}

describe("ApiRateLimitingTest", () => {
  class ApiRateLimitingTest extends TestCase {
    static {
      this.tests(ApiRateLimitedController);
    }
  }

  let tc: ApiRateLimitingTest;
  const assertResponse = (type: number | string): void => tc.assertResponse(type);

  beforeEach(async ({ task }) => {
    tc = new ApiRateLimitingTest(task.name);
    await tc.beforeSetup();
    tc.setup();
    await (ApiRateLimitedController as unknown as CacheStoreHost).cacheStore.clear();
  });

  it("exceeding basic limit", async () => {
    await tc.get("limitedToTwo");
    await tc.get("limitedToTwo");
    assertResponse(":ok");

    await assertRaises([TooManyRequests], {}, async () => {
      await tc.get("limitedToTwo");
    });
  });

  it("limit resets after time", async () => {
    await tc.get("limitedToTwo");
    await tc.get("limitedToTwo");
    assertResponse(":ok");

    await travelTo(Time.now().plus(3), {}, async () => {
      await tc.get("limitedToTwo");
      assertResponse(":ok");
    });
  });
});
