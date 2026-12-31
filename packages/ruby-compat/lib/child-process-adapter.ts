import { env as processEnv } from "./process-adapter.js";
import { Errno } from "./errno.js";
import { File } from "./file.js";
import { IOError } from "./io-error.js";
import { PipeIO, STDERR, STDOUT, type IO } from "./io.js";
import { syncBuiltinLoader } from "./fs-adapter.js";

export interface SpawnSyncOptions {
  input?: string | Uint8Array;
  env?: Record<string, string | undefined>;
  encoding?: "utf8" | "utf-8";
  cwd?: string;
  timeout?: number;
  out?: string;
  in?: string;
  inheritStdin?: boolean;
}

export interface SpawnSyncResult {
  status: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  error?: Error;
}

/**
 * What `waitpid(2)` reports for a child (`rb_process_status_wait`,
 * `vendor/ruby/v3.3.11/process.c:1198`): `pid` is `null` when the child was
 * never spawned, `status` its exit status and `null` when it did not exit, and
 * `error` what the spawn failed with.
 *
 * @noRailsEquivalent PERMANENT
 */
export interface WaitStatus {
  pid: number | null;
  status: number | null;
  signal: string | null;
  error?: Error;
}

/**
 * The redirects and attributes `Kernel#spawn` takes
 * (`rb_execarg_addopt`, `vendor/ruby/v3.3.11/process.c:2041`).
 *
 * @noRailsEquivalent PERMANENT
 */
export interface SpawnOptions {
  out?: string | [path: string, mode: string];
  err?: string | [path: string, mode: string];
  pgroup?: boolean;
  chdir?: string;
}

export interface ChildProcessAdapter {
  fork?(
    entry: string,
    env: Record<string, string | undefined>,
    message: (message: unknown) => void,
    exit: (status: WaitStatus) => void,
  ): number;
  clusterFork?(
    entry: string,
    env: Record<string, string | undefined>,
    listening: () => void,
    exit: (status: WaitStatus) => void,
    message?: (message: unknown) => void,
  ): number;
  spawnSync(cmd: string, args: string[], options?: SpawnSyncOptions): SpawnSyncResult;
  /**
   * Starts the child without waiting for it and answers its pid, as
   * `rb_f_spawn` does (`vendor/ruby/v3.3.11/process.c:4808`), once the child is
   * spawned; it rejects with the `Errno` the one exec attempt failed with
   * (`rb_syserr_fail_str`), which Node reports only asynchronously; `exit` is called once it
   * is waited for. `command` and `args` are as {@link system} takes
   * them. `options.out` / `options.err` is a filename opened truncated
   * (`process.c:1985`), once where both name it (`run_exec_open`), or a filename and its open mode
   * (`process.c:2051-2064`); `options.err` `[":child", ":out"]` is the child's own stdout
   * (`process.c:2053-2057`). `options.pgroup` `true` puts the child in a new
   * process group of its own (`process.c:2069-2078`), and `options.chdir` is the
   * directory it starts in (`process.c:2202-2210`).
   */
  spawn?(
    command: string,
    env: Record<string, string | undefined>,
    args: string[] | null,
    options: SpawnOptions,
    exit: (status: WaitStatus) => void,
  ): Promise<number>;
  /**
   * Runs the child with the parent's stdio and resolves once it is waited for.
   * With no `args`, `command` is a command line for `/bin/sh -c` (`proc_exec_sh`,
   * `vendor/ruby/v3.3.11/process.c:1788`); with `args` it is the program, exec'd
   * with that argv and no shell (`proc_exec_cmd`, `process.c:1741`). `options.out`
   * is `out: filename`: stdout opened on that file, truncated (`process.c:1985`),
   * or `out: io`: stdout dup2'd from that IO (`check_exec_redirect_fd`,
   * `process.c:1963-1968`). An {@link IO.pipe} end has no descriptor, so the
   * child's stdout is pumped into its in-process buffer, and bytes written after
   * the pipe closes are dropped, as the child's SIGPIPE would lose them.
   * `options.err` is the same for stderr (`check_exec_redirect`,
   * `process.c:2009`). A stream with no redirect is {@link STDOUT} or
   * {@link STDERR} at its current descriptor, which {@link IO.reopen} moves.
   */
  system?(
    command: string,
    env: Record<string, string | undefined>,
    args?: string[] | null,
    options?: { out?: string | IO; err?: string | IO },
    argv0?: string | null,
  ): Promise<WaitStatus>;
  /**
   * Runs `command` through `/bin/sh -c`, or with no `args` the program `command`
   * exec'd with that argv and no shell, with stdout and stderr on one pipe,
   * as `Open3.popen2e` wires them (`vendor/ruby/v3.3.11/lib/open3.rb:508-523`),
   * and a stdin pipe closed at once (`open3.rb:928`), and resolves with what
   * it wrote.
   */
  capture2e?(
    command: string,
    env: Record<string, string | undefined>,
    args?: string[] | null,
  ): Promise<[output: string, status: WaitStatus]>;
  /**
   * Runs the child with stdin, stdout and stderr on three pipes, as
   * `Open3.popen3` wires them (`vendor/ruby/v3.3.11/lib/open3.rb:218-235`),
   * writes `stdinData` to stdin and closes it (`open3.rb:670-675`), and
   * resolves with what it wrote to each. Stdout is a String when its bytes are
   * valid UTF-8, and otherwise those bytes: Ruby's `o.read` keeps the bytes of
   * a String whose encoding is broken (`vendor/ruby/v3.3.11/lib/open3.rb:665`),
   * and a JS string cannot hold them. With no `args`, `command` is a command
   * line for `/bin/sh -c`; with `args` it is the program, exec'd with that argv
   * and no shell, as {@link ChildProcessAdapter.system} spawns it. `chdir`
   * is the `chdir:` option (`vendor/ruby/v3.3.11/process.c:2215-2221`): the
   * directory the child starts in.
   */
  capture3?(
    command: string,
    env: Record<string, string | undefined>,
    args: string[] | null,
    stdinData: string | Uint8Array,
    chdir?: string,
  ): Promise<[stdout: string | Uint8Array, stderr: string, status: WaitStatus]>;
  /**
   * Spawns the child with stdin, stdout and stderr on three pipes, as
   * `Open3.popen3` wires them (`vendor/ruby/v3.3.11/lib/open3.rb:218-235`):
   * what is written to `inR`'s writer reaches the child's stdin once that
   * writer closes, and the child's stdout and stderr are written to `outW` and
   * `errW` as they arrive, each closed when the child exits. Resolves once the
   * child is spawned, with `error` what the spawn failed with, and `wait` its
   * status once it is waited for. `chdir` is as {@link capture3} takes it.
   */
  popen3?(
    command: string,
    env: Record<string, string | undefined>,
    args: string[] | null,
    chdir: string | undefined,
    inR: PipeIO,
    outW: PipeIO,
    errW: PipeIO,
  ): Promise<{ error?: Error; wait: Promise<WaitStatus> }>;
  /**
   * Runs `command` with `args` as its argv and no shell, as `IO.popen` execs
   * an Array command (`rb_io_popen`, `vendor/ruby/v3.3.11/io.c:7968-7983`),
   * with stdin inherited, stdout on a pipe and stderr on the `err` descriptor
   * (inherited when `null`, stdout when `"out"`), writes any `stdinData` to
   * a stdin pipe, and resolves with what it wrote to stdout. `chdir` is as
   * {@link capture3} takes it.
   */
  popen?(
    command: string,
    args: string[],
    env: Record<string, string | undefined>,
    err: number | "out" | null,
    stdinData?: string | Uint8Array,
    chdir?: string,
  ): Promise<[stdout: Uint8Array, status: WaitStatus]>;
  /**
   * Spawns `command` as {@link popen} does, with stdout written to `outW` as it
   * arrives (and stderr too when `err` is `"out"`), `outW` closed when the
   * child exits. Resolves once the child is spawned, with its `pid`, `error`
   * what the spawn failed with, and `wait` its status once it exits: the live
   * pipe `rb_io_popen` yields to a block (`vendor/ruby/v3.3.11/io.c:8006-8023`).
   * A child still writing after `outW`'s reader closes has its stdout closed,
   * as a write to a pipe with no reader raises `SIGPIPE`.
   */
  popenStream?(
    command: string,
    args: string[],
    env: Record<string, string | undefined>,
    err: number | "out" | null,
    outW: PipeIO,
    chdir?: string,
    stdin?: "inherit" | "ignore",
  ): Promise<{ pid: number | null; error?: Error; wait: Promise<WaitStatus> }>;
}

const registry = new Map<string, ChildProcessAdapter>();
let currentAdapterName: string | null = null;
let resolved: ChildProcessAdapter | null = null;

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function registerChildProcessAdapter(name: string, adapter: ChildProcessAdapter): void {
  registry.set(name, adapter);
  if (name === currentAdapterName) resolved = null;
}

let nodeAttempted = false;

/** @noRailsEquivalent PERMANENT */
interface NodeProcess {
  versions?: { node?: string };
}

function nodeProcess(): NodeProcess | undefined {
  return (globalThis as { process?: NodeProcess }).process;
}

type NodeSpawnSyncResult = {
  status: number | null;
  signal: string | null;
  stdout: unknown;
  stderr: unknown;
  error?: Error;
};

type NodeReadable = {
  setEncoding(encoding: string): void;
  destroy(): void;
  on(event: "data", listener: ((chunk: string) => void) | ((chunk: Uint8Array) => void)): void;
};

type NodeChild = {
  pid?: number;
  stdin: {
    end(data?: string | Uint8Array): void;
    on(event: "error", listener: () => void): void;
  } | null;
  stdout: NodeReadable | null;
  stderr: NodeReadable | null;
  on(event: "error", listener: (error: Error) => void): void;
  on(event: "close", listener: (code: number | null, signal: string | null) => void): void;
  on(event: "spawn", listener: () => void): void;
};

type NodeChildProcess = {
  fork: (
    modulePath: string,
    args: string[],
    opts?: unknown,
  ) => {
    pid?: number;
    on(event: "message", listener: (message: unknown) => void): void;
    on(event: "exit", listener: (code: number | null, signal: string | null) => void): void;
  };
  spawnSync: (cmd: string, args: string[], opts?: unknown) => NodeSpawnSyncResult;
  spawn: (cmd: string, args: string[], opts?: unknown) => NodeChild;
};

function spawnChild(
  cp: NodeChildProcess,
  file: string,
  args: string[],
  env: Record<string, string | undefined>,
  stdio: unknown,
  read: ((chunk: string) => void) | { bytes: (chunk: Uint8Array) => void },
  input?: string | Uint8Array,
  readErr?: ((chunk: string) => void) | { bytes: (chunk: Uint8Array) => void },
  cwd?: string,
  argv0?: string,
): Promise<WaitStatus> {
  return new Promise((resolve) => {
    const child = cp.spawn(file, args, { env, stdio, cwd, argv0 });
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
    if (typeof read === "function") {
      child.stdout?.setEncoding("utf8");
      child.stdout?.on("data", read);
    } else {
      child.stdout?.on("data", read.bytes);
    }
    if (typeof readErr === "function") {
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", readErr);
    } else if (readErr !== undefined) {
      child.stderr?.on("data", readErr.bytes);
    }
    child.on("error", (error) =>
      resolve({ pid: child.pid ?? null, status: null, signal: null, error }),
    );
    child.on("close", (status, signal) => resolve({ pid: child.pid ?? null, status, signal }));
  });
}

type NodeCluster = {
  schedulingPolicy: number;
  readonly SCHED_NONE: number;
  setupPrimary(settings: { exec: string; args: string[] }): void;
  fork(env: Record<string, string | undefined>): {
    process: { pid?: number };
    on(event: "listening", listener: () => void): void;
    on(event: "message", listener: (message: unknown) => void): void;
    on(event: "exit", listener: (code: number | null, signal: string | null) => void): void;
  };
};

function wrap(cp: NodeChildProcess, cluster?: NodeCluster): ChildProcessAdapter {
  let forked = false;
  return {
    clusterFork(entry, env, listening, exit, message) {
      if (!forked && processEnv.NODE_CLUSTER_SCHED_POLICY == null) {
        cluster!.schedulingPolicy = cluster!.SCHED_NONE;
      }
      forked = true;
      cluster!.setupPrimary({ exec: entry, args: [] });
      const worker = cluster!.fork(env);
      const pid = worker.process.pid!;
      worker.on("listening", listening);
      if (message !== undefined) worker.on("message", message);
      worker.on("exit", (code, signal) => exit({ pid, status: code, signal }));
      return pid;
    },
    fork(entry, env, message, exit) {
      const child = cp.fork(entry, [], { env, stdio: ["inherit", "inherit", "inherit", "ipc"] });
      const pid = child.pid!;
      child.on("message", message);
      child.on("exit", (code, signal) => exit({ pid, status: code, signal }));
      return pid;
    },
    spawn(command, env, args, options, exit) {
      const open = (redirect: string | [path: string, mode: string]): File =>
        typeof redirect === "string" ? File.open(redirect, "w") : File.open(...redirect);
      const out = options.out != null ? open(options.out) : null;
      const errIsChildOut = Array.isArray(options.err) && options.err[0] === ":child";
      let err: File | null = null;
      let child: NodeChild;
      const [file, argv] = args == null ? ["/bin/sh", ["-c", command]] : [command, args];
      const sysFail = (error: Error): Error => {
        const code = (error as { code?: string }).code ?? "";
        const errno = (Errno as unknown as Record<string, new (m: string) => Error>)[code];
        return errno ? new errno(command) : error;
      };
      try {
        err =
          options.err == null
            ? null
            : options.err === options.out || errIsChildOut
              ? out
              : open(options.err);
        try {
          child = cp.spawn(file, argv, {
            env,
            stdio: [
              "inherit",
              out?.fileno() ?? "inherit",
              err?.fileno() ?? (errIsChildOut ? 1 : "inherit"),
            ],
            detached: options.pgroup === true,
            cwd: options.chdir,
          });
        } catch (error) {
          throw sysFail(error as Error);
        }
      } finally {
        out?.close();
        if (err !== out) err?.close();
      }
      return new Promise<number>((resolve, reject) => {
        child.on("error", (error) => {
          if (child.pid !== undefined) return;
          reject(sysFail(error));
        });
        child.on("spawn", () => {
          const pid = child.pid!;
          child.on("close", (status, signal) => exit({ pid, status, signal }));
          resolve(pid);
        });
      });
    },
    spawnSync(cmd, args, options) {
      const outFile = options?.out != null ? File.open(options.out, "w") : null;
      const inFile = options?.in != null ? File.open(options.in, "r") : null;
      let result: NodeSpawnSyncResult;
      try {
        result = cp.spawnSync(cmd, args, {
          input: options?.input,
          env: options?.env ?? { ...processEnv },
          encoding: options?.encoding ?? "utf8",
          cwd: options?.cwd,
          ...(options?.timeout != null ? { timeout: options.timeout, killSignal: "SIGKILL" } : {}),
          ...(outFile !== null || inFile !== null || options?.inheritStdin
            ? {
                stdio: [
                  options?.inheritStdin ? "inherit" : (inFile?.fileno() ?? "pipe"),
                  outFile?.fileno() ?? "pipe",
                  "pipe",
                ],
              }
            : {}),
        });
      } finally {
        outFile?.close();
        inFile?.close();
      }
      return {
        status: result.status,
        signal: result.signal,
        stdout: typeof result.stdout === "string" ? result.stdout : String(result.stdout ?? ""),
        stderr: typeof result.stderr === "string" ? result.stderr : String(result.stderr ?? ""),
        error: result.error,
      };
    },
    system(command, env, args, options, argv0) {
      const opened: File[] = [];
      const redirect = (target: string | IO | undefined, inherited: IO) => {
        let io: IO;
        if (typeof target === "string") {
          const file = File.open(target, "w");
          opened.push(file);
          io = file;
        } else {
          io = target ?? inherited;
        }
        const pipe = io instanceof PipeIO ? io : null;
        const read = {
          bytes: (chunk: Uint8Array) => {
            try {
              pipe?.write(chunk);
            } catch (error) {
              if (!(error instanceof Errno.EPIPE || error instanceof IOError)) throw error;
            }
          },
        };
        return { stdio: pipe ? "pipe" : io.isClosed() ? "inherit" : io.fileno(), read };
      };
      const out = redirect(options?.out, STDOUT);
      const err = redirect(options?.err, STDERR);
      const stdio = ["inherit", out.stdio, err.stdio];
      const status =
        args == null
          ? spawnChild(cp, "/bin/sh", ["-c", command], env, stdio, out.read, undefined, err.read)
          : spawnChild(
              cp,
              command,
              args,
              env,
              stdio,
              out.read,
              undefined,
              err.read,
              undefined,
              argv0 ?? undefined,
            );
      return status.finally(() => {
        for (const file of opened) file.close();
      });
    },
    async capture2e(command, env, args) {
      let output = "";
      const read = (chunk: string): void => {
        output += chunk;
      };
      const status =
        args == null
          ? await spawnChild(
              cp,
              "/bin/sh",
              ["-c", 'exec 2>&1; eval "$1"', "sh", command],
              env,
              ["pipe", "pipe", "ignore"],
              read,
            )
          : await spawnChild(cp, command, args, env, ["pipe", "pipe", "pipe"], read, "", read);
      return [output, status];
    },
    async capture3(command, env, args, stdinData, chdir) {
      const stdoutChunks: Uint8Array[] = [];
      let stderr = "";
      const [file, argv] = args == null ? ["/bin/sh", ["-c", command]] : [command, args];
      const status = await spawnChild(
        cp,
        file,
        argv,
        env,
        ["pipe", "pipe", "pipe"],
        { bytes: (chunk) => stdoutChunks.push(chunk) },
        stdinData,
        (chunk) => {
          stderr += chunk;
        },
        chdir,
      );
      const bytes = new Uint8Array(stdoutChunks.reduce((n, c) => n + c.length, 0));
      let offset = 0;
      for (const chunk of stdoutChunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      let stdout: string | Uint8Array;
      try {
        stdout = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      } catch {
        stdout = bytes;
      }
      return [stdout, stderr, status];
    },
    popen3(command, env, args, chdir, inR, outW, errW) {
      const [file, argv] = args == null ? ["/bin/sh", ["-c", command]] : [command, args];
      const child = cp.spawn(file, argv, { env, stdio: ["pipe", "pipe", "pipe"], cwd: chdir });
      const pump = (w: PipeIO) => (chunk: Uint8Array) => {
        try {
          w.write(chunk);
        } catch (error) {
          if (!(error instanceof Errno.EPIPE)) throw error;
        }
      };
      child.stdin?.on("error", () => {});
      child.stdout?.on("data", pump(outW));
      child.stderr?.on("data", pump(errW));
      void inR.readAsync().then(
        (data) => child.stdin?.end(data),
        () => child.stdin?.end(),
      );
      const wait = new Promise<WaitStatus>((resolve) => {
        child.on("error", (error) => {
          outW.close();
          errW.close();
          resolve({ pid: child.pid ?? null, status: null, signal: null, error });
        });
        child.on("close", (status, signal) => {
          outW.close();
          errW.close();
          resolve({ pid: child.pid ?? null, status, signal });
        });
      });
      return new Promise((resolve) => {
        child.on("spawn", () => resolve({ wait }));
        child.on("error", (error) => resolve({ error, wait }));
      });
    },
    popenStream(command, args, env, err, outW, chdir, stdin = "inherit") {
      const child = cp.spawn(command, args, {
        env,
        stdio: [
          stdin,
          "pipe",
          err === "out" ? "pipe" : (err ?? (STDERR.isClosed() ? "inherit" : STDERR.fileno())),
        ],
        cwd: chdir,
      });
      const pump = (chunk: Uint8Array) => {
        try {
          outW.write(chunk);
        } catch (error) {
          if (!(error instanceof Errno.EPIPE)) throw error;
          child.stdout?.destroy();
          child.stderr?.destroy();
        }
      };
      child.stdout?.on("data", pump);
      if (err === "out") child.stderr?.on("data", pump);
      const wait = new Promise<WaitStatus>((resolve) => {
        child.on("error", (error) => {
          outW.close();
          resolve({ pid: child.pid ?? null, status: null, signal: null, error });
        });
        child.on("close", (status, signal) => {
          outW.close();
          resolve({ pid: child.pid ?? null, status, signal });
        });
      });
      return new Promise((resolve) => {
        child.on("spawn", () => resolve({ pid: child.pid ?? null, wait }));
        child.on("error", (error) => resolve({ pid: child.pid ?? null, error, wait }));
      });
    },
    async popen(command, args, env, err, stdinData, chdir) {
      const chunks: Uint8Array[] = [];
      const sink = { bytes: (chunk: Uint8Array) => chunks.push(chunk) };
      const status = await spawnChild(
        cp,
        command,
        args,
        env,
        [
          stdinData === undefined ? "inherit" : "pipe",
          "pipe",
          err === "out" ? "pipe" : (err ?? (STDERR.isClosed() ? "inherit" : STDERR.fileno())),
        ],
        sink,
        stdinData,
        err === "out" ? sink : undefined,
        chdir,
      );
      const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      return [bytes, status];
    },
  };
}

function tryAutoRegisterNode(): boolean {
  if (registry.has("node")) return true;
  if (nodeAttempted) return false;
  nodeAttempted = true;
  try {
    const proc = nodeProcess();
    if (proc === undefined || !proc.versions?.node) {
      return false;
    }
    const req = syncBuiltinLoader();
    if (!req) return false;
    registry.set(
      "node",
      wrap(req("node:child_process") as NodeChildProcess, req("node:cluster") as NodeCluster),
    );
    return true;
  } catch {
    return false;
  }
}

function resolve(): ChildProcessAdapter {
  if (resolved) return resolved;
  const name = currentAdapterName;
  if (name) {
    const reg = registry.get(name);
    if (!reg) throw new Error(`Child-process adapter "${name}" is not registered.`);
    resolved = reg;
    return reg;
  }
  if (tryAutoRegisterNode()) {
    resolved = registry.get("node")!;
    return resolved;
  }
  throw new Error(
    "No child-process adapter configured. Under ESM, import '@blazetrails/activesupport/node' from your entry point; otherwise set ActiveSupport.childProcessAdapter or register a custom adapter.",
  );
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function getChildProcess(): ChildProcessAdapter {
  return resolve();
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export async function getChildProcessAsync(): Promise<ChildProcessAdapter> {
  return resolve();
}

/** @noRailsEquivalent PERMANENT */
export const childProcessAdapterConfig = {
  /** @noRailsEquivalent PERMANENT */
  get adapter(): string | null {
    return currentAdapterName;
  },
  /** @noRailsEquivalent PERMANENT */
  set adapter(name: string | null) {
    currentAdapterName = name;
    resolved = null;
  },
};
