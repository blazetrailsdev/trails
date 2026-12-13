import { describe, it, expect } from "vitest";
import { Table, InsertManager, UpdateManager, DeleteManager, SelectManager } from "../lib/index.js";
import { Attribute } from "../lib/attributes/attribute.js";

class FakeCrudder extends SelectManager {}

describe("CrudTest", () => {
  describe("insert", () => {
    it("should call insert on the connection", () => {
      const table = new Table("users");
      const fc = new FakeCrudder();
      fc.from(table);
      const im = fc.compileInsert([[table.get("id"), "foo"]]);
      expect(im).toBeInstanceOf(InsertManager);
    });
  });

  describe("update", () => {
    it("should call update on the connection", () => {
      const table = new Table("users");
      const fc = new FakeCrudder();
      fc.from(table);
      const stmt = fc.compileUpdate([[table.get("id"), "foo"]], new Attribute(table, "id"));
      expect(stmt).toBeInstanceOf(UpdateManager);
    });
  });

  describe("delete", () => {
    it("should call delete on the connection", () => {
      const table = new Table("users");
      const fc = new FakeCrudder();
      fc.from(table);
      const stmt = fc.compileDelete();
      expect(stmt).toBeInstanceOf(DeleteManager);
    });
  });
});
