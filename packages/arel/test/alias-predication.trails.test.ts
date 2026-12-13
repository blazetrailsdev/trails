import { describe, it, expect } from "vitest";
import { Table, Visitors } from "../lib/index.js";
import { testConnection } from "./support/connection.js";

describe("AliasPredication#as", () => {
  it("renders a symbol alias by its name", () => {
    const as = new Table("users").get("id").as(":foo");
    expect(new Visitors.ToSql(testConnection).compile(as)).toBe('"users"."id" AS foo');
  });
});
