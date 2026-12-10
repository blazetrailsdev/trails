import { Relation } from "@blazetrails/activerecord";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Calendar, Keyset, Offset } from "../../../../lib/index.js";
import { Event, Pet, rows, useModels } from "../../../helpers/models.js";
import { local } from "../../../helpers/time.js";
import { Calendar as CalendarApp, MockApp } from "../../../mocks/app.js";

describe("Pagy::Method", () => {
  useModels();

  const collection = () => Pet.all();

  describe("#pagy (Offset default)", () => {
    it("paginates with defaults", async () => {
      const app = new MockApp();
      const [pagy, records] = (await app.pagy(collection())) as [Offset, unknown];

      expect(pagy).toBeInstanceOf(Pagy.Offset);
      expect(pagy.count).toBe(50);
      expect(pagy.page).toBe(3);
      expect(pagy.limit).toBe(20);
      expect((await rows(records)).length).toBe(10);
    });
  });

  describe("#pagy (Explicit Paginator)", () => {
    it("delegates to Keyset", async () => {
      const app = new MockApp({ params: {} });
      const [pagy] = (await app.pagy("keyset", Pet.order(":id"))) as [Keyset];

      expect(pagy).toBeInstanceOf(Pagy.Keyset);
    });
  });

  describe("#pagy (Calendar)", () => {
    it("delegates to Calendar", async () => {
      const app = new CalendarApp();
      const period = [local(2021, 10, 21), local(2023, 11, 13)];

      const [calendar, pagy, records] = (await app.pagy("calendar", Event.all(), {
        month: { period },
      })) as [Calendar, Offset, unknown];

      expect(calendar).toBeInstanceOf(Pagy.Calendar);
      expect(calendar.month).toBeInstanceOf(Pagy.Calendar.Month);
      expect(pagy).toBeInstanceOf(Pagy.Offset);
      expect(records).toBeInstanceOf(Relation);
    });
  });

  describe("JSON:API support", () => {
    it("enforces root_key :page", async () => {
      const params = { page: { number: "2" } };
      const app = new MockApp({ params });

      const [pagy] = (await app.pagy(collection(), { jsonapi: true, pageKey: "number" })) as [
        Offset,
      ];

      expect(pagy.page).toBe(2);
      expect(pagy.options.rootKey).toBe("page");
    });
  });

  describe("Custom Request", () => {
    it("overrides controller request with options[:request]", async () => {
      const app = new MockApp({ params: { page: 1 } });
      const customReq = { params: { page: 5 }, path: "/custom" };
      const [pagy] = (await app.pagy(collection(), { request: customReq })) as [Offset];

      expect(pagy.page).toBe(5);
    });
  });
});
