import { FileList, Task } from "@blazetrails/rake";
import { describe, expectTypeOf, it } from "vitest";

describe("FileList", () => {
  it("answers paths", async () => {
    const files = new FileList("lib/**/*.ts");
    expectTypeOf(files.toAry()).toEqualTypeOf<unknown[]>();
    expectTypeOf((await files.ext("js")).toAry()).toEqualTypeOf<unknown[]>();
  });
});

describe("Task", () => {
  it("is looked up by name", async () => {
    expectTypeOf(Task.isTaskDefined("build")).toEqualTypeOf<boolean>();
    expectTypeOf((await Task.get("build")).name).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
    Task.get();
  });
});
