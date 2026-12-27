import { Client } from "../helper.js";
import { VectorSets } from "../lint/vector-sets.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnVectorSets", () => {
  const t = new Client();
  const r = () => t.r;
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  VectorSets(t);
  it("vadd in pipeline", () =>
    t.targetVersion("8.0", async () => {
      const [first, second] = await r().pipelined((pipe) => {
        void pipe.vadd("foo", [0.1, 1.2, 0.5], "element");
        return void pipe.vadd("foo", [0.1, 1.2, 0.5], "element");
      });

      expect(first).toBe(true);
      expect(second).toBe(false);
    }));
});
