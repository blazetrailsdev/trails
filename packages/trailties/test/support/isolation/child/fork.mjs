import { webcrypto } from "node:crypto";
import { closeSync, openSync, readlinkSync, readSync, writeSync } from "node:fs";
import { flushCompileCache } from "node:module";
import { constants } from "node:os";

const { emitWarning } = process;
process.emitWarning = () => {};
const ffi = (await import("node:ffi")).default;
process.emitWarning = emitWarning;

const { functions: libc } = ffi.dlopen(null, {
  _exit: { arguments: ["i32"], return: "void" },
  fork: { arguments: [], return: "i32" },
  madvise: { arguments: ["pointer", "u64", "i32"], return: "i32" },
  pipe: { arguments: ["pointer"], return: "i32" },
  poll: { arguments: ["pointer", "u64", "i32"], return: "i32" },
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
    if (libc.madvise(from, to - from, MADV_DOFORK) === 0) changed++;
  }
  return changed;
}

function fork() {
  const fds = new Int32Array(2);
  for (let attempt = 0; attempt < FORK_ATTEMPTS; attempt++) {
    while (copyPagesOnFork() !== 0);
    libc.pipe(fds);
    const [reader, writer] = fds;
    const pid = libc.fork();
    if (pid === 0) {
      closeSync(writer);
      if (readSync(reader, Buffer.alloc(1)) === 0) libc._exit(1);
      closeSync(reader);
      return 0;
    }
    closeSync(reader);
    const copied = pid > 0 && copyPagesOnFork() === 0;
    if (copied) writeSync(writer, "1");
    closeSync(writer);
    if (copied) return pid;
    if (pid > 0) {
      process.kill(pid, "SIGKILL");
      libc.waitpid(pid, Buffer.alloc(4), 0);
    }
  }
  throw new Error("fork(2) left out a page of the heap");
}

function resumeInChild() {
  libc.uv_loop_fork(ffi.getCurrentEventLoop());
  closeSync(REQUESTS);
  closeSync(REPLIES);
  const pid = Number(readlinkSync("/proc/self"));
  Object.defineProperty(process, "pid", { value: pid, enumerable: true, configurable: true });
  process.reallyExit = (code) => {
    flushCompileCache();
    libc._exit(code ?? 0);
  };
  const words = new Uint32Array(2);
  Math.random = () => {
    webcrypto.getRandomValues(words);
    return ((words[0] >>> 5) * 0x4000000 + (words[1] >>> 6)) / 2 ** 53;
  };
}

const signals = new Map(Object.entries(constants.signals).map(([name, number]) => [number, name]));

export function serveForks() {
  const running = new Map();
  const chunk = Buffer.alloc(65536);
  const pollfd = Buffer.alloc(8);
  const status = Buffer.alloc(4);
  let pending = Buffer.alloc(0);
  writeSync(REPLIES, `${JSON.stringify({ ready: true })}\n`);
  for (;;) {
    pollfd.writeInt32LE(REQUESTS, 0);
    pollfd.writeInt32LE(POLLIN, 4);
    if (libc.poll(pollfd, 1n, running.size === 0 ? -1 : REAP_INTERVAL) > 0) {
      const read = readSync(REQUESTS, chunk);
      if (read === 0) {
        for (const pid of running.keys()) process.kill(pid, "SIGKILL");
        process.exit(0);
      }
      pending = Buffer.concat([pending, chunk.subarray(0, read)]);
      for (let end; (end = pending.indexOf(LINE)) !== -1;) {
        const request = JSON.parse(pending.toString("utf8", 0, end));
        pending = pending.subarray(end + 1);
        const pid = fork();
        if (pid === 0) {
          resumeInChild();
          return request;
        }
        running.set(pid, request.id);
      }
    }
    for (const [pid, id] of running) {
      if (libc.waitpid(pid, status, WNOHANG) !== pid) continue;
      running.delete(pid);
      const raw = status.readInt32LE();
      const signal = signals.get(raw & 0x7f) ?? null;
      const reply = { id, pid, status: signal === null ? (raw >> 8) & 0xff : null, signal };
      writeSync(REPLIES, `${JSON.stringify(reply)}\n`);
    }
  }
}
