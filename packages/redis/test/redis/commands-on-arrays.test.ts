import { afterEach, beforeEach, describe } from "vitest";
import { Client } from "../helper.js";
import { Arrays } from "../lint/arrays.js";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnArrays", () => {
  const t = new Client();

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Arrays(t);
});
