import { afterEach, beforeEach, describe } from "vitest";
import { Distributed } from "../helper.js";
import { Arrays } from "../lint/arrays.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnArrays", () => {
  const t = new Distributed();

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Arrays(t);
});
