import { describe, it, expect } from "vitest";
import { assert, assertNot } from "@blazetrails/activesupport/testing/assertions";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Result } from "../../lib/result.js";
import { ValueType } from "@blazetrails/activemodel";

function assertKindOf(klass: NumberConstructor, actual: unknown): void {
  assert(
    klass === Number && Number.isInteger(actual),
    `Expected ${String(actual)} to be an Integer`,
  );
}

function buildResult(): Result {
  return new Result(
    ["col_1", "col_2"],
    [
      ["row 1 col 1", "row 1 col 2"],
      ["row 2 col 1", "row 2 col 2"],
      ["row 3 col 1", "row 3 col 2"],
    ],
    null,
    { affectedRows: 3 },
  );
}

const integerType = {
  deserialize(value: unknown): number {
    return parseInt(String(value), 10);
  },
};

const floatType = {
  deserialize(value: unknown): number {
    return parseFloat(String(value));
  },
};

describe("ResultTest", () => {
  it("includes_column?", () => {
    const result = buildResult();
    expect(result.includesColumn("col_1")).toBeTruthy();
    assertNot(result.includesColumn("foo"));
  });

  it("length", () => {
    expect(buildResult().length).toBe(3);
  });

  it("to_a returns row_hashes", () => {
    expect(buildResult().toArray()).toEqual([
      { col_1: "row 1 col 1", col_2: "row 1 col 2" },
      { col_1: "row 2 col 1", col_2: "row 2 col 2" },
      { col_1: "row 3 col 1", col_2: "row 3 col 2" },
    ]);
  });

  it("first returns first row as a hash", () => {
    const result = buildResult();
    expect(result.first()).toEqual({ col_1: "row 1 col 1", col_2: "row 1 col 2" });
    expect(result.first(1)).toEqual([{ col_1: "row 1 col 1", col_2: "row 1 col 2" }]);
    expect(result.first(2)).toEqual([
      { col_1: "row 1 col 1", col_2: "row 1 col 2" },
      { col_1: "row 2 col 1", col_2: "row 2 col 2" },
    ]);
    expect(result.first(3)).toEqual([
      { col_1: "row 1 col 1", col_2: "row 1 col 2" },
      { col_1: "row 2 col 1", col_2: "row 2 col 2" },
      { col_1: "row 3 col 1", col_2: "row 3 col 2" },
    ]);
  });

  it("last returns last row as a hash", () => {
    const result = buildResult();
    expect(result.last()).toEqual({ col_1: "row 3 col 1", col_2: "row 3 col 2" });
    expect(result.last(1)).toEqual([{ col_1: "row 3 col 1", col_2: "row 3 col 2" }]);
    expect(result.last(2)).toEqual([
      { col_1: "row 2 col 1", col_2: "row 2 col 2" },
      { col_1: "row 3 col 1", col_2: "row 3 col 2" },
    ]);
    expect(result.last(3)).toEqual([
      { col_1: "row 1 col 1", col_2: "row 1 col 2" },
      { col_1: "row 2 col 1", col_2: "row 2 col 2" },
      { col_1: "row 3 col 1", col_2: "row 3 col 2" },
    ]);
  });

  it("each with block returns row hashes", () => {
    buildResult().each((row) => {
      expect(Object.keys(row)).toEqual(["col_1", "col_2"]);
    });
  });

  it("each without block returns an enumerator", () => {
    const iter = buildResult().each();
    let index = 0;
    for (const row of iter) {
      expect(Object.keys(row)).toEqual(["col_1", "col_2"]);
      assertKindOf(Number, index);
      index++;
    }
  });

  it("each without block returns a sized enumerator", () => {
    expect(buildResult().each().size).toBe(3);
  });

  it("cast_values returns rows after type casting", () => {
    const values = [
      ["1.1", "2.2"],
      ["3.3", "4.4"],
    ];
    const columns = ["col1", "col2"];
    const types = [integerType, floatType];
    const result = new Result(columns, values, types);

    expect(result.castValues()).toEqual([
      [1, 2.2],
      [3, 4.4],
    ]);
  });

  it("cast_values uses identity type for unknown types", () => {
    const values = [
      ["1.1", "2.2"],
      ["3.3", "4.4"],
    ];
    const columns = ["col1", "col2"];
    const types = [integerType];
    const result = new Result(columns, values, types);

    expect(result.castValues()).toEqual([
      [1, "2.2"],
      [3, "4.4"],
    ]);
  });

  it("cast_values returns single dimensional array if single column", () => {
    const values = [["1.1"], ["3.3"]];
    const columns = ["col1"];
    const types = [integerType];
    const result = new Result(columns, values, types);

    expect(result.castValues()).toEqual([1, 3]);
  });

  it("cast_values can receive types to use instead", () => {
    const values = [
      ["1.1", "2.2"],
      ["3.3", "4.4"],
    ];
    const columns = ["col1", "col2"];
    const types = [integerType, floatType];
    const result = new Result(columns, values, types);

    expect(result.castValues({ col1: floatType })).toEqual([
      [1.1, 2.2],
      [3.3, 4.4],
    ]);
  });

  it("each when two columns have the same name", () => {
    const result = new Result(
      ["foo", "foo"],
      [
        ["col 1", "col 2"],
        ["col 1", "col 2"],
        ["col 1", "col 2"],
      ],
    );

    expect(result.columns.length).toBe(2);
    result.each((row) => {
      expect(Object.keys(row).length).toBe(1);
      expect(row["foo"]).toBe("col 2");
    });
  });

  it("dup preserve all attributes", () => {
    const a = buildResult();
    let b = rbObjDup(a);

    expect(b.columnTypes).toEqual(a.columnTypes);
    expect(b.columns).toEqual(a.columns);
    expect(b.rows).toEqual(a.rows);
    expect(b.columnIndexes).toEqual(a.columnIndexes);
    expect(b.affectedRows).toEqual(a.affectedRows);

    b = rbObjDup(b);

    expect(b.columnTypes).toEqual(a.columnTypes);
    expect(b.columns).toEqual(a.columns);
    expect(b.rows).toEqual(a.rows);
    expect(b.columnIndexes).toEqual(a.columnIndexes);
    expect(b.affectedRows).toEqual(a.affectedRows);
  });

  it("column_types handles nil types in the column_types array", () => {
    const values = [
      ["1.1", "2.2"],
      ["3.3", "4.4"],
    ];
    const columns = ["col1", "col2"];
    const types = [integerType, null];
    const result = new Result(columns, values, types);

    expect(result.columnTypes["col1"]).not.toBeNull();
    expect(result.columnTypes["col2"]).not.toBeNull();

    expect(result.columnTypes["col2"].constructor).toBe(ValueType);

    expect(() => result.columnTypes["col2"].deserialize("test value")).not.toThrow();
  });
});
