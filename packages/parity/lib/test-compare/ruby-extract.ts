/** The Ruby half of the test extraction alone, writing `output/rails-tests.json`. */
import { runRubyExtractShared } from "./orchestrate.js";

export const description = "run the Ruby test extractor over the vendored test suites";

export async function main(_argv: string[] = []): Promise<void> {
  return runRubyExtractShared();
}
