import { Distributed } from "../helper.js";
import { VectorSets } from "../lint/vector-sets.js";
import { afterEach, beforeEach, describe } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnVectorSets", () => {
  const t = new Distributed();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  VectorSets(t);
});
