import { StandardError } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import {
  CheckViolation,
  ConnectionBad,
  Constants,
  DuplicateTable,
  Error,
  FeatureNotSupported,
  ForeignKeyViolation,
  IntegrityConstraintViolation,
  Result,
  ServerError,
  SyntaxErrorOrAccessRuleViolation,
  lookupErrorClass,
} from "../lib/index.js";

describe("PG::Error", () => {
  it("carries connection and result and aliases error to message", () => {
    const connection = {};
    const result = new Result({ command: "", rowCount: null, oid: 0, fields: [], rows: [] });
    const err = new ConnectionBad("gone", { connection, result });
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(StandardError);
    expect(err.connection).toBe(connection);
    expect(err.result).toBe(result);
    expect(err.error).toBe("gone");
  });

  it("defaults connection and result to nil", () => {
    const err = new Error();
    expect(err.connection).toBeNull();
    expect(err.result).toBeNull();
  });

  it("defines FeatureNotSupported under ServerError", () => {
    expect(new FeatureNotSupported()).toBeInstanceOf(ServerError);
  });

  it("defines the constraint and duplicate table errors under their SQLSTATE class", () => {
    expect(lookupErrorClass("23503")).toBe(ForeignKeyViolation);
    expect(lookupErrorClass("23514")).toBe(CheckViolation);
    expect(lookupErrorClass("23000")).toBe(IntegrityConstraintViolation);
    expect(lookupErrorClass("23999")).toBe(IntegrityConstraintViolation);
    expect(lookupErrorClass("42P07")).toBe(DuplicateTable);
    expect(new ForeignKeyViolation()).toBeInstanceOf(IntegrityConstraintViolation);
    expect(new CheckViolation()).toBeInstanceOf(IntegrityConstraintViolation);
    expect(new DuplicateTable()).toBeInstanceOf(SyntaxErrorOrAccessRuleViolation);
  });
});

describe("PG::Constants", () => {
  it("answers libpq's values", () => {
    expect(Constants.CONNECTION_OK).toBe(0);
    expect(Constants.PQTRANS_INERROR).toBe(3);
    expect(Constants.PG_DIAG_SQLSTATE).toBe("C".charCodeAt(0));
  });
});
