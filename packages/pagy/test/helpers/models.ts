import { Base, Schema } from "@blazetrails/activerecord";
import { setZone, TimeZone } from "@blazetrails/activesupport";
import { afterAll, afterEach, beforeAll } from "vitest";

import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";
import { Pagy } from "../../lib/index.js";
import { PETS, TIMES } from "./data.js";

export class Event extends Base {
  declare title: string;
  declare time: unknown;
}

export class Pet extends Base {
  declare name: string;
  declare animal: string;
  declare birthdate: unknown;
}

let loaded = false;

export function useModels(): void {
  const { canonicalTables } = fixtures({}, { useTransactionalTests: false });
  beforeAll(async () => {
    setZone("Etc/UTC");
    if (loaded) return;
    await Schema.define({}, async (schema) => {
      await schema.createTable("events", { force: true }, (t) => {
        t.string("title");
        t.timestamp("time");
      });
      await schema.createTable("pets", { force: true }, (t) => {
        t.string("name");
        t.string("animal");
        t.date("birthdate");
      });
    });
    const zone = TimeZone.create("Etc/UTC");
    const eventData = TIMES.map((time, i) => ({
      title: `Event #${i + 1}`,
      time: zone.parse(time),
    }));
    const petData = PETS.map((line) => {
      const [name, animal, birthdate] = line.split("|").map((s) => s.trim());
      return { name, animal, birthdate };
    });
    await Event.insertAll(eventData);
    await Pet.insertAll(petData);
    loaded = true;
  });
  afterAll(async () => {
    loaded = false;
    await Pet.withConnection(async (c) => {
      try {
        await c.dropTable("pets", { ifExists: true });
        await c.dropTable("events", { ifExists: true });
      } finally {
        await canonicalTables(c, ["events", "pets"]);
      }
    });
  });
  useTestCase();
}

export function useTestCase(): void {
  afterEach(() => {
    Pagy.I18n.setLocale("en");
  });
}

export async function quotedPet(column: string): Promise<string> {
  return await Pet.connectionPool().withConnection(
    (c) => `${c.quoteTableName("pets")}.${c.quoteColumnName(column)}`,
  );
}

export const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const ids = (records: unknown[]): number[] => (records as { id: number }[]).map((r) => r.id);

export async function rows<T = { id: number }>(records: unknown): Promise<T[]> {
  return Array.isArray(records)
    ? (records as T[])
    : await (records as { toArray(): Promise<T[]> }).toArray();
}
