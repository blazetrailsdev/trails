import { describe, it, expect } from "vitest";
import { ParameterTypeError } from "@blazetrails/rack";
import { ActionNotFound } from "../../../lib/abstract-controller/base.js";
import { RoutingError } from "../../../lib/action-controller/metal/exceptions.js";
import { BacktraceCleaner } from "@blazetrails/activesupport";
import { assertCalledWith } from "@blazetrails/activesupport/testing/method-call-assertions";
import { assertEmpty, assertNot } from "@blazetrails/activesupport/testing/assertions";
import { excBacktrace, excBacktraceLocations } from "@blazetrails/ruby-compat/backtrace-location";
import type { Location } from "@blazetrails/ruby-compat/backtrace-location";
import { ExceptionWrapper } from "../../../lib/action-dispatch/middleware/exception-wrapper.js";
import { PathRegistry } from "@blazetrails/actionview";
import { assertCalled } from "@blazetrails/activesupport/testing/method-call-assertions";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { File } from "@blazetrails/ruby-compat/file";

const BACKTRACE =
  "TestError\n    at index (lib/file.ts:42:1)\n    at run (node_modules/vitest/index.js:7:3)";

function makeCleaner(): BacktraceCleaner {
  const cleaner = new BacktraceCleaner();
  cleaner.removeFiltersBang();
  cleaner.addSilencer((line) => !line.includes("lib/"));
  return cleaner;
}

class TopErrorProxy extends Error {
  constructor(
    private ex: Error,
    private n: number,
  ) {
    super();
  }

  backtrace(): string[] {
    return excBacktrace(this.ex)!.slice(0, this.n);
  }

  backtraceLocations(): Location[] {
    return excBacktraceLocations(this.ex)!.slice(0, this.n);
  }
}

class TestTemplate {
  constructor(readonly _methodName: string) {}

  methodName(): string {
    return this._methodName;
  }

  spot(backtraceLocation: Location) {
    return {
      firstLineno: 1,
      scriptLines: [`compiled @ ${backtraceLocation.baseLabel()}:${backtraceLocation.lineno}`],
    };
  }

  translateLocation(backtraceLocation: Location, _spot: unknown) {
    return {
      firstLineno: 1,
      scriptLines: [`translated @ ${backtraceLocation.baseLabel()}:${backtraceLocation.lineno}`],
    };
  }
}

class MultilineMessageSyntaxError extends SyntaxError {}

function raised(klass: ErrorConstructor, ...frames: string[]): Error {
  const ex = new klass();
  ex.stack = [klass.name, ...frames.map((frame) => `    at ${frame}`)].join("\n");
  return ex;
}

function badlyDefinedError(): Error {
  const ex = new Error();
  ex.stack = undefined;
  return ex;
}

describe("ExceptionWrapperTest", () => {
  it("#source_extracts fetches source fragments for every backtrace entry", async () => {
    const exception = raised(Error, "index (lib/file.rb:42:1)");
    const wrapper = new ExceptionWrapper(null, exception);
    const trace = wrapper.sourceExtracts[0].trace;

    await assertCalledWith(
      wrapper,
      "sourceFragment",
      ["lib/file.rb", 42],
      { returns: "foo" },
      () => {
        expect(wrapper.sourceExtracts).toEqual([{ code: "foo", lineNumber: 42, trace: trace }]);
      },
    );
  });

  it("#source_extracts works with Windows paths", async () => {
    const exc = raised(Error, "ms_index (c:/path/to/rails/app/controller.rb:27:1)");

    const wrapper = new ExceptionWrapper(null, exc);
    const trace = wrapper.sourceExtracts[0].trace;

    await assertCalledWith(
      wrapper,
      "sourceFragment",
      ["c:/path/to/rails/app/controller.rb", 27],
      { returns: "nothing" },
      () => {
        expect(wrapper.sourceExtracts).toEqual([{ code: "nothing", lineNumber: 27, trace: trace }]);
      },
    );
  });

  it("#source_extracts works with non standard backtrace", async () => {
    const exc = raised(Error, "invalid_ex (invalid:0:1)");

    const wrapper = new ExceptionWrapper(null, exc);
    const trace = wrapper.sourceExtracts[0].trace;

    await assertCalledWith(
      wrapper,
      "sourceFragment",
      ["invalid", 0],
      { returns: "nothing" },
      () => {
        expect(wrapper.sourceExtracts).toEqual([{ code: "nothing", lineNumber: 0, trace: trace }]);
      },
    );
  });

  it("#source_extracts works with eval syntax error", async () => {
    const exception = raised(SyntaxError, "throw_syntax_error (lib/file.rb:42:1)");

    const wrapper = new ExceptionWrapper(null, new TopErrorProxy(exception, 1));
    const trace = wrapper.sourceExtracts[0].trace;

    await assertCalledWith(
      wrapper,
      "sourceFragment",
      ["lib/file.rb", 42],
      { returns: "foo" },
      () => {
        expect(wrapper.sourceExtracts).toEqual([{ code: "foo", lineNumber: 42, trace: trace }]);
      },
    );
  });

  it("#source_extracts only treats message lines with a location as trace entries", () => {
    const exception = new MultilineMessageSyntaxError(
      [
        "Compilation Errors:",
        "",
        "Error #1: RubyParse",
        "  File: [source]",
        "  Location: Line 1, Column 8",
        "lib/file.rb:42: unexpected end-of-input",
        "",
      ].join("\n"),
    );

    const wrapper = new ExceptionWrapper(null, exception);
    const traces = wrapper.sourceExtracts.map((extract) => String(extract.trace));

    expect(traces).toContain("lib/file.rb:42: unexpected end-of-input");
    assertNot(traces.some((trace) => trace.includes("Compilation Errors")));
  });

  it("#source_fragment skips a path that is not a file", () => {
    const exception = raised(Error, "index (lib/file.rb:42:1)");

    const wrapper = new ExceptionWrapper(null, exception);

    const trails = TopLevel.Trails;
    TopLevel.Trails = {
      root: () => new Pathname(File.expandPath("..", import.meta.dirname)),
    } as unknown as typeof TopLevel.Trails;
    try {
      expect(wrapper.sourceFragment("dispatch", 1)).toBeNull();
    } finally {
      TopLevel.Trails = trails;
    }
  });

  it("#source_extracts wraps template lines in a SourceMapLocation", () => {
    const exception = raised(
      Error,
      "_app_views_tests_show_html_erb (app/views/tests/show.html.erb:3:1)",
      "run (lib/file.rb:42:1)",
    );

    const template = new TestTemplate("_app_views_tests_show_html_erb");
    const resolver = { builtTemplates: () => [template] };

    let wrapper!: ExceptionWrapper;
    assertCalled(PathRegistry, "allResolvers", null, { returns: [resolver] }, () => {
      wrapper = new ExceptionWrapper(null, new TopErrorProxy(exception, 1));
    });

    expect(wrapper.sourceExtracts).toEqual([
      {
        code: { 1: "translated @ _app_views_tests_show_html_erb:3" },
        lineNumber: 1,
        trace: wrapper.sourceExtracts[0].trace,
      },
    ]);
  });

  it("#source_extracts works with nested template code", () => {
    const frames = [
      "app/views/tests/nested.html.erb:5:in `block (2 levels) in _app_views_tests_nested_html_erb'",
      "lib/array.rb:42:in `each'",
      "app/views/tests/nested.html.erb:4:in `block in _app_views_tests_nested_html_erb'",
      "lib/array.rb:42:in `each'",
      "app/views/tests/nested.html.erb:3:in `_app_views_tests_nested_html_erb'",
    ];
    const exception = new Error();
    exception.stack = ["Error", ...frames.map((frame) => `    ${frame}`)].join("\n");

    const template = new TestTemplate("_app_views_tests_nested_html_erb");
    const resolver = { builtTemplates: () => [template] };

    let wrapper!: ExceptionWrapper;
    assertCalled(PathRegistry, "allResolvers", null, { returns: [resolver] }, () => {
      wrapper = new ExceptionWrapper(null, new TopErrorProxy(exception, 5));
    });

    const extracts = wrapper.sourceExtracts;
    expect(extracts[0]).toEqual({
      code: { 1: "translated @ _app_views_tests_nested_html_erb:5" },
      lineNumber: 1,
      trace: extracts[0].trace,
    });
    expect(extracts[2]).toEqual({
      code: { 1: "translated @ _app_views_tests_nested_html_erb:4" },
      lineNumber: 1,
      trace: extracts[2].trace,
    });
    expect(extracts[4]).toEqual({
      code: { 1: "translated @ _app_views_tests_nested_html_erb:3" },
      lineNumber: 1,
      trace: extracts[4].trace,
    });
  });

  it("#source_extracts works with nil backtrace_locations", () => {
    const exception = badlyDefinedError();

    const wrapper = new ExceptionWrapper(null, exception);

    assertEmpty(wrapper.sourceExtracts);
  });

  it("#source_extracts works with error_highlight", () => {
    const err = new Error("highlighted");
    const wrapper = new ExceptionWrapper(err);
    const extracts = wrapper.sourceExtracts;
    expect(Array.isArray(extracts)).toBe(true);
  });

  it("#application_trace returns traces only from the application", () => {
    const exception = new Error("test");
    exception.stack = BACKTRACE;
    const wrapper = new ExceptionWrapper(makeCleaner(), exception);
    expect(wrapper.applicationTrace.map(String)).toEqual(["lib/file.ts:42:in `index'"]);
  });

  it("#status_code returns 400 for Rack::Utils::ParameterTypeError", () => {
    const exception = new ParameterTypeError("");
    const wrapper = new ExceptionWrapper(null, exception);
    expect(wrapper.statusCode).toBe(400);
  });

  it("#rescue_response? returns false for an exception that's not in rescue_responses", () => {
    const wrapper = new ExceptionWrapper(null, new Error());
    expect(wrapper.rescueResponse()).toBe(false);
  });

  it("#rescue_response? returns true for an exception that is in rescue_responses", () => {
    const wrapper = new ExceptionWrapper(null, new RoutingError(""));
    expect(wrapper.rescueResponse()).toBe(true);
  });

  it("#application_trace cannot be nil", () => {
    const nilBacktraceWrapper = new ExceptionWrapper(makeCleaner(), badlyDefinedError());
    const nilCleanerWrapper = new ExceptionWrapper(null, badlyDefinedError());

    expect(nilBacktraceWrapper.applicationTrace).toEqual([]);
    expect(nilCleanerWrapper.applicationTrace).toEqual([]);
  });

  it("#framework_trace returns traces outside the application", () => {
    const exception = new Error("test");
    exception.stack = BACKTRACE;
    const wrapper = new ExceptionWrapper(makeCleaner(), exception);
    expect(wrapper.frameworkTrace.map(String)).toEqual(["node_modules/vitest/index.js:7:in `run'"]);
  });

  it("#framework_trace cannot be nil", () => {
    const nilBacktraceWrapper = new ExceptionWrapper(makeCleaner(), badlyDefinedError());
    const nilCleanerWrapper = new ExceptionWrapper(null, badlyDefinedError());

    expect(nilBacktraceWrapper.frameworkTrace).toEqual([]);
    expect(nilCleanerWrapper.frameworkTrace).toEqual([]);
  });

  it("#full_trace returns application and framework traces", () => {
    const exception = new Error("test");
    exception.stack = BACKTRACE;
    const wrapper = new ExceptionWrapper(makeCleaner(), exception);
    expect(wrapper.fullTrace.map(String)).toEqual(wrapper.backtrace.map(String));
  });

  it("#full_trace cannot be nil", () => {
    const nilBacktraceWrapper = new ExceptionWrapper(makeCleaner(), badlyDefinedError());
    const nilCleanerWrapper = new ExceptionWrapper(null, badlyDefinedError());

    expect(nilBacktraceWrapper.fullTrace).toEqual([]);
    expect(nilCleanerWrapper.fullTrace).toEqual([]);
  });

  it("#traces returns every trace by category enumerated with an index", () => {
    const exception = raised(Error, "index (lib/file.rb:42:1)", "in_rack (/gems/rack.rb:43:1)");
    const wrapper = new ExceptionWrapper(makeCleaner(), exception);
    const exceptionObjectId = wrapper.exceptionId();

    const [first, second] = wrapper.sourceExtracts.map((extract) => extract.trace);
    expect(wrapper.traces).toEqual({
      "Application Trace": [
        { exceptionObjectId, id: 0, trace: first, filteredTrace: "lib/file.rb:42:in `index'" },
      ],
      "Framework Trace": [
        { exceptionObjectId, id: 1, trace: second, filteredTrace: "/gems/rack.rb:43:in `in_rack'" },
      ],
      "Full Trace": [
        { exceptionObjectId, id: 0, trace: first, filteredTrace: "lib/file.rb:42:in `index'" },
        { exceptionObjectId, id: 1, trace: second, filteredTrace: "/gems/rack.rb:43:in `in_rack'" },
      ],
    });
  });

  const requestWith = (mode: "all" | "rescuable" | "none") => ({
    getHeader: (k: string) => (k === "action_dispatch.show_exceptions" ? mode : undefined),
  });

  it("#show? returns false when using :rescuable and the exceptions is not rescuable", () => {
    const wrapper = new ExceptionWrapper(null, new Error("generic"));
    expect(wrapper.isShow(requestWith("rescuable"))).toBe(false);
  });

  it("#show? returns true when using :rescuable and the exceptions is rescuable", () => {
    const wrapper = new ExceptionWrapper(null, new ActionNotFound(""));
    expect(wrapper.isShow(requestWith("rescuable"))).toBe(true);
  });

  it("#show? returns false when using :none and the exceptions is rescuable", () => {
    const wrapper = new ExceptionWrapper(null, new ActionNotFound(""));
    expect(wrapper.isShow(requestWith("none"))).toBe(false);
  });

  it("#show? returns true when using :all and the exceptions is not rescuable", () => {
    const wrapper = new ExceptionWrapper(null, new Error("generic"));
    expect(wrapper.isShow(requestWith("all"))).toBe(true);
  });
});
