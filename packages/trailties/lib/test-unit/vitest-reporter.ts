import { STDERR, STDOUT } from "@blazetrails/ruby-compat/io";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { Interrupt } from "@blazetrails/ruby-compat/signal-exception";
import type { UserConsoleLog } from "vitest";
import type { Reporter, TestCase, TestModule, Vitest } from "vitest/node";
import { TestUnitReporter, type Result } from "./reporter.js";

/** @noRailsEquivalent PERMANENT */
export class VitestResult implements Result {
  name: string;
  klass: string;
  time: number;
  failure: string | null;
  resultCode: string;
  sourceLocation: [string, number];
  /** @noRailsEquivalent PERMANENT */
  failureLocation: string;

  constructor(testCase: TestCase) {
    const result = testCase.result();
    const error = result.errors?.[0];
    this.name = testCase.name;
    this.klass = testCase.parent.type === "suite" ? testCase.parent.fullName : "";
    this.time = (testCase.diagnostic()?.duration ?? 0) / 1000;
    this.sourceLocation = [testCase.module.moduleId, testCase.location?.line ?? 0];
    const moduleId = testCase.module.moduleId;
    const frame = error?.stack?.split("\n").find((line) => line.includes(`${moduleId}:`));
    const line = frame?.slice(frame.indexOf(moduleId) + moduleId.length).match(/^:(\d+)/)?.[1];
    this.failureLocation = line != null ? `${moduleId}:${line}` : this.sourceLocation.join(":");
    if (result.state === "skipped") {
      this.resultCode = "S";
      this.failure = result.note ?? "";
    } else if (error) {
      this.resultCode = error.name === "AssertionError" ? "F" : "E";
      this.failure = error.message;
    } else {
      this.resultCode = ".";
      this.failure = null;
    }
  }

  isSkipped(): boolean {
    return this.resultCode === "S";
  }

  isPassed(): boolean {
    return this.resultCode === ".";
  }

  isError(): boolean {
    return this.resultCode === "E";
  }

  location(): string {
    const loc = this.isPassed() || this.isError() ? "" : ` [${this.failureLocation}]`;
    const heading = this.klass === "" ? this.name : `${this.klass}#${this.name}`;
    return `${heading}${loc}`;
  }

  toString(): string {
    const label = { F: "Failure", E: "Error", S: "Skipped" }[this.resultCode];
    return `${label}:\n${this.location()}:\n${this.failure}\n`;
  }
}

/** @noRailsEquivalent PERMANENT */
export default class VitestReporter implements Reporter {
  reporter = new TestUnitReporter(STDOUT, {
    verbose: env.TRAILS_TEST_VERBOSE != null,
    outputInline: true,
    failFast: env.TRAILS_TEST_FAIL_FAST != null,
    color: true,
  });

  results: VitestResult[] = [];

  startTime = 0;

  interrupted = false;

  onInit(vitest: Vitest): void {
    vitest.config.includeTaskLocation = true;
  }

  onTestRunStart(): void {
    this.startTime = performance.now();
    STDOUT.puts("# Running:");
    STDOUT.puts();
  }

  onUserConsoleLog(log: UserConsoleLog): void {
    (log.type === "stderr" ? STDERR : STDOUT).write(log.content);
  }

  onTestCaseResult(testCase: TestCase): void {
    if (testCase.options.mode === "todo") return;
    if (
      env.TRAILS_TEST_FILTERED != null &&
      testCase.result().state === "skipped" &&
      testCase.diagnostic() == null
    ) {
      return;
    }
    const result = new VitestResult(testCase);
    this.results.push(result);
    this.reporter.prerecord({ name: result.klass }, result.name);
    try {
      this.reporter.record(result);
    } catch (error) {
      if (!(error instanceof Interrupt)) throw error;
      if (!this.interrupted) STDERR.puts("Interrupted. Exiting...");
      this.interrupted = true;
    }
  }

  onTestRunEnd(
    testModules: readonly TestModule[],
    unhandledErrors: readonly { message: string }[],
  ): void {
    this.reporter.report();
    const errors = [...testModules.flatMap((mod) => mod.errors()), ...unhandledErrors];
    const codes = this.results.map((result) => result.resultCode);
    const count = (code: string) => codes.filter((resultCode) => resultCode === code).length;
    const totalTime = (performance.now() - this.startTime) / 1000;
    if (env.TRAILS_TEST_VERBOSE == null) STDOUT.puts();
    STDOUT.puts();
    STDOUT.puts(
      `Finished in ${totalTime.toFixed(6)}s, ${(codes.length / totalTime).toFixed(4)} runs/s.`,
    );
    for (const error of errors) {
      if (error.message.startsWith("Transform failed with ")) {
        for (const [, location, text] of error.message.matchAll(/^(.+?): ERROR: (.+)$/gm)) {
          STDERR.puts(`${location}: syntax error, ${text}`);
        }
        continue;
      }
      STDOUT.puts();
      const missing = /Cannot find (?:module|package) '([^']+)'/.exec(error.message);
      STDOUT.puts(missing ? `cannot load such file -- ${missing[1]}` : error.message);
    }
    STDOUT.puts(
      `${codes.length} runs, ${count("F")} failures, ${count("E") + errors.length} errors, ${count("S")} skips`,
    );
  }
}
