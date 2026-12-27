import { Client } from "../helper.js";
import { Hashes } from "../lint/hashes.js";
import { afterEach, beforeEach, describe } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnHashes", () => {
  const t = new Client();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Hashes(t);
});
