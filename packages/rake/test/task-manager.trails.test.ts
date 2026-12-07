import { describe, expect, it } from "vitest";
import { Task } from "../lib/task.js";
import { TestTaskManager as TM } from "./support/task-manager.js";

describe("TaskManager#inNamespace (async block)", () => {
  it("restores the outer scope after an async block that opens a nested namespace", async () => {
    const mgr = new TM();
    await mgr.inNamespace("a", async () => {
      await Promise.resolve();
      await mgr.inNamespace("b", async () => {
        await Promise.resolve();
        mgr.defineTask(Task, "t");
      });
      expect(mgr.currentScope.path).toBe("a");
    });
    expect(mgr.currentScope.path).toBe("");
    expect(mgr.lookup("a:b:t")).not.toBeNull();
  });

  it("restores the outer scope after an async block that rejects", async () => {
    const mgr = new TM();
    await expect(
      mgr.inNamespace("a", async () => {
        await Promise.resolve();
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(mgr.currentScope.path).toBe("");
  });
});
