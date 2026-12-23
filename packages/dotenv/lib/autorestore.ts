import { ActiveSupport, onLoad } from "@blazetrails/activesupport";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { Dotenv } from "./dotenv.js";

if ("__vitest_worker__" in globalThis) {
  const { afterEach, beforeAll } = await import("vitest");

  beforeAll(() => {
    Dotenv.save();
  });

  afterEach(() => {
    Dotenv.restore();
  });
}

onLoad("active_support_test_case", () => {
  const TestCase = ActiveSupport.TestCase!;

  TestCase.setup(() => {
    Dotenv.save();
  });

  TestCase.teardown(() => {
    try {
      Dotenv.restore();
    } catch (e) {
      if (!(e instanceof ThreadError)) throw e;
      warn(e.message);
      if (Dotenv.Trails !== undefined) {
        warn("Set `config.dotenv.autorestore = false` in `config/initializers/test.ts`");
      }
    }
  });
});
