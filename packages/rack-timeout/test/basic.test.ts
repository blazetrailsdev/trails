import { Time } from "@blazetrails/date";
import { beforeEach, describe, expect, it } from "vitest";
import { Timeout } from "../lib/rack-timeout.js";
import { RackTimeoutTest } from "./test-helper.js";

describe("BasicTest", () => {
  let t: RackTimeoutTest;

  beforeEach(() => {
    t = new RackTimeoutTest();
  });

  it("ok", async () => {
    t.settings = { serviceTimeout: 1 };
    await t.get("/");
    expect(t.lastResponse().isOk).toBeTruthy();
  });

  it("timeout", async () => {
    t.settings = { serviceTimeout: 1 };
    await expect(t.get("/sleep")).rejects.toThrow(Timeout.RequestTimeoutError);
  });

  it("wait timeout", async () => {
    t.settings = { serviceTimeout: 1, waitTimeout: 15 };
    await expect(
      t.get("/", "", {
        HTTP_X_REQUEST_START: t.timeInMsec(Time.now().minus(100) as Time),
      }),
    ).rejects.toThrow(Timeout.RequestExpiryError);
  });

  it("apache formatted header wait timeout", async () => {
    t.settings = { serviceTimeout: 1, waitTimeout: 15 };
    await expect(
      t.get("/", "", {
        HTTP_X_REQUEST_START: `t=${t.timeInUsec(Time.now().minus(100) as Time)}`,
      }),
    ).rejects.toThrow(Timeout.RequestExpiryError);
  });
});
