import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { isPlainHash, rbObjId } from "@blazetrails/ruby-compat/object";
import { getProcessAdapter, rbProgname } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { callStackPrinterTemplate } from "./assets/call-stack-printer.html.js";
import { graphPrinterTemplate } from "./assets/graph-printer.html.js";
import {
  ALLOCATIONS,
  PROCESS_TIME,
  WALL_TIME,
  type CallTree,
  type MethodInfo,
  type Profile,
  type Thread,
} from "./profile.js";

const h = CGI.escapeHTML;

type Metric = "totalTime" | "selfTime" | "waitTime" | "childrenTime";
type Output = { write(string: string): unknown };

interface PrintOptions {
  minPercent?: number;
  maxPercent?: number;
  filterBy?: Metric;
  sortMethod?: Metric | null;
  maxDepth?: number | null;
}

/** @noRailsEquivalent PERMANENT */
export class AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  static isNeedsDir(): boolean {
    return false;
  }

  /** @noRailsEquivalent PERMANENT */
  readonly result: Profile;
  /** @noRailsEquivalent PERMANENT */
  output: Output | null = null;
  /** @noRailsEquivalent PERMANENT */
  minPercent = 0;
  /** @noRailsEquivalent PERMANENT */
  maxPercent = 100;
  /** @noRailsEquivalent PERMANENT */
  filterBy: Metric = "selfTime";
  /** @noRailsEquivalent PERMANENT */
  sortMethod: Metric | null = null;
  /** @noRailsEquivalent PERMANENT */
  maxDepth: number | null = null;

  /** @noRailsEquivalent PERMANENT */
  constructor(result: Profile) {
    this.result = result;
  }

  /** @noRailsEquivalent PERMANENT */
  timeFormat(): string {
    return "%A, %B %-d at %l:%M:%S %p (%Z)";
  }

  /** @noRailsEquivalent PERMANENT */
  print(
    output: Output = STDOUT as Output,
    {
      minPercent = 0,
      maxPercent = 100,
      filterBy = "selfTime",
      sortMethod = null,
      maxDepth = null,
    }: PrintOptions = {},
  ): unknown {
    this.output = output;
    this.minPercent = minPercent;
    this.maxPercent = maxPercent;
    this.filterBy = filterBy;
    this.sortMethod = sortMethod ?? "totalTime";
    this.maxDepth = maxDepth;
    return this.printThreads();
  }

  /** @noRailsEquivalent PERMANENT */
  methodLocation(method: MethodInfo): string | null {
    if (method.sourceFile != null) {
      return `${method.sourceFile}:${method.line}`;
    }
    return null;
  }

  /** @noRailsEquivalent PERMANENT */
  methodHref(thread: Thread, method: MethodInfo): string {
    return h(`${method.fullName().replace(/[><#.?=:]/g, "_")}_${thread.fiberId}`);
  }

  /** @noRailsEquivalent PERMANENT */
  printThreads(): unknown {
    this.result.threads.forEach((thread) => {
      this.printThread(thread);
    });
    return this.result.threads;
  }

  /** @noRailsEquivalent PERMANENT */
  printThread(thread: Thread): void {
    this.printHeader(thread);
    this.printMethods(thread);
    this.printFooter(thread);
  }

  /** @noRailsEquivalent PERMANENT */
  printHeader(thread: Thread): void {
    this.output!.write(format("Measure Mode: %s\n", this.result.measureModeString()));
    this.output!.write(format("Thread ID: %d\n", thread.id));
    if (thread.id !== thread.fiberId) this.output!.write(format("Fiber ID: %d\n", thread.fiberId));
    this.output!.write(format("Total: %0.6f\n", thread.totalTime));
    this.output!.write(`Sort by: ${this.sortMethod}\n`);
    this.output!.write("\n");
    this.printColumnHeaders();
  }

  /** @noRailsEquivalent PERMANENT */
  printColumnHeaders(): void {}

  /** @noRailsEquivalent PERMANENT */
  printMethods(_thread: Thread): void {}

  /** @noRailsEquivalent PERMANENT */
  printFooter(_thread: Thread): void {
    const metricData = [
      { label: "time", prefix: "", suffix: "spent" },
      { label: "time", prefix: "", suffix: "spent" },
      { label: "allocations", prefix: "number of ", suffix: "made" },
    ];

    const metric = metricData[this.result.measureMode];

    const metricLabel = metric.label;
    const metricSuffix = metric.suffix;
    const metricPrefix = metric.prefix;

    const metric1 = `${metricLabel} ${metricSuffix}`;
    const metric2 = `${metricPrefix}${metric1}`;
    const metric3 = metricLabel;

    this.output!.write(`
* recursively called methods

Columns are:

  %self     - The percentage of ${metric1} by this method relative to the total ${metric3} in the entire program.
  total     - The total ${metric2} by this method and its children.
  self      - The ${metric2} by this method.
  wait      - The time this method spent waiting for other threads.
  child     - The ${metric2} by this method's children.
  calls     - The number of times this method was called.
  name      - The name of the method.
  location  - The location of the method.

The interpretation of method names is:

  * file#test - The function "test" of the module "file"
  * file#(anonymous) - A function with no name.

`);
  }
}

/** @noRailsEquivalent PERMANENT */
export class FlatPrinter extends AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  override print(
    output: Output = STDOUT as Output,
    { sortMethod = "selfTime", ...options }: PrintOptions = {},
  ): unknown {
    return super.print(output, { sortMethod, ...options });
  }

  /** @noRailsEquivalent PERMANENT */
  override printColumnHeaders(): void {
    this.output!.write(
      " %self      total      self      wait     child     calls  name                           location\n",
    );
  }

  /** @noRailsEquivalent PERMANENT */
  override printMethods(thread: Thread): void {
    const totalTime = thread.totalTime;
    const methods = sortBy(thread.methods, (method) => method[this.sortMethod!]).reverse();

    methods.forEach((method) => {
      const percent = (method[this.filterBy] / totalTime) * 100;
      if (percent < this.minPercent) return;
      if (percent > this.maxPercent) return;

      this.output!.write(
        format(
          "%6.2f  %9.3f %9.3f %9.3f %9.3f %8d  %s%-30s %s\n",
          (method.selfTime / totalTime) * 100,
          method.totalTime,
          method.selfTime,
          method.waitTime,
          method.childrenTime,
          method.called,
          method.isRecursive() ? "*" : " ",
          method.fullName(),
          this.methodLocation(method),
        ),
      );
    });
  }
}

/** @noRailsEquivalent PERMANENT */
export class GraphPrinter extends AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  static readonly PERCENTAGE_WIDTH = 8;
  /** @noRailsEquivalent PERMANENT */
  static readonly TIME_WIDTH = 11;
  /** @noRailsEquivalent PERMANENT */
  static readonly CALL_WIDTH = 17;

  /** @noRailsEquivalent PERMANENT */
  override print(
    output: Output = STDOUT as Output,
    { sortMethod = "totalTime", ...options }: PrintOptions = {},
  ): unknown {
    return super.print(output, { sortMethod, ...options });
  }

  /** @noRailsEquivalent PERMANENT */
  override printHeader(thread: Thread): void {
    const { PERCENTAGE_WIDTH, TIME_WIDTH, CALL_WIDTH } = GraphPrinter;
    this.output!.write(format("Measure Mode: %s\n", this.result.measureModeString()));
    this.output!.write(`Thread ID: ${thread.id}\n`);
    this.output!.write(`Fiber ID: ${thread.fiberId}\n`);
    this.output!.write(`Total Time: ${thread.totalTime}\n`);
    this.output!.write(`Sort by: ${this.sortMethod}\n`);
    this.output!.write("\n");

    this.output!.write(format(`%${PERCENTAGE_WIDTH}s`, "%total"));
    this.output!.write(format(`%${PERCENTAGE_WIDTH}s`, "%self"));
    this.output!.write(format(`%${TIME_WIDTH}s`, "total"));
    this.output!.write(format(`%${TIME_WIDTH}s`, "self"));
    this.output!.write(format(`%${TIME_WIDTH}s`, "wait"));
    this.output!.write(format(`%${TIME_WIDTH}s`, "child"));
    this.output!.write(format(`%${CALL_WIDTH}s`, "calls"));
    this.output!.write("     name");
    this.output!.write("                          location");
    this.output!.write("\n");
  }

  /** @noRailsEquivalent PERMANENT */
  override printMethods(thread: Thread): void {
    const { PERCENTAGE_WIDTH, TIME_WIDTH, CALL_WIDTH } = GraphPrinter;
    const totalTime = thread.totalTime;
    const methods = sortBy(thread.methods, (method) => method[this.sortMethod!]);

    [...methods].reverse().forEach((method) => {
      const totalPercentage = (method.totalTime / totalTime) * 100;
      if (totalPercentage < this.minPercent) return;

      const selfPercentage = (method.selfTime / totalTime) * 100;

      this.output!.write(`${"-".repeat(150)}\n`);
      this.printParents(thread, method);

      this.output!.write(format(`%${PERCENTAGE_WIDTH - 1}.2f%%`, totalPercentage));
      this.output!.write(format(`%${PERCENTAGE_WIDTH - 1}.2f%%`, selfPercentage));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, method.totalTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, method.selfTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, method.waitTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, method.childrenTime));
      this.output!.write(format(`%${CALL_WIDTH}i`, method.called));
      this.output!.write(format("    %s", method.isRecursive() ? "*" : " "));
      this.output!.write(format("%-30s", method.fullName()));
      this.output!.write(format(" %s", this.methodLocation(method)));
      this.output!.write("\n");

      this.printChildren(method);
    });
  }

  /** @noRailsEquivalent PERMANENT */
  printParents(_thread: Thread, method: MethodInfo): void {
    const { PERCENTAGE_WIDTH, TIME_WIDTH, CALL_WIDTH } = GraphPrinter;
    sortBy(method.callTrees.callers(), (caller) => caller.totalTime).forEach((caller) => {
      this.output!.write(" ".repeat(2).repeat(PERCENTAGE_WIDTH));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, caller.totalTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, caller.selfTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, caller.waitTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, caller.childrenTime));

      const callCalled = `${caller.called}/${method.called}`;
      this.output!.write(format(`%${CALL_WIDTH}s`, callCalled));
      this.output!.write(format("     %s", caller.parent!.target.fullName()));
      this.output!.write("\n");
    });
  }

  /** @noRailsEquivalent PERMANENT */
  printChildren(method: MethodInfo): void {
    const { PERCENTAGE_WIDTH, TIME_WIDTH, CALL_WIDTH } = GraphPrinter;
    const callees = sortBy(method.callTrees.callees(), (callee) => callee.totalTime);
    callees.reverse().forEach((child) => {
      this.output!.write(" ".repeat(2).repeat(PERCENTAGE_WIDTH));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, child.totalTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, child.selfTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, child.waitTime));
      this.output!.write(format(`%${TIME_WIDTH}.3f`, child.childrenTime));

      const callCalled = `${child.called}/${child.target.called}`;
      this.output!.write(format(`%${CALL_WIDTH}s`, callCalled));
      this.output!.write(format("     %s", child.target.fullName()));
      this.output!.write("\n");
    });
  }
}

/** @noRailsEquivalent PERMANENT */
export class GraphHtmlPrinter extends AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  minTime: number | null = null;
  /** @noRailsEquivalent PERMANENT */
  nonzero = false;

  /** @noRailsEquivalent PERMANENT */
  override print(
    output: Output = STDOUT as Output,
    {
      minTime = null,
      nonzero = false,
      minPercent = 0,
      maxPercent = 100,
      filterBy = "selfTime",
      sortMethod = null,
    }: PrintOptions & { minTime?: number | null; nonzero?: boolean } = {},
  ): unknown {
    this.minPercent = minPercent;
    this.maxPercent = maxPercent;
    this.filterBy = filterBy;
    this.sortMethod = sortMethod;
    this.minTime = minTime;
    this.nonzero = nonzero;
    return output.write(this.template()(this));
  }

  /** @noRailsEquivalent PERMANENT */
  createLink(thread: Thread, overallTime: number, method: MethodInfo): string {
    const totalPercent = (method.totalTime / overallTime) * 100;
    if (totalPercent < this.minPercent) {
      return h(method.fullName());
    } else {
      const href = `#${this.methodHref(thread, method)}`;
      return `<a href="${href}">${h(method.fullName())}</a>`;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  fileLink(path: string | null, linenum: number): string {
    if (path == null) {
      return "";
    } else {
      const srcfile = File.expandPath(path);
      return `<a href="file://${h(srcfile)}#${linenum}" title="${h(srcfile)}:${linenum}">${linenum}</a>`;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  template(): typeof graphPrinterTemplate {
    return graphPrinterTemplate;
  }
}

/** @noRailsEquivalent PERMANENT */
export class CallStackPrinter extends AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  application = "";
  /** @noRailsEquivalent PERMANENT */
  title = "";
  /** @noRailsEquivalent PERMANENT */
  threshold = 0;
  /** @noRailsEquivalent PERMANENT */
  expansion = 0;
  /** @noRailsEquivalent PERMANENT */
  overallTime = 0;

  /** @noRailsEquivalent PERMANENT */
  override print(
    output: Output = STDOUT as Output,
    {
      title = "ruby-prof call stack",
      threshold = 1.0,
      expansion = 10.0,
      application = rbProgname(),
      minPercent = 0,
      maxPercent = 100,
      filterBy = "selfTime",
      sortMethod = null,
      maxDepth = null,
    }: PrintOptions & {
      title?: string;
      threshold?: number;
      expansion?: number;
      application?: string;
    } = {},
  ): unknown {
    this.minPercent = minPercent;
    this.maxPercent = maxPercent;
    this.filterBy = filterBy;
    this.sortMethod = sortMethod;
    this.maxDepth = maxDepth;
    this.title = title;
    this.threshold = threshold;
    this.expansion = expansion;
    this.application = application;
    return output.write(this.template()(this));
  }

  /** @noRailsEquivalent PERMANENT */
  printStack(
    output: Output,
    visited: Set<CallTree>,
    callTree: CallTree,
    parentTime: number,
    depth = 0,
  ): void {
    const totalTime = callTree.totalTime;
    const percentParent = (totalTime / parentTime) * 100;
    const percentTotal = (totalTime / this.overallTime) * 100;
    if (!(percentTotal > this.minPercent)) return;
    const color = this.color(percentTotal);
    const visible = percentTotal >= this.threshold;
    const expanded = percentTotal >= this.expansion;
    const display = visible ? "block" : "none";

    output.write(`<li class="color${color}" style="display:${display}">\n`);

    if (visited.has(callTree)) {
      output.write('<a href="#" class="toggle empty" ></a>\n');
      output.write(
        format("<span>%s %s</span>\n", this.link(callTree.target, true), this.graphLink(callTree)),
      );
    } else {
      visited.add(callTree);

      if (callTree.children.length === 0 || (this.maxDepth != null && depth >= this.maxDepth)) {
        output.write('<a href="#" class="toggle empty" ></a>\n');
      } else {
        const visibleChildren = callTree.children.some(
          (ci) => (ci.totalTime / this.overallTime) * 100 >= this.threshold,
        );
        const image = visibleChildren ? (expanded ? "minus" : "plus") : "empty";
        output.write(`<a href="#" class="toggle ${image}" ></a>\n`);
      }
      output.write(
        format(
          "<span>%4.2f%% (%4.2f%%) %s %s</span>\n",
          percentTotal,
          percentParent,
          this.link(callTree.target, false),
          this.graphLink(callTree),
        ),
      );

      if (!(callTree.children.length === 0 || (this.maxDepth != null && depth >= this.maxDepth))) {
        output.write(`${expanded ? "<ul>" : '<ul style="display:none">'}\n`);
        sortBy(callTree.children, (c) => -c.totalTime).forEach((childCallTree) => {
          this.printStack(output, visited, childCallTree, totalTime, depth + 1);
        });
        output.write("</ul>\n");
      }

      visited.delete(callTree);
    }
    output.write("</li>\n");
  }

  /** @noRailsEquivalent PERMANENT */
  link(method: MethodInfo, recursive: boolean): string {
    const methodName = `${recursive ? "*" : ""}${method.fullName()}`;
    if (method.sourceFile == null) {
      return h(methodName);
    } else {
      const file = h(File.expandPath(method.sourceFile));
      return `<a href="file://${file}#${method.line}">${h(methodName)}</a>`;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  graphLink(callTree: CallTree): string {
    const totalCalls = callTree.target.called;
    const totals = String(totalCalls);
    return `[${callTree.called} calls, ${totals} total]`;
  }

  /** @noRailsEquivalent PERMANENT */
  color(p: number): string {
    const i = Math.trunc(p);
    if (i >= 0 && i <= 5) return "01";
    if (i >= 5 && i <= 10) return "05";
    if (i === 100) return "9";
    return String(Math.floor(i / 10));
  }

  /** @noRailsEquivalent PERMANENT */
  template(): typeof callStackPrinterTemplate {
    return callStackPrinterTemplate;
  }
}

/** @noRailsEquivalent PERMANENT */
export class CallTreePrinter extends AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  static override isNeedsDir(): boolean {
    return true;
  }

  /** @noRailsEquivalent PERMANENT */
  path = ".";
  /** @noRailsEquivalent PERMANENT */
  eventSpecification = "";
  /** @noRailsEquivalent PERMANENT */
  valueScale = 1;

  /** @noRailsEquivalent PERMANENT */
  calltreeName(methodInfo: MethodInfo): string {
    const klassPath = methodInfo.klassName.replaceAll("::", "/");
    return `${klassPath}::${methodInfo.methodName}`;
  }

  /** @noRailsEquivalent PERMANENT */
  determineEventSpecificationAndValueScale(): void {
    this.eventSpecification = "events: ";
    switch (this.result.measureMode) {
      case PROCESS_TIME:
        this.valueScale = 1_000_000;
        this.eventSpecification += "process_time";
        break;
      case WALL_TIME:
        this.valueScale = 1_000_000;
        this.eventSpecification += "wall_time";
        break;
      case ALLOCATIONS:
        this.valueScale = 1;
        this.eventSpecification += "allocations";
        break;
      default:
        throw new RuntimeError(`Unknown measure mode: ${this.result.measureMode}`);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  override print(...args: unknown[]): unknown {
    const options = (isPlainHash(args.at(-1)) ? args.pop() : {}) as { path?: string };
    if (args.length > 0) {
      throw new ArgumentError(`wrong number of arguments (given ${args.length}, expected 0)`);
    }
    const { path = "." } = options;
    this.path = path;
    this.determineEventSpecificationAndValueScale();
    return this.printThreads();
  }

  /** @noRailsEquivalent PERMANENT */
  override printThreads(): unknown {
    this.removeSubsidiaryFilesFromPreviousProfileRuns();
    this.result.threads.forEach((thread) => {
      this.printThread(thread);
    });
    return this.result.threads;
  }

  /** @noRailsEquivalent PERMANENT */
  convert(value: number): number {
    return Math.round(value * this.valueScale);
  }

  /** @noRailsEquivalent PERMANENT */
  file(method: MethodInfo): string {
    return method.sourceFile != null ? File.expandPath(method.sourceFile) : "";
  }

  /** @noRailsEquivalent PERMANENT */
  override printThread(thread: Thread): void {
    File.open(this.filePathForThread(thread), "w", (f: File) => {
      this.printHeaders(f, thread);
      [...thread.methods].reverse().forEach((method) => {
        this.printMethod(f, method);
      });
    });
  }

  /** @noRailsEquivalent PERMANENT */
  removeSubsidiaryFilesFromPreviousProfileRuns(): void {
    const pattern = ["callgrind.out", getProcessAdapter().pid(), "*"].join(".");
    const files = Dir.glob(File.join(this.path, pattern));
    FileUtils.rmF(files);
  }

  /** @noRailsEquivalent PERMANENT */
  fileNameForThread(thread: Thread): string {
    if (thread.fiberId === Number(rbObjId(Fiber.current()))) {
      return ["callgrind.out", getProcessAdapter().pid()].join(".");
    } else {
      return ["callgrind.out", getProcessAdapter().pid(), thread.fiberId].join(".");
    }
  }

  /** @noRailsEquivalent PERMANENT */
  filePathForThread(thread: Thread): string {
    return File.join(this.path, this.fileNameForThread(thread));
  }

  /** @noRailsEquivalent PERMANENT */
  printHeaders(output: Output, _thread: Thread): void {
    output.write(`${this.eventSpecification}\n\n`);
  }

  /** @noRailsEquivalent PERMANENT */
  printMethod(output: Output, method: MethodInfo): void {
    output.write(`fl=${this.file(method)}\n`);
    output.write(`fn=${this.calltreeName(method)}\n`);

    output.write(`${method.line} ${this.convert(method.selfTime)}\n`);

    method.callTrees.callees().forEach((callee) => {
      output.write(`cfl=${this.file(callee.target)}\n`);
      output.write(`cfn=${this.calltreeName(callee.target)}\n`);
      output.write(`calls=${callee.called} ${callee.line}\n`);

      output.write(`${callee.line} ${this.convert(callee.totalTime)}\n`);
    });
    output.write("\n");
  }
}
