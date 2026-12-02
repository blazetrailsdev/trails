import { Schema } from "@blazetrails/activerecord";
import { beforeEach } from "vitest";
import { fixtures } from "../../activerecord/test/support/use-fixtures.js";
import { Recording } from "./dummy/app/models/recording.js";

export function useRecordings(): void {
  fixtures({}, { useTransactionalTests: false });
  beforeEach(async () => {
    await Schema.get(8.0).define({ version: 2020_05_04_213548 }, async (schema) => {
      await schema.createTable("recordings", { force: "cascade" }, (t) => {
        t.integer("number");
      });
    });
  });
}

export async function createRecordings({ count = 120 }: { count?: number } = {}): Promise<void> {
  for (let i = 0; i < count; i++) await Recording.create({ number: i + 1 });
}
