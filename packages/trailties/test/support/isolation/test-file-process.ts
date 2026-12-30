import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import type { Writable, Readable } from "node:stream";
import { Process } from "@blazetrails/ruby-compat/process";

const CHILD = new URL("child/", import.meta.url);
const NODE_ARGS = ["--max-semi-space-size=64", "--import", new URL("hooks.mjs", CHILD).href];
const FORK_ARGS = ["--single-threaded", "--v8-pool-size=1", "--no-turbo-fast-api-calls"];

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
  private readonly settled: ((ready: boolean) => void)[] = [];
  private ready: boolean | undefined;
  private readonly waiting = new Map<number, (status: Status | undefined) => void>();
  private id = 0;

  constructor(file: string, className: string) {
    const runner = decodeURIComponent(new URL("runner.mjs", CHILD).pathname);
    this.child = spawn(process.execPath, [...FORK_ARGS, ...NODE_ARGS, runner, file], {
      env: { ...process.env, ISOLATION_TEST: className },
      stdio: ["inherit", "pipe", "inherit", "pipe", "pipe"],
    });
    const settle = (ready: boolean) => {
      this.ready = ready;
      for (const listener of this.settled.splice(0)) listener(ready);
    };
    const replies = this.child.stdio[4] as Readable;
    createInterface({ input: replies }).on("line", (line) => {
      const reply = JSON.parse(line) as Reply | { ready: true };
      if ("ready" in reply) return settle(true);
      this.waiting.get(reply.id)?.(new Process.Status(reply));
      this.waiting.delete(reply.id);
    });
    const exit = () => {
      settle(false);
      for (const resolve of this.waiting.values()) resolve(undefined);
      this.waiting.clear();
    };
    this.child.on("error", exit).on("exit", exit);
    (this.child.stdio[3] as Writable).on("error", () => {});
    this.child.stdout!.resume();
    this.child.unref();
    for (const stream of this.child.stdio) (stream as { unref?(): void } | null)?.unref?.();
  }

  async fork(env: Record<string, unknown>, testOpts: string): Promise<Status | undefined> {
    if (this.ready === undefined)
      await new Promise<boolean>((resolve) => this.settled.push(resolve));
    if (!this.ready) return undefined;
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
