import { Schema } from "@blazetrails/activerecord";
import { beforeAll, beforeEach } from "vitest";
import { Recording } from "./dummy/app/models/recording.js";

export function useRecordings(): void {
  beforeAll(async () => {
    await Schema.get(8.0).define({ version: 2020_05_04_213548 }, async (schema) => {
      await schema.createTable("recordings", { force: "cascade" }, (t) => {
        t.integer("number");
      });
    });
  });

  beforeEach(async () => {
    await Recording.deleteAll();
  });
}

export async function createRecordings({ count = 120 }: { count?: number } = {}): Promise<void> {
  for (let i = 0; i < count; i++) await Recording.create({ id: i + 1, number: i + 1 });
  const connection = (await Recording.leaseConnection()) as unknown as {
    resetPkSequenceBang?(table: string): Promise<void>;
  };
  await connection.resetPkSequenceBang?.("recordings");
}
