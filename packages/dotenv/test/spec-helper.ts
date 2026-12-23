import { vi } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";

import "../lib/dotenv.js";
import "../lib/autorestore.js";

const __dir__ = File.dirname(import.meta.filename);

export function fixturePath(...parts: string[]): Pathname {
  return new Pathname(__dir__).join("./fixtures", ...parts);
}

export function captureOutput(block: () => unknown): string {
  let output = "";
  const write = (chunk: unknown) => {
    output += String(chunk);
    return true;
  };
  const spies = [
    vi.spyOn(stderr, "write").mockImplementation(write),
    vi.spyOn(stdout, "write").mockImplementation(write),
  ];
  try {
    block();
    return output;
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}
