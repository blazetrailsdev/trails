import { include } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";
import { afterEach, describe, expect, it } from "vitest";

import { ActiveRecord } from "../../../../../lib/classes/keyset/adapters/active-record.js";
import { Pet, quotedPet, useModels } from "../../../../helpers/models.js";

describe("Pagy::Keyset::Adapters::ActiveRecord Specs", () => {
  useModels();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
  interface AdapterHost extends Included<typeof ActiveRecord> {}
  // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
  class AdapterHost {
    _set: ReturnType<typeof Pet.all>;
    _keyset: Record<string, string>;

    constructor(set: unknown, keyset: Record<string, string> = { name: "asc" }) {
      this._set = set as ReturnType<typeof Pet.all>;
      this._keyset = keyset;
    }
  }
  include(AdapterHost, ActiveRecord);

  const makeHost = (): AdapterHost => new AdapterHost(Pet.all());

  describe("#extract_keyset", () => {
    it("extracts standard column ordering", () => {
      const host = makeHost();
      host._set = Pet.order({ name: "asc", animal: "desc" });
      const keyset = host.extractKeyset();
      expect(keyset).toEqual({ name: "asc", animal: "desc" });
    });

    it("extracts table-qualified column ordering", () => {
      const host = makeHost();
      host._set = Pet.order(Pet.arelTable.get("name").asc());
      const keyset = host.extractKeyset();
      expect(keyset).toEqual({ name: "asc" });
    });

    it("extracts the first ordering only", () => {
      const host = makeHost();
      host._set = Pet.order({ id: "desc" }).order({ id: "asc" });
      const keyset = host.extractKeyset();
      expect(keyset).toEqual({ id: "desc" });
    });
  });

  describe("#keyset_attributes_from", () => {
    it("extracts keyset attributes from a record", async () => {
      const host = makeHost();
      const pet = (await Pet.first())!;
      host._keyset = { name: "asc", animal: "desc" };

      const attrs = host.keysetAttributesFrom(pet) as { toHash(): unknown };
      expect(attrs.toHash()).toEqual({ name: pet.name, animal: pet.animal });
    });
  });

  describe("#quoted_identifiers", () => {
    afterEach(() => {
      Pet.connectionPool().releaseConnection();
    });

    it("returns properly quoted identifiers", async () => {
      const host = makeHost();
      host._keyset = { name: "asc", animal: "desc" };
      const quoted = await host.quotedIdentifiers("pets");

      expect(quoted.name).toMatch(await quotedPet("name"));
      expect(quoted.animal).toMatch(await quotedPet("animal"));
    });

    it("returns a borrowed connection to the pool", async () => {
      const host = makeHost();
      const pool = Pet.connectionPool();
      pool.releaseConnection();

      expect(await host.quotedIdentifiers("pets")).toEqual({ name: await quotedPet("name") });
      expect(pool.isActiveConnection()).toBeFalsy();
    });

    it("preserves an existing connection lease", async () => {
      const host = makeHost();
      const pool = Pet.connectionPool();
      const connection = await pool.leaseConnection();
      const expected = { name: await quotedPet("name") };

      expect(await host.quotedIdentifiers("pets")).toEqual(expected);
      expect(pool.isActiveConnection()).toBe(connection);
    });
  });

  describe("#typecast", () => {
    it("typecasts string inputs to model types", () => {
      const host = makeHost();
      const input = { birthdate: "2023-01-01", name: "Test" };
      host._keyset = { birthdate: "asc", name: "asc" };

      const casted = host.typecast(input);
      expect(casted.birthdate).toBeInstanceOf(Temporal.PlainDate);
      expect(String(casted.birthdate)).toBe("2023-01-01");
      expect(casted.name).toBe("Test");
    });
  });

  describe("#ensure_select", () => {
    it("does nothing if no select is applied", () => {
      const host = makeHost();
      const originalSql = host._set.toSql();
      host.ensureSelect();
      expect(host._set.toSql()).toBe(originalSql);
    });

    it("adds keyset columns if select is restricted", () => {
      const host = makeHost();
      host._keyset = { animal: "asc" };
      host._set = Pet.select(":name");

      host.ensureSelect();

      const values = (host._set.selectValues as unknown[]).map((v) => String(v).replace(/^:/, ""));
      expect(values).toContain("animal");
    });
  });

  describe("#apply_where", () => {
    it("applies the predicate to the query", async () => {
      const host = makeHost();
      host.applyWhere(Pet.arelTable.get("name").eq("Luna"), {});

      const sql = host._set.toSql();
      expect(sql).toMatch(`WHERE ${await quotedPet("name")} = 'Luna'`);
    });
  });
});
