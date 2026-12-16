import { describe, it, expect } from "vitest";
import { Hash, keys } from "@blazetrails/ruby-compat/hash";
import { Base } from "../../lib/base.js";
import { adapterDouble, establishConnectionTo } from "../support/adapter-double.js";
import { fixtures } from "../support/use-fixtures.js";

const attributeNamesOf = (klass: unknown): string[] =>
  keys((klass as { attributeTypes(): Hash<string, unknown> }).attributeTypes());

describe("STI subclass attribute() registration", () => {
  fixtures({}, { useTransactionalTests: false });
  it("keeps subclass attribute() calls on the subclass, not the STI base", async () => {
    class Shape extends Base {
      static override tableName = "shapes";
      static {
        this.inheritanceColumn = "type";
      }
    }
    class Circle extends Shape {
      static {
        this.attribute("radius", "integer");
      }
    }

    expect(attributeNamesOf(Circle)).toContain("radius");
    expect(attributeNamesOf(Shape)).not.toContain("radius");

    expect(Object.hasOwn(Circle, "_pendingAttributeModifications")).toBe(true);
  });

  it("still forks the STI base itself (non-subclass) on attribute() — unchanged", async () => {
    class Shape extends Base {
      static override tableName = "shapes";
      static {
        this.inheritanceColumn = "type";
        this.attribute("name", "string");
      }
    }

    expect(Object.hasOwn(Shape, "_pendingAttributeModifications")).toBe(true);
    expect(attributeNamesOf(Shape)).toContain("name");
  });

  it("non-STI classes are unaffected", async () => {
    class Widget extends Base {
      static {
        this.attribute("price", "integer");
      }
    }

    expect(Object.hasOwn(Widget, "_pendingAttributeModifications")).toBe(true);
    expect(attributeNamesOf(Widget)).toContain("price");
  });

  it("STI subclass attribute declared AFTER base inherits the base's attrs too", async () => {
    class Shape extends Base {
      static override tableName = "shapes";
      static {
        this.inheritanceColumn = "type";
        this.attribute("name", "string");
      }
    }
    class Triangle extends Shape {
      static {
        this.attribute("sides", "integer");
      }
    }

    expect(Triangle.typeForAttribute("name").type()).toBe("string");
    expect(Triangle.typeForAttribute("sides").type()).toBe("integer");
    expect(attributeNamesOf(Shape)).not.toContain("sides");
  });

  it("STI subclass encrypts() stays on the subclass, unlike attribute()", async () => {
    await import("../../lib/encryption.js");

    class Animal extends Base {
      static override tableName = "animals";
      static {
        this.inheritanceColumn = "type";
        this.attribute("name", "string");
      }
    }
    class Dog extends Animal {
      static {
        this.encrypts("name");
      }
    }
    class Cat extends Animal {}

    expect(Dog.encryptedAttributes).not.toBe(Animal.encryptedAttributes);

    expect(Dog.encryptedAttributes?.has("name") ?? false).toBe(true);
    expect(Animal.encryptedAttributes?.has("name") ?? false).toBe(false);
    expect(Cat.encryptedAttributes?.has("name") ?? false).toBe(false);
  });

  it("subclass attribute survives the subclass's own schema reflection (end-to-end)", async () => {
    const { loadSchemaFromAdapter } = await import("../../lib/model-schema.js");
    const { ValueType } = await import("@blazetrails/activemodel");

    class UuidT extends ValueType {
      override type(): string {
        return "uuid";
      }
    }

    class Shape extends Base {
      static override tableName = "shapes";
      static {
        this.inheritanceColumn = "type";
      }
    }
    class Circle extends Shape {
      static {
        this.attribute("radius", "integer");
      }
    }

    const cache = {
      dataSourceExists: async () => true,
      columnsHash: async () => ({
        guid: {
          fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
            c.lookupCastType("uuid"),
          sqlType: "uuid",
        },
      }),
      getCachedColumnsHash: () => ({
        guid: {
          fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
            c.lookupCastType("uuid"),
          sqlType: "uuid",
        },
      }),
      getCachedPrimaryKeys: () => undefined,
      getCachedDataSourceExists: () => true,
      isCached: () => true,
      primaryKeys: async () => null,
    };
    const adapter = adapterDouble({
      schemaCache: cache,
      lookupCastType(sqlType: string) {
        return sqlType === "uuid" ? new UuidT() : null;
      },
    });
    await establishConnectionTo(Shape, adapter);

    await loadSchemaFromAdapter.call(Shape);
    await loadSchemaFromAdapter.call(Circle);

    expect(Shape.typeForAttribute("guid").type()).toBe("uuid");
    expect(attributeNamesOf(Shape)).not.toContain("radius");
    expect(Object.hasOwn(Circle, "_pendingAttributeModifications")).toBe(true);
    expect(Circle.typeForAttribute("radius").type()).toBe("integer");
    expect(Circle.typeForAttribute("guid").type()).toBe("uuid");
  });
  it("own-table descendant under an STI ancestor keeps attribute() on itself", async () => {
    class Shape extends Base {
      static override tableName = "shapes";
      static {
        this.inheritanceColumn = "type";
      }
    }
    class Circle extends Shape {
      static {
        this.attribute("radius", "integer");
      }
    }
    class Ticket extends Circle {
      static override tableName = "tickets";
      static {
        this.attribute("priority", "integer");
      }
    }

    expect(Object.hasOwn(Ticket, "_pendingAttributeModifications")).toBe(true);
    expect(Ticket.typeForAttribute("priority").type()).toBe("integer");
    expect(attributeNamesOf(Shape)).not.toContain("priority");
    expect(attributeNamesOf(Circle)).not.toContain("priority");

    expect(Object.hasOwn(Circle, "_pendingAttributeModifications")).toBe(true);
    expect(attributeNamesOf(Shape)).not.toContain("radius");
    expect(Circle.typeForAttribute("radius").type()).toBe("integer");

    expect(Ticket.typeForAttribute("radius").type()).toBe("integer");
  });
  it("own-table descendant does not clobber the STI base's attributesBuilder cache", async () => {
    class Shape extends Base {
      static override tableName = "shapes";
      static {
        this.inheritanceColumn = "type";
        this.attribute("radius", "integer");
      }
    }
    class Ticket extends Shape {
      static override tableName = "tickets";
      static {
        this.attribute("priority", "integer");
      }
    }

    const shapeBuilder = Shape.attributesBuilder();
    const ticketBuilder = Ticket.attributesBuilder();

    expect(ticketBuilder).not.toBe(shapeBuilder);
    expect(Shape.attributesBuilder()).toBe(shapeBuilder);
    expect(Object.hasOwn(Ticket, "_attributesBuilder")).toBe(true);
  });
});
