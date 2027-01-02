import { describe, expect, it } from "vitest";
import { ActiveSupport } from "../../lib/index.js";
import {
  assertErrorReported,
  assertNoErrorReported,
  captureErrorReports,
} from "../../lib/testing/error-reporter-assertions.js";
import { _takeAssertions } from "../../lib/testing/assertions.js";

class IOError extends Error {}

describe("ActiveSupport::Testing::ErrorReporterAssertions", () => {
  it("capture_error_reports returns only the reports matching the error class", async () => {
    const reports = await captureErrorReports(IOError, async () => {
      await ActiveSupport.errorReporter.report(new IOError("Oops"));
      await ActiveSupport.errorReporter.report(new IOError("Oh no"));
      await ActiveSupport.errorReporter.report(new Error("other"));
    });
    expect(reports.map((r) => r.error.message)).toEqual(["Oops", "Oh no"]);
  });

  it("returns the matching report", async () => {
    const report = await assertErrorReported(IOError, async () => {
      await ActiveSupport.errorReporter.report(new IOError("Oops"), {
        context: { section: "admin" },
      });
    });
    expect(report?.error.message).toBe("Oops");
    expect(report?.context.section).toBe("admin");
    expect(report?.isHandled()).toBe(true);
  });

  it("counts the matched report as an assertion", async () => {
    _takeAssertions();
    await assertErrorReported(IOError, async () => {
      await ActiveSupport.errorReporter.report(new IOError("Oops"));
    });
    expect(_takeAssertions()).toBe(2);
  });

  it("fails when no error is reported", async () => {
    await expect(assertErrorReported(IOError, () => {})).rejects.toThrow(
      "Expected a IOError to be reported, but there were no errors reported.",
    );
  });

  it("fails when no reported error matches", async () => {
    await expect(
      assertErrorReported(IOError, async () => {
        await ActiveSupport.errorReporter.report(new RangeError("nope"));
      }),
    ).rejects.toThrow(/none of the 1 reported errors matched/);
  });

  it("passes when nothing is reported", async () => {
    await expect(assertNoErrorReported(() => {})).resolves.toBeUndefined();
  });

  it("fails when something is reported", async () => {
    await expect(
      assertNoErrorReported(async () => {
        await ActiveSupport.errorReporter.report(new IOError("Oops"));
      }),
    ).rejects.toThrow(/to satisfy the predicate/);
  });

  it("records nested blocks independently", async () => {
    const outer = await assertErrorReported(Error, async () => {
      await assertErrorReported(IOError, async () => {
        await ActiveSupport.errorReporter.report(new IOError("inner"));
      });
    });
    expect(outer?.error.message).toBe("inner");
  });
});
