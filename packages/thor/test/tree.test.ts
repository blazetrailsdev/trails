import { describe, expect, it } from "vitest";
import { constSet } from "@blazetrails/ruby-compat";
import { capture } from "./support/helper.js";
import { Thor, type ThorClass } from "../lib/thor.js";

class SubApp extends Thor {
  static {
    const klass = this as unknown as ThorClass;
    klass.desc("subcommand1", "A subcommand");
    klass.methodAdded("subcommand1");
  }

  subcommand1() {}
}

class TreeApp extends Thor {
  static {
    const klass = this as unknown as ThorClass;
    klass.desc("command1", "A top level command");
    klass.methodAdded("command1");

    klass.desc("command2", "Another top level command");
    klass.methodAdded("command2");

    constSet(this, "SubApp", SubApp);

    klass.desc("sub", "Subcommands");
    klass.subcommand("sub", SubApp as unknown as ThorClass);
  }

  command1() {}

  command2() {}
}
const treeApp = TreeApp as unknown as ThorClass;

describe("Thor tree command", () => {
  it("prints a tree of all commands", async () => {
    expect(await capture(":stdout", () => treeApp.start(["tree"]))).toMatch(/├─ command1/);
    expect(await capture(":stdout", () => treeApp.start(["tree"]))).toMatch(/├─ command2/);
    expect(await capture(":stdout", () => treeApp.start(["tree"]))).toMatch(/└─ sub/);
    expect(await capture(":stdout", () => treeApp.start(["tree"]))).toMatch(/subcommand1/);
  });

  it("includes command descriptions", async () => {
    expect(await capture(":stdout", () => treeApp.start(["tree"]))).toMatch(/A top level command/);
    expect(await capture(":stdout", () => treeApp.start(["tree"]))).toMatch(
      /Another top level command/,
    );
    expect(await capture(":stdout", () => treeApp.start(["tree"]))).toMatch(/A subcommand/);
  });

  it("doesn't show hidden commands", async () => {
    expect(await capture(":stdout", () => treeApp.start(["tree"]))).not.toMatch(/help/);
  });

  it("shows tree command in help", async () => {
    expect(await capture(":stdout", () => treeApp.start(["help"]))).toMatch(
      /tree.*Print a tree of all available commands/,
    );
  });
});
