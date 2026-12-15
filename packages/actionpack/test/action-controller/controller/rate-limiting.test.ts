import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { Duration, MemoryStore } from "@blazetrails/activesupport";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { assertNotification } from "@blazetrails/activesupport/testing/notification-assertions";
import { TooManyRequests } from "../../../lib/action-controller/metal/exceptions.js";
import { Base } from "../../../lib/action-controller/base.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";
import "../../support/abstract-unit.js";

type CacheStoreHost = { cacheStore: MemoryStore };

class RateLimitedController extends Base {
  static {
    (this as unknown as CacheStoreHost).cacheStore = new MemoryStore();
    this.rateLimit({ to: 2, within: Duration.seconds(2), only: "limited" });
    this.rateLimit({ to: 5, within: Duration.minutes(1), name: "long-term", only: "limited" });
  }

  async limited(): Promise<void> {
    await this.head(":ok");
  }

  static {
    this.rateLimit({
      to: 2,
      within: Duration.seconds(2),
      by(this: RateLimitedController) {
        return this.params.get("rate_limit_key");
      },
      async with(this: RateLimitedController) {
        await this.head(":forbidden");
      },
      only: "limitedWith",
    });
  }

  async limitedWith(): Promise<void> {
    await this.head(":ok");
  }

  static {
    this.rateLimit({
      to: 2,
      within: Duration.seconds(2),
      by: ":_byMethod",
      with: ":_headForbidden",
      only: "limitedWithMethods",
    });
  }

  async limitedWithMethods(): Promise<void> {
    await this.head(":ok");
  }

  /** @internal */
  _byMethod(): unknown {
    return this.params.get("rate_limit_key");
  }

  /** @internal */
  async _headForbidden(): Promise<void> {
    await this.head(":forbidden");
  }
}

class RateLimitedBaseController extends Base {
  static {
    (this as unknown as CacheStoreHost).cacheStore = new MemoryStore();
  }
}

class RateLimitedSharedOneController extends RateLimitedBaseController {
  static {
    this.rateLimit({ to: 2, within: Duration.seconds(2), scope: "shared" });
  }

  async limitedSharedOne(): Promise<void> {
    await this.head(":ok");
  }
}

class RateLimitedSharedTwoController extends RateLimitedBaseController {
  static {
    this.rateLimit({ to: 2, within: Duration.seconds(2), scope: "shared" });
  }

  async limitedSharedTwo(): Promise<void> {
    await this.head(":ok");
  }
}

class RateLimitedSharedController extends Base {
  static {
    (this as unknown as CacheStoreHost).cacheStore = new MemoryStore();
    this.rateLimit({ to: 2, within: Duration.seconds(2) });
  }
}

class RateLimitedSharedThreeController extends RateLimitedSharedController {
  async limitedSharedThree(): Promise<void> {
    await this.head(":ok");
  }
}

class RateLimitedSharedFourController extends RateLimitedSharedController {
  async limitedSharedFour(): Promise<void> {
    await this.head(":ok");
  }
}

describe("RateLimitingTest", () => {
  let tc: TestCase;
  const assertResponse = (type: number | string): void => tc.assertResponse(type);

  beforeEach(async ({ task }) => {
    vi.useFakeTimers();
    await (RateLimitedController as unknown as CacheStoreHost).cacheStore.clear();
    tc = new TestCase(task.name);
    tc.controller = new RateLimitedController();
    await tc.beforeSetup();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("exceeding basic limit", async () => {
    await tc.get("limited");
    await tc.get("limited");
    assertResponse(":ok");

    await assertRaises([TooManyRequests], {}, async () => {
      await tc.get("limited");
    });
  });

  it("notification on limit action", async () => {
    await tc.get("limited");
    await tc.get("limited");

    await assertNotification(
      "rate_limit.action_controller",
      {
        count: 3,
        to: 2,
        within: Duration.seconds(2),
        name: null,
        by: tc.request.remoteIp,
      },
      async () => {
        await assertRaises([TooManyRequests], {}, async () => {
          await tc.get("limited");
        });
      },
    );
  });

  it("multiple rate limits", async () => {
    await tc.get("limited");
    await tc.get("limited");
    assertResponse(":ok");

    vi.advanceTimersByTime(3000);
    await tc.get("limited");
    await tc.get("limited");
    assertResponse(":ok");

    vi.advanceTimersByTime(3000);
    await tc.get("limited");
    await assertRaises([TooManyRequests], {}, async () => {
      await tc.get("limited");
    });
  });

  it("limit resets after time", async () => {
    await tc.get("limited");
    await tc.get("limited");
    assertResponse(":ok");

    vi.advanceTimersByTime(3000);
    await tc.get("limited");
    assertResponse(":ok");
  });

  it("limit by callable", async () => {
    await tc.get("limitedWith");
    await tc.get("limitedWith");
    await tc.get("limitedWith");
    assertResponse(":forbidden");

    await tc.get("limitedWith", { params: { rate_limit_key: "other" } });
    assertResponse(":ok");
  });

  it("limited with callable", async () => {
    await tc.get("limitedWith");
    await tc.get("limitedWith");
    await tc.get("limitedWith");
    assertResponse(":forbidden");
  });

  it("limit by method", async () => {
    await tc.get("limitedWithMethods");
    await tc.get("limitedWithMethods");
    await tc.get("limitedWithMethods");
    assertResponse(":forbidden");

    await tc.get("limitedWithMethods", { params: { rate_limit_key: "other" } });
    assertResponse(":ok");
  });

  it("limited with method", async () => {
    await tc.get("limitedWithMethods");
    await tc.get("limitedWithMethods");
    await tc.get("limitedWithMethods");
    assertResponse(":forbidden");
  });

  it("cross-controller rate limit", async () => {
    try {
      tc.controller = new RateLimitedSharedOneController();
      await tc.get("limitedSharedOne");
      assertResponse(":ok");

      await tc.get("limitedSharedOne");
      assertResponse(":ok");

      tc.controller = new RateLimitedSharedTwoController();

      await assertRaises([TooManyRequests], {}, async () => {
        await tc.get("limitedSharedTwo");
      });

      tc.controller = new RateLimitedSharedOneController();

      await assertRaises([TooManyRequests], {}, async () => {
        await tc.get("limitedSharedOne");
      });
    } finally {
      await (RateLimitedBaseController as unknown as CacheStoreHost).cacheStore.clear();
    }
  });

  it("inherited rate limit isn't shared between controllers", async () => {
    try {
      tc.controller = new RateLimitedSharedThreeController();
      await tc.get("limitedSharedThree");
      assertResponse(":ok");

      await tc.get("limitedSharedThree");
      assertResponse(":ok");

      tc.controller = new RateLimitedSharedFourController();

      await tc.get("limitedSharedFour");
      assertResponse(":ok");

      tc.controller = new RateLimitedSharedThreeController();

      await assertRaises([TooManyRequests], {}, async () => {
        await tc.get("limitedSharedThree");
      });
    } finally {
      await (RateLimitedSharedController as unknown as CacheStoreHost).cacheStore.clear();
    }
  });
});
