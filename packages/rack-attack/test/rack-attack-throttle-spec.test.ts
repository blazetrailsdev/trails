import { get, itAllowsOkRequests, lastRequest, lastResponse, post } from "./spec-helper.js";
import { withinSamePeriod } from "./support/freeze-time-helper.js";
import { MemoryStore } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack } from "../lib/index.js";
import type { Store } from "../lib/attack/cache.js";

const read = async (key: string) => ((await Attack.cache()).store as Required<Store>).read(key);
const timeNowToI = () => Time.now().toI();

describe("Rack::Attack.throttle", () => {
  let period: number;

  beforeEach(async () => {
    period = 60;
    await (await Attack.cache()).setStore(new MemoryStore());
    Attack.throttle("ip/sec", { limit: 1, period }, (req) => req.ip);
  });

  it("should have a throttle", () => {
    Object.hasOwn(Attack.throttles, "ip/sec");
  });

  itAllowsOkRequests();

  describe("a single request", () => {
    it("should set the counter for one request", async () => {
      await withinSamePeriod(async () => {
        await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

        const key = `rack::attack:${Math.floor(timeNowToI() / period)}:ip/sec:1.2.3.4`;
        expect(await read(key)).toEqual(1);
      });
    });

    it("should populate throttle data", async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      const data = {
        count: 1,
        limit: 1,
        period,
        epochTime: Math.trunc((await Attack.cache()).lastEpochTime!),
        discriminator: "1.2.3.4",
      };

      expect(lastRequest().env["rack.attack.throttle_data"]["ip/sec"]).toEqual(data);
    });
  });

  describe("with 2 requests", () => {
    beforeEach(async () => {
      await withinSamePeriod(async () => {
        for (let i = 0; i < 2; i++) await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      });
    });

    it("should block the last request", () => {
      expect(lastResponse().status).toEqual(429);
    });

    it("should tag the env", async () => {
      expect(lastRequest().env["rack.attack.matched"]).toEqual("ip/sec");
      expect(lastRequest().env["rack.attack.match_type"]).toEqual("throttle");

      expect(lastRequest().env["rack.attack.match_data"]).toEqual({
        count: 2,
        limit: 1,
        period,
        epochTime: Math.trunc((await Attack.cache()).lastEpochTime!),
        discriminator: "1.2.3.4",
      });

      expect(lastRequest().env["rack.attack.match_discriminator"]).toEqual("1.2.3.4");
    });
  });
});

describe("Rack::Attack.throttle with limit as proc", () => {
  let period: number;

  beforeEach(async () => {
    period = 60;
    await (await Attack.cache()).setStore(new MemoryStore());
    Attack.throttle("ip/sec", { limit: (_req) => 1, period }, (req) => req.ip);
  });

  itAllowsOkRequests();

  describe("a single request", () => {
    it("should set the counter for one request", async () => {
      await withinSamePeriod(async () => {
        await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

        const key = `rack::attack:${Math.floor(timeNowToI() / period)}:ip/sec:1.2.3.4`;
        expect(await read(key)).toEqual(1);
      });
    });

    it("should populate throttle data", async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      const data = {
        count: 1,
        limit: 1,
        period,
        epochTime: Math.trunc((await Attack.cache()).lastEpochTime!),
        discriminator: "1.2.3.4",
      };

      expect(lastRequest().env["rack.attack.throttle_data"]["ip/sec"]).toEqual(data);
    });
  });
});

describe("Rack::Attack.throttle with period as proc", () => {
  let period: number;

  beforeEach(async () => {
    period = 60;
    await (await Attack.cache()).setStore(new MemoryStore());
    Attack.throttle("ip/sec", { limit: (_req) => 1, period: (_req) => period }, (req) => req.ip);
  });

  itAllowsOkRequests();

  describe("a single request", () => {
    it("should set the counter for one request", async () => {
      await withinSamePeriod(async () => {
        await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

        const key = `rack::attack:${Math.floor(timeNowToI() / period)}:ip/sec:1.2.3.4`;
        expect(await read(key)).toEqual(1);
      });
    });

    it("should populate throttle data", async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      const data = {
        count: 1,
        limit: 1,
        period,
        epochTime: Math.trunc((await Attack.cache()).lastEpochTime!),
        discriminator: "1.2.3.4",
      };

      expect(lastRequest().env["rack.attack.throttle_data"]["ip/sec"]).toEqual(data);
    });
  });
});

describe("Rack::Attack.throttle with block returning nil", () => {
  let period: number;

  beforeEach(async () => {
    period = 60;
    await (await Attack.cache()).setStore(new MemoryStore());
    Attack.throttle("ip/sec", { limit: 1, period }, (_) => null);
  });

  itAllowsOkRequests();

  describe("a single request", () => {
    it("should not set the counter", async () => {
      await withinSamePeriod(async () => {
        await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

        const key = `rack::attack:${Math.floor(timeNowToI() / period)}:ip/sec:1.2.3.4`;
        expect(await read(key)).toBeNull();
      });
    });

    it("should not populate throttle data", async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastRequest().env["rack.attack.throttle_data"] ?? null).toBeNull();
    });
  });
});

describe("Rack::Attack.throttle with throttle_discriminator_normalizer", () => {
  let period: number;
  let emails: string[];

  beforeEach(async () => {
    period = 60;
    emails = ["person@example.com", "PERSON@example.com ", " person@example.com\r\n  "];
    await (await Attack.cache()).setStore(new MemoryStore());
    Attack.throttle("logins/email", { limit: 4, period }, (req) => {
      if (req.path === "/login" && req.isPost()) {
        return req.params["email"];
      }
      return null;
    });
  });

  it("should not differentiate requests when throttle_discriminator_normalizer is enabled", async () => {
    await withinSamePeriod(async () => {
      await postLogins();
      const key = `rack::attack:${Math.floor(timeNowToI() / period)}:logins/email:person@example.com`;
      expect(await read(key)).toEqual(3);
    });
  });

  it("should differentiate requests when throttle_discriminator_normalizer is disabled", async () => {
    const prev = Attack.throttleDiscriminatorNormalizer;
    try {
      Attack.throttleDiscriminatorNormalizer = null;

      await withinSamePeriod(async () => {
        await postLogins();
        for (const email of emails) {
          const key = `rack::attack:${Math.floor(timeNowToI() / period)}:logins/email:${email}`;
          expect(await read(key)).toEqual(1);
        }
      });
    } finally {
      Attack.throttleDiscriminatorNormalizer = prev;
    }
  });

  async function postLogins(): Promise<void> {
    for (const email of emails) {
      await post("/login", { email });
    }
  }
});
