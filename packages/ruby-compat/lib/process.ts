import { NotImplementedError } from "./not-implemented-error.js";
import { ArgumentError } from "./argument-error.js";
import type { IO } from "./io.js";
import { Errno } from "./errno.js";
import { IOError } from "./io-error.js";
import { isPlainHash, rbBuiltinClassName, rbInspect } from "./object.js";
import { SystemExit, env as processEnv, getProcessAdapter, trapSignm } from "./process-adapter.js";
import type { WaitStatus } from "./child-process-adapter.js";
import { Thread } from "./thread.js";
import { childExit, forkProcess, haveWorkingFork } from "./fork-adapter.js";
import { rbWaitpidNohang, rbWaitpidPidNohang, rbWaitpidWait } from "./fork-children.js";

interface SystemCallError extends Error {
  code?: string;
}

type ExecargOpthash = {
  out?: string | IO;
  err?: string | IO;
  unsetenvOthers?: unknown;
  chdir?: unknown;
  exception?: boolean;
};

/**
 * `rb_execarg_new` (`vendor/ruby/v3.3.11/process.c:2767`): `rb_exec_getargs`
 * (`process.c:2511-2538`) takes a trailing Hash as the options and a leading
 * Hash as the env, laid over `ENV` with `nil` unsetting a name. One remaining
 * String is a command line; more are a program and its argv. A command line
 * runs through `/bin/sh -c` (`args` is `null`) only where `rb_exec_fillarg`
 * (`process.c:2575-2690`) finds a shell metacharacter, a leading assignment or
 * a reserved word or special built-in as its first word; any other is split on
 * spaces and tabs and exec'd directly.
 * The remaining arguments are checked as `rb_check_argv` (`process.c:2469-2497`)
 * checks them: at least one, a two-element Array first argument read as
 * `[program, argv0]`, and every argument a String with no NUL byte.
 * `unsetenv_others: true` (`process.c:2195-2200`) starts the env empty rather
 * than from `ENV`, as `rb_execarg_parent_start1` does (`process.c:2887-2892`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_execarg_new`
 * (`vendor/ruby/v3.3.11/process.c:2767`).
 */
export function rbExecargNew(
  argv: readonly unknown[],
  allowExcOpt = false,
): [
  prog: string,
  env: Record<string, string | undefined>,
  args: string[] | null,
  opthash: ExecargOpthash,
  argv0: string | null,
] {
  const rest = [...argv];
  let opthash: ExecargOpthash = {};
  if (rest.length > 0 && isPlainHash(rest[rest.length - 1])) {
    opthash = rest.pop() as ExecargOpthash;
    for (const key of Object.keys(opthash)) {
      if (key === "exception") {
        const { exception } = opthash;
        if (exception != null && exception !== true && exception !== false) {
          throw new ArgumentError(`expected true or false as exception: ${rbInspect(exception)}`);
        }
      }
      if (EXEC_OPTIONS.has(key) || key.startsWith("rlimit_") || /^\d+$/.test(key)) continue;
      throw new ArgumentError(`wrong exec option symbol: ${key}`);
    }
    if (!allowExcOpt && "exception" in opthash) {
      throw new ArgumentError("exception option is not allowed");
    }
  }
  for (const redirect of [opthash.out, opthash.err]) {
    if (typeof redirect === "object" && redirect?.isClosed()) {
      throw new IOError("closed stream");
    }
  }
  const unsetenvOthers = opthash.unsetenvOthers != null && opthash.unsetenvOthers !== false;
  const env: Record<string, string | undefined> = unsetenvOthers ? {} : { ...processEnv };
  if (rest.length > 0 && isPlainHash(rest[0])) {
    for (const [name, value] of Object.entries(rest.shift() as Record<string, string | null>)) {
      if (value == null) delete env[name];
      else env[name] = value;
    }
  }
  if (rest.length < 1) {
    throw new ArgumentError(`wrong number of arguments (given ${rest.length}, expected 1+)`);
  }

  let prog: string | null = null;
  const tmp = rest[0];
  if (Array.isArray(tmp)) {
    if (tmp.length !== 2) {
      throw new ArgumentError("wrong first argument");
    }
    prog = tmp[0];
    rest[0] = tmp[1];
  }
  for (const arg of prog === null ? rest : [prog, ...rest]) {
    if (typeof arg !== "string") {
      throw new TypeError(`no implicit conversion of ${rbBuiltinClassName(arg)} into String`);
    }
    if (arg.includes("\0")) throw new ArgumentError("string contains null byte");
  }
  const [command, ...args] = rest as string[];
  if (prog !== null) return [prog, env, args, opthash, command];
  if (args.length === 0) {
    const argvBuf = rbExecFillarg(command);
    if (argvBuf !== null) return [argvBuf[0], env, argvBuf.slice(1), opthash, null];
  }
  return [command, env, args.length === 0 ? null : args, opthash, null];
}

/** The option names `rb_execarg_addopt` (`vendor/ruby/v3.3.11/process.c:2145-2290`) accepts, camelCased. */
const EXEC_OPTIONS = new Set(
  "pgroup newPgroup unsetenvOthers chdir umask closeOthers in out err uid gid exception".split(" "),
);

const POSIX_SH_CMDS = new Set([
  "!",
  ".",
  ":",
  "break",
  "case",
  "continue",
  "do",
  "done",
  "elif",
  "else",
  "esac",
  "eval",
  "exec",
  "exit",
  "export",
  "fi",
  "for",
  "if",
  "in",
  "readonly",
  "return",
  "set",
  "shift",
  "then",
  "times",
  "trap",
  "unset",
  "until",
  "while",
]);

/**
 * `rb_exec_fillarg`'s `use_shell` scan (`vendor/ruby/v3.3.11/process.c:2582-2690`):
 * the command line's words when it can be exec'd with no shell, else `null`.
 */
function rbExecFillarg(prog: string): string[] | null {
  let first: string | null = null;
  let hasMeta = false;
  let start = -1;
  let firstDone = false;
  for (let p = 0; p < prog.length; p++) {
    const c = prog[p];
    if (c === " " || c === "\t") {
      if (start >= 0 && !firstDone) {
        first = prog.slice(start, p);
        firstDone = true;
      }
    } else if (start < 0) {
      start = p;
    }
    if ("*?{}[]<>()~&|\\$;'`\"\n#".includes(c)) hasMeta = true;
    if (!firstDone) {
      if (c === "=") hasMeta = true;
      else if (c === "/") firstDone = true;
    }
    if (hasMeta) break;
  }
  if (!hasMeta && start >= 0) {
    if (!firstDone) first = prog.slice(start);
    if (first !== null && POSIX_SH_CMDS.has(first)) hasMeta = true;
  }
  if (hasMeta) return null;
  const words = prog.split(/[ \t]+/).filter((w) => w !== "");
  return words.length === 0 ? null : words;
}

/**
 * `Process::Status` (`vendor/ruby/v3.3.11/process.c:9169` `rb_cProcessStatus`),
 * built from what the child was waited with (`rb_process_status_new`,
 * `process.c:645`).
 */
class Status {
  readonly pid: number | null;
  readonly #status: number | null;
  readonly #signal: string | null;

  constructor(status: WaitStatus) {
    this.pid = status.pid;
    this.#signal = status.signal ?? null;
    this.#status = status.error === undefined ? status.status : null;
  }

  /** `Process::Status#exitstatus` (`pst_wexitstatus`, `vendor/ruby/v3.3.11/process.c:1084-1091`). */
  exitstatus(): number | null {
    return this.#status;
  }

  /** `Process::Status#exited?` (`pst_wifexited`, `vendor/ruby/v3.3.11/process.c:1062`). */
  isExited(): boolean {
    return this.#status !== null;
  }

  /** `Process::Status#signaled?` (`pst_wifsignaled`, `vendor/ruby/v3.3.11/process.c:1050`). */
  isSignaled(): boolean {
    return this.#signal !== null;
  }

  /**
   * `Process::Status#stopsig` (`pst_wstopsig`, `vendor/ruby/v3.3.11/process.c:1006`):
   * `nil`, since a child Node reports has exited or been signalled, never stopped.
   */
  stopsig(): number | null {
    return null;
  }

  /**
   * `Process::Status#termsig` (`pst_wtermsig`, `vendor/ruby/v3.3.11/process.c:1064`):
   * the signal's number, read from the name Node reports.
   */
  termsig(): number | null {
    return this.#signal === null ? null : trapSignm(this.#signal);
  }

  isSuccess(): boolean | null {
    if (this.#status === null) return null;
    return this.#status === 0;
  }
}

/**
 * `Process` (`vendor/ruby/v3.3.11/process.c:9129` `rb_mProcess`), the sliver of it
 * trails calls.
 *
 * Every elapsed-time measurement in Rails is
 * `Process.clock_gettime(Process::CLOCK_MONOTONIC)` — 28 call sites, from
 * `ConnectionPool::Queue#internal_poll`
 * (`vendor/rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/abstract/connection_pool/queue.rb:129`)
 * to `Notifications::Instrumenter#monotonic_now`
 * (`vendor/rails/v8.1.4.1/activesupport/lib/active_support/notifications/instrumenter.rb:204`)
 * — so trails measures elapsed time through a module of the same name rather
 * than through a bare `performance.now()` that reads as neither.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Process`
 * (`vendor/ruby/v3.3.11/process.c:9129`), which Rails calls without defining, so no
 * Rails or gem file declares the module this file's export lives in.
 */
export class Process {
  /**
   * `vendor/ruby/v3.3.11/process.c:9169` — what `Open3.capture2e` answers as
   * its second value, which `Thor::Actions#run` asks `success?`
   * (`vendor/thor/v1.4.0/lib/thor/actions.rb:265-266`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process::Status`
   * (`vendor/ruby/v3.3.11/process.c:9169`).
   */
  static readonly Status = Status;

  /**
   * `Process.last_status` (`proc_s_last_status`,
   * `vendor/ruby/v3.3.11/process.c:638-642`), the `$?` a waited child leaves
   * behind. Ruby keeps it per thread (`rb_last_status_get`, `process.c:610-614`;
   * `rb_last_status_set`, `process.c:681-685`), and so does trails: each
   * {@link Thread} holds its own, and code outside any `Thread.new` reads
   * `Thread.main`'s.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.last_status`
   * (`vendor/ruby/v3.3.11/process.c:639`).
   */
  static get lastStatus(): Status | null {
    return lastStatuses.get(Thread.current()) ?? null;
  }

  /**
   * `vendor/ruby/v3.3.11/process.c:9404` — the clock that cannot go backwards, which is
   * every Rails elapsed-time measurement's clock id.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process::CLOCK_MONOTONIC`
   * (`vendor/ruby/v3.3.11/process.c:9404`).
   */
  static readonly CLOCK_MONOTONIC = ":CLOCK_MONOTONIC";

  /**
   * `vendor/ruby/v3.3.11/process.c:9422` — the calling thread's CPU time, which
   * `Instrumenter#cpu_time` reads (`instrumenter.rb:208`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core
   * `Process::CLOCK_THREAD_CPUTIME_ID` (`vendor/ruby/v3.3.11/process.c:9422`).
   */
  static readonly CLOCK_THREAD_CPUTIME_ID = ":CLOCK_THREAD_CPUTIME_ID";

  /**
   * `vendor/ruby/v3.3.11/process.c:9195`, where `rb_mProcess` registers
   * `proc_get_pid` (`process.c:530`) as `Process.pid` — `getpid(2)`, which
   * `Dir::Tmpname.create` stamps into a candidate name as `$$`
   * (`vendor/ruby/v3.3.11/lib/tmpdir.rb:154`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.pid`
   * (`vendor/ruby/v3.3.11/process.c:530`).
   */
  static get pid(): number {
    return getProcessAdapter().pid();
  }

  /**
   * `Process.uid`, the real user id (`proc_getuid`,
   * `vendor/ruby/v3.3.11/process.c:6264`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static get uid(): number {
    const uid = getProcessAdapter().uid;
    if (uid === undefined)
      throw new NotImplementedError("uid() function is unimplemented on this machine");
    return uid();
  }

  /**
   * `proc_daemon` (`vendor/ruby/v3.3.11/process.c:6973`) forks, and a host
   * with no `fork(2)` defines it as `rb_f_notimplement`, which raises
   * `NotImplementedError`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.daemon`
   * (`vendor/ruby/v3.3.11/process.c:6973`).
   */
  static daemon(_nochdir: unknown = null, _noclose: unknown = null): never {
    throw new NotImplementedError("daemon() function is unimplemented on this machine");
  }

  /**
   * `rb_proc__fork` (`vendor/ruby/v3.3.11/process.c:4280`): `fork(2)`, answering
   * the child's pid, or `0` in the child. Where there is no working fork this
   * is `rb_f_notimplement`, so `respond_to?` answers false.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process._fork`.
   */
  declare static _fork: () => number | Promise<number>;

  /**
   * `rb_f_fork` (`vendor/ruby/v3.3.11/process.c:4375`). Only the calling thread
   * runs in the child, so the fork waits for a turn of the event loop of its
   * own: whatever another async flow had queued runs in the parent alone. The
   * child's side of the returned promise never settles once its block is given,
   * and the child exits with the block.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.fork`.
   */
  declare static fork: {
    (): Promise<number | null>;
    (block: () => unknown): Promise<number>;
  };

  /**
   * `proc_get_ppid` (`vendor/ruby/v3.3.11/process.c:559`), `getppid(2)`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.ppid`
   * (`vendor/ruby/v3.3.11/process.c:559`).
   */
  static get ppid(): number {
    return getProcessAdapter().ppid!();
  }

  /**
   * `vendor/ruby/v3.3.11/process.c:9133` — the `waitpid` flag that answers
   * `nil` rather than block while every child is still running.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process::WNOHANG`.
   */
  static readonly WNOHANG = 1;

  /**
   * `proc_wait2` (`vendor/ruby/v3.3.11/process.c:1486`): `[pid, status]` of the
   * next child {@link rbFFork} started that exited, also left as
   * {@link Process.lastStatus}, or `nil` under `WNOHANG` while each is still
   * running. Raises `Errno::ECHILD` with no child to wait for. Only
   * `waitpid2(-1, WNOHANG)` is ported: a blocking wait cannot be synchronous.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.waitpid2`
   * (`vendor/ruby/v3.3.11/process.c:9159`).
   */
  static waitpid2(pid = -1, flags = 0): [number, Status] | null {
    if (pid !== -1 || flags !== Process.WNOHANG) {
      throw new NotImplementedError("waitpid2 is only ported for (-1, WNOHANG)");
    }
    const waited = rbWaitpidNohang();
    if (waited === null) return null;
    const status = new Status(waited);
    rbLastStatusSet(status);
    return [waited.pid!, status];
  }

  /**
   * `proc_m_waitpid` (`vendor/ruby/v3.3.11/process.c:1466`) under `WNOHANG`:
   * the pid of the child `pid` once it exited, also left as
   * {@link Process.lastStatus}, or `nil` while it is still running. Raises
   * `Errno::ECHILD` where `pid` is not a child. A blocking wait is
   * {@link Process.wait}, since it cannot be synchronous.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.waitpid`.
   */
  static waitpid(pid: number, flags = 0): number | null {
    if (flags !== Process.WNOHANG) {
      throw new NotImplementedError("waitpid is only ported for WNOHANG; use Process.wait");
    }
    const waited = rbWaitpidPidNohang(pid);
    if (waited === null) return null;
    rbLastStatusSet(new Status(waited));
    return pid;
  }

  /**
   * `proc_m_wait` (`vendor/ruby/v3.3.11/process.c:1466`) for one child: the
   * pid once `pid` exits, its status left as {@link Process.lastStatus}.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.wait`.
   */
  static async wait(pid = -1, flags = 0): Promise<number> {
    if (pid === -1 || flags !== 0) {
      throw new NotImplementedError("wait is only ported for one pid and flags 0");
    }
    rbLastStatusSet(new Status(await rbWaitpidWait(pid)));
    return pid;
  }

  /**
   * `rb_f_kill` (`vendor/ruby/v3.3.11/signal.c:431`): a signal name, with or
   * without `SIG` and as a String or Symbol, is read as `signm2signo` does,
   * a negative signal signals each pid's process group (`killpg`, which MRI
   * defines as `kill(-(pg), sig)`), and each pid is signalled in turn, raising
   * the failing call's `Errno` (`rb_sys_fail`). Answers the number of pids
   * signalled. Signal `0` only checks that the process may be signalled.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.kill`
   * (`vendor/ruby/v3.3.11/process.c:9155`).
   */
  static kill(signal: number | string, ...pids: number[]): number {
    let sig = typeof signal === "number" ? signal : signal.replace(/^:/, "");
    if (typeof sig === "string") {
      if (sig.startsWith("-")) sig = `-${sig.slice(1).replace(/^(SIG)?/, "SIG")}`;
      else sig = sig.replace(/^(SIG)?/, "SIG");
    }

    if (typeof sig === "number" ? sig < 0 : sig.startsWith("-")) {
      const positive = typeof sig === "number" ? -sig : sig.slice(1);
      for (const pid of pids) getProcessAdapter().kill!(-pid, positive);
    } else {
      for (const pid of pids) getProcessAdapter().kill!(pid, sig);
    }
    return pids.length;
  }

  /**
   * `vendor/ruby/v3.3.11/process.c:8283` `rb_clock_gettime`, which reads the tick for
   * `clockId` and then hands it to `make_clock_result` for `unit`.
   *
   * `CLOCK_THREAD_CPUTIME_ID` reads the monotonic tick — `performance.now()` is
   * a wall clock, not a per-thread CPU clock, and a host without
   * `clock_gettime(2)` has nothing closer. Every other clock id is the
   * `Errno::EINVAL` MRI answers for one the host does not implement.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Process.clock_gettime`
   * (`vendor/ruby/v3.3.11/process.c:8283`).
   */
  static clockGettime(clockId: string, unit = ":float_second"): number {
    if (clockId !== Process.CLOCK_MONOTONIC && clockId !== Process.CLOCK_THREAD_CPUTIME_ID) {
      const error: SystemCallError = new Error(`Invalid argument - clock_gettime(${clockId})`);
      error.code = "EINVAL";
      throw error;
    }
    return makeClockResult(performance.now(), unit);
  }
}

if (haveWorkingFork) {
  let forking: Promise<unknown> = Promise.resolve();

  Process._fork = function _fork() {
    const pid = forkProcess();
    if (pid < 0) {
      for (const klass of Object.values(Errno))
        if (klass.Errno === -pid) throw new klass("fork(2)");
    }
    return pid;
  };

  Process.fork = async function fork(block?: () => unknown): Promise<number> {
    const turn = forking.then(() => new Promise<void>((resolve) => setTimeout(resolve)));
    let release!: () => void;
    forking = turn.then(() => new Promise<void>((resolve) => (release = resolve)));
    await turn;
    await null;

    const pid = await Process._fork();
    if (pid !== 0) {
      release();
      return pid;
    }
    forking = Promise.resolve();
    if (block === undefined) return null as never;
    let status = 0;
    try {
      await block();
    } catch (error) {
      status = error instanceof SystemExit ? error.status : 1;
      if (!(error instanceof SystemExit)) console.error(error);
    }
    childExit!(status);
    return null as never;
  };
}

/**
 * `make_clock_result` (`vendor/ruby/v3.3.11/process.c:8048-8080`) — seven unit arms and
 * a raise, over a tick trails already holds as float milliseconds. The four
 * Integer arms go through `timetick2integer` (`process.c:8000`), whose `/` is
 * Ruby's integer division, and the three Float arms through `timetick2dblnum`.
 */
function makeClockResult(milliseconds: number, unit: string): number {
  if (unit === ":nanosecond") {
    return Math.floor(milliseconds * 1000000);
  } else if (unit === ":microsecond") {
    return Math.floor(milliseconds * 1000);
  } else if (unit === ":millisecond") {
    return Math.floor(milliseconds);
  } else if (unit === ":second") {
    return Math.floor(milliseconds / 1000);
  } else if (unit === ":float_microsecond") {
    return milliseconds * 1000;
  } else if (unit === ":float_millisecond") {
    return milliseconds;
  } else if (unit == null || unit === ":float_second") {
    return milliseconds / 1000;
  } else {
    throw new ArgumentError(`unexpected unit: ${unit.slice(1)}`);
  }
}

const lastStatuses = new WeakMap<Thread, Status>();

/**
 * `rb_last_status_set` (`vendor/ruby/v3.3.11/process.c:681-685`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_last_status_set`
 * (`vendor/ruby/v3.3.11/process.c:681`).
 */
export function rbLastStatusSet(status: Status): void {
  lastStatuses.set(Thread.current(), status);
}
