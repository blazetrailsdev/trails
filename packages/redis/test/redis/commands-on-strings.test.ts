import { Client } from "../helper.js";
import { Strings } from "../lint/strings.js";
import { afterEach, beforeEach, describe } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnStrings", () => {
  const t = new Client();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Strings(t);
});
