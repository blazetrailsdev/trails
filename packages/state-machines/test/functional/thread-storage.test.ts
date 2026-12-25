import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { ThreadStorage } from "../files/models/thread-storage.js";

describe("ThreadStorageTest", () => {
  let machine: any;

  beforeEach(() => {
    ThreadStorage.flushBang();
    machine = new ThreadStorage();
  });

  it("should not change object id in thread current", async () => {
    await machine.fireStateEvent("start");
    expect(ThreadStorage.store()).toEqual([
      "before_transition",
      "before_around_transition",
      "after_around_transition",
      "after_transition",
    ]);
  });
});
