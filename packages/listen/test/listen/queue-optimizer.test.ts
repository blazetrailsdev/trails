import { describe, expect, it } from "vitest";

import type { QueueEvent } from "../../lib/event/queue.js";
import { QueueOptimizer } from "../../lib/queue-optimizer.js";

const dir = ".";

const config = (exist: Record<string, boolean> = {}) =>
  ({
    isExist: async (path: string) => exist[path] ?? true,
    isSilenced: (path: string, type: string) => type === "file" && path === "ignored",
  }) as unknown as InstanceType<typeof QueueOptimizer.Config>;

const smooshChanges = (changes: QueueEvent[], exist: Record<string, boolean> = {}) =>
  new QueueOptimizer(config(exist)).smooshChanges(changes);

describe("Listen::QueueOptimizer", () => {
  describe("smoosh_changes", () => {
    describe("with rename from temp file", () => {
      it("is expected to eq(modified: ['foo'], added: [], removed: [])", async () => {
        const changes: QueueEvent[] = [
          ["file", "modified", dir, "foo", null],
          ["file", "removed", dir, "foo", null],
          ["file", "added", dir, "foo", null],
          ["file", "modified", dir, "foo", null],
        ];
        expect(await smooshChanges(changes)).toEqual({ modified: ["foo"], added: [], removed: [] });
      });
    });

    describe("with a detected temp file", () => {
      it("is expected to eq(modified: [], added: [], removed: [])", async () => {
        const changes: QueueEvent[] = [
          ["file", "added", dir, "foo", null],
          ["file", "modified", dir, "foo", null],
          ["file", "removed", dir, "foo", null],
          ["file", "modified", dir, "foo", null],
        ];
        expect(await smooshChanges(changes, { foo: false })).toEqual({
          modified: [],
          added: [],
          removed: [],
        });
      });
    });

    describe("when double move", () => {
      it("is expected to eq(modified: ['foo'], added: [], removed: [])", async () => {
        const changes: QueueEvent[] = [
          ["file", "removed", dir, "foo", null],
          ["file", "added", dir, "foo", null],
        ];
        expect(await smooshChanges(changes)).toEqual({ modified: ["foo"], added: [], removed: [] });
      });
    });

    describe("with cookie", () => {
      describe("when single moved", () => {
        it("is expected to eq(modified: [], added: ['foo'], removed: [])", async () => {
          const changes: QueueEvent[] = [["file", "moved_to", dir, "foo", { cookie: 4321 }]];
          expect(await smooshChanges(changes)).toEqual({
            modified: [],
            added: ["foo"],
            removed: [],
          });
        });
      });

      describe("when related moved_to", () => {
        it("is expected to eq(modified: [], added: ['bar'], removed: [])", async () => {
          const changes: QueueEvent[] = [
            ["file", "moved_from", dir, "foo", { cookie: 4321 }],
            ["file", "moved_to", dir, "bar", { cookie: 4321 }],
          ];
          expect(await smooshChanges(changes)).toEqual({
            modified: [],
            added: ["bar"],
            removed: [],
          });
        });
      });

      describe("when related moved_to with ignored moved_from", () => {
        it("is expected to eq(modified: ['foo'], added: [], removed: [])", async () => {
          const changes: QueueEvent[] = [
            ["file", "moved_from", dir, "ignored", { cookie: 4321 }],
            ["file", "moved_to", dir, "foo", { cookie: 4321 }],
          ];
          expect(await smooshChanges(changes)).toEqual({
            modified: ["foo"],
            added: [],
            removed: [],
          });
        });
      });
    });

    describe("with no cookie", () => {
      describe("with ignored file", () => {
        it("is expected to eq(modified: [], added: [], removed: [])", async () => {
          const changes: QueueEvent[] = [["file", "modified", dir, "ignored", null]];
          expect(await smooshChanges(changes)).toEqual({ modified: [], added: [], removed: [] });
        });
      });
    });
  });
});
