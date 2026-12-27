import { Client } from "../helper.js";
import { Sets } from "../lint/sets.js";
import { afterEach, beforeEach, describe } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnSets", () => {
  const t = new Client();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Sets(t);
});
