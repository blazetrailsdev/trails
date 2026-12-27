import { Modules } from "../helper.js";
import { Search } from "../lint/search.js";
import { afterEach, beforeEach, describe } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnSearch", () => {
  const t = new Modules();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Search(t);
});
