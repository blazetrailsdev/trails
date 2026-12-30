import { randomInt, randomUUID, webcrypto } from "node:crypto";
import {
  closeSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  writeSync,
} from "node:fs";
import { flushCompileCache } from "node:module";
import { constants } from "node:os";
import { setImmediate } from "node:timers";

const { emitWarning } = process;
process.emitWarning = () => {};
const ffi = (await import("node:ffi")).default;
process.emitWarning = emitWarning;

const { functions: libc } = ffi.dlopen(null, {
  __errno_location: { arguments: [], return: "pointer" },
  _exit: { arguments: ["i32"], return: "void" },
  fork: { arguments: [], return: "i32" },
  madvise: { arguments: ["pointer", "u64", "i32"], return: "i32" },
  pipe: { arguments: ["pointer"], return: "i32" },
  poll: { arguments: ["pointer", "u64", "i32"], return: "i32" },
  uv_loop_alive: { arguments: ["pointer"], return: "i32" },
  uv_loop_fork: { arguments: ["pointer"], return: "i32" },
  waitpid: { arguments: ["i32", "pointer", "i32"], return: "i32" },
});

const REQUESTS = 3;
const REPLIES = 4;
const MADV_DOFORK = 11;
const POLLIN = 1;
const WNOHANG = 1;
const FORK_ATTEMPTS = 50;
const REAP_INTERVAL = 5;

const TASKS = "/proc/self/task";
const NODE_THREADS = ["DelayedTaskSche", "SignalInspector", "libuv-worker", "node-V8Worker"];
const IDLE_INTERVAL = 100;
const IDLE_CHECKS = 3;
const UNSETTLED = 13;
const ENTROPY_BATCH = 1024;

const errno = libc.__errno_location();

function retry(call) {
  let result;
  do result = call();
  while (result === -1 && ffi.getInt32(errno) === constants.errno.EINTR);
  return result;
}

function check(name, result) {
  if (result < 0) throw new Error(`${name} failed`);
  return result;
}

const smaps = Buffer.allocUnsafeSlow(4 << 20);
const DONT_COPY = Buffer.from(" dc ");
const MAPPING_END = Buffer.from("\nSize:");
const LINE = 10;

function readSmaps() {
  const fd = openSync("/proc/self/smaps", "r");
  try {
    let size = 0;
    for (;;) {
      const read = readSync(fd, smaps, size, smaps.length - size, null);
      if (read === 0) return size;
      size += read;
      if (size === smaps.length) throw new Error("/proc/self/smaps is larger than its buffer");
    }
  } finally {
    closeSync(fd);
  }
}

function copyPagesOnFork() {
  const text = smaps.subarray(0, readSmaps());
  let changed = 0;
  for (let at = 0; (at = text.indexOf(DONT_COPY, at)) !== -1; at++) {
    const flags = text.lastIndexOf(LINE, at) + 1;
    if (!text.subarray(flags, at).includes("VmFlags:")) continue;
    const mapping = text.lastIndexOf(MAPPING_END, flags);
    const [from, to] = /([0-9a-f]+)-([0-9a-f]+) [^\n]*$/
      .exec(text.latin1Slice(Math.max(0, mapping - 512), mapping))
      .slice(1)
      .map((address) => BigInt(`0x${address}`));
    check("madvise(MADV_DOFORK)", libc.madvise(from, to - from, MADV_DOFORK));
    changed++;
  }
  return changed;
}

function fork() {
  const fds = new Int32Array(2);
  for (let attempt = 0; attempt < FORK_ATTEMPTS; attempt++) {
    while (copyPagesOnFork() !== 0);
    check("pipe", libc.pipe(fds));
    const [reader, writer] = fds;
    const pid = check("fork", libc.fork());
    if (pid === 0) {
      running.clear();
      exitInChild();
      closeSync(writer);
      if (readSync(reader, Buffer.alloc(1)) === 0) libc._exit(1);
      closeSync(reader);
      return 0;
    }
    closeSync(reader);
    const copied = copyPagesOnFork() === 0;
    if (copied) writeSync(writer, "1");
    closeSync(writer);
    if (copied) return pid;
    process.kill(pid, "SIGKILL");
    check(
      "waitpid",
      retry(() => libc.waitpid(pid, Buffer.alloc(4), 0)),
    );
  }
  throw new Error("fork(2) left out a page of the heap");
}

function exitInChild() {
  const { emit } = process;
  const exit = (code) => {
    flushCompileCache();
    libc._exit(code ?? 0);
  };
  process.reallyExit = exit;
  process.emit = function (event, ...args) {
    if (event !== "exit") return emit.call(this, event, ...args);
    try {
      emit.call(this, event, ...args);
    } catch (error) {
      process._rawDebug(error);
      exit(process.exitCode || 1);
    }
    exit(process.exitCode ?? args[0]);
  };
}

function exitWhenIdle() {
  const loop = ffi.getCurrentEventLoop();
  let idleFor = 0;
  let announced = false;
  const isAlive = () => {
    idle.unref();
    const alive = libc.uv_loop_alive(loop) !== 0;
    idle.ref();
    if (alive) {
      idleFor = 0;
      announced = false;
    }
    return alive;
  };
  const announce = () => {
    idleFor = 0;
    announced = true;
    process.emit("beforeExit", process.exitCode ?? 0);
    process.nextTick(() => globalThis.queueMicrotask(() => process.nextTick(isAlive)));
  };
  const idle = setInterval(() => {
    setImmediate(() => {
      if (isAlive() || ++idleFor < IDLE_CHECKS) return;
      if (announced) process.exit(process.exitCode ?? UNSETTLED);
      announce();
    }).unref();
  }, IDLE_INTERVAL);
}

function reseedInChild() {
  const words = new Uint32Array(2);
  Math.random = () => {
    webcrypto.getRandomValues(words);
    return ((words[0] >>> 5) * 0x4000000 + (words[1] >>> 6)) / 2 ** 53;
  };
  for (let i = 0; i < ENTROPY_BATCH; i++) {
    randomUUID();
    randomInt(2);
  }
}

function resumeInChild() {
  check("uv_loop_fork", -Math.abs(libc.uv_loop_fork(ffi.getCurrentEventLoop())));
  closeSync(REQUESTS);
  closeSync(REPLIES);
  const pid = Number(readlinkSync("/proc/self"));
  Object.defineProperty(process, "pid", { value: pid, enumerable: true, configurable: true });
  exitWhenIdle();
  reseedInChild();
}

const signals = new Map(Object.entries(constants.signals).map(([name, number]) => [number, name]));

const running = new Map();

function killRunning() {
  for (const pid of running.keys()) process.kill(pid, "SIGKILL");
}

function reap(status) {
  for (const [pid, id] of running) {
    if (check("waitpid", libc.waitpid(pid, status, WNOHANG)) !== pid) continue;
    running.delete(pid);
    const raw = status.readInt32LE();
    const signal = signals.get(raw & 0x7f) ?? null;
    const reply = { id, pid, status: signal === null ? (raw >> 8) & 0xff : null, signal };
    writeSync(REPLIES, `${JSON.stringify(reply)}\n`);
  }
}

function forkForRequest() {
  const chunk = Buffer.alloc(65536);
  const pollfd = Buffer.alloc(8);
  const status = Buffer.alloc(4);
  let pending = Buffer.alloc(0);
  for (;;) {
    pollfd.writeInt32LE(REQUESTS, 0);
    pollfd.writeInt32LE(POLLIN, 4);
    if (
      check(
        "poll",
        retry(() => libc.poll(pollfd, 1n, running.size === 0 ? -1 : REAP_INTERVAL)),
      ) > 0
    ) {
      const read = readSync(REQUESTS, chunk);
      if (read === 0) {
        killRunning();
        process.exit(0);
      }
      pending = Buffer.concat([pending, chunk.subarray(0, read)]);
      for (let end; (end = pending.indexOf(LINE)) !== -1;) {
        const request = JSON.parse(pending.toString("utf8", 0, end));
        pending = pending.subarray(end + 1);
        const pid = fork();
        if (pid === 0) return request;
        running.set(pid, request.id);
      }
    }
    reap(status);
  }
}

export function hasForeignThread() {
  return readdirSync(TASKS).some(
    (task) =>
      Number(task) !== process.pid &&
      !NODE_THREADS.includes(readFileSync(`${TASKS}/${task}/comm`, "latin1").trimEnd()),
  );
}

export function serveForks() {
  while (copyPagesOnFork() !== 0);
  writeSync(REPLIES, `${JSON.stringify({ ready: true })}\n`);
  let request;
  try {
    request = forkForRequest();
  } catch (error) {
    killRunning();
    throw error;
  }
  resumeInChild();
  return request;
}
