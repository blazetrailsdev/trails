import { ArgumentError } from "./argument-error.js";
import { Errno, SystemCallError } from "./errno.js";
import { Exception } from "./exception.js";
import { Interrupt, SignalException } from "./signal-exception.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { RuntimeError } from "./runtime-error.js";
import { getPath } from "./fs-adapter.js";
import { rbToHashType } from "./hash.js";
import { rbExecargNew } from "./process.js";
import { num2long, rbCheckStringType, stringValue } from "./string/support.js";

export interface WriteStream {
  write(chunk: string): boolean;
  readonly isTTY: boolean;
  readonly columns?: number;
  readonly rows?: number;
}

export interface StdStream extends WriteStream {
  flush(): StdStream;
}

export interface ReadStream {
  readonly isTTY: boolean;
  read(): Promise<string | null>;
  getattr?(): string;
  setattr?(t: string): void;
  setNoecho?(): void;
}

export type SignalName = `SIG${string}` | "exit";

interface ModuleHooks {
  resolve(
    specifier: string,
    context: { parentURL?: string },
    nextResolve: (specifier: string, context: { parentURL?: string }) => { url: string },
  ): { url: string };
}

interface BunLike {
  version: string;
  semver: { order(a: string, b: string): -1 | 0 | 1 };
  resolveSync(specifier: string, from: string): string;
  fileURLToPath(url: string): string;
  plugin(plugin: {
    name: string;
    setup(build: {
      onResolve(
        options: { filter: RegExp },
        callback: (args: { path: string; importer: string }) => { path: string } | undefined,
      ): void;
    }): void;
  }): void;
}

export interface ProcessAdapter {
  /** @noRailsEquivalent PERMANENT */
  registerGenerationalLoader?(
    generationOf: (path: string, importer?: string) => number | undefined,
  ): void;
  envSnapshot(): Record<string, string | undefined>;
  argvSnapshot(): readonly string[];
  execArgvSnapshot?(): readonly string[];
  cwd(): string;
  chdir(dir: string): void;
  platform(): string;
  execPath?(): string;
  umask?(): number;
  pid(): number;
  ppid?(): number;
  uid?(): number;
  kill?(pid: number, signal: number | string): void;
  getpgid?(pid: number): number;
  signo?(name: string): number;
  hostname?(): string;
  setEnv(key: string, value: string | undefined): void;
  exit(code?: number): never;
  /**
   * `proc_exec_cmd` (`vendor/ruby/v3.3.11/process.c:1729`): replaces this
   * process with `argv[0]` through `execve(2)` where the host has one, a bare
   * name resolved through `PATH` as `dln_find_exe_r` does for
   * `rb_exec_fillarg`, and a file `execve` rejects with `ENOEXEC` run by
   * `/bin/sh`, as `try_with_sh` does (`process.c:1711`). Otherwise runs it on the parent's stdio and exits with
   * its status, which is as near as a host with no `execve(2)` comes. A
   * command that could not be run raises its `SystemCallError`.
   */
  exec?(argv: readonly string[], env?: Record<string, string | undefined>): never;
  setExitCode(code: number): void;
  setSourceMapsSupport?(enabled: boolean): void;
  /** @noRailsEquivalent PERMANENT */
  enableCompileCache?(cacheDir: string): void;
  onSignal(name: SignalName, handler: () => void, prepend?: boolean): () => void;
  /** @noRailsEquivalent PERMANENT */
  signalListeners?(name: SignalName): { once: boolean }[];
  /** @noRailsEquivalent PERMANENT */
  onExit?(handler: () => void): void;
  /**
   * `gc_start_internal` (`vendor/ruby/v3.3.11/gc.c:9921`): a full garbage collection.
   *
   * @noRailsEquivalent PERMANENT
   */
  gc?(): void;
  readonly stdout: WriteStream;
  readonly stderr: WriteStream;
  readonly stdin: ReadStream;
}

const envInternal: Record<string, string | undefined> = Object.create(null) as Record<
  string,
  string | undefined
>;
const argvInternal: string[] = [];

export const env = envInternal as Readonly<Record<string, string | undefined>>;
export const argv = argvInternal as ReadonlyArray<string>;

const rbArgvInternal: string[] = [];
let prognameInternal = "";

/**
 * MRI's `ARGV` (`rb_argv`, vendor/ruby/v3.3.11/ruby.c:2980), which
 * `ruby_set_argv` (vendor/ruby/v3.3.11/ruby.c:2984) fills with the arguments
 * that follow the script name.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbArgv(): string[] {
  return rbArgvInternal;
}

/** @noRailsEquivalent PERMANENT */
const _SCRIPT_FLAGS = new Set(["-e", "--eval", "-p", "--print", "-pe", "--input-type"]);
/** @noRailsEquivalent PERMANENT */
const _SCRIPT_FLAG_PREFIXES = ["--eval=", "--print=", "--input-type="];

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbExecArgv(): string[] {
  const flags: string[] = [];
  const argv = requireAdapter().execArgvSnapshot?.() ?? [];
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (_SCRIPT_FLAGS.has(flag)) {
      i++;
      continue;
    }
    if (_SCRIPT_FLAG_PREFIXES.some((prefix) => flag.startsWith(prefix))) continue;
    flags.push(flag);
  }
  return flags;
}

/**
 * MRI's `ARGV` constant (`rb_argv`, vendor/ruby/v3.3.11/ruby.c:2980), the
 * array `rbArgv` answers: one array for the life of the process, refilled in
 * place when a process adapter is registered.
 *
 * @noRailsEquivalent PERMANENT
 */
export const ARGV: string[] = rbArgvInternal;

/**
 * MRI's `$PROGRAM_NAME` / `$0` (`rb_progname`,
 * vendor/ruby/v3.3.11/ruby.c:2970-2971): the name of the script being run.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbProgname(): string {
  return prognameInternal;
}

/**
 * MRI's `$0 =` (`set_arg0`, vendor/ruby/v3.3.11/ruby.c:2842-2849), the writer
 * half of {@link rbProgname}.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function setArg0(val: string): void {
  if (!currentAdapter && !tryAutoRegisterNode()) throw new RuntimeError("$0 not initialized");

  prognameInternal = val;
}

let currentAdapter: ProcessAdapter | null = null;

function requireAdapter(): ProcessAdapter {
  if (!currentAdapter && !tryAutoRegisterNode()) return singleProcess;
  return currentAdapter!;
}

function consoleStream(log: (line: string) => void): WriteStream {
  let wbuf = "";
  const flush = () => {
    if (wbuf !== "") log(wbuf);
    wbuf = "";
  };
  return {
    isTTY: false,
    write(chunk) {
      const lines = (wbuf + chunk).split("\n");
      wbuf = lines.pop()!;
      if (lines.length > 0) log(lines.join("\n"));
      if (wbuf !== "") queueMicrotask(flush);
      return true;
    },
  };
}

function unimplemented(name: string): never {
  throw new NotImplementedError(`${name}() function is unimplemented on this machine`);
}

const singleProcess: ProcessAdapter = {
  envSnapshot: () => ({}),
  argvSnapshot: () => [],
  cwd: () => "/",
  chdir: () => unimplemented("chdir"),
  platform: () => "unknown",
  pid: () => 1,
  setEnv: () => {},
  exit: () => unimplemented("exit"),
  setExitCode: () => {},
  onSignal: () => () => {},
  stdout: consoleStream((line) => console.log(line)),
  stderr: consoleStream((line) => console.error(line)),
  stdin: { isTTY: false, read: async () => null },
};

/** @noRailsEquivalent PERMANENT */
export const stdout: StdStream = {
  /** @noRailsEquivalent PERMANENT */
  write: (chunk) => requireAdapter().stdout.write(chunk),
  /**
   * `rb_io_flush` (`vendor/ruby/v3.3.11/io.c:2379`). The adapter stream holds no buffer.
   *
   * @noRailsEquivalent PERMANENT
   */
  flush: () => stdout,
  /** @noRailsEquivalent PERMANENT */
  get isTTY() {
    return requireAdapter().stdout.isTTY;
  },
  /** @noRailsEquivalent PERMANENT */
  get columns() {
    return requireAdapter().stdout.columns;
  },
  /** @noRailsEquivalent PERMANENT */
  get rows() {
    return requireAdapter().stdout.rows;
  },
};

/** @noRailsEquivalent PERMANENT */
export const stderr: StdStream = {
  /** @noRailsEquivalent PERMANENT */
  write: (chunk) => requireAdapter().stderr.write(chunk),
  /**
   * `rb_io_flush` (`vendor/ruby/v3.3.11/io.c:2379`). The adapter stream holds no buffer.
   *
   * @noRailsEquivalent PERMANENT
   */
  flush: () => stderr,
  /** @noRailsEquivalent PERMANENT */
  get isTTY() {
    return requireAdapter().stderr.isTTY;
  },
  /** @noRailsEquivalent PERMANENT */
  get columns() {
    return requireAdapter().stderr.columns;
  },
  /** @noRailsEquivalent PERMANENT */
  get rows() {
    return requireAdapter().stderr.rows;
  },
};

let stdinBuffer = "";
let stdinLineno = 0;

type GetlineOpts = { chomp?: boolean | null };

/** `extract_getline_args` (`vendor/ruby/v3.3.11/io.c:4065-4086`), whose `$/` is `"\n"`. */
function extractGetlineArgs(args: unknown[]): { rs: string | null; limit: number } {
  let rs: string | null = "\n";
  let lim: unknown = null;
  if (args.length === 1) {
    let tmp: string | null = null;
    if (args[0] == null || (tmp = rbCheckStringType(args[0])) != null) {
      rs = tmp;
    } else {
      lim = args[0];
    }
  } else if (2 <= args.length) {
    rs = args[0] == null ? null : stringValue(args[0]);
    lim = args[1];
  }
  return { rs, limit: lim == null ? -1 : num2long(lim) };
}

/**
 * `appendline`'s limit (`vendor/ruby/v3.3.11/io.c:4210-4225`): the index just past
 * the character that brings the UTF-8 byte count to `limit`, so a character
 * is never split, or `-1` while the buffer holds fewer bytes.
 */
function limitEnd(limit: number): number {
  let bytes = 0;
  let i = 0;
  for (const ch of stdinBuffer) {
    const c = ch.codePointAt(0)!;
    bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    i += ch.length;
    if (bytes >= limit) return i;
  }
  return -1;
}

/** `swallow` (`vendor/ruby/v3.3.11/io.c:3937`): drops every leading `term`. */
async function swallow(term: string): Promise<void> {
  for (;;) {
    let i = 0;
    while (i < stdinBuffer.length && stdinBuffer[i] === term) i++;
    stdinBuffer = stdinBuffer.slice(i);
    if (stdinBuffer !== "") return;
    const chunk = await requireAdapter().stdin.read();
    if (chunk == null) return;
    stdinBuffer += chunk;
  }
}

/** @noRailsEquivalent PERMANENT */
export const stdin: ReadStream & {
  gets(
    ...args:
      | [opts?: GetlineOpts]
      | [sepOrLimit: string | number | null, opts?: GetlineOpts]
      | [sep: string | null, limit: number | null, opts?: GetlineOpts]
  ): Promise<string | null>;
  noecho<T>(block: (io: typeof stdin) => T): T;
  readonly lineno: number;
} = {
  /** @noRailsEquivalent PERMANENT */
  get isTTY() {
    return requireAdapter().stdin.isTTY;
  },
  /** @noRailsEquivalent PERMANENT */
  read: () => {
    if (stdinBuffer !== "") {
      const data = stdinBuffer;
      stdinBuffer = "";
      return Promise.resolve(data);
    }
    return requireAdapter().stdin.read();
  },
  /**
   * `IO#gets` (`vendor/ruby/v3.3.11/io.c:4363` `rb_io_gets_m`) through
   * `prepare_getline_args` (`io.c:4118-4125`) and `rb_io_getline_0`
   * (`io.c:4128-4239`): `gets(sep = $/, limit = nil, chomp: false)`, where a
   * lone Integer is the limit, a `nil` separator reads to end of file, `""`
   * is paragraph mode, and `limit` counts bytes. Answers `nil` at end of file.
   * Asynchronous, because a stdin read is; what the adapter delivered past
   * the line is kept for the next read. `lineno` counts each line not cut by
   * the limit (`io.c:4232-4234`). `rb_io_gets_m`'s `rb_lastline_set`
   * (`io.c:4368`) is not ported: `$_` is a variable of the CALLER's frame,
   * and JS has no way to write one; ARGF, whose `last_lineno` is `$.`
   * (`io.c:4250-4258`), is not ported either.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#gets`, which Thor calls on
   * `$stdin` (`vendor/thor/v1.5.0/lib/thor/line_editor/basic.rb:25`).
   */
  async gets(...args: unknown[]) {
    let chomp = false;
    const opts = args[args.length - 1];
    if (opts != null && typeof opts === "object" && !("toInt" in opts)) {
      args = args.slice(0, -1);
      const c = (opts as GetlineOpts).chomp;
      chomp = c != null && c !== false;
    }
    const { rs, limit } = extractGetlineArgs(args);

    if (rs == null && limit < 0) {
      let str = stdinBuffer;
      stdinBuffer = "";
      for (let chunk; (chunk = await requireAdapter().stdin.read()) != null;) str += chunk;
      if (str === "") return null;
      stdinLineno++;
      return str;
    } else if (limit === 0) {
      return "";
    }

    let rsptr = rs;
    const rspara = rs === "";
    if (rspara) {
      rsptr = "\n\n";
      await swallow("\n");
    }
    for (;;) {
      const p = rsptr == null ? -1 : stdinBuffer.indexOf(rsptr);
      const e = p === -1 ? -1 : p + rsptr!.length;
      const l = limit < 0 ? -1 : limitEnd(limit);
      if (e !== -1 && (l === -1 || e <= l)) {
        let str = stdinBuffer.slice(0, e);
        stdinBuffer = stdinBuffer.slice(e);
        if (chomp) str = str.slice(0, rs === "\n" && str[p - 1] === "\r" ? p - 1 : p);
        if (rspara) await swallow("\n");
        stdinLineno++;
        return str;
      }
      if (l !== -1) {
        const str = stdinBuffer.slice(0, l);
        stdinBuffer = stdinBuffer.slice(l);
        return str;
      }
      const chunk = await requireAdapter().stdin.read();
      if (chunk == null) {
        if (stdinBuffer === "") return null;
        const str = stdinBuffer;
        stdinBuffer = "";
        stdinLineno++;
        return str;
      }
      stdinBuffer += chunk;
    }
  },
  /**
   * `IO#lineno` (`vendor/ruby/v3.3.11/io.c:4390` `rb_io_lineno`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#lineno`, the counter `gets`
   * advances.
   */
  get lineno() {
    return stdinLineno;
  },
  /**
   * `IO#noecho` (`vendor/ruby/v3.3.11/ext/io/console/console.c:633`
   * `console_noecho`): `ttymode` (`console.c:334-383`) saves the terminal
   * mode with `getattr`, clears only the echo flags with `set_noecho`
   * (`console.c:283-291`), yields the IO, and `setattr`s the saved mode
   * back — after a returned promise settles, since a block that awaits a
   * read has not finished when it returns. The adapter raises the
   * `SystemCallError` for a mode that cannot be read, set or restored, as
   * `ttymode`'s `rb_syserr_fail` (`console.c:365-379`) does, a failed restore
   * even after the block completed; an adapter with no terminal control is
   * `Errno::ENOTTY`.
   *
   * @noRailsEquivalent PERMANENT — `io/console`'s `IO#noecho`, which Thor
   * calls on `$stdin` (`vendor/thor/v1.5.0/lib/thor/line_editor/basic.rb:29`).
   */
  noecho<T>(block: (io: typeof stdin) => T): T {
    const io = requireAdapter().stdin;
    if (io.getattr == null || io.setattr == null || io.setNoecho == null) {
      throw new Errno.ENOTTY();
    }
    const t = io.getattr();
    io.setNoecho();
    const setattr = (): void => {
      io.setattr!(t);
    };
    let result: T;
    try {
      result = block(stdin);
    } catch (error) {
      setattr();
      throw error;
    }
    if (result != null && typeof (result as { then?: unknown }).then === "function") {
      return Promise.resolve(result).finally(setattr) as T;
    }
    setattr();
    return result;
  },
};

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function chdir(dir: string): void {
  requireAdapter().chdir(dir);
}

/**
 * Mirrors: Ruby's Kernel#exit — vendor/ruby/v3.3.11/process.c:4467 `rb_f_exit`,
 * whose status goes through `exit_status_code` (vendor/ruby/v3.3.11/process.c:4398).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function exit(code?: number | boolean): never {
  return requireAdapter().exit(typeof code === "boolean" ? (code ? 0 : 1) : code);
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#exit!`
 * (`vendor/ruby/v3.3.11/process.c:4438`), whose status defaults to false.
 */
export function exitBang(status: number | boolean = false): never {
  endProcs.length = 0;
  return requireAdapter().exit(typeof status === "boolean" ? (status ? 0 : 1) : status);
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function setExitCode(code: number): void {
  requireAdapter().setExitCode(code);
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function setSourceMapsSupport(enabled: boolean): void {
  requireAdapter().setSourceMapsSupport?.(enabled);
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function enableCompileCache(cacheDir: string): void {
  requireAdapter().enableCompileCache?.(cacheDir);
}

const teardowns: (() => void)[] = [];
const defaultHandlers = new Map<string, () => void>();

/**
 * `rb_ec_teardown` (`vendor/ruby/v3.3.11/eval.c:149`) on a signal nothing traps:
 * `default_handler` (`vendor/ruby/v3.3.11/signal.c:1101`) raises for it, so `block`
 * runs before the process dies of the signal. The blocks run in ascending `order`. Any
 * other listener traps the signal, a `once` one included, and the hook outlasts it. It
 * steps aside while an `on` listener runs, since one that sends the signal again only
 * where it is alone (`signal-exit`) would otherwise leave the process running. After
 * `trap(signal, "SYSTEM_DEFAULT")` there is no hook, since `SIG_DFL` runs nothing in Ruby
 * (`vendor/ruby/v3.3.11/signal.c:1190-1194`).
 *
 * SIGUSR1 is not hooked, though `default_handler` raises for it: Node reserves it to
 * start its debugger (`node --inspect`), and a listener can interfere with that.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function onDefaultSignal(order: 0 | 1, block: () => void): void {
  if (teardowns.length === 0) {
    const adapter = requireAdapter();
    for (const signo of ["SIGHUP", "SIGINT", "SIGQUIT", "SIGTERM", "SIGALRM", "SIGUSR2"] as const) {
      const install = () => {
        if (traps.get(trapSignm(signo))?.command === "SYSTEM_DEFAULT") return;
        defaultHandlers.set(signo, adapter.onSignal(signo, defaultHandler, true));
      };
      const defaultHandler = () => {
        const listeners = adapter.signalListeners?.(signo) ?? [];
        const persistent = listeners.filter(({ once }) => !once).length;
        if (persistent === 1 && listeners.length > 1) return;
        defaultHandlers.get(signo)?.();
        if (persistent > 1) {
          queueMicrotask(install);
          return;
        }
        for (const teardown of teardowns.splice(0)) teardown?.();
        if (adapter.kill) adapter.kill(adapter.pid(), signo);
        else adapter.exit(128 + (adapter.signo?.(signo) ?? 0));
      };
      install();
    }
  }
  teardowns[order] = block;
}

const endProcs: (() => void)[] = [];

/**
 * `rb_f_at_exit` (`vendor/ruby/v3.3.11/eval_jump.c:38`), `Kernel#at_exit`,
 * through `rb_set_end_proc` (`:59`): the blocks run once, newest first, when
 * the process exits or dies of a signal nothing traps.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function atExit(block: () => void): () => void {
  if (endProcs.length === 0) {
    const execEndProcs = () => {
      for (const proc of endProcs.splice(0).reverse()) proc();
    };
    requireAdapter().onExit?.(execEndProcs);
    onDefaultSignal(0, execEndProcs);
  }
  endProcs.push(block);
  return block;
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function onSignal(name: SignalName, handler: () => void): () => void {
  return requireAdapter().onSignal(name, handler);
}

type TrapCommand =
  | ((signo: number) => unknown)
  | ""
  | "IGNORE"
  | "SIG_IGN"
  | "DEFAULT"
  | "SIG_DFL"
  | "SYSTEM_DEFAULT"
  | "EXIT";

const SIGLIST: Record<string, number> = {
  EXIT: 0,
  HUP: 1,
  INT: 2,
  QUIT: 3,
  ILL: 4,
  TRAP: 5,
  ABRT: 6,
  IOT: 6,
  FPE: 8,
  KILL: 9,
  BUS: 7,
  SEGV: 11,
  SYS: 31,
  PIPE: 13,
  ALRM: 14,
  TERM: 15,
  URG: 23,
  STOP: 19,
  TSTP: 20,
  CONT: 18,
  CHLD: 17,
  CLD: 17,
  TTIN: 21,
  TTOU: 22,
  IO: 29,
  XCPU: 24,
  XFSZ: 25,
  VTALRM: 26,
  PROF: 27,
  WINCH: 28,
  USR1: 10,
  USR2: 12,
  PWR: 30,
  POLL: 29,
};

/** @noRailsEquivalent PERMANENT */
export const NSIG = 65;

const traps = new Map<number, { command: TrapCommand; off: (() => void) | null }>();

/**
 * MRI's `signo2signm` (vendor/ruby/v3.3.11/signal.c:283): a signal number's `siglist` name.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function signo2signm(no: number): string | undefined {
  for (const [signm, signo] of Object.entries(SIGLIST)) if (signo === no) return signm;
  return undefined;
}

/**
 * MRI's `trap_signm` (vendor/ruby/v3.3.11/signal.c:1230-1243): a signal
 * number is range-checked against `NSIG`, and a name, with or without `SIG`,
 * is looked up in `siglist` by `signm2signo` (signal.c:210-281).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function trapSignm(vsig: number | string): number {
  if (typeof vsig === "number") {
    if (vsig < 0 || vsig >= NSIG) throw new ArgumentError(`invalid signal number (${vsig})`);
    return vsig;
  }
  const nm = vsig.startsWith("SIG") ? vsig.slice(3) : vsig;
  if (nm !== "" && Object.hasOwn(SIGLIST, nm)) return SIGLIST[nm];
  throw new ArgumentError(`unsupported signal \`SIG${nm}'`);
}

/**
 * MRI's `reserved_signal_p` (vendor/ruby/v3.3.11/signal.c:1287): the signals `trap` refuses.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function reservedSignalP(signo: number): boolean {
  return signo === 11 || signo === 7 || signo === 4 || signo === 8 || signo === 26;
}

/**
 * MRI's `trap` (`sig_trap`, vendor/ruby/v3.3.11/signal.c:1348): installs
 * `command` for `signal` (a name, with or without `SIG`, or a number, per
 * {@link trapSignm}) in place of the previous one and answers the previous
 * one, named as `trap` (signal.c:1247) names it. A reserved signal raises
 * (`reserved_signal_p`, signal.c:1287), and `EXIT` (signal 0) runs its
 * command at exit. String commands follow `trap_handler` (signal.c:1158):
 * `""`, `IGNORE` and `SIG_IGN` ignore the signal, `SYSTEM_DEFAULT` restores
 * the system default, `DEFAULT` and `SIG_DFL` install Ruby's own handler
 * (`default_handler`, signal.c:1100), which raises `Interrupt` for SIGINT and
 * `SignalException` for the other signals Ruby handles, and `EXIT` exits. A
 * signal never trapped answers `"DEFAULT"`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function trap(signal: number | string, command: TrapCommand): TrapCommand {
  const sig = trapSignm(signal);
  if (reservedSignalP(sig)) {
    throw new ArgumentError(`can't trap reserved signal: SIG${signo2signm(sig)}`);
  }
  const signm = `SIG${signo2signm(sig)}` as SignalName;
  const install = (handler: () => void): (() => void) => {
    if (sig === 0) return atExit(handler);
    if (sig === 9 || sig === 19) throw new Errno.EINVAL(signm);
    return onSignal(signm, handler);
  };
  const previous = traps.get(sig);
  previous?.off?.();
  let off: (() => void) | null;
  let oldcmd: TrapCommand;
  if (typeof command === "function") {
    off = install(() => command(sig));
    oldcmd = command;
  } else if (command === "" || command === "IGNORE" || command === "SIG_IGN") {
    off = sig === 0 ? null : install(() => {});
    oldcmd = "IGNORE";
  } else if (command === "SYSTEM_DEFAULT") {
    off = null;
    defaultHandlers.get(signm)?.();
    oldcmd = "SYSTEM_DEFAULT";
  } else if (command === "DEFAULT" || command === "SIG_DFL") {
    if (
      sig === 2 ||
      sig === 1 ||
      sig === 3 ||
      sig === 15 ||
      sig === 14 ||
      sig === 10 ||
      sig === 12 ||
      sig === 17
    ) {
      off = install(() => {
        throw sig === 2 ? new Interrupt("") : new SignalException(signm);
      });
    } else if (sig === 13 || sig === 31) {
      off = install(() => {});
    } else {
      off = null;
    }
    oldcmd = "DEFAULT";
  } else {
    off = install(() => exit());
    oldcmd = "EXIT";
  }
  traps.set(sig, { command: oldcmd, off });
  return previous?.command ?? "DEFAULT";
}

/** @noRailsEquivalent PERMANENT */
export class SystemExit extends Exception {
  /** @noRailsEquivalent PERMANENT */
  readonly status: number;

  /** @noRailsEquivalent PERMANENT */
  constructor(status: number, message = "exit") {
    super(message);
    this.name = "SystemExit";
    this.status = status;
  }
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function abort(message?: string): never {
  if (message !== undefined) stderr.write(`${message}\n`);
  setExitCode(1);
  throw new SystemExit(1, message);
}

/**
 * `Kernel#exec` (`vendor/ruby/v3.3.11/process.c:3015` `rb_f_exec`) for the
 * `exec([env, ] command_line)` and `exec([env, ] exe_path, *args)` forms,
 * read by `rb_execarg_new` (`process.c:2767`): a leading env Hash is laid
 * over `ENV`, and the process is replaced by the command, which does not
 * return. A command that cannot be run raises its `SystemCallError`
 * (`rb_syserr_fail_str`, `process.c:3041`), and a host with no way to run one
 * raises `rb_notimplement`'s `NotImplementedError`
 * (`vendor/ruby/v3.3.11/error.c:3498`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#exec`
 * (`vendor/ruby/v3.3.11/process.c:3015`).
 */
export function exec(
  ...argv:
    [exePath: string, ...args: string[]] | [env: Record<string, string | null>, ...args: string[]]
): never {
  const adapter = requireAdapter();
  if (adapter.exec === undefined) {
    throw new NotImplementedError("exec() function is unimplemented on this machine");
  }

  const [prog, env, args] = rbExecargNew(argv);
  return adapter.exec(args == null ? ["/bin/sh", "-c", prog] : [prog, ...args], env);
}

let rubyTzUptodateP = false;

/**
 * MRI's `ruby_tz_uptodate_p` (`vendor/ruby/v3.3.11/time.c:702`), which
 * `update_tz` (`time.c:753-758`) reads.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isRubyTzUptodate(): boolean {
  return rubyTzUptodateP;
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function setRubyTzUptodate(val: boolean): void {
  rubyTzUptodateP = val;
}

function rubyResetTimezone(_val: string | undefined): void {
  rubyTzUptodateP = false;
}

function resetByModifiedEnv(nam: string, val: string | undefined): void {
  if (nam === "TZ") {
    rubyResetTimezone(val);
  }
}

/**
 * MRI's `env_aset` and `env_delete` (`vendor/ruby/v3.3.11/hash.c:4975-4985,5420-5438`),
 * with `env_name` (`hash.c:4948`) and `ruby_setenv`'s `invalid_envname` (`hash.c:5168,5241`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function setEnv(name: string, value: string | null | undefined): void {
  const key = stringValue(name);
  if (key === "" || key.includes("=")) throw new Errno.EINVAL(`ruby_setenv(${key})`);
  const val = value == null ? undefined : stringValue(value);
  requireAdapter().setEnv(key, val);
  resetByModifiedEnv(key, val);
  if (val === undefined) {
    delete envInternal[key];
  } else {
    envInternal[key] = val;
  }
}

type EnvHash = Parameters<typeof rbToHashType<string | null | undefined>>[0];

/**
 * MRI's `env_replace` (`vendor/ruby/v3.3.11/hash.c:6565`) and its
 * `env_replace_i` (`hash.c:6537`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function envReplace(hash: EnvHash): typeof env {
  const keys = Object.keys(envInternal);
  if (hash === env) return env;
  const h = rbToHashType(hash);
  for (const [key, val] of h instanceof Map ? h : Object.entries(h)) {
    setEnv(key, val);
    const i = keys.indexOf(key);
    if (i !== -1) keys.splice(i, 1);
  }
  for (const key of keys) {
    setEnv(key, undefined);
  }
  return env;
}

/**
 * MRI's `env_update` (`vendor/ruby/v3.3.11/hash.c:6637`), `ENV.merge!`, with
 * `env_update_i` (`hash.c:6583`) and `env_update_block_i` (`hash.c:6590`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function envUpdate(
  ...args:
    | EnvHash[]
    | [
        ...hashes: EnvHash[],
        block: (
          key: string,
          oldval: string,
          val: string | null | undefined,
        ) => string | null | undefined,
      ]
): typeof env {
  const last = args.at(-1);
  const block = typeof last === "function" ? last : null;
  const hashes = (block == null ? args : args.slice(0, -1)) as Readonly<
    Record<string, string | null | undefined>
  >[];
  for (const hash of hashes) {
    if (hash === env) continue;
    const h = rbToHashType(hash);
    for (const [key, val] of h instanceof Map ? h : Object.entries(h)) {
      if (block != null) {
        const oldval = Object.hasOwn(envInternal, key) ? envInternal[key] : undefined;
        setEnv(key, oldval != null ? block(key, oldval, val) : val);
      } else {
        setEnv(key, val);
      }
    }
  }
  return env;
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function registerProcessAdapter(adapter: ProcessAdapter): void {
  const envSnapshot = adapter.envSnapshot();
  const argvSnapshot = adapter.argvSnapshot();

  currentAdapter = adapter;
  stdinBuffer = "";
  stdinLineno = 0;
  for (const k of Object.keys(envInternal)) delete envInternal[k];
  for (const [key, value] of Object.entries(envSnapshot)) {
    if (value !== undefined) envInternal[key] = value;
  }
  argvInternal.length = 0;
  argvInternal.push(...argvSnapshot);
  prognameInternal = argvSnapshot[1] ?? "";
  rbArgvInternal.length = 0;
  rbArgvInternal.push(...argvSnapshot.slice(2));
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function getProcessAdapter(): ProcessAdapter {
  return requireAdapter();
}

/** @noRailsEquivalent PERMANENT */
export const processAdapterConfig = {
  /** @noRailsEquivalent PERMANENT */
  get adapter(): string | null {
    if (!currentAdapter) return null;
    if (currentAdapter !== nodeAutoRegistered) return "custom";
    return runtime();
  },
};

let nodeAutoRegistered: ProcessAdapter | null = null;

interface NodeStream {
  write(chunk: string): boolean;
  isTTY?: boolean;
  columns?: number;
  rows?: number;
  readableEnded?: boolean;
  destroyed?: boolean;
  _handle?: { setBlocking?(blocking: boolean): unknown } | null;
  pause?(): void;
  setRawMode?(mode: boolean): unknown;
  once(event: string, handler: (...args: unknown[]) => void): void;
  off(event: string, handler: (...args: unknown[]) => void): void;
}

interface NodeProcessLike {
  versions?: { node?: string; bun?: string };
  env: Record<string, string | undefined>;
  argv: string[];
  execArgv: string[];
  cwd(): string;
  chdir(dir: string): void;
  platform: string;
  execPath: string;
  umask(): number;
  pid: number;
  ppid: number;
  getuid?(): number;
  kill(pid: number, signal: number | string): boolean;
  exit(code?: number): never;
  exitCode: number | string | undefined;
  execve?(file: string, args: string[], env: Record<string, string>): never;
  on(event: string, handler: () => void): void;
  prependListener(event: string, handler: () => void): void;
  listenerCount(event: string): number;
  rawListeners(event: string): object[];
  emit(event: string): boolean;
  off(event: string, handler: () => void): void;
  stdout: NodeStream;
  stderr: NodeStream;
  stdin: NodeStream;
  getBuiltinModule?(id: string): unknown;
}

let nodeAttempted = false;

function tryAutoRegisterNode(): boolean {
  if (currentAdapter) return true;
  if (nodeAttempted) return false;
  nodeAttempted = true;
  const proc = (globalThis as { process?: NodeProcessLike }).process;
  if (!proc?.versions?.node) return false;
  const adapter = buildNodeAdapter(proc);
  if (runtime() === "bun") {
    adapter.registerGenerationalLoader = (generationOf) => {
      const bun = (globalThis as { Bun?: BunLike }).Bun!;
      if (bun.semver.order(bun.version, "1.4.0") < 0) {
        throw new NotImplementedError(
          `registerGenerationalLoader() requires Bun >= 1.4.0 (running ${bun.version})`,
        );
      }
      let resolving = false;
      bun.plugin({
        name: "zeitwerk",
        setup(build) {
          build.onResolve(
            { filter: /^(?:\.|\/|file:|[A-Za-z]:[\\/])/ },
            ({ path: specifier, importer }) => {
              if (resolving) return undefined;
              const bare = specifier.replace(/\?.*$/, "");
              const from = importer.replace(/\?.*$/, "");
              let path: string;
              resolving = true;
              try {
                path = bun.resolveSync(
                  bare.startsWith("file:") ? bun.fileURLToPath(bare) : bare,
                  from === "" ? getProcessAdapter().cwd() : getPath().dirname(from),
                );
              } catch {
                return undefined;
              } finally {
                resolving = false;
              }
              const generation = generationOf(path, importer === "" ? undefined : importer);
              if (generation === undefined) return undefined;
              return { path: `${path}?zeitwerk=${generation}` };
            },
          );
        },
      });
    };
  }
  nodeAutoRegistered = adapter;
  registerProcessAdapter(adapter);
  return true;
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function runtime(): "node" | "bun" {
  const { process: proc, Bun } = globalThis as { process?: NodeProcessLike; Bun?: BunLike };
  return (proc ? proc.versions?.bun : Bun) ? "bun" : "node";
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function runtimeVersion(): string {
  const { process: proc, Bun } = globalThis as { process?: NodeProcessLike; Bun?: BunLike };
  return proc?.versions?.bun ?? proc?.versions?.node ?? Bun?.version ?? "";
}

/**
 * `getattr` / `setattr` / `set_noecho` (`vendor/ruby/v3.3.11/ext/io/console/console.c:252-291`)
 * on the terminal behind fd 0. Node exposes termios only through
 * `setRawMode`, which also clears `ICANON`, `ISIG` and `ICRNL` where
 * `set_noecho` clears echo alone, so the flags go through `stty(1)`, whose
 * `-g` form is the saved `conmode`. A failure raises the `SystemCallError`
 * whose `strerror` text `stty` reported, as `rb_syserr_fail` does with the
 * failing call's errno. A Windows console takes `console.c:289` instead,
 * clearing `ENABLE_ECHO_INPUT` alone: Node has only `setRawMode`, which also
 * clears `ENABLE_LINE_INPUT` and `ENABLE_PROCESSED_INPUT`, so while echo is off
 * `read` answers a line at CR with backspace applied, and Ctrl-C runs a
 * `SIGINT` trap or else raises `Interrupt` in the reader, as `ENABLE_PROCESSED_INPUT`
 * delivers it. The saved `conmode` is the string `"echo"` or `"-echo"`, as the
 * POSIX arm's is `stty -g`'s text.
 */
function stty(proc: NodeProcessLike, args: string[]): string {
  const childProcess = proc.getBuiltinModule?.("node:child_process") as
    | {
        spawnSync(
          cmd: string,
          args: string[],
          opts: unknown,
        ): { status: number | null; stdout: unknown; stderr: unknown };
      }
    | undefined;
  if (!proc.stdin.isTTY || childProcess == null) throw new Errno.ENOTTY();
  const result = childProcess.spawnSync("stty", args, {
    stdio: [0, "pipe", "pipe"],
    encoding: "utf8",
  });
  if (result.status === 0) return String(result.stdout).trim();
  const err =
    String(result.stderr ?? "")
      .trim()
      .split(": ")
      .pop() ?? "";
  if (err === "" || err === "Inappropriate ioctl for device") throw new Errno.ENOTTY();
  throw new SystemCallError(err);
}

function buildNodeAdapter(proc: NodeProcessLike): ProcessAdapter {
  const readChunk = (): Promise<string | null> =>
    new Promise<string | null>((resolve, reject) => {
      if (proc.stdin.readableEnded || proc.stdin.destroyed) {
        resolve(null);
        return;
      }
      const onData = (...args: unknown[]) => {
        cleanup();
        const data = args[0];
        resolve(
          typeof data === "string"
            ? data
            : data && typeof (data as { toString(): string }).toString === "function"
              ? (data as { toString(): string }).toString()
              : null,
        );
      };
      const onTerminal = () => {
        cleanup();
        resolve(null);
      };
      const onError = (...args: unknown[]) => {
        cleanup();
        const err = args[0];
        reject(err instanceof Error ? err : new Error(String(err)));
      };
      const cleanup = () => {
        proc.stdin.pause?.();
        proc.stdin.off("data", onData);
        proc.stdin.off("end", onTerminal);
        proc.stdin.off("close", onTerminal);
        proc.stdin.off("error", onError);
      };
      proc.stdin.once("data", onData);
      proc.stdin.once("end", onTerminal);
      proc.stdin.once("close", onTerminal);
      proc.stdin.once("error", onError);
    });
  const consoleMode = () => {
    let echoInput = true;
    let line = "";
    let keys = "";
    const tty = (): void => {
      if (!proc.stdin.isTTY || proc.stdin.setRawMode == null) throw new Errno.ENOTTY();
    };
    const setConsoleMode = (echo: boolean): void => {
      tty();
      proc.stdin.setRawMode!(!echo);
      echoInput = echo;
    };
    return {
      getattr: (): string => {
        tty();
        return echoInput ? "echo" : "-echo";
      },
      setattr: (t: string): void => setConsoleMode(t === "echo"),
      setNoecho: (): void => setConsoleMode(false),
      read: async (): Promise<string | null> => {
        if (echoInput && keys === "") return readChunk();
        for (;;) {
          if (keys === "") {
            const chunk = await readChunk();
            if (chunk == null) {
              const rest = line;
              line = "";
              return rest === "" ? null : rest;
            }
            keys = chunk;
          }
          const c = keys[0];
          keys = keys.slice(1);
          switch (c) {
            case "\r":
            case "\n": {
              if (c === "\r" && keys[0] === "\n") keys = keys.slice(1);
              const answer = `${line}\n`;
              line = "";
              return answer;
            }
            case "\b":
            case "\x7f":
              line = Array.from(line).slice(0, -1).join("");
              break;
            case "\x03":
              line = "";
              if (proc.listenerCount("SIGINT") > 0) proc.emit("SIGINT");
              else throw new Interrupt("");
              break;
            default:
              line += c;
          }
        }
      },
    };
  };
  const windowsConsole = proc.platform === "win32" ? consoleMode() : null;
  const blockingWrite = (
    stream: NodeProcessLike["stdout"],
    fd: number,
  ): ((chunk: string) => boolean) => {
    if (stream._handle?.setBlocking !== undefined) {
      stream._handle.setBlocking(true);
      return (chunk) => stream.write(chunk);
    }
    if (runtime() !== "bun") return (chunk) => stream.write(chunk);
    const fs = proc.getBuiltinModule?.("node:fs") as
      { writeSync(fd: number, buffer: Uint8Array, offset: number): number } | undefined;
    if (fs === undefined) return (chunk) => stream.write(chunk);
    return (chunk) => {
      const bytes = new TextEncoder().encode(chunk);
      for (let offset = 0; offset < bytes.length;) {
        try {
          offset += fs.writeSync(fd, bytes, offset);
        } catch (error) {
          if ((error as { code?: string }).code !== "EAGAIN") throw error;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1);
        }
      }
      return true;
    };
  };
  const stdoutWrite = blockingWrite(proc.stdout, 1);
  const stderrWrite = blockingWrite(proc.stderr, 2);
  let collect: (() => void) | undefined;
  return {
    envSnapshot: () => ({ ...proc.env }),
    argvSnapshot: () => [...proc.argv],
    execArgvSnapshot: () => [...proc.execArgv],
    cwd: () => proc.cwd(),
    chdir: (dir) => proc.chdir(dir),
    platform: () => proc.platform,
    execPath: () => proc.execPath,
    umask: () => proc.umask(),
    pid: () => proc.pid,
    ppid: () => proc.ppid,
    uid: proc.getuid === undefined ? undefined : () => proc.getuid!(),
    kill: (pid, signal) => {
      proc.kill(pid, signal);
    },
    getpgid: (pid) => {
      if (pid === 0) pid = proc.pid;
      try {
        proc.kill(pid, 0);
      } catch (error) {
        if ((error as { code?: unknown }).code !== "EPERM") throw error;
      }
      if (proc.platform === "linux") {
        const { readFileSync } = proc.getBuiltinModule?.("node:fs") as {
          readFileSync(path: string, encoding: "utf8"): string;
        };
        const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
        return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[2]);
      }
      const { execFileSync } = proc.getBuiltinModule?.("node:child_process") as {
        execFileSync(file: string, args: string[], opts: { encoding: "utf8" }): string;
      };
      return Number(execFileSync("ps", ["-o", "pgid=", "-p", String(pid)], { encoding: "utf8" }));
    },
    signo: (name) =>
      (proc.getBuiltinModule?.("node:os") as { constants: { signals: Record<string, number> } })
        .constants.signals[name],
    hostname: () => (proc.getBuiltinModule?.("node:os") as { hostname(): string }).hostname(),
    gc: () => {
      if (collect === undefined) {
        const v8 = proc.getBuiltinModule!("node:v8") as { setFlagsFromString(flags: string): void };
        const vm = proc.getBuiltinModule!("node:vm") as { runInNewContext(code: string): unknown };
        v8.setFlagsFromString("--expose-gc");
        collect = vm.runInNewContext("gc") as () => void;
        v8.setFlagsFromString("--no-expose-gc");
      }
      collect();
    },
    setEnv: (key, value) => {
      if (value === undefined) delete proc.env[key];
      else proc.env[key] = value;
    },
    exit: (code) => proc.exit(code),
    exec: (argv, env) => {
      const childProcess = proc.getBuiltinModule?.("node:child_process") as
        | {
            spawnSync(
              cmd: string,
              args: string[],
              opts: unknown,
            ): { status: number | null; error?: Error & { code?: string } };
          }
        | undefined;
      if (childProcess == null) {
        throw new NotImplementedError("exec() function is unimplemented on this machine");
      }
      if (proc.execve !== undefined) {
        const vars = env ?? proc.env;
        const candidates = argv[0].includes("/")
          ? [argv[0]]
          : (vars.PATH ?? "").split(":").map((dir) => `${dir === "" ? "." : dir}/${argv[0]}`);
        const envp = Object.fromEntries(
          Object.entries(vars).filter((e): e is [string, string] => e[1] != null),
        );
        let failure: { code?: string; errno?: number } = { code: "ENOENT" };
        for (const file of candidates) {
          try {
            proc.execve(file, [...argv], envp);
          } catch (error) {
            const { code } = error as { code?: string };
            if (code === "ENOEXEC") {
              try {
                proc.execve("/bin/sh", ["sh", file, ...argv.slice(1)], envp);
              } catch {
                failure = error as { code?: string; errno?: number };
                break;
              }
            }
            const unusable =
              code === "ENOENT" || code === "EACCES" || code === "ENOTDIR" || code === "ELOOP";
            if (unusable && !argv[0].includes("/")) continue;
            failure = error as { code?: string; errno?: number };
            break;
          }
        }
        const klass = Errno[failure.code as keyof typeof Errno];
        if (klass !== undefined) throw new klass(argv[0]);
        throw new SystemCallError(`Unknown error ${Math.abs(failure.errno ?? 0)} - ${argv[0]}`);
      }
      const result = childProcess.spawnSync(argv[0], argv.slice(1), {
        stdio: "inherit",
        env: env ?? proc.env,
      });
      if (result.error !== undefined) {
        if (result.error.code === "ENOENT") throw new Errno.ENOENT(argv[0]);
        throw new SystemCallError(`${result.error.message} - ${argv[0]}`);
      }
      return proc.exit(result.status ?? 1);
    },
    setExitCode: (code) => {
      proc.exitCode = code;
    },
    setSourceMapsSupport: (enabled) => {
      const nodeModule = proc.getBuiltinModule?.("node:module") as
        { setSourceMapsSupport?(enabled: boolean): void } | undefined;
      try {
        nodeModule?.setSourceMapsSupport?.(enabled);
      } catch (e) {
        if ((e as { code?: unknown }).code !== "ERR_METHOD_NOT_IMPLEMENTED") throw e;
      }
    },
    enableCompileCache: (cacheDir) => {
      const nodeModule = proc.getBuiltinModule?.("node:module") as
        { enableCompileCache?(cacheDir: string): unknown } | undefined;
      nodeModule?.enableCompileCache?.(cacheDir);
    },
    registerGenerationalLoader: (generationOf) => {
      const nodeModule = proc.getBuiltinModule?.("node:module") as
        { registerHooks?(hooks: ModuleHooks): unknown } | undefined;
      if (nodeModule?.registerHooks === undefined) {
        throw new NotImplementedError("registerHooks() function is unimplemented on this machine");
      }
      nodeModule.registerHooks({
        resolve(specifier, context, nextResolve) {
          const resolved = nextResolve(specifier, context);
          if (!resolved.url.startsWith("file:")) return resolved;
          let importer: string | undefined;
          if (context.parentURL?.startsWith("file:")) {
            const { search } = new URL(context.parentURL);
            importer = `${getPath().fileURLToPath!(context.parentURL)}${search}`;
          }
          const generation = generationOf(getPath().fileURLToPath!(resolved.url), importer);
          if (generation === undefined) return resolved;
          const url = new URL(resolved.url);
          url.searchParams.set("zeitwerk", String(generation));
          return { ...resolved, url: url.href };
        },
      });
    },
    signalListeners: (name) =>
      proc.rawListeners(name).map((listener) => ({ once: "listener" in listener })),
    onExit: (handler) => {
      proc.prependListener("exit", handler);
    },
    onSignal: (name, handler, prepend = false) => {
      if (prepend) proc.prependListener(name, handler);
      else proc.on(name, handler);
      return () => {
        proc.off(name, handler);
      };
    },
    stdout: {
      write: stdoutWrite,
      get isTTY() {
        return Boolean(proc.stdout.isTTY);
      },
      get columns() {
        return proc.stdout.columns;
      },
      get rows() {
        return proc.stdout.rows;
      },
    },
    stderr: {
      write: stderrWrite,
      get isTTY() {
        return Boolean(proc.stderr.isTTY);
      },
      get columns() {
        return proc.stderr.columns;
      },
      get rows() {
        return proc.stderr.rows;
      },
    },
    stdin: {
      get isTTY() {
        return Boolean(proc.stdin.isTTY);
      },
      getattr: () => (windowsConsole ? windowsConsole.getattr() : stty(proc, ["-g"])),
      setattr: (t) => {
        if (windowsConsole) windowsConsole.setattr(t);
        else stty(proc, [t]);
      },
      setNoecho: () => {
        if (windowsConsole) windowsConsole.setNoecho();
        else stty(proc, ["-echo", "-echoe", "-echok", "-echonl"]);
      },
      read: () => (windowsConsole ? windowsConsole.read() : readChunk()),
    },
  };
}

/**
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function __INTERNAL_resetProcessAdapter_TEST_ONLY(): void {
  currentAdapter = null;
  nodeAutoRegistered = null;
  nodeAttempted = false;
  stdinBuffer = "";
  stdinLineno = 0;
  for (const k of Object.keys(envInternal)) delete envInternal[k];
  argvInternal.length = 0;
  prognameInternal = "";
  rbArgvInternal.length = 0;
}

tryAutoRegisterNode();
