import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import type { Writable, Readable } from "node:stream";
import { Process } from "@blazetrails/ruby-compat/process";

const CHILD = new URL("child/", import.meta.url);
const NODE_ARGS = ["--max-semi-space-size=64", "--import", new URL("hooks.mjs", CHILD).href];
const FORK_ARGS = ["--single-threaded", "--v8-pool-size=1"];

type Status = InstanceType<typeof Process.Status>;
type Reply = { id: number; pid: number; status: number | null; signal: NodeJS.Signals | null };

export class TestFileProcess {
  static readonly processes = new Map<string, TestFileProcess>();

  static for(file: string, className: string): TestFileProcess | undefined {
    if (process.env.NO_FORK != null || process.platform !== "linux") return;
    if (!process.getBuiltinModule("node:module").isBuiltin("node:ffi")) return;
    const key = `${className} ${file}`;
    let found = this.processes.get(key);
    if (found === undefined) this.processes.set(key, (found = new this(file, className)));
    return found;
  }

  private readonly child: ChildProcess;
  private readonly settled: (() => void)[] = [];
  private ready: boolean | undefined;
  private crashed: Status | undefined;
  private readonly waiting = new Map<number, (status: Status) => void>();
  private id = 0;
  private pending = 0;

  constructor(file: string, className: string) {
    const runner = decodeURIComponent(new URL("runner.mjs", CHILD).pathname);
    this.child = spawn(process.execPath, [...FORK_ARGS, ...NODE_ARGS, runner, file], {
      env: { ...process.env, ISOLATION_TEST: className },
      stdio: ["inherit", "pipe", "inherit", "pipe", "pipe"],
    });
    const settle = (ready: boolean) => {
      this.ready = ready;
      for (const listener of this.settled.splice(0)) listener();
    };
    const replies = this.child.stdio[4] as Readable;
    createInterface({ input: replies }).on("line", (line) => {
      const reply = JSON.parse(line) as Reply | { ready: true };
      if ("ready" in reply) return settle(true);
      this.waiting.get(reply.id)?.(new Process.Status(reply));
      this.waiting.delete(reply.id);
    });
    this.child.on("error", () => settle(false));
    this.child.on("exit", (status, signal) => {
      if (!this.ready) return settle(false);
      const crashed = new Process.Status({ pid: this.child.pid!, status, signal });
      this.crashed = crashed;
      for (const resolve of this.waiting.values()) resolve(crashed);
      this.waiting.clear();
    });
    (this.child.stdio[3] as Writable).on("error", () => {});
    this.child.stdout!.resume();
    this.child.unref();
    for (const stream of this.child.stdio) (stream as { unref?(): void } | null)?.unref?.();
  }

  async fork(env: Record<string, unknown>, testOpts: string): Promise<Status | undefined> {
    if (this.pending++ === 0) this.child.ref();
    try {
      return await this.request(env, testOpts);
    } finally {
      if (--this.pending === 0) this.child.unref();
    }
  }

  private async request(
    env: Record<string, unknown>,
    testOpts: string,
  ): Promise<Status | undefined> {
    if (this.ready === undefined) await new Promise<void>((resolve) => this.settled.push(resolve));
    if (!this.ready) return undefined;
    if (this.crashed !== undefined) return this.crashed;
    const id = this.id++;
    const request = {
      id,
      env: { ...process.env, ...env },
      cwd: process.cwd(),
      execArgv: NODE_ARGS,
      testOpts,
    };
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      (this.child.stdio[3] as Writable).write(`${JSON.stringify(request)}\n`);
    });
  }
}
