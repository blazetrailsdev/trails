import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { getEnv } from "@blazetrails/activesupport";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { TestDatabases } from "../../lib/test-databases.js";
import { Base } from "../../lib/index.js";
import { DatabaseConfigurations } from "../../lib/database-configurations.js";
import { DatabaseTasks } from "../../lib/tasks/database-tasks.js";
import * as connectionHandling from "../../lib/connection-handling.js";
import { fixtures } from "../support/use-fixtures.js";

beforeAll(() => {
  vi.stubEnv("AR_NO_AUTO_SCHEMA", "1");
});
afterAll(() => {
  vi.unstubAllEnvs();
});

describe("TestDatabases.createAndLoadSchema", () => {
  fixtures({});
  let priorConfigs: DatabaseConfigurations;
  beforeEach(() => {
    priorConfigs = Base.configurations();
  });
  afterEach(() => {
    Base.configurations(priorConfigs);
    vi.restoreAllMocks();
  });

  it("suffixes a URL-based config by deriving the database from configuration.url", async () => {
    vi.spyOn(DatabaseTasks, "reconstructFromSchema").mockResolvedValue(undefined);
    vi.spyOn(connectionHandling, "establishConnection").mockResolvedValue(undefined as never);

    Base.configurations({ arunit: { primary: { url: "sqlite3:test/db/primary.sqlite3" } } });

    await TestDatabases.createAndLoadSchema(5, { envName: "arunit" });
    expect(Base.configurations().configsFor({ envName: "arunit", name: "primary" })!.database).toBe(
      "test/db/primary.sqlite3_5",
    );
  });

  it("reconnects through the ensure even when the registry is empty", async () => {
    const mockReconstructFromSchema = vi
      .spyOn(DatabaseTasks, "reconstructFromSchema")
      .mockResolvedValue(undefined);
    const mockEstablishConnection = vi
      .spyOn(connectionHandling, "establishConnection")
      .mockResolvedValue(undefined as never);

    Base.configurations({});

    await TestDatabases.createAndLoadSchema(1, { envName: "arunit" });

    expect(mockReconstructFromSchema).not.toHaveBeenCalled();
    expect(mockEstablishConnection).toHaveBeenCalledWith(undefined);
    expect(mockEstablishConnection.mock.contexts).toContain(Base);
  });

  it("rebuilds only the named database", async () => {
    const mockReconstructFromSchema = vi
      .spyOn(DatabaseTasks, "reconstructFromSchema")
      .mockResolvedValue(undefined);
    vi.spyOn(connectionHandling, "establishConnection").mockResolvedValue(undefined as never);
    Base.configurations({
      arunit: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
        hub: { adapter: "sqlite3", database: "test/db/hub.sqlite3" },
      },
    });
    const databaseOf = (name: string) =>
      Base.configurations().configsFor({ envName: "arunit", name })!.database;

    await TestDatabases.createAndLoadSchema(3, { envName: "arunit", name: "primary" });

    expect(mockReconstructFromSchema.mock.calls.map(([dbConfig]) => dbConfig.name)).toEqual([
      "primary",
    ]);
    expect(databaseOf("primary")).toBe("test/db/primary.sqlite3_3");
    expect(databaseOf("hub")).toBe("test/db/hub.sqlite3");
    await expect(
      TestDatabases.createAndLoadSchema(3, { envName: "arunit", name: "hbu" }),
    ).rejects.toThrow("The `hbu` database is not configured for the `arunit` environment.");
  });

  it("restores VERBOSE and re-establishes connection after schema load failure", async () => {
    const error = new Error("schema load failed");
    vi.spyOn(DatabaseTasks, "reconstructFromSchema").mockRejectedValue(error);
    const mockEstablishConnection = vi
      .spyOn(connectionHandling, "establishConnection")
      .mockResolvedValue(undefined as never);

    Base.configurations({ arunit: { primary: { url: "sqlite3:test/db/primary.sqlite3" } } });

    const originalVerbose = getEnv("VERBOSE");
    setEnv("VERBOSE", "1");

    try {
      await expect(TestDatabases.createAndLoadSchema(7, { envName: "arunit" })).rejects.toThrow(
        error,
      );
      expect(mockEstablishConnection).toHaveBeenCalledWith(undefined);
      expect(mockEstablishConnection.mock.contexts).toContain(Base);
      expect(getEnv("VERBOSE")).toBe("1");
    } finally {
      setEnv("VERBOSE", originalVerbose);
    }
  });
});
