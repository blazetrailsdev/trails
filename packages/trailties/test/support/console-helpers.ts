import { expect } from "vitest";
import { PipeIO } from "@blazetrails/ruby-compat/io";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";

export async function assertOutput(
  expected: string,
  io: StringIO | PipeIO,
  timeout: number = 10,
): Promise<void> {
  const deadline = Date.now() + timeout * 1000;

  const decoder = new TextDecoder();
  let output = "";
  while (!output.includes(expected) && Date.now() <= deadline) {
    const char = io instanceof PipeIO ? await io.getsAsync() : io.read(1);
    if (char === null) break;
    output += typeof char === "string" ? char : decoder.decode(char, { stream: true });
  }

  expect(output, `${JSON.stringify(expected)} expected, but got:\n\n${output}`).toContain(expected);
}
