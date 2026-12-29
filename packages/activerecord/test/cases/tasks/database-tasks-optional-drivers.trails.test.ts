import { describe, expect, it, vi } from "vitest";

vi.mock("@blazetrails/sqlite3", () => {
  throw new Error("Cannot find package '@blazetrails/sqlite3'");
});

describe("DatabaseTasks without a sqlite3 driver", () => {
  it("loads, because no driver is imported until SQLite is used", async () => {
    vi.resetModules();
    const { DatabaseTasks } = await import("../../../lib/tasks/database-tasks.js");
    expect(DatabaseTasks).toBeDefined();
  });
});
