import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect } from "vitest";
import { ValueType } from "@blazetrails/activemodel";
import { Base } from "../../lib/base.js";
import { adapterDouble, establishConnectionTo } from "../support/adapter-double.js";
import { reloadSchemaFromCache } from "../../lib/model-schema.js";
import { fixtures } from "../support/use-fixtures.js";

class UuidType extends ValueType {
  override type(): string {
    return "uuid";
  }
}

function makeAdapter(columns: Record<string, unknown>): unknown {
  const cache = {
    isCached: () => true,
    getCachedColumnsHash: () => columns,
    dataSourceExists: async () => true,
    columnsHash: async () => columns,
    primaryKeys: async () => null,
    getCachedPrimaryKeys: () => null,
  };
  return adapterDouble({
    schemaCache: cache,
    lookupCastType(sqlType: string) {
      return sqlType === "uuid" ? new UuidType() : null;
    },
  });
}

const own = <T>(host: object, key: string): T | undefined =>
  Object.hasOwn(host, key) ? (host as Record<string, T>)[key] : undefined;

describe("reloadSchemaFromCache recursion — non-STI descendant under STI", () => {
  fixtures({}, { useTransactionalTests: false });
  it("invalidates an own-table descendant's schema memos when an STI ancestor reloads", async () => {
    class Shape extends Base {
      static override tableName = "shapes";
      static {
        this.inheritanceColumn = "type";
      }
    }
    class Circle extends Shape {}
    constSet(TopLevel, "Circle", Circle);
    DescendantsTracker.registerSubclass(Shape, Circle);
    class Ticket extends Circle {
      static override tableName = "tickets";
    }
    constSet(TopLevel, "Ticket", Ticket);
    DescendantsTracker.registerSubclass(Circle, Ticket);

    const cols = {
      guid: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("uuid"),
        sqlType: "uuid",
        name: "guid",
        default: null,
      },
    };
    for (const klass of [Shape, Circle, Ticket]) {
      await establishConnectionTo(klass, makeAdapter(cols) as never);
    }

    await Ticket.loadSchema();
    expect(own<Promise<void>>(Ticket, "_schemaLoadPromise")).toBeDefined();
    expect(own<boolean>(Ticket, "_schemaLoaded")).toBe(true);
    Ticket.columnNames();
    expect(own<unknown>(Ticket, "_columnNames")).toBeDefined();

    reloadSchemaFromCache.call(Shape);

    expect(own<unknown>(Ticket, "_columnNames")).toBeUndefined();

    expect(own<Promise<void>>(Ticket, "_schemaLoadPromise")).toBeUndefined();
    expect(own<boolean>(Ticket, "_schemaLoaded")).toBe(false);
    expect(own<Record<string, unknown>>(Ticket, "_columnsHash")).toBeUndefined();
  });

  it("reloads an own-table descendant in full when it is the reload target, without redirecting to the STI base", async () => {
    class Shape extends Base {
      static override tableName = "shapes";
      static {
        this.inheritanceColumn = "type";
      }
    }
    class Circle extends Shape {}
    constSet(TopLevel, "Circle", Circle);
    DescendantsTracker.registerSubclass(Shape, Circle);
    class Ticket extends Circle {
      static override tableName = "tickets";
    }
    constSet(TopLevel, "Ticket", Ticket);
    DescendantsTracker.registerSubclass(Circle, Ticket);

    const cols = {
      guid: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("uuid"),
        sqlType: "uuid",
        name: "guid",
        default: null,
      },
    };
    for (const klass of [Shape, Circle, Ticket]) {
      await establishConnectionTo(klass, makeAdapter(cols) as never);
    }

    await Ticket.loadSchema();
    expect(own<boolean>(Ticket, "_schemaLoaded")).toBe(true);
    const shapeLoadedBefore = own<boolean>(Shape, "_schemaLoaded");

    reloadSchemaFromCache.call(Ticket);

    expect(own<Promise<void>>(Ticket, "_schemaLoadPromise")).toBeUndefined();
    expect(own<boolean>(Ticket, "_schemaLoaded")).toBe(false);
    expect(own<boolean>(Shape, "_schemaLoaded")).toBe(shapeLoadedBefore);
  });

  it("leaves descendants' schema memos intact on a non-recursive reload and drops the yaml encoder", async () => {
    class Shape extends Base {
      static override tableName = "shapes";
    }
    class Ticket extends Shape {
      static override tableName = "tickets";
    }
    constSet(TopLevel, "Ticket", Ticket);
    DescendantsTracker.registerSubclass(Shape, Ticket);

    const cols = {
      guid: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("uuid"),
        sqlType: "uuid",
        name: "guid",
        default: null,
      },
    };
    for (const klass of [Shape, Ticket]) {
      await establishConnectionTo(klass, makeAdapter(cols) as never);
    }

    await Shape.loadSchema();
    await Ticket.loadSchema();
    Shape.yamlEncoder();
    expect(own<unknown>(Shape, "_yamlEncoder")).toBeDefined();

    reloadSchemaFromCache.call(Shape, false);

    expect(own<unknown>(Shape, "_yamlEncoder")).toBeUndefined();
    expect(own<boolean>(Shape, "_schemaLoaded")).toBe(false);
    expect(own<boolean>(Ticket, "_schemaLoaded")).toBe(true);
  });
});
