import { describe, it, expect } from "vitest";
import {
  operatorSpelling,
  OPERATOR_SPELLING_BY_FQN,
  resetOperatorSpellingUsage,
  unusedOperatorSpellings,
} from "../../lib/api-compare/operator-order-spelling.js";
import { OPERATORS } from "@blazetrails/parity/conventions";

describe("operatorSpelling", () => {
  it("resolves `[]` to the class-specific spelling per fqn", () => {
    expect(operatorSpelling("Arel::Table", "[]")).toEqual(["get"]);
    expect(operatorSpelling("Arel::Nodes::TableAlias", "[]")).toEqual(["get"]);
    expect(operatorSpelling("ActiveModel::AttributeSet", "[]")).toEqual(["getAttribute"]);
    expect(operatorSpelling("ActiveModel::Errors", "[]")).toEqual(["get"]);
    expect(operatorSpelling("ActiveModel::LazyAttributeHash", "[]")).toEqual(["get"]);
  });

  it("resolves the AttributeSet `[]=` port", () => {
    expect(operatorSpelling("ActiveModel::AttributeSet", "[]=")).toEqual(["set"]);
    expect(operatorSpelling("ActiveModel::LazyAttributeHash", "[]=")).toEqual(["set"]);
  });

  it("resolves `==` to each class's equality port", () => {
    expect(operatorSpelling("ActiveModel::Attribute", "==")).toEqual(["equals"]);
    expect(operatorSpelling("ActiveModel::AttributeSet", "==")).toEqual(["equals"]);
    expect(operatorSpelling("ActiveModel::LazyAttributeHash", "==")).toEqual(["equals"]);
    expect(operatorSpelling("ActiveModel::Type::Value", "==")).toEqual(["equals"]);
    expect(operatorSpelling("ActiveRecord::Result::IndexedRow", "==")).toEqual(["equals"]);
    expect(operatorSpelling("ActiveRecord::Reflection::MacroReflection", "==")).toEqual(["equals"]);
  });

  it("resolves `<=>` to the comparison port", () => {
    expect(operatorSpelling("ActiveModel::Name", "<=>")).toEqual(["compare"]);
  });

  it("resolves ActiveModel::Name's `=~` / `!~` to the match-operator ports", () => {
    expect(operatorSpelling("ActiveModel::Name", "=~")).toEqual(["matchOperator"]);
    expect(operatorSpelling("ActiveModel::Name", "!~")).toEqual(["notMatchOperator"]);
  });

  it("resolves `[]` / `[]=` pairs to distinct accessor spellings", () => {
    const pool = "ActiveRecord::ConnectionAdapters::StatementPool";
    expect(operatorSpelling(pool, "[]")).toEqual(["get"]);
    expect(operatorSpelling(pool, "[]=")).toEqual(["set"]);
    expect(operatorSpelling("ActiveRecord::Result", "[]")).toEqual(["at"]);
    const attributeMethods = "ActiveRecord::AttributeMethods";
    expect(operatorSpelling(attributeMethods, "[]")).toEqual(["get"]);
    expect(operatorSpelling(attributeMethods, "[]=")).toEqual(["set"]);
  });

  it("resolves every Arel::Math operator to its named mixin spelling", () => {
    expect(operatorSpelling("Arel::Math", "*")).toEqual(["multiply"]);
    expect(operatorSpelling("Arel::Math", "+")).toEqual(["add"]);
    expect(operatorSpelling("Arel::Math", "-")).toEqual(["subtract"]);
    expect(operatorSpelling("Arel::Math", "/")).toEqual(["divide"]);
    expect(operatorSpelling("Arel::Math", "&")).toEqual(["bitwiseAnd"]);
    expect(operatorSpelling("Arel::Math", "|")).toEqual(["bitwiseOr"]);
    expect(operatorSpelling("Arel::Math", "^")).toEqual(["bitwiseXor"]);
    expect(operatorSpelling("Arel::Math", "<<")).toEqual(["bitwiseShiftLeft"]);
    expect(operatorSpelling("Arel::Math", ">>")).toEqual(["bitwiseShiftRight"]);
    expect(operatorSpelling("Arel::Math", "~@")).toEqual(["bitwiseNot"]);
  });

  it("resolves Delegation's records operators to the delegation.ts spellings", () => {
    expect(operatorSpelling("ActiveRecord::Delegation", "[]")).toEqual(["at"]);
    expect(operatorSpelling("ActiveRecord::Delegation", "&")).toEqual(["intersection"]);
    expect(operatorSpelling("ActiveRecord::Delegation", "|")).toEqual(["union"]);
    expect(operatorSpelling("ActiveRecord::Delegation", "+")).toEqual(["plus"]);
    expect(operatorSpelling("ActiveRecord::Delegation", "-")).toEqual(["difference"]);
  });

  it("resolves CompareWithRange's === to the compare-range.ts spelling", () => {
    expect(operatorSpelling("ActiveSupport::CompareWithRange", "===")).toEqual(["caseEquals"]);
  });

  it("resolves both rack-session session-hash element readers to get", () => {
    expect(operatorSpelling("Rack::Session::Abstract::SessionHash", "[]")).toEqual(["get"]);
    expect(
      operatorSpelling("Rack::Session::Abstract::PersistedSecure::SecureSessionHash", "[]"),
    ).toEqual(["get"]);
  });

  it("returns undefined for an unlisted class (stays unmapped)", () => {
    expect(operatorSpelling("Arel::Nodes::Casted", "[]")).toBeUndefined();
    expect(operatorSpelling("Arel::Table", "==")).toBeUndefined();
  });

  it("returns undefined for a non-operator name", () => {
    expect(operatorSpelling("Arel::Table", "having")).toBeUndefined();
    expect(operatorSpelling("Arel::Table", "hash")).toBeUndefined();
  });

  it("reports entries never resolved so a typo'd fqn cannot stay silent", () => {
    resetOperatorSpellingUsage();
    expect(unusedOperatorSpellings()).toContain("Arel::Table#[]");
    operatorSpelling("Arel::Table", "[]");
    expect(unusedOperatorSpellings()).not.toContain("Arel::Table#[]");
    // A key nobody looked up stays reported — this is the dead-entry signal.
    expect(unusedOperatorSpellings()).toContain("ActiveModel::Errors#[]");
    resetOperatorSpellingUsage();
  });

  it("only keys operators recognised by api-compare's OPERATORS set", () => {
    for (const ops of Object.values(OPERATOR_SPELLING_BY_FQN)) {
      for (const op of Object.keys(ops))
        expect(OPERATORS.has(op.replace(/^self\./, ""))).toBe(true);
    }
  });

  it("resolves a singleton operator only through its self.-keyed entry", () => {
    expect(operatorSpelling("ActiveRecord::Migration", "[]", true)).toEqual(["get"]);
    expect(operatorSpelling("ActiveRecord::Migration", "[]", false)).toBeUndefined();
    expect(operatorSpelling("ActiveRecord::Migration", "[]")).toEqual(["get"]);
    expect(operatorSpelling("Arel::Table", "[]", true)).toBeUndefined();
    expect(operatorSpelling("ActionView::Template::SimpleType", "[]", true)).toEqual(["get"]);
    expect(operatorSpelling("ActionView::Template::SimpleType", "[]", false)).toBeUndefined();
  });
});
