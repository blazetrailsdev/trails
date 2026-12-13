import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { watchViews } from "../lib/watch-views.js";

function mkScratch(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "trails-tsc-watch-"));
}

function waitFor(pred: () => boolean, timeoutMs = 20_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = (): void => {
      if (pred()) return resolve();
      if (Date.now() - t0 > timeoutMs) return reject(new Error("timeout"));
      setTimeout(tick, 20);
    };
    tick();
  });
}

describe("watchViews", () => {
  it("runs initial build and rebuilds when a .tse file is added", async () => {
    const cwd = mkScratch();
    fs.mkdirSync(path.join(cwd, "app/views"), { recursive: true });
    const events: string[] = [];
    const handle = await watchViews({
      cwd,
      debounceMs: 5,
      onRebuild: ({ kind }) => events.push(kind),
    });
    try {
      await waitFor(() => events.includes("initial"));
      fs.writeFileSync(path.join(cwd, "app/views/home.html.tse"), "<%= name %>");
      await waitFor(() => events.includes("change"));
      expect(fs.existsSync(path.join(cwd, ".trails/views/home.html.tse.ts"))).toBe(true);
    } finally {
      handle.close();
    }
  }, 30_000);

  it("touches a changed template after its module is emitted, once", async () => {
    const cwd = mkScratch();
    fs.mkdirSync(path.join(cwd, "app/views"), { recursive: true });
    const source = path.join(cwd, "app/views/home.html.tse");
    const events: string[] = [];
    const handle = await watchViews({
      cwd,
      debounceMs: 5,
      onRebuild: ({ kind }) => events.push(kind),
    });
    try {
      await waitFor(() => events.includes("initial"));
      fs.writeFileSync(source, "<%= name %>");
      const emitted = path.join(cwd, ".trails/views/home.html.tse.ts");
      await waitFor(
        () => fs.existsSync(emitted) && fs.statSync(source).mtimeMs >= fs.statSync(emitted).mtimeMs,
      );
      await new Promise((resolve) => setTimeout(resolve, 700));
      const settled = events.length;
      await new Promise((resolve) => setTimeout(resolve, 700));
      expect(events).toHaveLength(settled);
    } finally {
      handle.close();
    }
  }, 30_000);

  it("settles when two watchers share the views and the output", async () => {
    const cwd = mkScratch();
    fs.mkdirSync(path.join(cwd, "app/views"), { recursive: true });
    const events: number[] = [];
    const errors: Error[] = [];
    const watch = (watcher: number) =>
      watchViews({
        cwd,
        debounceMs: 5,
        onRebuild: ({ kind }) => kind === "change" && events.push(watcher),
        onError: (error) => errors.push(error),
      });
    fs.writeFileSync(path.join(cwd, "app/views/kept.html.tse"), "kept");
    const handles = [await watch(1), await watch(2)];
    const kept = path.join(cwd, ".trails/views/kept.html.tse.js");
    let missing = 0;
    const served = setInterval(() => !fs.existsSync(kept) && missing++, 1);
    try {
      fs.writeFileSync(path.join(cwd, "app/views/home.html.tse"), "<%= name %>");
      await waitFor(() => events.includes(1) && events.includes(2));
      await new Promise((resolve) => setTimeout(resolve, 700));
      const settled = events.length;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      expect(events).toHaveLength(settled);
      expect(errors).toEqual([]);
      expect(missing).toBe(0);
      expect(fs.existsSync(path.join(cwd, ".trails/views/home.html.tse.js"))).toBe(true);
      expect(
        fs.readdirSync(path.join(cwd, ".trails")).filter((f) => f.startsWith(".views")),
      ).toEqual([]);
    } finally {
      clearInterval(served);
      for (const handle of handles) handle.close();
    }
  }, 30_000);

  it("rebuilds a template of any registered handler", async () => {
    const cwd = mkScratch();
    fs.mkdirSync(path.join(cwd, "app/views"), { recursive: true });
    const source = path.join(cwd, "app/views/feed.html.raw");
    fs.writeFileSync(source, "one");
    const handle = await watchViews({ cwd, debounceMs: 5 });
    const emitted = path.join(cwd, ".trails/views/feed.html.raw.js");
    try {
      expect(fs.readFileSync(emitted, "utf8")).toContain("one");
      fs.writeFileSync(source, "two");
      await waitFor(() => fs.readFileSync(emitted, "utf8").includes("two"));
    } finally {
      handle.close();
    }
  }, 30_000);

  it("rebuilds a template saved again right after its touch", async () => {
    const cwd = mkScratch();
    fs.mkdirSync(path.join(cwd, "app/views"), { recursive: true });
    const source = path.join(cwd, "app/views/home.html.tse");
    const events: string[] = [];
    const handle = await watchViews({
      cwd,
      debounceMs: 5,
      onRebuild: ({ kind }) => events.push(kind),
    });
    try {
      await waitFor(() => events.includes("initial"));
      fs.writeFileSync(source, "<%= name %>");
      await waitFor(() => events.includes("change"));
      fs.writeFileSync(source, "<%= name %>!");
      await waitFor(() => events.filter((kind) => kind === "change").length === 2);
    } finally {
      handle.close();
    }
  }, 30_000);

  it("creates the views dir if missing and surfaces build errors", async () => {
    const cwd = mkScratch();
    fs.symlinkSync(mkScratch(), path.join(cwd, ".trails"));
    const errors: Error[] = [];
    const handle = await watchViews({ cwd, debounceMs: 5, onError: (e) => errors.push(e) });
    try {
      await waitFor(() => errors.length > 0);
      expect(errors[0].message).toMatch(/symlink escape/);
      expect(fs.existsSync(path.join(cwd, "app/views"))).toBe(true);
    } finally {
      handle.close();
    }
  });
});
