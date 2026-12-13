import "./spec-helper.js";
import { describe, it } from "vitest";

import { DalliProxy } from "../lib/index.js";

describe("Rack::Attack::StoreProxy::DalliProxy", () => {
  it("should stub Dalli::Client#with on older clients", async () => {
    const proxy = new DalliProxy(class {});
    await proxy.with(() => {});
  });
});
