import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { getOsAsync } from "@blazetrails/ruby-compat/os-adapter";
import { Process } from "@blazetrails/ruby-compat/process";
import { RUN_TOKEN_ENV, STALE_DB_AGE_MS } from "./run-token.js";
import { activeLane } from "./connection.js";

export { RUN_TOKEN_ENV };

const DB_FILE_SUFFIXES = ["", "-wal", "-shm"] as const;

export function unlinkDbFiles(base: string): void {
  for (const suffix of DB_FILE_SUFFIXES) {
    try {
      File.delete(base + suffix);
    } catch {}
  }
}

const cleanupG = globalThis as typeof globalThis & { __arDbCleanupPaths?: Set<string> };

export async function registerDbFileCleanupOnExit(base: string): Promise<void> {
  const registered = (cleanupG.__arDbCleanupPaths ??= new Set<string>());
  if (registered.has(base)) return;
  registered.add(base);
  try {
    process.on("exit", () => unlinkDbFiles(base));
  } catch (error) {
    registered.delete(base);
    throw error;
  }
}

export const TEMP_DB_PREFIX = "ar-test-";

async function tempDbEntries(): Promise<string[]> {
  try {
    return Dir.children(await tmpRoot()).filter((name) => name.startsWith(TEMP_DB_PREFIX));
  } catch {
    return [];
  }
}

function unlinkQuietly(target: string): void {
  try {
    File.delete(target);
  } catch {}
}

export async function sweepRunDbFiles(runToken: string): Promise<void> {
  const root = await tmpRoot();
  const stamp = `-${runToken}`;
  for (const name of (await tempDbEntries()).filter((name) => name.includes(stamp))) {
    unlinkQuietly(File.join(root, name));
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    Process.kill(0, pid);
    return true;
  } catch (error) {
    return !(error instanceof Errno.ESRCH);
  }
}

function workerDbPrefix(runToken: string): string {
  return `${TEMP_DB_PREFIX}worker-${runToken}-`;
}

export async function sweepExitedWorkerDbFiles(runToken: string): Promise<void> {
  const root = await tmpRoot();
  const prefix = workerDbPrefix(runToken);
  for (const name of await tempDbEntries()) {
    if (!name.startsWith(prefix)) continue;
    const pid = parseInt(name.slice(prefix.length), 10);
    if (pid !== Process.pid && isProcessAlive(pid)) continue;
    unlinkQuietly(File.join(root, name));
  }
}

export async function sweepStaleDbFiles(): Promise<void> {
  const root = await tmpRoot();
  const cutoff = Date.now() - STALE_DB_AGE_MS;
  for (const name of await tempDbEntries()) {
    const target = File.join(root, name);
    try {
      if (File.mtime(target).getTime() >= cutoff) continue;
    } catch {
      continue;
    }
    unlinkQuietly(target);
  }
}

export const TEMPLATE_PATH_ENV = "AR_TEST_TEMPLATE_PATH";
export const WORKER_DB_ENV = "AR_TEST_WORKER_DB";

export function isSqliteRun(): boolean {
  return activeLane() === "sqlite";
}

async function tmpRoot(): Promise<string> {
  return (await getOsAsync()).tmpdir();
}

export async function templatePathFor(runToken: string): Promise<string> {
  return File.join(await tmpRoot(), `ar-test-template-${runToken}.sqlite`);
}

const g = globalThis as typeof globalThis & { __arWorkerDbPath?: string };

export async function ensureWorkerClone(): Promise<string | null> {
  if (g.__arWorkerDbPath) return g.__arWorkerDbPath;

  const template = process.env[TEMPLATE_PATH_ENV];
  if (!template || !isSqliteRun()) return null;

  const runToken = process.env[RUN_TOKEN_ENV] ?? "x";
  const slot = process.env.VITEST_POOL_ID ?? process.env.VITEST_WORKER_ID ?? "1";
  const name = `${workerDbPrefix(runToken)}${Process.pid}-${slot}.sqlite`;
  const dest = File.join(await tmpRoot(), name);

  await sweepExitedWorkerDbFiles(runToken);
  FileUtils.cp(template, dest);
  await registerDbFileCleanupOnExit(dest);

  g.__arWorkerDbPath = dest;
  return dest;
}
