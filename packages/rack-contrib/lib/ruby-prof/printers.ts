import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbObjId } from "@blazetrails/ruby-compat/object";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { callStackPrinterTemplate } from "./assets/call-stack-printer.html.js";
import { graphPrinterTemplate } from "./assets/graph-printer.html.js";
import {
  ALLOCATIONS,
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
  output: Output = STDOUT;

  /** @noRailsEquivalent PERMANENT */
  readonly result: Profile;

  /** @noRailsEquivalent PERMANENT */
  constructor(result: Profile) {
    this.result = result;
  }

  /** @noRailsEquivalent PERMANENT */
  timeFormat(): string {
    return "%A, %B %-d at %l:%M:%S %p (%Z)";
  }

  /** @noRailsEquivalent PERMANENT */
  print(output: Output = STDOUT as Output, options: PrintOptions = {}): unknown {
    this.setup(output, { ...options, sortMethod: options.sortMethod ?? "totalTime" });
    return this.printThreads();
  }

  /** @noRailsEquivalent PERMANENT */
  setup(output: Output, options: PrintOptions): void {
    this.output = output;
    this.minPercent = options.minPercent ?? 0;
    this.maxPercent = options.maxPercent ?? 100;
    this.filterBy = options.filterBy ?? "selfTime";
    this.sortMethod = options.sortMethod ?? null;
    this.maxDepth = options.maxDepth ?? null;
  }

  /** @noRailsEquivalent PERMANENT */
  methodLocation(method: MethodInfo): string {
    return method.sourceFile ? `${method.sourceFile}:${method.line}` : "";
  }

  /** @noRailsEquivalent PERMANENT */
  methodHref(thread: Thread, method: MethodInfo): string {
    return h(`${method.fullName().replace(/[><#.?=:]/g, "_")}_${thread.fiberId}`);
  }

  /** @noRailsEquivalent PERMANENT */
  printThreads(): void {
    for (const thread of this.result.threads) this.printThread(thread);
  }

  /** @noRailsEquivalent PERMANENT */
  printThread(thread: Thread): void {
    this.printHeader(thread);
    this.printMethods(thread);
    this.printFooter();
  }

  /** @noRailsEquivalent PERMANENT */
  printHeader(thread: Thread): void {
    this.output.write(`Measure Mode: ${this.result.measureModeString()}\n`);
    this.output.write(`Thread ID: ${thread.id}\n`);
    if (thread.id !== thread.fiberId) this.output.write(`Fiber ID: ${thread.fiberId}\n`);
    this.output.write(format("Total: %0.6f\n", thread.totalTime));
    this.output.write(`Sort by: ${this.sortMethod}\n`);
    this.output.write("\n");
    this.printColumnHeaders();
  }

  /** @noRailsEquivalent PERMANENT */
  printColumnHeaders(): void {}

  /** @noRailsEquivalent PERMANENT */
  printMethods(_thread: Thread): void {}

  /** @noRailsEquivalent PERMANENT */
  printFooter(): void {
    const { label, prefix, suffix } =
      this.result.measureMode === ALLOCATIONS
        ? { label: "allocations", prefix: "number of ", suffix: "made" }
        : { label: "time", prefix: "", suffix: "spent" };
    const metric1 = `${label} ${suffix}`;
    const metric2 = `${prefix}${metric1}`;

    this.output.write(`
* recursively called methods

Columns are:

  %self     - The percentage of ${metric1} by this method relative to the total ${label} in the entire program.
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
  override print(output?: Output, options: PrintOptions = {}): unknown {
    return super.print(output, { ...options, sortMethod: options.sortMethod ?? "selfTime" });
  }

  /** @noRailsEquivalent PERMANENT */
  override printColumnHeaders(): void {
    this.output.write(
      " %self      total      self      wait     child     calls  name                           location\n",
    );
  }

  /** @noRailsEquivalent PERMANENT */
  override printMethods(thread: Thread): void {
    const { totalTime } = thread;
    const sortMethod = this.sortMethod!;
    for (const method of [...thread.methods].sort((a, b) => b[sortMethod] - a[sortMethod])) {
      const percent = (method[this.filterBy] / totalTime) * 100;
      if (percent < this.minPercent) continue;
      if (percent > this.maxPercent) continue;

      this.output.write(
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
    }
  }
}

/** @noRailsEquivalent PERMANENT */
export class GraphPrinter extends AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  override printHeader(thread: Thread): void {
    this.output.write(`Measure Mode: ${this.result.measureModeString()}\n`);
    this.output.write(`Thread ID: ${thread.id}\n`);
    this.output.write(`Fiber ID: ${thread.fiberId}\n`);
    this.output.write(`Total Time: ${thread.totalTime}\n`);
    this.output.write(`Sort by: ${this.sortMethod}\n`);
    this.output.write("\n");
    this.output.write(
      format(
        "%8s%8s%11s%11s%11s%11s%17s     name                          location\n",
        "%total",
        "%self",
        "total",
        "self",
        "wait",
        "child",
        "calls",
      ),
    );
  }

  /** @noRailsEquivalent PERMANENT */
  override printMethods(thread: Thread): void {
    const { totalTime } = thread;
    const sortMethod = this.sortMethod!;
    for (const method of [...thread.methods].sort((a, b) => b[sortMethod] - a[sortMethod])) {
      const totalPercentage = (method.totalTime / totalTime) * 100;
      if (totalPercentage < this.minPercent) continue;
      const selfPercentage = (method.selfTime / totalTime) * 100;

      this.output.write(`${"-".repeat(150)}\n`);
      for (const caller of method.callTrees.callers().sort((a, b) => a.totalTime - b.totalTime)) {
        this.printRelative(caller, caller.parent!.target, `${caller.called}/${method.called}`);
      }
      this.output.write(
        format(
          "%7.2f%%%7.2f%%%11.3f%11.3f%11.3f%11.3f%17i    %s%-30s %s\n",
          totalPercentage,
          selfPercentage,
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
      for (const child of method.callTrees.callees().sort((a, b) => b.totalTime - a.totalTime)) {
        this.printRelative(child, child.target, `${child.called}/${child.target.called}`);
      }
    }
  }

  /** @noRailsEquivalent PERMANENT */
  printRelative(callTree: CallTree, method: MethodInfo, callCalled: string): void {
    this.output.write(
      format(
        "%16s%11.3f%11.3f%11.3f%11.3f%17s     %s\n",
        "",
        callTree.totalTime,
        callTree.selfTime,
        callTree.waitTime,
        callTree.childrenTime,
        callCalled,
        method.fullName(),
      ),
    );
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
    options: PrintOptions & { minTime?: number | null; nonzero?: boolean } = {},
  ): unknown {
    this.setup(output, options);
    this.minTime = options.minTime ?? null;
    this.nonzero = options.nonzero ?? false;
    return output.write(graphPrinterTemplate(this, this.result));
  }

  /** @noRailsEquivalent PERMANENT */
  createLink(thread: Thread, overallTime: number, method: MethodInfo): string {
    const totalPercent = (method.totalTime / overallTime) * 100;
    if (totalPercent < this.minPercent) {
      return h(method.fullName());
    } else {
      return `<a href="#${this.methodHref(thread, method)}">${h(method.fullName())}</a>`;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  fileLink(path: string | null, linenum: number): string {
    if (path == null) return "";
    const srcfile = h(File.expandPath(path));
    return `<a href="file://${srcfile}#${linenum}" title="${srcfile}:${linenum}">${linenum}</a>`;
  }
}

/** @noRailsEquivalent PERMANENT */
export class CallStackPrinter extends AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  title = "ruby-prof call stack";
  /** @noRailsEquivalent PERMANENT */
  threshold = 1.0;
  /** @noRailsEquivalent PERMANENT */
  expansion = 10.0;
  /** @noRailsEquivalent PERMANENT */
  overallTime = 0;

  /** @noRailsEquivalent PERMANENT */
  override print(
    output: Output = STDOUT as Output,
    options: PrintOptions & { title?: string; threshold?: number; expansion?: number } = {},
  ): unknown {
    this.setup(output, options);
    this.title = options.title ?? "ruby-prof call stack";
    this.threshold = options.threshold ?? 1.0;
    this.expansion = options.expansion ?? 10.0;
    this.overallTime = this.result.threads.reduce((val, thread) => val + thread.totalTime, 0);
    return output.write(callStackPrinterTemplate(this, this.result));
  }

  /** @noRailsEquivalent PERMANENT */
  printStack(
    output: Output,
    visited: Set<CallTree>,
    callTree: CallTree,
    parentTime: number,
    depth = 0,
  ): void {
    const { totalTime } = callTree;
    const percentParent = parentTime === 0 ? 0 : (totalTime / parentTime) * 100;
    const percentTotal = this.overallTime === 0 ? 0 : (totalTime / this.overallTime) * 100;
    if (!(percentTotal > this.minPercent || totalTime === 0)) return;
    const color = this.color(percentTotal);
    const visible = percentTotal >= this.threshold;
    const expanded = percentTotal >= this.expansion;
    const display = visible ? "block" : "none";

    output.write(`<li class="color${color}" style="display:${display}">\n`);

    if (visited.has(callTree)) {
      output.write('<a href="#" class="toggle empty" ></a>\n');
      output.write(
        `<span>${this.link(callTree.target, true)} ${this.graphLink(callTree)}</span>\n`,
      );
    } else {
      visited.add(callTree);
      const leaf =
        callTree.children.length === 0 || (this.maxDepth != null && depth >= this.maxDepth);

      if (leaf) {
        output.write('<a href="#" class="toggle empty" ></a>\n');
      } else {
        const visibleChildren = callTree.children.some(
          (ci) => (ci.totalTime / this.overallTime) * 100 >= this.threshold,
        );
        const image = visibleChildren ? (expanded ? "minus" : "plus") : "empty";
        output.write(`<a href="#" class="toggle ${image}" ></a>\n`);
      }
      output.write(
        `<span>${format("%4.2f%% (%4.2f%%)", percentTotal, percentParent)} ` +
          `${this.link(callTree.target, false)} ${this.graphLink(callTree)}</span>\n`,
      );

      if (!leaf) {
        output.write(expanded ? "<ul>\n" : '<ul style="display:none">\n');
        for (const child of [...callTree.children].sort((a, b) => b.totalTime - a.totalTime)) {
          this.printStack(output, visited, child, totalTime, depth + 1);
        }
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
    return `[${callTree.called} calls, ${callTree.target.called} total]`;
  }

  /** @noRailsEquivalent PERMANENT */
  color(p: number): string {
    const i = Math.trunc(p);
    if (i <= 5) return "01";
    if (i <= 10) return "05";
    if (i === 100) return "9";
    return String(Math.trunc(i / 10));
  }
}

/** @noRailsEquivalent PERMANENT */
export class CallTreePrinter extends AbstractPrinter {
  /** @noRailsEquivalent PERMANENT */
  path = ".";

  /** @noRailsEquivalent PERMANENT */
  override print(...args: unknown[]): unknown {
    const options = args.at(-1) as { path?: string } | undefined;
    if (args.length > 1) {
      throw new ArgumentError(`wrong number of arguments (given ${args.length - 1}, expected 0)`);
    }
    this.path = options?.path ?? ".";
    FileUtils.rmF(Dir.glob(File.join(this.path, `callgrind.out.${getProcessAdapter().pid()}.*`)));
    return this.printThreads();
  }

  /** @noRailsEquivalent PERMANENT */
  override printThread(thread: Thread): void {
    File.open(File.join(this.path, this.fileNameForThread(thread)), "w", (f: File) => {
      f.write(`events: ${this.result.measureModeString()}\n\n`);
      for (const method of [...thread.methods].reverse()) this.printMethod(f, method);
    });
  }

  /** @noRailsEquivalent PERMANENT */
  convert(value: number): number {
    return Math.round(value * (this.result.measureMode === ALLOCATIONS ? 1 : 1_000_000));
  }

  /** @noRailsEquivalent PERMANENT */
  file(method: MethodInfo): string {
    return method.sourceFile ? File.expandPath(method.sourceFile) : "";
  }

  /** @noRailsEquivalent PERMANENT */
  calltreeName(method: MethodInfo): string {
    return `${method.klassName.replaceAll("::", "/")}::${method.methodName}`;
  }

  /** @noRailsEquivalent PERMANENT */
  fileNameForThread(thread: Thread): string {
    const name = `callgrind.out.${getProcessAdapter().pid()}`;
    return thread.fiberId === Number(rbObjId(Fiber.current())) ? name : `${name}.${thread.fiberId}`;
  }

  /** @noRailsEquivalent PERMANENT */
  printMethod(output: Output, method: MethodInfo): void {
    output.write(`fl=${this.file(method)}\n`);
    output.write(`fn=${this.calltreeName(method)}\n`);
    output.write(`${method.line} ${this.convert(method.selfTime)}\n`);
    for (const callee of method.callTrees.callees()) {
      output.write(`cfl=${this.file(callee.target)}\n`);
      output.write(`cfn=${this.calltreeName(callee.target)}\n`);
      output.write(`calls=${callee.called} ${callee.line}\n`);
      output.write(`${callee.line} ${this.convert(callee.totalTime)}\n`);
    }
    output.write("\n");
  }
}
