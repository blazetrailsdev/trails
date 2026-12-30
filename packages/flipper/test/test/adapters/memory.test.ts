import { describe } from "vitest";
import { Flipper } from "../../../lib/flipper.js";
import { sharedAdapterTests } from "../../../lib/test/shared-adapter-test.js";

describe("MemoryTest", () => {
  sharedAdapterTests(() => new Flipper.Adapters.Memory());
});
