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
    if (io instanceof PipeIO && (await io.waitReadable(0.1)) === null) continue;
    const char = io.read(1);
    if (char === null) break;
    output += decoder.decode(char, { stream: true });
  }

  expect(output, `${JSON.stringify(expected)} expected, but got:\n\n${output}`).toContain(expected);
}
