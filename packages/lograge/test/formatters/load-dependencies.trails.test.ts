import { afterEach, describe, expect, it, vi } from "vitest";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { Lograge } from "../../lib/index.js";

describe("Lograge::Formatters load_dependencies", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["Lines", "Lines", "You need to install the lines gem to use this output.\n"],
    [
      "Logstash",
      "LogStash",
      "You need to install the logstash-event gem to use the logstash output.\n",
    ],
  ] as const)("%s prints how to install a missing gem and raises", (formatter, name, message) => {
    const constants = TopLevel as unknown as Record<string, unknown>;
    const seat = Object.getOwnPropertyDescriptor(constants, name)!;
    const out: string[] = [];
    vi.spyOn(stdout, "write").mockImplementation((chunk) => (out.push(String(chunk)), true));
    Reflect.deleteProperty(constants, name);
    try {
      expect(() => new Lograge.Formatters[formatter]().call({ status: 200 })).toThrow(LoadError);
    } finally {
      Object.defineProperty(constants, name, seat);
    }
    expect(out.join("")).toEqual(message);
  });
});
