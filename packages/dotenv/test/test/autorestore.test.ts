import { describe, expect, it } from "vitest";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";

import "../../lib/dotenv.js";
import "../../lib/autorestore.js";

describe("AutorestoreTest", () => {
  it("restores ENV between tests, part 1", () => {
    expect(ENV["DOTENV"], "ENV was not restored between tests").toBeUndefined();
    setEnv("DOTENV", "1");
  });

  it("restores ENV between tests, part 2", () => {
    expect(ENV["DOTENV"], "ENV was not restored between tests").toBeUndefined();
    setEnv("DOTENV", "2");
  });
});
