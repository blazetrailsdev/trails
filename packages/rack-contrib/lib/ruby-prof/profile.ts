import type { Session } from "node:inspector/promises";
import { File } from "@blazetrails/ruby-compat/file";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { rbObjId } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbStrCmp } from "@blazetrails/ruby-compat/string/support";
import { Thread as RbThread } from "@blazetrails/ruby-compat/thread";

/** @noRailsEquivalent PERMANENT */
export const WALL_TIME = 0;
/** @noRailsEquivalent PERMANENT */
export const PROCESS_TIME = 1;
/** @noRailsEquivalent PERMANENT */
export const ALLOCATIONS = 2;

const SAMPLING_INTERVAL = 100;

interface CallFrame {
  functionName: string;
  scriptId: string;
  lineNumber: number;
  columnNumber: number;
}

interface AllocationNode {
  id: number;
  callFrame: CallFrame;
  children: AllocationNode[];
}

interface Frame {
  callFrame: CallFrame;
  self: number;
  children: Frame[];
}

interface Script {
  lineStarts: number[];
  functions: { name: string; start: number; end: number; method: MethodInfo }[];
}

class Measured {
  /** @noRailsEquivalent PERMANENT */
  called = 0;
  /** @noRailsEquivalent PERMANENT */
  totalTime = 0;
  /** @noRailsEquivalent PERMANENT */
  selfTime = 0;
  /** @noRailsEquivalent PERMANENT */
  waitTime = 0;

  /** @noRailsEquivalent PERMANENT */
  get childrenTime(): number {
    return this.totalTime - this.selfTime - this.waitTime;
  }
}

/** @noRailsEquivalent PERMANENT */
export class MethodInfo extends Measured {
  /** @noRailsEquivalent PERMANENT */
  readonly callTrees = new CallTrees();

  /** @noRailsEquivalent PERMANENT */
  readonly klassName: string;
  /** @noRailsEquivalent PERMANENT */
  readonly methodName: string;
  /** @noRailsEquivalent PERMANENT */
  readonly sourceFile: string | null;
  /** @noRailsEquivalent PERMANENT */
  readonly line: number;

  /** @noRailsEquivalent PERMANENT */
  constructor(klassName: string, methodName: string, sourceFile: string | null, line: number) {
    super();
    this.klassName = klassName;
    this.methodName = methodName;
    this.sourceFile = sourceFile;
    this.line = line;
  }

  /** @noRailsEquivalent PERMANENT */
  fullName(): string {
    return `${this.klassName}#${this.methodName}`;
  }

  /** @noRailsEquivalent PERMANENT */
  isRecursive(): boolean {
    return this.callTrees.trees.some((callTree) => callTree.isNested());
  }

  /** @noRailsEquivalent PERMANENT */
  compareTo(other: MethodInfo): number {
    const sortDelta = 0.0001;
    const delta = this.totalTime - other.totalTime;

    if (this.fullName() === other.fullName()) return 0;
    if (Math.abs(delta) > sortDelta) return delta < 0 ? -1 : 1;
    const depth = other.callTrees.minDepth() - this.callTrees.minDepth();
    return depth !== 0 ? Math.sign(depth) : rbStrCmp(this.fullName(), other.fullName());
  }
}

/** @noRailsEquivalent PERMANENT */
export class CallTree extends Measured {
  /** @noRailsEquivalent PERMANENT */
  readonly children: CallTree[] = [];

  /** @noRailsEquivalent PERMANENT */
  readonly parent: CallTree | null;
  /** @noRailsEquivalent PERMANENT */
  readonly target: MethodInfo;

  /** @noRailsEquivalent PERMANENT */
  constructor(parent: CallTree | null, target: MethodInfo) {
    super();
    this.parent = parent;
    this.target = target;
  }

  /** @noRailsEquivalent PERMANENT */
  get sourceFile(): string | null {
    return this.target.sourceFile;
  }

  /** @noRailsEquivalent PERMANENT */
  get line(): number {
    return this.target.line;
  }

  /** @noRailsEquivalent PERMANENT */
  get depth(): number {
    return this.parent === null ? 0 : this.parent.depth + 1;
  }

  /** @noRailsEquivalent PERMANENT */
  isNested(): boolean {
    for (let up = this.parent; up !== null; up = up.parent) {
      if (up.target === this.target) return true;
    }
    return false;
  }

  /** @noRailsEquivalent PERMANENT */
  child(target: MethodInfo): CallTree {
    let child = this.children.find((callTree) => callTree.target === target);
    if (child === undefined) {
      child = new CallTree(this, target);
      this.children.push(child);
      target.callTrees.trees.push(child);
    }
    return child;
  }

  /** @noRailsEquivalent PERMANENT */
  add(other: Measured): void {
    this.called += other.called;
    this.totalTime += other.totalTime;
    this.selfTime += other.selfTime;
    this.waitTime += other.waitTime;
  }

  /** @noRailsEquivalent PERMANENT */
  compareTo(other: CallTree): number {
    if (this.target === other.target && this.parent?.target === other.parent?.target) return 0;
    if (this.totalTime !== other.totalTime) return this.totalTime < other.totalTime ? -1 : 1;
    return rbStrCmp(this.target.fullName(), other.target.fullName());
  }
}

class CallTrees {
  /** @noRailsEquivalent PERMANENT */
  readonly trees: CallTree[] = [];

  /** @noRailsEquivalent PERMANENT */
  minDepth(): number {
    return Math.min(...this.trees.map((callTree) => callTree.depth));
  }

  /** @noRailsEquivalent PERMANENT */
  callers(): CallTree[] {
    return _aggregate(
      this.trees.filter((callTree) => callTree.parent !== null),
      (callTree) => callTree.parent!.target,
    );
  }

  /** @noRailsEquivalent PERMANENT */
  callees(): CallTree[] {
    return _aggregate(
      this.trees.flatMap((callTree) => callTree.children),
      (callTree) => callTree.target,
    );
  }
}

function _aggregate(trees: CallTree[], by: (callTree: CallTree) => MethodInfo): CallTree[] {
  const grouped = new Map<MethodInfo, CallTree>();
  for (const callTree of trees) {
    const key = by(callTree);
    let sum = grouped.get(key);
    if (sum === undefined) {
      grouped.set(key, (sum = new CallTree(callTree.parent, callTree.target)));
    }
    sum.add(callTree);
  }
  return [...grouped.values()];
}

/** @noRailsEquivalent PERMANENT */
export class Thread {
  /** @noRailsEquivalent PERMANENT */
  readonly id = RbThread.current().id;
  /** @noRailsEquivalent PERMANENT */
  readonly fiberId = Number(rbObjId(Fiber.current()));

  /** @noRailsEquivalent PERMANENT */
  readonly callTree: CallTree;
  /** @noRailsEquivalent PERMANENT */
  readonly methods: MethodInfo[];

  /** @noRailsEquivalent PERMANENT */
  constructor(callTree: CallTree, methods: MethodInfo[]) {
    this.callTree = callTree;
    this.methods = methods;
  }

  /** @noRailsEquivalent PERMANENT */
  get totalTime(): number {
    return this.callTree.totalTime;
  }
}

/** @noRailsEquivalent PERMANENT */
export class Profile {
  /** @noRailsEquivalent PERMANENT */
  readonly measureMode: number;
  /** @noRailsEquivalent PERMANENT */
  threads: Thread[] = [];
  #running = false;

  /** @noRailsEquivalent PERMANENT */
  constructor({ measureMode = WALL_TIME }: { measureMode?: number } = {}) {
    this.measureMode = measureMode;
  }

  /** @noRailsEquivalent PERMANENT */
  isRunning(): boolean {
    return this.#running;
  }

  /** @noRailsEquivalent PERMANENT */
  isTrackAllocations(): boolean {
    return this.measureMode === ALLOCATIONS;
  }

  /** @noRailsEquivalent PERMANENT */
  measureModeString(): string {
    return ["wall_time", "process_time", "allocations"][this.measureMode];
  }

  /** @noRailsEquivalent PERMANENT */
  measureModeName(): string {
    return ["Wall Time", "Process Time", "Allocations"][this.measureMode];
  }

  /** @noRailsEquivalent PERMANENT */
  async profile(block: () => unknown): Promise<this> {
    if (this.#running) throw new RuntimeError("RubyProf.start was already called");
    this.#running = true;
    try {
      const { Session } = await import("node:inspector/promises");
      const session = new Session();
      session.connect();
      try {
        await session.post("Profiler.enable");
        await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
        await session.post("Profiler.takePreciseCoverage");
        const stop = await (this.isTrackAllocations() ? _startAllocations : _startTime)(session);
        await block();
        const frames = await stop();
        const scripts = await _calledFunctions(session);
        this.threads = [_buildThread(frames, scripts, this.measureMode)];
      } finally {
        session.disconnect();
      }
    } finally {
      this.#running = false;
    }
    return this;
  }
}

async function _startTime(session: Session): Promise<() => Promise<Frame>> {
  await session.post("Profiler.setSamplingInterval", { interval: SAMPLING_INTERVAL });
  await session.post("Profiler.start");
  return async () => {
    const { profile } = await session.post("Profiler.stop");
    const { nodes, samples = [], timeDeltas = [], startTime, endTime } = profile;
    const frames = new Map(
      nodes.map(({ id, callFrame }): [number, Frame] => [id, { callFrame, self: 0, children: [] }]),
    );
    for (const { id, children = [] } of nodes) {
      frames.get(id)!.children = children.map((child) => frames.get(child)!);
    }
    let at = startTime;
    samples.forEach((sample, i) => {
      at += timeDeltas[i];
      const next = timeDeltas[i + 1] ?? Math.max(endTime - at, 0);
      frames.get(sample)!.self += next / 1e6;
    });
    return frames.get(nodes[0].id)!;
  };
}

async function _startAllocations(session: Session): Promise<() => Promise<Frame>> {
  await session.post("HeapProfiler.enable");
  await session.post("HeapProfiler.startSampling", {
    samplingInterval: 1,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  return async () => {
    const { profile } = (await session.post("HeapProfiler.stopSampling")) as unknown as {
      profile: { head: AllocationNode; samples: { nodeId: number }[] };
    };
    const counts = new Map<number, number>();
    for (const { nodeId } of profile.samples) counts.set(nodeId, (counts.get(nodeId) ?? 0) + 1);
    const frame = ({ id, callFrame, children }: AllocationNode): Frame => ({
      callFrame,
      self: counts.get(id) ?? 0,
      children: children.map(frame),
    });
    return frame(profile.head);
  };
}

async function _calledFunctions(session: Session): Promise<Map<string, Script>> {
  const { result } = await session.post("Profiler.takePreciseCoverage");
  await session.post("Debugger.enable");
  const scripts = new Map<string, Script>();
  for (const { scriptId, url, functions } of result) {
    if (url === "" || url.startsWith("node:") || url === import.meta.url) continue;
    const called = functions.filter(
      ({ functionName, ranges: [{ count, startOffset }] }) =>
        count > 0 && !(functionName === "" && startOffset === 0),
    );
    if (called.length === 0) continue;
    const { scriptSource } = await session.post("Debugger.getScriptSource", { scriptId });
    const lineStarts = [0, ...Array.from(scriptSource.matchAll(/\n/g), ({ index }) => index + 1)];
    const path = url.startsWith("file:") ? decodeURIComponent(new URL(url).pathname) : url;
    scripts.set(scriptId, {
      lineStarts,
      functions: called.map(({ functionName: name, ranges: [range] }) => {
        const method = new MethodInfo(
          File.basename(path, ".*"),
          name === "" ? "(anonymous)" : name,
          path,
          lineStarts.filter((start) => start <= range.startOffset).length,
        );
        method.called = range.count;
        return { name, start: range.startOffset, end: range.endOffset, method };
      }),
    });
  }
  return scripts;
}

function _buildThread(frame: Frame, scripts: Map<string, Script>, measureMode: number): Thread {
  const rootMethod = new MethodInfo("RubyProf::Profile", "profile", null, 0);
  rootMethod.called = 1;
  const root = new CallTree(null, rootMethod);
  rootMethod.callTrees.trees.push(root);

  const visit = ({ callFrame, self, children }: Frame, parent: CallTree): void => {
    const target = _findMethod(callFrame, scripts);
    const callTree = target === undefined ? parent : parent.child(target);
    if (callFrame.functionName !== "(idle)") callTree.selfTime += self;
    else if (measureMode === WALL_TIME) callTree.waitTime += self;
    for (const child of children) visit(child, callTree);
  };
  visit(frame, root);

  const methods = [rootMethod];
  for (const { functions } of scripts.values()) {
    for (const { method } of functions) {
      methods.push(method);
      if (method.callTrees.trees.length === 0) root.child(method);
    }
  }

  const total = (callTree: CallTree): number =>
    (callTree.totalTime = callTree.children.reduce(
      (sum, child) => sum + total(child),
      callTree.selfTime + callTree.waitTime,
    ));
  total(root);
  for (const method of methods) _divideCalls(method);

  if (measureMode !== ALLOCATIONS) {
    for (const { callTrees } of methods) {
      for (const callTree of callTrees.trees) {
        if (callTree.children.length === 0 && callTree.totalTime === 0) {
          callTree.selfTime = Math.min(callTree.called, SAMPLING_INTERVAL) / 1e6;
        }
      }
    }
    total(root);
  }

  for (const method of methods) {
    for (const callTree of method.callTrees.trees) {
      method.selfTime += callTree.selfTime;
      method.waitTime += callTree.waitTime;
      if (!callTree.isNested()) method.totalTime += callTree.totalTime;
    }
  }
  return new Thread(root, methods);
}

function _divideCalls({ called, callTrees: { trees } }: MethodInfo): void {
  const each = called >= trees.length ? 1 : 0;
  const rest = called - each * trees.length;
  const time = trees.reduce((sum, { totalTime }) => sum + totalTime, 0);
  let share = 0;
  let given = 0;
  for (const callTree of trees) {
    share += time === 0 ? 1 / trees.length : callTree.totalTime / time;
    const upTo = Math.round(rest * Math.min(share, 1));
    callTree.called = each + upTo - given;
    given = upTo;
  }
  if (trees.length > 0) trees.at(-1)!.called += rest - given;
}

function _findMethod(callFrame: CallFrame, scripts: Map<string, Script>): MethodInfo | undefined {
  const script = scripts.get(callFrame.scriptId);
  if (script === undefined) return undefined;
  const offset = script.lineStarts[callFrame.lineNumber] + callFrame.columnNumber;
  const innermost = script.functions
    .filter(({ start, end }) => start <= offset && offset < end)
    .reduce<Script["functions"][number] | undefined>(
      (found, fn) => (found === undefined || fn.start >= found.start ? fn : found),
      undefined,
    );
  return innermost?.name === callFrame.functionName ? innermost.method : undefined;
}
