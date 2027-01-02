import { describe, expect, it } from "vitest";

import { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { QueueEvent } from "../../lib/event/queue.js";
import { QueueOptimizer } from "../../lib/queue-optimizer.js";

const dir = ".";
const cookie = { cookie: 4321 };

const smooshChanges = async (
  changes: [string, string, Record<string, unknown> | null][],
  exist: Record<string, boolean> = {},
) => {
  const config = {
    isExist: async (path: string) => exist[path] ?? true,
    isSilenced: (path: Pathname, type: string) =>
      type === "file" && Pathname("ignored").equals(path),
    debug: () => true,
  } as unknown as InstanceType<typeof QueueOptimizer.Config>;
  const events = changes.map(([change, path, options]): QueueEvent => [
    "file",
    change,
    dir,
    path,
    options,
  ]);
  return new QueueOptimizer(config).smooshChanges(events);
};

describe("Listen::QueueOptimizer", () => {
  describe("smoosh_changes", () => {
    describe("with rename from temp file", () => {
      const foo = (change: string): [string, string, null] => [change, "foo", null];
      it("is expected to eq(modified: ['foo'], added: [], removed: [])", async () => {
        expect(
          await smooshChanges([foo("modified"), foo("removed"), foo("added"), foo("modified")]),
        ).toEqual({ modified: ["foo"], added: [], removed: [] });
      });
    });

    describe("with a detected temp file", () => {
      const foo = (change: string): [string, string, null] => [change, "foo", null];
      it("is expected to eq(modified: [], added: [], removed: [])", async () => {
        expect(
          await smooshChanges([foo("added"), foo("modified"), foo("removed"), foo("modified")], {
            foo: false,
          }),
        ).toEqual({ modified: [], added: [], removed: [] });
      });
    });

    describe("when double move", () => {
      it("is expected to eq(modified: ['foo'], added: [], removed: [])", async () => {
        expect(
          await smooshChanges([
            ["removed", "foo", null],
            ["added", "foo", null],
          ]),
        ).toEqual({ modified: ["foo"], added: [], removed: [] });
      });
    });

    describe("with cookie", () => {
      describe("when single moved", () => {
        it("is expected to eq(modified: [], added: ['foo'], removed: [])", async () => {
          expect(await smooshChanges([["moved_to", "foo", cookie]])).toEqual({
            modified: [],
            added: ["foo"],
            removed: [],
          });
        });
      });

      describe("when related moved_to", () => {
        it("is expected to eq(modified: [], added: ['bar'], removed: [])", async () => {
          expect(
            await smooshChanges([
              ["moved_from", "foo", cookie],
              ["moved_to", "bar", cookie],
            ]),
          ).toEqual({ modified: [], added: ["bar"], removed: [] });
        });
      });

      describe("when related moved_to with ignored moved_from", () => {
        it("is expected to eq(modified: ['foo'], added: [], removed: [])", async () => {
          expect(
            await smooshChanges([
              ["moved_from", "ignored", cookie],
              ["moved_to", "foo", cookie],
            ]),
          ).toEqual({ modified: ["foo"], added: [], removed: [] });
        });
      });
    });

    describe("with no cookie", () => {
      describe("with ignored file", () => {
        it("is expected to eq(modified: [], added: [], removed: [])", async () => {
          expect(await smooshChanges([["modified", "ignored", null]])).toEqual({
            modified: [],
            added: [],
            removed: [],
          });
        });
      });
    });
  });
});
