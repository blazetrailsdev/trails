import { describe, it, expect } from "vitest";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Dependencies } from "../lib/dependencies.js";
import { Executor } from "../lib/executor.js";
import { Reloader } from "../lib/reloader.js";

describe("Reloader (trails)", () => {
  it("runs to_prepare callbacks on prepare!", async () => {
    class AppReloader extends Reloader {}
    const ran: string[] = [];
    AppReloader.toPrepare(() => ran.push("first"));
    AppReloader.toPrepare(() => ran.push("second"));

    expect(ran).toEqual([]);
    await AppReloader.prepareBang();
    expect(ran).toEqual(["first", "second"]);
    await AppReloader.prepareBang();
    expect(ran).toEqual(["first", "second", "first", "second"]);
  });

  it("keeps each subclass's prepare callbacks to itself", async () => {
    class OneReloader extends Reloader {}
    class TwoReloader extends Reloader {}
    const ran: string[] = [];
    OneReloader.toPrepare(() => ran.push("one"));

    await TwoReloader.prepareBang();
    expect(ran).toEqual([]);
    await OneReloader.prepareBang();
    expect(ran).toEqual(["one"]);
  });

  it("awaits an async to_run callback before run! resolves", async () => {
    class AppReloader extends Reloader {}
    AppReloader.check = () => true;
    AppReloader.executor = class extends Executor {};
    const called: string[] = [];
    AppReloader.toRun(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      called.push("run");
    });
    AppReloader.toPrepare(() => called.push("prepare"));

    const instance = await AppReloader.runBang();
    expect(called).toEqual(["run", "prepare"]);
    await instance.completeBang();
    expect(AppReloader.active()).toBe(false);
  });

  it("wrap and reload! await an async to_run callback before the block and prepare!", async () => {
    class AppReloader extends Reloader {}
    AppReloader.check = () => true;
    AppReloader.executor = class extends Executor {};
    const called: string[] = [];
    AppReloader.toRun(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      called.push("run");
    });
    AppReloader.toComplete(() => called.push("complete"));

    await AppReloader.wrap(() => called.push("body"));
    expect(called).toEqual(["run", "body", "complete"]);

    called.length = 0;
    AppReloader.toPrepare(() => called.push("prepare"));
    await AppReloader.reloadBang();
    expect(called).toEqual(["run", "prepare", "complete", "prepare"]);
  });

  it("reload! and wrap await a class_unload! in to_complete after sync run callbacks", async () => {
    class AppReloader extends Reloader {}
    AppReloader.check = () => true;
    AppReloader.executor = class extends Executor {};
    const called: string[] = [];
    AppReloader.toPrepare(() => void called.push("prepare"));
    AppReloader.toComplete(function (this: Reloader) {
      return this.classUnloadBang(() => called.push("unload"));
    });

    await AppReloader.reloadBang();
    expect(called).toEqual(["prepare", "unload", "prepare"]);

    called.length = 0;
    expect(await AppReloader.wrap(() => called.push("body"))).toBe(2);
    expect(called).toEqual(["prepare", "body", "unload"]);

    called.length = 0;
    const raised = AppReloader.wrap(() => {
      throw new Error("bad");
    });
    await expect(raised).rejects.toThrow("bad");
    expect(called).toEqual(["prepare", "unload"]);

    called.length = 0;
    AppReloader.toPrepare(() => {
      throw new Error("bad prepare");
    });
    await expect(AppReloader.wrap(() => {})).rejects.toThrow("bad prepare");
    expect(called).toEqual(["prepare", "unload"]);
  });

  it("run!(reset: true) awaits the lost instance's async to_complete before running", async () => {
    class AppReloader extends Reloader {}
    AppReloader.check = () => true;
    const called: string[] = [];
    AppReloader.toRun(() => called.push("run"));
    AppReloader.toComplete(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      called.push("complete");
    });

    await AppReloader.runBang();
    const instance = await AppReloader.runBang({ reset: true });
    expect(called).toEqual(["run", "complete", "run"]);
    await instance.completeBang();
  });

  it("wrap completes after an async block settles", async () => {
    class AppReloader extends Reloader {}
    AppReloader.check = () => true;
    const called: string[] = [];
    AppReloader.toRun(() => called.push("run"));
    AppReloader.toComplete(() => called.push("complete"));

    await AppReloader.wrap(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      called.push("body");
    });
    expect(called).toEqual(["run", "body", "complete"]);
  });
});

describe("Reloader#requireUnloadLock", () => {
  it("holds the unload lock until the to_prepare blocks have run", async () => {
    const order: string[] = [];
    class LockExecutor extends Executor {}
    LockExecutor.registerHook(
      {
        run: () => Dependencies.interlock.startRunning(),
        complete: () => Dependencies.interlock.doneRunning(),
      },
      { outer: true },
    );
    class AppReloader extends Reloader {}
    AppReloader.executor = LockExecutor;
    let updated = true;
    AppReloader.check = () => updated;
    AppReloader.toRun(function (this: Reloader) {
      return this.classUnloadBang(() => {
        updated = false;
        order.push("unload");
      });
    });
    AppReloader.toPrepare(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push("prepare");
    });

    const first = new Thread(() => AppReloader.wrap(() => void order.push("first")));
    await new Promise((resolve) => setTimeout(resolve, 1));
    const second = new Thread(() => AppReloader.wrap(() => void order.push("second")));
    await first.join();
    await second.join();

    expect(order.slice(0, 2)).toEqual(["unload", "prepare"]);
    expect(order.slice(2).sort()).toEqual(["first", "second"]);
  });

  it("releases the unload lock when a to_prepare block raises", async () => {
    class AppReloader extends Reloader {}
    AppReloader.check = () => true;
    AppReloader.toRun(function (this: Reloader) {
      return this.classUnloadBang();
    });
    AppReloader.toPrepare(() => {
      throw new Error("bad");
    });
    await expect(AppReloader.wrap(() => {})).rejects.toThrow("bad");
    const held = await Dependencies.interlock.rawState((data) => data.size);
    expect(held).toBe(0);
  });
});
