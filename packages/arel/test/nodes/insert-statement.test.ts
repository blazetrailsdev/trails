import { describe, it, expect } from "vitest";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import { Nodes } from "../../lib/index.js";
import type { Node } from "../../lib/nodes/node.js";
import { assertNotSame } from "../support/assertions.js";
import { uniq } from "../support/uniq.js";

const words = (...names: string[]): Node[] => names as unknown as Node[];

describe("Arel::Nodes::InsertStatementTest", () => {
  describe("#clone", () => {
    it("clones columns and values", () => {
      const statement = new Nodes.InsertStatement();
      statement.columns = words("a", "b", "c");
      statement.values = words("x", "y", "z") as unknown as Node;

      const dolly = rbObjClone(statement);
      expect(dolly.columns).toEqual(statement.columns);
      expect(dolly.values).toEqual(statement.values);

      assertNotSame(statement.columns, dolly.columns);
      assertNotSame(statement.values, dolly.values);
    });
  });

  describe("equality", () => {
    it("is equal with equal ivars", () => {
      const statement1 = new Nodes.InsertStatement();
      statement1.columns = words("a", "b", "c");
      statement1.values = words("x", "y", "z") as unknown as Node;
      const statement2 = new Nodes.InsertStatement();
      statement2.columns = words("a", "b", "c");
      statement2.values = words("x", "y", "z") as unknown as Node;
      const array = [statement1, statement2];
      expect(uniq(array).length).toBe(1);
    });

    it("is not equal with different ivars", () => {
      const statement1 = new Nodes.InsertStatement();
      statement1.columns = words("a", "b", "c");
      statement1.values = words("x", "y", "z") as unknown as Node;
      const statement2 = new Nodes.InsertStatement();
      statement2.columns = words("a", "b", "c");
      statement2.values = words("1", "2", "3") as unknown as Node;
      const array = [statement1, statement2];
      expect(uniq(array).length).toBe(2);
    });
  });
});
