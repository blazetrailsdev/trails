import { rbModName } from "@blazetrails/ruby-compat/object";
import { ActiveSupport } from "../index.js";
import { IsolatedExecutionState } from "../isolated-execution-state.js";
import type { ErrorContext, ErrorSeverity, ErrorSubscriber } from "../error-reporter.js";
import {
  assert,
  assertPredicate,
  Assertion,
  _addAssertions,
  _assertNothingRaisedOrWarn,
} from "./assertions.js";

const RECORDERS = "active_support_error_reporter_assertions";

/** @internal */
export class Report {
  error: Error;
  handled: boolean;
  severity: ErrorSeverity;
  context: ErrorContext;
  source: string;

  constructor(kwargs: {
    error: Error;
    handled: boolean;
    severity: ErrorSeverity;
    context: ErrorContext;
    source: string;
  }) {
    this.error = kwargs.error;
    this.handled = kwargs.handled;
    this.severity = kwargs.severity;
    this.context = kwargs.context;
    this.source = kwargs.source;
  }

  isHandled(): boolean {
    return this.handled;
  }
}

/** @internal */
export const ErrorCollector = {
  subscribed: false,

  async record(block: () => unknown): Promise<Report[]> {
    this.subscribe();
    const recorders =
      IsolatedExecutionState.get<Report[][]>(RECORDERS) ??
      IsolatedExecutionState.set(RECORDERS, [] as Report[][]);
    const reports: Report[] = [];
    recorders.push(reports);
    try {
      await block();
      return reports;
    } finally {
      deleteIf(recorders, (r) => reports === r);
    }
  },

  report(
    error: Error,
    kwargs: {
      handled: boolean;
      severity: ErrorSeverity;
      context: ErrorContext;
      source: string;
    },
  ): boolean {
    const report = new Report({ error, ...kwargs });
    IsolatedExecutionState.get<Report[][]>(RECORDERS)?.forEach((reports) => {
      reports.push(report);
    });
    return true;
  },

  /** @internal */
  subscribe(): void {
    if (this.subscribed) return;

    if (ActiveSupport.errorReporter) {
      ActiveSupport.errorReporter.subscribe(
        this as { report(...args: Parameters<ErrorSubscriber["report"]>): void },
      );
      this.subscribed = true;
    } else {
      throw new Assertion("No error reporter is configured");
    }
  },
};

/** @internal */
function deleteIf<T>(array: T[], predicate: (element: T) => boolean): void {
  for (let i = array.length - 1; i >= 0; i--) {
    if (predicate(array[i])) array.splice(i, 1);
  }
}

/** @missingRailsArgs assert_predicate — CONVERGEABLE ported-rails-assertion-bodies-call-expect */
export async function assertNoErrorReported(block: () => unknown): Promise<void> {
  const reports = await ErrorCollector.record(() =>
    _assertNothingRaisedOrWarn("assert_no_error_reported", block),
  );
  assertPredicate(reports, (r) => r.length === 0);
}

export async function assertErrorReported(
  errorClass: abstract new (...args: any[]) => Error = Error,
  block: () => unknown = () => undefined,
): Promise<Report | undefined> {
  const reports = await ErrorCollector.record(() =>
    _assertNothingRaisedOrWarn("assert_error_reported", block),
  );

  let report: Report | undefined;
  if (reports.length === 0) {
    assert(
      false,
      `Expected a ${rbModName(errorClass)} to be reported, but there were no errors reported.`,
    );
  } else if ((report = reports.find((r) => r.error instanceof errorClass))) {
    _addAssertions(1);
    return report;
  } else {
    const message =
      `Expected a ${rbModName(errorClass)} to be reported, but none of the ` +
      `${reports.length} reported errors matched:  \n` +
      `${reports.map((r) => rbModName(r.error.constructor)).join("\n  ")}`;
    assert(false, message);
  }
  return undefined;
}

export async function captureErrorReports(
  errorClass: abstract new (...args: never[]) => Error = Error,
  block: () => unknown = () => undefined,
): Promise<Report[]> {
  const reports = await ErrorCollector.record(block);
  return reports.filter((r) => r.error instanceof errorClass);
}

export const ErrorReporterAssertions = {
  assertNoErrorReported,
  assertErrorReported,
  captureErrorReports,
};
