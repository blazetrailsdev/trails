import { describe } from "vitest";
import { pluginTesting } from "../../support/plugin-testing.js";
import "../../test-helper.js";

describe("PluginAsyncTest", { timeout: 30_000 }, () => {
  pluginTesting("PluginAsyncTest", "async", { value: 0 });
});
