import { describe, it, expect } from "vitest";
import { testConnection } from "../support/connection.js";
import { Table, star, Nodes, Visitors } from "../../lib/index.js";

describe("SQLite visitor set operations", () => {
  const users = new Table("users");

  const q1 = () => users.project(star());
  const q2 = () => users.project(star());

  it("UNION strips Grouping wrapped operands", () => {
    const node = new Nodes.Union(new Nodes.Grouping(q1().ast), new Nodes.Grouping(q2().ast));
    const sql = new Visitors.SQLite(testConnection).compile(node);
    expect(sql).not.toContain("((");
    expect(sql).toContain("UNION");
    expect(sql).toBe('( SELECT * FROM "users" UNION SELECT * FROM "users" )');
  });

  it("UNION ALL strips Grouping wrapped operands", () => {
    const node = new Nodes.UnionAll(new Nodes.Grouping(q1().ast), new Nodes.Grouping(q2().ast));
    const sql = new Visitors.SQLite(testConnection).compile(node);
    expect(sql).toBe('( SELECT * FROM "users" UNION ALL SELECT * FROM "users" )');
  });

  it("INTERSECT strips Grouping wrapped operands", () => {
    const node = new Nodes.Intersect(new Nodes.Grouping(q1().ast), new Nodes.Grouping(q2().ast));
    const sql = new Visitors.SQLite(testConnection).compile(node);
    expect(sql).toBe('( (SELECT * FROM "users") INTERSECT (SELECT * FROM "users") )');
  });

  it("EXCEPT strips Grouping wrapped operands", () => {
    const node = new Nodes.Except(new Nodes.Grouping(q1().ast), new Nodes.Grouping(q2().ast));
    const sql = new Visitors.SQLite(testConnection).compile(node);
    expect(sql).toBe('( (SELECT * FROM "users") EXCEPT (SELECT * FROM "users") )');
  });

  it("UNION without Grouping operands renders bare SELECTs", () => {
    const node = new Nodes.Union(q1().ast, q2().ast);
    const sql = new Visitors.SQLite(testConnection).compile(node);
    expect(sql).toBe('( SELECT * FROM "users" UNION SELECT * FROM "users" )');
  });

  it("nested unions are flattened (Rails-style)", () => {
    const q3 = users.project(star());
    const node = new Nodes.Union(q1().ast, new Nodes.Union(q2().ast, q3.ast));
    const sql = new Visitors.SQLite(testConnection).compile(node);
    expect(sql).toBe(
      '( SELECT * FROM "users" UNION SELECT * FROM "users" UNION SELECT * FROM "users" )',
    );
  });

  it("union via SelectManager omits inner parens", () => {
    const sql = new Visitors.SQLite(testConnection).compile(q1().union(q2()));
    expect(sql).not.toContain("((");
    expect(sql).toContain("UNION");
  });
});

describe("SQLite visitor joined UPDATE and DELETE", () => {
  const users = new Table("users");
  const posts = new Table("posts");
  const compile = (node: Nodes.Node) => new Visitors.SQLite(testConnection).compile(node);
  const joined = () => users.join(posts).on(posts.get("user_id").eq(users.get("id")));

  it("aliases the updated table and self-joins on the key", () => {
    const um = joined().compileUpdate([[users.get("name"), "a"]], users.get("id"));
    expect(compile(um.ast)).toBe(
      'UPDATE "users" AS "__active_record_update_alias" SET "name" = \'a\' ' +
        'FROM "users" INNER JOIN "posts" ON "posts"."user_id" = "users"."id" ' +
        'WHERE "users"."id" = "__active_record_update_alias"."id"',
    );
  });

  it("keeps the subquery when the UPDATE has a limit", () => {
    const um = joined()
      .take(1)
      .compileUpdate([[users.get("name"), "a"]], users.get("id"));
    expect(compile(um.ast)).toContain('UPDATE "users" SET "name" = \'a\' WHERE ("users"."id") IN');
  });

  it("keeps the subquery for a joined DELETE", () => {
    const dm = joined().compileDelete(users.get("id"));
    expect(compile(dm.ast)).toBe(
      'DELETE FROM "users" WHERE ("users"."id") IN (SELECT "users"."id" FROM "users" ' +
        'INNER JOIN "posts" ON "posts"."user_id" = "users"."id")',
    );
  });
});
