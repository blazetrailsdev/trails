import { it, expect, beforeEach, afterEach, vi } from "vitest";
import { fakePgConnection } from "../../../support/fake-pg-connection.js";
import pg from "pg";
import { describeIfPg, PostgreSQLAdapter, PG_TEST_CONFIG } from "./test-helper.js";
import {
  ConnectionFailed,
  ConnectionNotEstablished,
  NoDatabaseError,
  StatementInvalid,
} from "../../../../lib/errors.js";
import { Connection, type Connection as PGConnection } from "@blazetrails/pg";
import { PG } from "@blazetrails/pg";
import { fixtures } from "../../../support/use-fixtures.js";

describeIfPg("PG::Error#result (trails)", () => {
  let adapter: PostgreSQLAdapter;

  fixtures([]);

  beforeEach(() => {
    adapter = new PostgreSQLAdapter({ ...PG_TEST_CONFIG });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await adapter.disconnectBang();
  });

  async function rawConnection(): Promise<PGConnection> {
    await adapter.execute("SELECT 1");
    return (adapter as unknown as { _rawConnection: PGConnection })._rawConnection;
  }

  it("a server error from perform_query carries the SQLSTATE through result", async () => {
    const error = (await adapter
      .execute("SELECT * FROM missing_error_result_table")
      .catch((e: unknown) => e)) as StatementInvalid;
    expect(error).toBeInstanceOf(StatementInvalid);
    const cause = error.cause as PG.Error;
    expect(cause).toBeInstanceOf(PG.ServerError);
    expect(cause.result?.errorField(PG.PG_DIAG_SQLSTATE)).toBe("42P01");
    expect(cause.connection).not.toBeNull();
    expect(cause).not.toBeInstanceOf(PG.ConnectionBad);
  });

  it("a server error raises the class its SQLSTATE names, as lookup_error_class does", async () => {
    const error = (await adapter
      .execute("SELECT count(*) FROM pg_class FOR UPDATE")
      .catch((e: unknown) => e)) as StatementInvalid;
    const cause = error.cause as PG.Error;
    expect(cause).toBeInstanceOf(PG.FeatureNotSupported);
    expect(cause.result?.errorField(PG.PG_DIAG_SQLSTATE)).toBe("0A000");
  });

  it.for([
    ["ForeignKeyViolation", "INSERT INTO fk_test_has_fk (fk_id) VALUES (-1)"],
    [
      "CheckViolation",
      "ALTER TABLE accounts ADD CHECK (credit_limit < -1000), ADD CHECK (id < 0); " +
        "INSERT INTO accounts (id, credit_limit) VALUES (9999, 1)",
    ],
    ["DuplicateTable", "CREATE TABLE accounts (id integer)"],
  ] as const)("a %s is raised by the statement that violates it", async ([name, sql]) => {
    const error = (await adapter
      .transaction(async () => {
        await adapter.execute(sql);
      })
      .catch((e: unknown) => e)) as StatementInvalid;
    expect((error.cause as PG.Error).constructor).toBe(PG[name]);
  });

  it("a server error's result is a PG::Result answering every diagnostic field", async () => {
    const error = (await adapter
      .execute("SELECT * FROM missing_error_result_table")
      .catch((e: unknown) => e)) as StatementInvalid;
    const result = (error.cause as PG.Error).result!;
    expect(result).toBeInstanceOf(PG.Result);
    expect(result.resultErrorField(PG.PG_DIAG_SEVERITY)).toBe("ERROR");
    expect(result.errorField(PG.PG_DIAG_MESSAGE_PRIMARY)).toMatch(/missing_error_result_table/);
    expect(result.errorField(PG.PG_DIAG_STATEMENT_POSITION)).toBe("15");
    expect(result.errorField(PG.PG_DIAG_SOURCE_FILE)).toMatch(/\.c$/);
    expect(result.errorField(PG.PG_DIAG_MESSAGE_HINT)).toBeNull();
  });

  it("a server error from prepare is a PG::ServerError", async () => {
    const conn = await rawConnection();
    const error = (await conn
      .prepare("pg_error_result", "SELEC 1")
      .catch((e: unknown) => e)) as PG.Error;
    expect(error).toBeInstanceOf(PG.ServerError);
    expect(error.result?.errorField(PG.PG_DIAG_SQLSTATE)).toBe("42601");
  });

  it("a connection-level failure answers a nil result and is a ConnectionBad", async () => {
    const conn = await rawConnection();
    await conn.close();
    const error = (await conn.asyncExec("SELECT 1").catch((e: unknown) => e)) as PG.Error;
    expect(error.result).toBeNull();
    expect(error).toBeInstanceOf(PG.ConnectionBad);
    expect(error.message).toBe("connection is closed");
  });

  it("a failed connect is a ConnectionBad before new_client translates it", async () => {
    const params = { host: "localhost", port: 59999, dbname: "nonexistent" };
    await expect(PostgreSQLAdapter.newClient(params)).rejects.toBeInstanceOf(
      ConnectionNotEstablished,
    );
    const error = (await Connection.new(params).catch((e: unknown) => e)) as PG.Error;
    expect(error).toBeInstanceOf(PG.ConnectionBad);
    expect(error.message.endsWith("\n")).toBe(true);
    expect(error.result).toBeNull();
  });

  it("a severed connection met by a mocked raw query is still a ConnectionFailed", async () => {
    const conn = await rawConnection();
    vi.spyOn(conn, "asyncExec").mockRejectedValue(
      new PG.ConnectionBad("Connection terminated unexpectedly\n"),
    );
    const error = await adapter.execute("SELECT 1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConnectionFailed);
    expect((error as Error).cause).toBeInstanceOf(PG.ConnectionBad);
  });

  it("an error raised anywhere else does not answer result", () => {
    expect("result" in new Error("Connection terminated")).toBe(false);
    expect(new Error("Connection terminated")).not.toBeInstanceOf(PG.ConnectionBad);
  });

  it("new_client rescues a driver error and reads the database from conn_params", async () => {
    vi.spyOn(pg.Client.prototype, "connect").mockRejectedValue(
      Object.assign(new pg.DatabaseError('database "nope" does not exist', 0, "error"), {
        code: "3D000",
      }),
    );
    await expect(PostgreSQLAdapter.newClient({ dbname: "nope" })).rejects.toBeInstanceOf(
      NoDatabaseError,
    );
  });

  it("new_client lets an error the driver did not raise propagate unchanged", async () => {
    const error = new TypeError("not a driver error");
    vi.spyOn(pg.Client.prototype, "connect").mockRejectedValue(error);
    expect(await PostgreSQLAdapter.newClient({ dbname: "nope" }).catch((e) => e)).toBe(error);
    expect(error).not.toBeInstanceOf(PG.Error);
  });

  it("is_cached_plan_failure? reads SQLSTATE and source function through result", async () => {
    const error = Object.assign(
      new pg.DatabaseError("cached plan must not change result type", 0, "error"),
      { code: "0A000", routine: "RevalidateCachedQuery" },
    );
    const raised = await fakePgConnection({ query: () => Promise.reject(error) })
      .asyncExec("SELECT 1")
      .catch((e: unknown) => e);
    expect(adapter.isCachedPlanFailure(error as never)).toBe(false);
    expect(adapter.isCachedPlanFailure(raised as never)).toBe(true);
    expect(adapter.isCachedPlanFailure(new PG.ConnectionBad("gone"))).toBe(false);
  });

  it("an Error that merely carries a result is not a PG::Error", () => {
    const error = Object.assign(new Error("not from the driver"), { result: null });
    expect(error).not.toBeInstanceOf(PG.Error);
  });
});
