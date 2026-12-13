import * as fs from "node:fs";
import * as path from "node:path";
import { buildViews, type BuildViewsOptions, type BuildViewsResult } from "./build-views.js";

export interface WatchViewsOptions extends BuildViewsOptions {
  onRebuild?: (event: {
    kind: "initial" | "change";
    trigger?: string;
    result: BuildViewsResult;
  }) => void;
  onError?: (err: Error, trigger?: string) => void;
  debounceMs?: number;
}

export interface WatchHandle {
  close(): void;
}

export async function watchViews(opts: WatchViewsOptions = {}): Promise<WatchHandle> {
  const cwd = opts.cwd ?? process.cwd();
  const viewsDir = path.resolve(cwd, opts.viewsDir ?? "app/views");
  const debounceMs = opts.debounceMs ?? 50;

  const built = new Map<string, string | null>();
  const read = async (name: string): Promise<string | null> => {
    try {
      return await fs.promises.readFile(path.join(viewsDir, name), "utf8");
    } catch (err) {
      if ((err as { code?: string }).code === "ENOENT") return null;
      throw err;
    }
  };
  const mtimeOf = async (name: string): Promise<number | null> => {
    try {
      return (await fs.promises.stat(path.join(viewsDir, name))).mtimeMs;
    } catch (err) {
      if ((err as { code?: string }).code === "ENOENT") return null;
      throw err;
    }
  };
  const runBuild = async (
    trigger?: string,
    kind: "initial" | "change" = "change",
    changed: readonly string[] = [],
  ) => {
    try {
      const before = await Promise.all(changed.map((name) => mtimeOf(name)));
      for (const name of changed) built.set(name, await read(name));
      const result = await buildViews(opts);
      const now = new Date();
      for (const [i, name] of changed.entries()) {
        if (before[i] === null || (await mtimeOf(name)) !== before[i]) continue;
        await fs.promises.utimes(path.join(viewsDir, name), now, now);
      }
      opts.onRebuild?.({ kind, trigger, result });
    } catch (err) {
      for (const name of changed) built.delete(name);
      opts.onError?.(err instanceof Error ? err : new Error(String(err)), trigger);
    }
  };

  const { Template } = await import("@blazetrails/actionview");
  let building = runBuild(undefined, "initial");
  await building;
  await fs.promises.mkdir(viewsDir, { recursive: true });

  let pending: NodeJS.Timeout | null = null;
  let lastTrigger: string | undefined;
  let changed = new Set<string>();

  const tryWatch = (recursive: boolean): fs.FSWatcher =>
    fs.watch(viewsDir, { recursive }, (_event, filename) => {
      onEvent(filename).catch((err: unknown) =>
        opts.onError?.(err instanceof Error ? err : new Error(String(err))),
      );
    });
  const onEvent = async (filename: string | Buffer | null): Promise<void> => {
    if (filename === null) {
      lastTrigger = undefined;
    } else {
      const name = typeof filename === "string" ? filename : String(filename);
      const extension = path.extname(name).slice(1);
      if (!Template.templateHandlerExtensions().includes(extension)) return;
      const trigger = name.split(path.sep).join("/");
      if (built.has(trigger) && (await read(trigger)) === built.get(trigger)) return;
      lastTrigger = trigger;
      changed.add(trigger);
    }
    if (pending !== null) clearTimeout(pending);
    pending = setTimeout(() => {
      pending = null;
      const trig = lastTrigger;
      lastTrigger = undefined;
      const names = [...changed];
      changed = new Set();
      building = building.then(() => runBuild(trig, "change", names));
    }, debounceMs);
  };

  let watcher: fs.FSWatcher;
  try {
    watcher = tryWatch(true);
  } catch {
    watcher = tryWatch(false);
  }
  watcher.on("error", (err) => opts.onError?.(err instanceof Error ? err : new Error(String(err))));

  return {
    close() {
      if (pending !== null) {
        clearTimeout(pending);
        pending = null;
      }
      watcher.close();
    },
  };
}
