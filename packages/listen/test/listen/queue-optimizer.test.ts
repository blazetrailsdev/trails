import { describe, expect, it } from "vitest";

import type { QueueEvent } from "../../lib/event/queue.js";
import { QueueOptimizer } from "../../lib/queue-optimizer.js";

const dir = ".";
const cookie = { cookie: 4321 };

const example = (
  changes: [string, string, Record<string, unknown> | null][],
  [modified, added, removed]: [string[], string[], string[]],
  exist: Record<string, boolean> = {},
) => {
  const name = (a: string[]) => `[${a.map((x) => `'${x}'`).join(", ")}]`;
  it(`is expected to eq(modified: ${name(modified)}, added: ${name(added)}, removed: ${name(removed)})`, async () => {
    const config = {
      isExist: async (path: string) => exist[path] ?? true,
      isSilenced: (path: string, type: string) => type === "file" && path === "ignored",
      debug: () => true,
    } as unknown as InstanceType<typeof QueueOptimizer.Config>;
    const events = changes.map(([change, path, options]): QueueEvent => [
      "file",
      change,
      dir,
      path,
      options,
    ]);
    expect(await new QueueOptimizer(config).smooshChanges(events)).toEqual({
      modified,
      added,
      removed,
    });
  });
};

describe("Listen::QueueOptimizer", () => {
  describe("smoosh_changes", () => {
    describe("with rename from temp file", () => {
      const foo = (change: string): [string, string, null] => [change, "foo", null];
      example([foo("modified"), foo("removed"), foo("added"), foo("modified")], [["foo"], [], []]);
    });

    describe("with a detected temp file", () => {
      const foo = (change: string): [string, string, null] => [change, "foo", null];
      example([foo("added"), foo("modified"), foo("removed"), foo("modified")], [[], [], []], {
        foo: false,
      });
    });

    describe("when double move", () => {
      example(
        [
          ["removed", "foo", null],
          ["added", "foo", null],
        ],
        [["foo"], [], []],
      );
    });

    describe("with cookie", () => {
      describe("when single moved", () => {
        example([["moved_to", "foo", cookie]], [[], ["foo"], []]);
      });

      describe("when related moved_to", () => {
        example(
          [
            ["moved_from", "foo", cookie],
            ["moved_to", "bar", cookie],
          ],
          [[], ["bar"], []],
        );
      });

      describe("when related moved_to with ignored moved_from", () => {
        example(
          [
            ["moved_from", "ignored", cookie],
            ["moved_to", "foo", cookie],
          ],
          [["foo"], [], []],
        );
      });
    });

    describe("with no cookie", () => {
      describe("with ignored file", () => {
        example([["modified", "ignored", null]], [[], [], []]);
      });
    });
  });
});
