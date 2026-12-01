import { describe, expect, it } from "vitest";
import { ExitStatus, remapLine } from "@blazetrails/tsc-core";

describe("remapLine", () => {
  it("shifts a line below an injected block back by its line count", () => {
    expect(remapLine(10, [{ insertedAtLine: 2, lineCount: 3 }])).toBe(7);
  });

  it("answers null for a line inside an injected block", () => {
    expect(remapLine(4, [{ insertedAtLine: 2, lineCount: 3 }])).toBeNull();
  });

  it("leaves a line above every injected block unchanged", () => {
    expect(remapLine(1, [{ insertedAtLine: 2, lineCount: 3 }])).toBe(1);
  });
});

describe("ExitStatus", () => {
  it("numbers its members as TypeScript's ExitStatus does", () => {
    expect(ExitStatus.Success).toBe(0);
    expect(ExitStatus.DiagnosticsPresent_OutputsGenerated).toBe(2);
  });
});
