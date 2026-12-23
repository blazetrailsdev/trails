import { STDERR, STDOUT } from "@blazetrails/ruby-compat/io";
import { atExit, env } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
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
  assertions: number;
  /** @noRailsEquivalent PERMANENT */
  failureLocation: string;
  /** @noRailsEquivalent PERMANENT */
  testCase: TestCase;

  constructor(testCase: TestCase, unexpected?: Error) {
    this.testCase = testCase;
    const result = testCase.result();
    const error = unexpected ?? result.errors?.[0];
    this.name = testCase.name;
    this.klass = testCase.parent.type === "suite" ? testCase.parent.fullName : "";
    this.time = (testCase.diagnostic()?.duration ?? 0) / 1000;
    this.sourceLocation = [testCase.module.moduleId, testCase.location?.line ?? 0];
    this.assertions = (testCase.meta() as { assertions?: number }).assertions ?? 0;
    const moduleId = testCase.module.moduleId;
    const frame = error?.stack?.split("\n").find((line) => line.includes(`${moduleId}:`));
    const line = frame?.slice(frame.indexOf(moduleId) + moduleId.length).match(/^:(\d+)/)?.[1];
    this.failureLocation = line != null ? `${moduleId}:${line}` : this.sourceLocation.join(":");
    if (result.state === "skipped") {
      this.resultCode = "S";
      this.failure = result.note ?? "";
    } else if (error) {
      this.resultCode = error.name === "AssertionError" || error.name === "Assertion" ? "F" : "E";
      this.failure = this.resultCode === "E" ? `${error.name}: ${error.message}` : error.message;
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

  declare vitest: Vitest;

  interrupted = false;

  cancelled = false;

  count = 0;

  assertions = 0;

  totalTime = 0;

  failures = 0;

  errors = 0;

  skips = 0;

  onInit(vitest: Vitest): void {
    this.vitest = vitest;
    atExit(() => {
      const testModules = vitest.state.getTestModules();
      if (this.cancelled || this.unreported(testModules).length === 0) return;
      this.onTestRunEnd(testModules, []);
    });
    vitest.config.includeTaskLocation = true;
    vitest.config.globalSetup = [
      vitest.config.globalSetup,
      decodeURIComponent(
        new URL(`./parallelize${/\.[jt]s$/.exec(import.meta.url)![0]}`, import.meta.url).pathname,
      ),
    ].flat();
  }

  onTestRunStart(): void {
    this.startTime = performance.now();
    STDOUT.puts("# Running:");
    STDOUT.puts();
  }

  onTestModuleQueued(): void {
    this.vitest.onCancel(() => {
      this.cancelled = true;
    });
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
    this.record(new VitestResult(testCase));
  }

  record(result: VitestResult): void {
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
    if (!this.cancelled) {
      for (const testCase of this.unreported(testModules)) {
        this.record(new VitestResult(testCase, new RuntimeError("result not reported")));
      }
    }
    this.reporter.report();
    const errors = [...testModules.flatMap((mod) => mod.errors()), ...unhandledErrors];
    const codes = this.results.map((result) => result.resultCode);
    const count = (code: string) => codes.filter((resultCode) => resultCode === code).length;
    this.totalTime = (performance.now() - this.startTime) / 1000;
    this.count = codes.length;
    this.assertions = this.results.reduce((sum, result) => sum + result.assertions, 0);
    this.failures = count("F");
    this.errors = count("E") + errors.length;
    this.skips = count("S");
    if (env.TRAILS_TEST_VERBOSE == null) STDOUT.puts();
    STDOUT.puts();
    STDOUT.puts(this.statistics());
    for (const error of errors) {
      if (error.message.startsWith("Transform failed with ")) {
        for (const [, text, location] of error.message.matchAll(
          /^\[\w+\] (.+)$[^╭]*╭─\[ (.+) \]$/gm,
        )) {
          STDERR.puts(`${location}: syntax error, ${text}`);
        }
        continue;
      }
      STDOUT.puts();
      const missing = /Cannot find (?:module|package) '([^']+)'/.exec(error.message);
      STDOUT.puts(missing ? `cannot load such file -- ${missing[1]}` : error.message);
    }
    STDOUT.puts(this.summary());
  }

  unreported(testModules: readonly TestModule[]): TestCase[] {
    const reported = new Set(this.results.map((result) => result.testCase));
    return testModules
      .flatMap((testModule) => [...testModule.children.allTests("pending")])
      .filter((testCase) => !reported.has(testCase));
  }

  statistics(): string {
    return `Finished in ${this.totalTime.toFixed(6)}s, ${(this.count / this.totalTime).toFixed(4)} runs/s, ${(this.assertions / this.totalTime).toFixed(4)} assertions/s.`;
  }

  summary(): string {
    return `${this.count} runs, ${this.assertions} assertions, ${this.failures} failures, ${this.errors} errors, ${this.skips} skips`;
  }
}
