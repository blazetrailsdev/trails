import { describe, it, expect, vi } from "vitest";
import { StringType } from "@blazetrails/activemodel";
import { Connection } from "../../../lib/type-caster/connection.js";
import { defaultValue } from "../../../lib/type.js";

describe("ConnectionTest (trails)", () => {
  function klassWith(dataSourceExists: boolean | undefined) {
    const fetchCastType = vi.fn(() => new StringType());
    const connection = {};
    const pool = {
      poolConfig: {
        schemaReflection: {
          loadedCache: {
            getCachedDataSourceExists: () => dataSourceExists,
            getCachedColumnsHash: () => ({ name: { name: "name", fetchCastType } }),
          },
        },
      },
      withConnectionSync: (block: (connection: unknown) => unknown) => block(connection),
    };
    return { klass: { connectionPool: () => pool }, fetchCastType, connection };
  }

  it("#type_for_attribute looks the column type up when the data source exists", () => {
    const { klass, fetchCastType, connection } = klassWith(true);

    const type = new Connection(klass, "developers").typeForAttribute("name");

    expect(type).toBeInstanceOf(StringType);
    expect(fetchCastType).toHaveBeenCalledWith(connection);
  });

  it("#type_for_attribute answers the default type when the data source does not exist", () => {
    for (const dataSourceExists of [false, undefined]) {
      const { klass, fetchCastType } = klassWith(dataSourceExists);

      const type = new Connection(klass, "developers").typeForAttribute("name");

      expect(type).toBe(defaultValue());
      expect(fetchCastType).not.toHaveBeenCalled();
    }
  });

  it("#type_for_attribute answers the default type for an unknown column", () => {
    const { klass, fetchCastType } = klassWith(true);

    const type = new Connection(klass, "developers").typeForAttribute("salary");

    expect(type).toBe(defaultValue());
    expect(fetchCastType).not.toHaveBeenCalled();
  });
});
