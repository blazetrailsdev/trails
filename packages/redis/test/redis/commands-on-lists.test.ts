import { Client } from "../helper.js";
import { Lists } from "../lint/lists.js";
import { afterEach, beforeEach, describe } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnLists", () => {
  const t = new Client();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Lists(t);
});
