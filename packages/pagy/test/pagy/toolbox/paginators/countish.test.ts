import { describe, expect, it, onTestFinished, vi } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Countish } from "../../../../lib/index.js";
import { Pet, rows, useModels } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";

describe("Pagy::CountishPaginator", () => {
  useModels();

  const collection = () => Pet.all();

  async function stubCount(block: () => Promise<void>): Promise<void> {
    const spy = vi.spyOn(Pet, "count").mockResolvedValue(0);
    try {
      await block();
    } finally {
      spy.mockRestore();
    }
  }

  describe("with ActiveRecord", () => {
    it("paginates with defaults (recount)", async () => {
      const app = new MockApp({ params: {} });
      const [pagy, records] = (await app.pagy("countish", collection())) as [Countish, unknown];

      expect(pagy).toBeInstanceOf(Pagy.Offset.Countish);
      expect(pagy.count).toBe(50);
      expect(pagy.page).toBe(1);
      expect((await rows(records)).length).toBe(20);
    });

    it("serves page 1 for a malformed page param", async () => {
      for (const page of ["abc", "0", "-1"]) {
        const [pagy] = (await new MockApp({ params: { page: `${page} 50` } }).pagy(
          "countish",
          collection(),
        )) as [Countish];

        expect(pagy.page).toBe(1);
      }
    });

    it("recounts for a malformed count param", async () => {
      for (const count of ["-1", "9".repeat(400)]) {
        const [pagy] = (await new MockApp({ params: { page: `3 ${count}` } }).pagy(
          "countish",
          collection(),
        )) as [Countish];

        expect(pagy.page).toBe(3);
        expect(pagy.count).toBe(50);
      }
    });

    it("uses cached count without TTL (ongoing)", async () => {
      const app = new MockApp({ params: { page: "2 100" } });

      await stubCount(async () => {
        const [pagy, records] = (await app.pagy("countish", collection())) as [Countish, unknown];

        expect(pagy.count).toBe(100);
        expect(pagy.page).toBe(2);
        expect((await rows(records))[0].id).toBe(21);
      });
    });

    it("uses cached count with valid TTL (ongoing)", async () => {
      const now = Math.floor(Date.now() / 1000);
      const pageParam = `2 100 ${now}`;
      const app = new MockApp({ params: { page: pageParam } });

      await stubCount(async () => {
        const [pagy] = (await app.pagy("countish", collection(), { ttl: 100 })) as [Countish];

        expect(pagy.count).toBe(100);
        expect(pagy.options.epoch).toBe(now);
      });
    });

    it("recounts when TTL expired", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const now = Math.floor(Date.now() / 1000);
      const epoch = now - 200;
      const pageParam = `2 100 ${epoch}`;

      const app = new MockApp({ params: { page: pageParam } });
      const [pagy] = (await app.pagy("countish", collection(), { ttl: 100 })) as [Countish];

      expect(pagy.count).toBe(50);
      expect(pagy.options.epoch).toBe(now);
    });

    it("recounts when epoch is missing but TTL required", async () => {
      const pageParam = "2 100";
      const app = new MockApp({ params: { page: pageParam } });
      const [pagy] = (await app.pagy("countish", collection(), { ttl: 100 })) as [Countish];

      expect(pagy.count).toBe(50);
      expect(pagy.options.epoch).not.toBeNull();
    });

    it("uses options[:count] if provided (overrides param)", async () => {
      const app = new MockApp({ params: { page: "2 100" } });
      const [pagy] = (await app.pagy("countish", collection(), { count: 200 })) as [Countish];

      expect(pagy.count).toBe(200);
    });
  });

  describe("with Sequel", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("paginates dataset", () => {});
  });
});
