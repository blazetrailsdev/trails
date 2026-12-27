import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../lib/kredis.js";
import type { Proxy } from "../lib/types/proxy.js";
import { stubRedisDown } from "./test-helper.js";

describe("ProxyTest", () => {
  let proxy: Proxy;

  beforeEach(async () => {
    proxy = await Kredis.proxy("something");
  });

  it("proxy set and get and del", async () => {
    await proxy.set("one");
    expect(await proxy.get()).toEqual("one");

    await proxy.del();
    expect(await proxy.get()).toBeNull();
  });

  it("failing open", async () => {
    await proxy.set("one");
    expect(await proxy.get()).toEqual("one");
    await stubRedisDown(proxy, async () => expect(await proxy.get()).toBeNull());

    expect(await proxy.set("two")).toBeTruthy();
    await stubRedisDown(proxy, async () => expect(await proxy.set("two")).toBeNull());
  });
});
