import { Dir } from "@blazetrails/ruby-compat/dir";
import { rbProgname, setArg0 } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, expect, it, vi } from "vitest";
import { ProcTitle } from "../lib/contrib/proctitle.js";

const progname = rbProgname();
afterEach(() => {
  vi.restoreAllMocks();
  setArg0(progname);
});

it("falls back to the program name in the root directory", () => {
  vi.spyOn(Dir, "pwd").mockReturnValue("/");
  new ProcTitle(async () => [200, {}, []]);
  expect(rbProgname()).toBe(`${ProcTitle.PROGNAME} [${ProcTitle.PROGNAME}] init ...`);
});
