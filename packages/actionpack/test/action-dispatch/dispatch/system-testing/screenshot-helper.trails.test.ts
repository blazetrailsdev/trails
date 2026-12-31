import { afterEach, expect, it } from "vitest";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { outputType } from "../../../../lib/action-dispatch/system-testing/test-helpers/screenshot-helper.js";

const { CAPYBARA_INLINE_SCREENSHOT } = env;

afterEach(() => setEnv("CAPYBARA_INLINE_SCREENSHOT", CAPYBARA_INLINE_SCREENSHOT));

it("reads the output type from CAPYBARA_INLINE_SCREENSHOT", () => {
  setEnv("CAPYBARA_INLINE_SCREENSHOT", "artifact");
  expect(outputType()).toBe("artifact");
});
