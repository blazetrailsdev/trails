import { afterEach, beforeEach, describe } from "vitest";
import { Client } from "../helper.js";
import { BlockingCommands } from "../lint/blocking-commands.js";

describe.runIf(process.env.REDIS_URL)("TestBlockingCommands", () => {
  const t = new Client();

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  BlockingCommands(t);
});
