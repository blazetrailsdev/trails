import type { WaitStatus } from "./child-process-adapter.js";
import { Errno } from "./errno.js";

/**
 * The children `rb_waitpid` (`vendor/ruby/v3.3.11/process.c:1269`) can still wait for.
 *
 * @noRailsEquivalent PERMANENT
 */
export const children = new Set<number>();
/**
 * The children that exited and `rb_waitpid` (`vendor/ruby/v3.3.11/process.c:1269`) has
 * not reaped yet.
 *
 * @noRailsEquivalent PERMANENT
 */
export const terminated: WaitStatus[] = [];

/**
 * `waitpid(-1, WNOHANG)` (`rb_waitpid`, `vendor/ruby/v3.3.11/process.c:1269`):
 * the next child that exited, `null` while every child is still running, and
 * `Errno::ECHILD` with no child left.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_waitpid`.
 */
export function rbWaitpidNohang(): WaitStatus | null {
  const status = terminated.shift();
  if (status !== undefined) {
    children.delete(status.pid!);
    return status;
  }
  if (children.size === 0) throw new Errno.ECHILD();
  return null;
}

const exited: (() => void)[] = [];

/**
 * Wakes every {@link rbWaitpidWait} caller after a child exits, as `waitpid(2)`
 * returns to a blocked `rb_waitpid` (`vendor/ruby/v3.3.11/process.c:1269`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_waitpid`.
 */
export function rbChildExited(): void {
  for (const wake of exited.splice(0)) wake();
}

/**
 * `waitpid(pid, WNOHANG)` (`rb_waitpid`, `vendor/ruby/v3.3.11/process.c:1269`):
 * the child `pid` once it exited, `null` while it is still running, and
 * `Errno::ECHILD` where `pid` is not a child left to wait for.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_waitpid`.
 */
export function rbWaitpidPidNohang(pid: number): WaitStatus | null {
  const index = terminated.findIndex((status) => status.pid === pid);
  if (index !== -1) {
    children.delete(pid);
    return terminated.splice(index, 1)[0];
  }
  if (!children.has(pid)) throw new Errno.ECHILD();
  return null;
}

/**
 * `waitpid(pid, 0)` (`rb_waitpid`, `vendor/ruby/v3.3.11/process.c:1269`),
 * which blocks until the child `pid` exits: here, a promise that settles then.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_waitpid`.
 */
export async function rbWaitpidWait(pid: number): Promise<WaitStatus> {
  const blocked = setInterval(() => {}, 0x7fffffff);
  try {
    for (;;) {
      const status = rbWaitpidPidNohang(pid);
      if (status !== null) return status;
      await new Promise<void>((resolve) => exited.push(resolve));
    }
  } finally {
    clearInterval(blocked);
  }
}

interface Signature {
  arguments: string[];
  return: string;
}
interface Ffi {
  dlopen(
    path: string | null,
    definitions: Record<string, Signature>,
  ): { functions: Record<string, (...args: unknown[]) => number> };
  getCurrentEventLoop(): bigint;
  getRawPointer(source: ArrayBufferView): bigint;
}
interface Handle {
  fd?: number;
  close?(): void;
  destroy?(): void;
}
interface ForkableProcess {
  platform: string;
  arch: string;
  execArgv: string[];
  getBuiltinModule?(id: string): unknown;
  connected?: boolean;
  disconnect?(): void;
  reallyExit(code?: number): void;
  removeAllListeners(event: string): void;
  on(event: string, listener: (arg: number) => void): void;
  _getActiveHandles(): Handle[];
}

const host: object = globalThis;
const proc = (host as { process?: ForkableProcess }).process;

const EXT = decodeURIComponent(
  new URL(`../dist/ext/${proc?.arch}-linux/fork.so`, import.meta.url).pathname,
);

/**
 * `exit!` (`vendor/ruby/v3.3.11/process.c:4438`) in a forked child, and `null` outside one: the child has none of the
 * parent's V8 worker threads, so Node's own exit, which joins them, never returns.
 *
 * @noRailsEquivalent PERMANENT
 */
export let childExit: ((status: number) => never) | null = null;

/**
 * `HAVE_WORKING_FORK` (`vendor/ruby/v3.3.11/process.c:4375`), decided at run
 * time. `ext/fork.c` is built for Linux, and V8's background threads do not
 * survive `fork(2)`: with more than one, the child's first garbage collection
 * blocks signalling waiters that no longer exist. So the process must have
 * been started `--single-threaded --v8-pool-size=1`. V8 also maps its heap
 * `MADV_DONTFORK`, which `fork.c` clears in C, since JS run between that scan
 * and the fork could map another such page. It then waits for the other
 * threads to sleep, as a lock one held would stay held in the child.
 *
 * @noRailsEquivalent PERMANENT
 */
export const haveWorkingFork: boolean = (() => {
  if (proc?.platform !== "linux" || proc.getBuiltinModule === undefined) return false;
  if (!["--single-threaded", "--v8-pool-size=1"].every((flag) => proc.execArgv.includes(flag))) {
    return false;
  }
  const fs = proc.getBuiltinModule("node:fs") as { existsSync(path: string): boolean };
  return fs.existsSync(EXT);
})();

const native = !haveWorkingFork
  ? null
  : (() => {
      const ffi = proc!.getBuiltinModule!("node:ffi") as Ffi;
      const int = (...args: string[]): Signature => ({ arguments: args, return: "int32" });
      const { ruby_compat_fork: fork } = ffi.dlopen(EXT, { ruby_compat_fork: int() }).functions;
      const { getpid, waitpid, pipe2, dup2, _exit } = ffi.dlopen("libc.so.6", {
        getpid: int(),
        pipe2: int("pointer", "int32"),
        dup2: int("int32", "int32"),
        waitpid: int("int32", "pointer", "int32"),
        _exit: { arguments: ["int32"], return: "void" },
      }).functions;
      const { uv_loop_fork } = ffi.dlopen(null, { uv_loop_fork: int("pointer") }).functions;
      const out = new Int32Array(new ArrayBuffer(8));
      const pointer = ffi.getRawPointer(out);
      const loop = ffi.getCurrentEventLoop();
      return {
        fork,
        getpid,
        dup2,
        exit: _exit as (status: number) => never,
        loopFork: () => uv_loop_fork(loop),
        reap: (pid: number): number | null => (waitpid(pid, pointer, 1) === pid ? out[0] : null),
        pipe: (): [number, number] | null =>
          pipe2(pointer, O_CLOEXEC) === 0 ? [out[0], out[1]] : null,
      };
    })();

const O_CLOEXEC = 0o2000000;
const forked = new Set<number>();
let reaping = false;

/**
 * `fork(2)` as `rb_fork_ruby` (`vendor/ruby/v3.3.11/process.c:4249`) calls it:
 * the child's pid, `0` in the child, or a negative errno. `after_fork_ruby`'s
 * half in the child drops what belongs to threads that no longer run, which in
 * Node is every handle the parent was waiting on.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function forkProcess(): number {
  if (!reaping) {
    reaping = true;
    const os = proc!.getBuiltinModule!("node:os") as { constants: { signals: object } };
    const signals = Object.entries(os.constants.signals);
    proc!.on("SIGCHLD", () => {
      for (const pid of forked) {
        const raw = native!.reap(pid);
        if (raw === null) continue;
        forked.delete(pid);
        const signal = raw & 0x7f;
        terminated.push({
          pid,
          status: signal === 0 ? (raw >> 8) & 0xff : null,
          signal: signals.find(([, no]) => no === signal)?.[0] ?? null,
        });
        rbChildExited();
      }
    });
  }
  const pid = native!.fork();
  if (pid > 0) {
    forked.add(pid);
    children.add(pid);
  } else if (pid === 0) {
    native!.loopFork();
    forked.clear();
    children.clear();
    terminated.length = 0;
    for (const event of ["disconnect", "message", "exit"]) proc!.removeAllListeners(event);
    if (proc!.connected) proc!.disconnect!();
    for (const handle of proc!._getActiveHandles()) {
      if (handle.fd === 0 || handle.fd === 1 || handle.fd === 2) continue;
      (handle.destroy ?? handle.close)?.call(handle);
    }
    const { exit } = native!;
    Object.defineProperty(proc, "pid", { value: native!.getpid(), configurable: true });
    childExit = (status) => exit(status);
    proc!.reallyExit = (code = 0) => exit(code);
    proc!.on("exit", (code) => exit(code));
  }
  return pid;
}

/**
 * `rb_pipe` (`vendor/ruby/v3.3.11/io.c:7349`): the read and write descriptors of
 * a `pipe(2)`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function pipe2(): [number, number] {
  const pipes = native!.pipe();
  if (pipes === null) throw new Errno.EMFILE();
  return pipes;
}

/**
 * `rb_cloexec_dup2` (`vendor/ruby/v3.3.11/io.c:352`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbCloexecDup2(oldfd: number, newfd: number): number {
  return native!.dup2(oldfd, newfd);
}
