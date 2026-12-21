import { File } from "@blazetrails/ruby-compat/file";
import { describe, expect, it } from "vitest";
import { Engine } from "@blazetrails/actioncable/engine";

describe("ActionCable::Engine", () => {
  it("is rooted at the actioncable package, as Rails roots it at the actioncable gem", () => {
    expect(Engine.instance().root()?.toString()).toBe(
      File.expandPath("../../../actioncable", import.meta.dirname),
    );
  });

  it("finds no lib/tasks files under its root", async () => {
    expect(Engine.instance().paths().get("lib/tasks")!.existent()).toEqual([]);
  });
});
