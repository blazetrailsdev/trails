import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { DatabaseTasks } from "../../../lib/tasks/database-tasks.js";
import { Base } from "../../../lib/base.js";

describe("DatabaseTasksRaiseForMultiDbTest", () => {
  let oldConfigurations: ReturnType<typeof Base.configurations>;

  beforeEach(() => {
    oldConfigurations = Base.configurations();
  });

  afterEach(() => {
    Base.configurations(oldConfigurations);
  });

  it("lists every namespaced task as a sentence", () => {
    Base.configurations({
      storyenv: {
        primary: { adapter: "sqlite3", database: "primary.sqlite3" },
        animals: { adapter: "sqlite3", database: "animals.sqlite3" },
        plants: { adapter: "sqlite3", database: "plants.sqlite3" },
      },
    });

    expect(() => DatabaseTasks.raiseForMultiDb("storyenv", { command: "db:migrate" })).toThrow(
      "You're using a multiple database application. To use `db:migrate` you must run the namespaced task with a VERSION. Available tasks are db:migrate:primary, db:migrate:animals, and db:migrate:plants.",
    );
  });

  it("does not raise for a single database", () => {
    Base.configurations({
      storyenv: { primary: { adapter: "sqlite3", database: "primary.sqlite3" } },
    });

    expect(() =>
      DatabaseTasks.raiseForMultiDb("storyenv", { command: "db:migrate" }),
    ).not.toThrow();
  });
});
