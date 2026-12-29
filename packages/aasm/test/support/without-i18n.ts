import { TopLevel } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach } from "vitest";

export function withoutI18n(): void {
  const table = TopLevel as { I18n?: unknown };
  let seat: PropertyDescriptor;

  beforeEach(() => {
    seat = Object.getOwnPropertyDescriptor(table, "I18n")!;
    delete table.I18n;
  });

  afterEach(() => {
    Object.defineProperty(table, "I18n", seat);
  });
}
