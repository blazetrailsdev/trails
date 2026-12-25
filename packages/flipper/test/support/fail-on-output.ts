import { env } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { aroundEach } from "vitest";
import { captureOutput } from "./spec-helpers.js";

if (env["CI"] != null || env["FAIL_ON_OUTPUT"] != null) {
  aroundEach(async (runTest) => {
    const output = await captureOutput(runTest);
    if (output !== "") {
      throw new RuntimeError(`Use \`silence { }\` to avoid printing to STDOUT/STDERR\n${output}`);
    }
  });
}
