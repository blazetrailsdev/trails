import { afterEach, beforeEach, describe } from "vitest";
import { Client } from "../helper.js";
import { HyperLogLog } from "../lint/hyper-log-log.js";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnHyperLogLog", () => {
  const t = new Client();

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  HyperLogLog(t);
});
