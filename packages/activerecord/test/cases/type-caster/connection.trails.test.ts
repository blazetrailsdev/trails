import { describe, it, expect, vi } from "vitest";
import { StringType } from "@blazetrails/activemodel";
import { Connection } from "../../../lib/type-caster/connection.js";
import { defaultValue } from "../../../lib/type.js";
import { columnFor } from "../../support/quoting-host.js";

describe("ConnectionTest (trails)", () => {
  function klassWith(dataSourceExists: boolean | undefined) {
    const lookupCastType = vi.fn((_sqlType: string | null) => new StringType());
    const pool = {
      poolConfig: {
        schemaReflection: {
          loadedCache: {
            getCachedDataSourceExists: () => dataSourceExists,
            getCachedColumnsHash: () => ({ name: columnFor({ name: "name", sqlType: "varchar" }) }),
          },
        },
      },
      withConnectionSync: (block: (connection: unknown) => unknown) => block({ lookupCastType }),
    };
    return { klass: { connectionPool: () => pool }, lookupCastType };
  }

  it("#type_for_attribute looks the column type up when the data source exists", () => {
    const { klass, lookupCastType } = klassWith(true);

    const type = new Connection(klass, "developers").typeForAttribute("name");

    expect(type).toBeInstanceOf(StringType);
    expect(lookupCastType).toHaveBeenCalledWith("varchar");
  });

  it("#type_for_attribute answers the default type when the data source does not exist", () => {
    for (const dataSourceExists of [false, undefined]) {
      const { klass, lookupCastType } = klassWith(dataSourceExists);

      const type = new Connection(klass, "developers").typeForAttribute("name");

      expect(type).toBe(defaultValue());
      expect(lookupCastType).not.toHaveBeenCalled();
    }
  });

  it("#type_for_attribute answers the default type for an unknown column", () => {
    const { klass, lookupCastType } = klassWith(true);

    const type = new Connection(klass, "developers").typeForAttribute("salary");

    expect(type).toBe(defaultValue());
    expect(lookupCastType).not.toHaveBeenCalled();
  });
});
