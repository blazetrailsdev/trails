import { describe, it, expect, vi, beforeEach } from "vitest";
import { includedModules } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import { AttributeMethods } from "../../../lib/namespaces.js";
import { adapterDouble, establishConnectionTo } from "../../support/adapter-double.js";
import { fixtures } from "../../support/use-fixtures.js";

describe("per-instance @primary_key slot", () => {
  fixtures({}, { useTransactionalTests: false });

  beforeEach(async () => {
    await (await Base.leaseConnection()).schemaCache.clearDataSourceCacheBang("toys");
  });

  it("seats the record's primary key from the class at init_internals", async () => {
    class SeatedToy extends Base {
      static override tableName = "toys";
      static {
        this.primaryKey = "toy_id";
      }
    }

    const record = new SeatedToy();

    expect((record as unknown as { _primaryKey?: string })._primaryKey).toBe("toy_id");

    SeatedToy.primaryKey = "id";
    const spy = vi.spyOn(
      record as unknown as { _readAttribute(n: string): unknown },
      "_readAttribute",
    );
    void record.id;

    expect(spy).toHaveBeenCalledWith("toy_id");
  });

  it("keeps the seat the class answered at construction", async () => {
    class ColdToy extends Base {
      static override tableName = "toys";
    }

    const record = new ColdToy();

    expect((record as unknown as { _primaryKey?: string })._primaryKey).toBe("id");

    await establishConnectionTo(
      ColdToy,
      adapterDouble({
        schemaCache: {
          getCachedPrimaryKeys: () => "toy_id",
          getCachedColumnsHash: () => undefined,
          getCachedDataSourceExists: () => undefined,
        },
      }),
    );
    await ColdToy.leaseConnection();
    const spy = vi.spyOn(
      record as unknown as { _readAttribute(n: string): unknown },
      "_readAttribute",
    );
    void record.id;

    expect(spy).toHaveBeenCalledWith("id");

    const warm = new ColdToy();
    expect((warm as unknown as { _primaryKey?: string })._primaryKey).toBe("toy_id");
  });

  it("primary_key= records composite_primary_key? and freezes the key", () => {
    class Keyed extends Base {
      static override tableName = "cpk_books";
    }

    Keyed.primaryKey = ["author_id", "id"];
    expect(Keyed.isCompositePrimaryKey()).toBe(true);
    expect(Object.isFrozen(Keyed.primaryKey)).toBe(true);

    Keyed.primaryKey = "id";
    expect(Keyed.isCompositePrimaryKey()).toBe(false);
  });

  it("composite_primary_key? answers the ivar, not the shape of the key", () => {
    class Stale extends Base {
      static override tableName = "cpk_books";
    }

    Stale.primaryKey = "id";
    (Stale as unknown as { _primaryKey: string[] })._primaryKey = ["author_id", "id"];
    expect(Stale.isCompositePrimaryKey()).toBe(false);
  });

  it("a subclass that never assigns primary_key answers its parent's composite_primary_key?", () => {
    class Parent extends Base {
      static override tableName = "cpk_books";
    }
    Parent.primaryKey = ["author_id", "id"];
    class Child extends Parent {}

    expect(Child.primaryKey).toEqual(["author_id", "id"]);
    expect(Child.isCompositePrimaryKey()).toBe(true);

    Child.resetPrimaryKey();
    expect(Object.hasOwn(Child, "_compositePrimaryKey")).toBe(true);
    expect(Child.isCompositePrimaryKey()).toBe(true);

    Child.primaryKey = "id";
    expect(Child.isCompositePrimaryKey()).toBe(false);
    expect(Parent.isCompositePrimaryKey()).toBe(true);
  });

  it("primary_key= with an Array is the only thing that includes CompositePrimaryKey", () => {
    class Scalar extends Base {
      static override tableName = "toys";
    }
    Scalar.primaryKey = "toy_id";
    class Parent extends Base {
      static override tableName = "cpk_books";
    }
    Parent.primaryKey = ["author_id", "id"];
    class Child extends Parent {}
    Child.primaryKey = "id";

    expect(includedModules(Base)).not.toContain(AttributeMethods.CompositePrimaryKey);
    expect(includedModules(Scalar)).not.toContain(AttributeMethods.CompositePrimaryKey);
    expect(includedModules(Parent)).toContain(AttributeMethods.CompositePrimaryKey);
    expect(includedModules(Child)).toContain(AttributeMethods.CompositePrimaryKey);

    const read = (name: string) => ({ author_id: 1, id: 2 })[name];
    const parent = new Parent();
    vi.spyOn(
      parent as unknown as Record<string, () => unknown>,
      "_readAttribute",
    ).mockImplementation(read as never);
    expect(parent.id).toEqual([1, 2]);
    const child = new Child();
    vi.spyOn(
      child as unknown as Record<string, () => unknown>,
      "_readAttribute",
    ).mockImplementation(read as never);
    expect(child.id).toBe(2);
  });

  it("a concrete subclass of an abstract class derives its own key, not the abstract parent's", () => {
    class AbstractKeyed extends Base {
      static override abstractClass = true;
    }
    AbstractKeyed.primaryKey = "abstract_id";
    class Concrete extends AbstractKeyed {
      static override tableName = "toys";
    }

    expect(Concrete.primaryKey).toBe("id");
  });

  it("an STI leaf takes base_class.primary_key, not an intermediate class's key", () => {
    class StiRoot extends Base {
      static override tableName = "toys";
    }
    StiRoot.primaryKey = "toy_id";
    class Middle extends StiRoot {}
    Middle.primaryKey = "middle_id";
    class Leaf extends Middle {}

    expect(Leaf.primaryKey).toBe("toy_id");
  });
});
