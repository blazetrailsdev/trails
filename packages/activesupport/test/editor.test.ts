import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Editor } from "../lib/editor.js";

describe("EditorTest", () => {
  beforeEach(() => {
    Editor.reset();
  });

  afterEach(() => {
    Editor.reset();
  });

  it("current", () => {
    withEnv({ EDITOR: undefined, TRAILS_EDITOR: undefined }, () => {
      expect(Editor.current()).toBeNull();
    });

    withEnv({ EDITOR: "mate", TRAILS_EDITOR: undefined }, () => {
      expect(Editor.current()!.urlFor("foo.rb", 42)).toEqual(
        "txmt://open?url=file://foo.rb&line=42",
      );
    });

    withEnv({ EDITOR: "mate", TRAILS_EDITOR: "unknown" }, () => {
      expect(Editor.current()).toBeNull();
    });

    withEnv({ EDITOR: "code", TRAILS_EDITOR: "mate" }, () => {
      expect(Editor.current()!.urlFor("foo.rb", 42)).toEqual(
        "txmt://open?url=file://foo.rb&line=42",
      );
    });
  });

  function withEnv(kv: Record<string, string | undefined>, block: () => void): void {
    const oldValues: Record<string, string | undefined> = {};
    try {
      for (const [key, value] of Object.entries(kv)) {
        oldValues[key] = ENV[key];
        setEnv(key, value);
      }
      block();
    } finally {
      for (const [key, value] of Object.entries(oldValues)) setEnv(key, value);
      Editor.reset();
    }
  }
});
