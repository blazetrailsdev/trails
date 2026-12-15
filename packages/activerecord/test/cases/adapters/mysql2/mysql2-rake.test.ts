import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  getChildProcessAsync,
  type ChildProcessAdapter,
} from "@blazetrails/ruby-compat/child-process-adapter";
import { stdout, stderr } from "@blazetrails/ruby-compat/process-adapter";
import { DatabaseTasks } from "../../../../lib/tasks/database-tasks.js";
import "../../../../lib/tasks/mysql-database-tasks.js";
import { HashConfig } from "../../../../lib/database-configurations/hash-config.js";
import { DatabaseAlreadyExists } from "../../../../lib/errors.js";
import { Base } from "../../../../lib/base.js";
import { SchemaDumper } from "../../../../lib/schema-dumper.js";
import { currentAdapter } from "../../../support/adapter-helper.js";

async function withStubbedConnection(
  connection: unknown,
  block: () => Promise<void>,
): Promise<void> {
  const spy = vi.spyOn(Base, "connectionPool").mockReturnValue({
    leaseConnection: async () => connection,
  } as unknown as ReturnType<typeof Base.connectionPool>);
  try {
    await block();
  } finally {
    spy.mockRestore();
  }
}

async function withStubbedConnectionEstablishConnection(
  connection: unknown,
  block: () => Promise<void>,
): Promise<void> {
  vi.spyOn(Base, "establishConnection").mockResolvedValue(
    undefined as unknown as Awaited<ReturnType<typeof Base.establishConnection>>,
  );
  await withStubbedConnection(connection, block);
}

function captureStreams(): { out: () => string; err: () => string } {
  let outString = "";
  let errString = "";
  vi.spyOn(stdout, "write").mockImplementation((chunk) => {
    outString += String(chunk);
    return true;
  });
  vi.spyOn(stderr, "write").mockImplementation((chunk) => {
    errString += String(chunk);
    return true;
  });
  return { out: () => outString, err: () => errString };
}

function configuration(overrides: Record<string, unknown> = {}): HashConfig {
  return new HashConfig("default_env", "primary", {
    adapter: "mysql2",
    database: "my-app-db",
    ...overrides,
  });
}

describe.runIf(currentAdapter("Mysql2Adapter"))("MysqlDBCreateTest", () => {
  let connection: { createDatabase: ReturnType<typeof vi.fn> };
  let streams: ReturnType<typeof captureStreams>;

  beforeEach(() => {
    connection = { createDatabase: vi.fn(async () => {}) };
    streams = captureStreams();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("establishes connection without database", async () => {
    const establishConnection = vi
      .spyOn(Base, "establishConnection")
      .mockResolvedValue(
        undefined as unknown as Awaited<ReturnType<typeof Base.establishConnection>>,
      );

    const dbConfig = configuration();

    await withStubbedConnection(connection, async () => {
      await DatabaseTasks.create(dbConfig);
    });

    expect(establishConnection).toHaveBeenCalledTimes(2);
    expect(establishConnection).toHaveBeenNthCalledWith(1, { adapter: "mysql2", database: null });
    expect(establishConnection).toHaveBeenNthCalledWith(2, dbConfig);
  });

  it("creates database with no default options", async () => {
    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.create(configuration());
    });

    expect(connection.createDatabase).toHaveBeenCalledWith("my-app-db", {});
  });

  it("creates database with given encoding", async () => {
    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.create(configuration({ encoding: "latin1" }));
    });

    expect(connection.createDatabase).toHaveBeenCalledWith("my-app-db", { charset: "latin1" });
  });

  it("creates database with given collation", async () => {
    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.create(configuration({ collation: "latin1_swedish_ci" }));
    });

    expect(connection.createDatabase).toHaveBeenCalledWith("my-app-db", {
      collation: "latin1_swedish_ci",
    });
  });

  it("when database created successfully outputs info to stdout", async () => {
    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.create(configuration());
    });

    expect(streams.out()).toEqual("Created database 'my-app-db'\n");
  });

  it("create when database exists outputs info to stderr", async () => {
    connection.createDatabase = vi.fn(async () => {
      throw new DatabaseAlreadyExists("Can't create database 'my-app-db'; database exists");
    });

    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.create(configuration());
    });

    expect(streams.err()).toEqual("Database 'my-app-db' already exists\n");
  });
});

describe.runIf(currentAdapter("Mysql2Adapter"))("MysqlDBCreateWithInvalidPermissionsTest", () => {
  beforeEach(() => {
    captureStreams();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("raises error", async () => {
    const error = new Error("Invalid permissions");
    vi.spyOn(Base, "establishConnection").mockRejectedValue(error);

    await expect(
      DatabaseTasks.create(configuration({ username: "pat", password: "wossname" })),
    ).rejects.toThrow("Invalid permissions");
  });
});

describe.runIf(currentAdapter("Mysql2Adapter"))("MySQLDBDropTest", () => {
  let connection: { dropDatabase: ReturnType<typeof vi.fn> };
  let streams: ReturnType<typeof captureStreams>;

  beforeEach(() => {
    connection = { dropDatabase: vi.fn(async () => {}) };
    streams = captureStreams();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("establishes connection to mysql database", async () => {
    const establishConnection = vi
      .spyOn(Base, "establishConnection")
      .mockResolvedValue(
        undefined as unknown as Awaited<ReturnType<typeof Base.establishConnection>>,
      );

    const dbConfig = configuration();

    await withStubbedConnection(connection, async () => {
      await DatabaseTasks.drop(dbConfig);
    });

    expect(establishConnection).toHaveBeenCalledWith(dbConfig);
  });

  it("drops database", async () => {
    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.drop(configuration());
    });

    expect(connection.dropDatabase).toHaveBeenCalledWith("my-app-db");
  });

  it("when database dropped successfully outputs info to stdout", async () => {
    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.drop(configuration());
    });

    expect(streams.out()).toEqual("Dropped database 'my-app-db'\n");
  });
});

describe.runIf(currentAdapter("Mysql2Adapter"))("MySQLPurgeTest", () => {
  let connection: { recreateDatabase: ReturnType<typeof vi.fn> };
  const purgeConfiguration = (overrides: Record<string, unknown> = {}): HashConfig =>
    new HashConfig("default_env", "primary", {
      adapter: "mysql2",
      database: "test-db",
      ...overrides,
    });

  beforeEach(() => {
    connection = { recreateDatabase: vi.fn(async () => {}) };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("establishes connection without database", async () => {
    const establishConnection = vi
      .spyOn(Base, "establishConnection")
      .mockResolvedValue(
        undefined as unknown as Awaited<ReturnType<typeof Base.establishConnection>>,
      );

    await withStubbedConnection(connection, async () => {
      await DatabaseTasks.purge(purgeConfiguration());
    });

    expect(establishConnection).toHaveBeenCalledTimes(2);
  });

  it("recreates database with no default options", async () => {
    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.purge(purgeConfiguration());
    });

    expect(connection.recreateDatabase).toHaveBeenCalledWith("test-db", {});
  });

  it("recreates database with the given options", async () => {
    await withStubbedConnectionEstablishConnection(connection, async () => {
      await DatabaseTasks.purge(
        purgeConfiguration({ encoding: "latin", collation: "latin1_swedish_ci" }),
      );
    });

    expect(connection.recreateDatabase).toHaveBeenCalledWith("test-db", {
      charset: "latin",
      collation: "latin1_swedish_ci",
    });
  });
});

describe.runIf(currentAdapter("Mysql2Adapter"))("MysqlDBCharsetTest", () => {
  beforeEach(() => {});

  it("db retrieves charset", async () => {
    const charset = vi.fn(async () => "utf8mb4");

    await withStubbedConnection({ charset }, async () => {
      await DatabaseTasks.charset(configuration());
    });

    expect(charset).toHaveBeenCalled();
  });
});

describe.runIf(currentAdapter("Mysql2Adapter"))("MysqlDBCollationTest", () => {
  beforeEach(() => {});

  it("db retrieves collation", async () => {
    const collation = vi.fn(async () => "utf8mb4_general_ci");

    await withStubbedConnection({ collation }, async () => {
      await DatabaseTasks.collation(configuration());
    });

    expect(collation).toHaveBeenCalled();
  });
});

describe.runIf(currentAdapter("Mysql2Adapter"))("MySQLStructureDumpTest", () => {
  const filename = "awesome-file.sql";
  const configurationDb = new HashConfig("default_env", "primary", {
    adapter: "mysql2",
    database: "test-db",
  });
  let system: ReturnType<typeof vi.fn>;
  let previousFlags: typeof DatabaseTasks.structureDumpFlags;

  beforeEach(async () => {
    previousFlags = DatabaseTasks.structureDumpFlags;
    const childProcess = await getChildProcessAsync();
    system = vi
      .spyOn(childProcess as Required<ChildProcessAdapter>, "system")
      .mockResolvedValue({ pid: 1, status: 0, signal: null }) as ReturnType<typeof vi.fn>;
  });

  afterEach(() => {
    DatabaseTasks.structureDumpFlags = previousFlags;
    vi.restoreAllMocks();
  });

  it("structure dump", async () => {
    await DatabaseTasks.structureDump(configurationDb, filename);

    expect(system).toHaveBeenCalledWith(
      "mysqldump",
      expect.anything(),
      ["--result-file", filename, "--no-data", "--routines", "--skip-comments", "test-db"],
      {},
      null,
    );
  });

  it("structure dump with extra flags", async () => {
    const expectedCommand = [
      "--noop",
      "--result-file",
      filename,
      "--no-data",
      "--routines",
      "--skip-comments",
      "test-db",
    ];
    DatabaseTasks.structureDumpFlags = ["--noop"];

    await DatabaseTasks.structureDump(configurationDb, filename);

    expect(system).toHaveBeenCalledWith("mysqldump", expect.anything(), expectedCommand, {}, null);
  });

  it("structure dump with hash extra flags for a different driver", async () => {
    const expectedCommand = [
      "--result-file",
      filename,
      "--no-data",
      "--routines",
      "--skip-comments",
      "test-db",
    ];
    DatabaseTasks.structureDumpFlags = { postgresql: ["--noop"] };

    await DatabaseTasks.structureDump(configurationDb, filename);

    expect(system).toHaveBeenCalledWith("mysqldump", expect.anything(), expectedCommand, {}, null);
  });

  it("structure dump with hash extra flags for the correct driver", async () => {
    const expectedCommand = [
      "--noop",
      "--result-file",
      filename,
      "--no-data",
      "--routines",
      "--skip-comments",
      "test-db",
    ];
    DatabaseTasks.structureDumpFlags = { mysql2: ["--noop"] };

    await DatabaseTasks.structureDump(configurationDb, filename);

    expect(system).toHaveBeenCalledWith("mysqldump", expect.anything(), expectedCommand, {}, null);
  });

  it("structure dump with ignore tables", async () => {
    const previous = SchemaDumper.ignoreTables;
    SchemaDumper.ignoreTables = [/^prefix_/, "ignored_foo"];
    try {
      await withStubbedConnection(
        { dataSources: async () => ["foo", "bar", "prefix_foo", "ignored_foo"] },
        async () => {
          await DatabaseTasks.structureDump(configurationDb, filename);
        },
      );
    } finally {
      SchemaDumper.ignoreTables = previous;
    }

    expect(system).toHaveBeenCalledWith(
      "mysqldump",
      expect.anything(),
      [
        "--result-file",
        filename,
        "--no-data",
        "--routines",
        "--skip-comments",
        "--ignore-table=test-db.prefix_foo",
        "--ignore-table=test-db.ignored_foo",
        "test-db",
      ],
      {},
      null,
    );
  });

  it("warn when external structure dump command execution fails", async () => {
    system.mockResolvedValue({ pid: 1, status: 1, signal: null });

    let message = "";
    await expect(
      DatabaseTasks.structureDump(configurationDb, filename).catch((e: Error) => {
        message = e.message;
        throw e;
      }),
    ).rejects.toThrow(Error);

    expect(system).toHaveBeenCalledWith(
      "mysqldump",
      expect.anything(),
      ["--result-file", filename, "--no-data", "--routines", "--skip-comments", "test-db"],
      {},
      null,
    );
    expect(message).toMatch(/^failed to execute:\nmysqldump/);
  });

  it("structure dump command failure does not leak the password", async () => {
    system.mockResolvedValue({ pid: 1, status: 1, signal: null });
    const config = new HashConfig("default_env", "primary", {
      adapter: "mysql2",
      database: "test-db",
      username: "pat",
      password: "wossname",
    });

    let message = "";
    await expect(
      DatabaseTasks.structureDump(config, filename).catch((e: Error) => {
        message = e.message;
        throw e;
      }),
    ).rejects.toThrow(Error);

    expect(system).toHaveBeenCalledWith(
      "mysqldump",
      expect.anything(),
      [
        "--user=pat",
        "--password=wossname",
        "--result-file",
        filename,
        "--no-data",
        "--routines",
        "--skip-comments",
        "test-db",
      ],
      {},
      null,
    );
    expect(message).not.toMatch(/wossname/);
    expect(message).toContain("--password=[FILTERED]");
  });

  it("structure dump with port number", async () => {
    const config = new HashConfig("default_env", "primary", {
      adapter: "mysql2",
      database: "test-db",
      port: 10000,
    });

    await DatabaseTasks.structureDump(config, filename);

    expect(system).toHaveBeenCalledWith(
      "mysqldump",
      expect.anything(),
      [
        "--port=10000",
        "--result-file",
        filename,
        "--no-data",
        "--routines",
        "--skip-comments",
        "test-db",
      ],
      {},
      null,
    );
  });

  it("structure dump with ssl", async () => {
    const config = new HashConfig("default_env", "primary", {
      adapter: "mysql2",
      database: "test-db",
      sslca: "ca.crt",
    });

    await DatabaseTasks.structureDump(config, filename);

    expect(system).toHaveBeenCalledWith(
      "mysqldump",
      expect.anything(),
      [
        "--ssl-ca=ca.crt",
        "--result-file",
        filename,
        "--no-data",
        "--routines",
        "--skip-comments",
        "test-db",
      ],
      {},
      null,
    );
  });

  it("structure dump ignores ssl options mysql2 does not accept", async () => {
    const config = new HashConfig("default_env", "primary", {
      adapter: "mysql2",
      database: "test-db",
      sslCa: "ca.crt",
    });

    await DatabaseTasks.structureDump(config, filename);

    expect(system).toHaveBeenCalledWith(
      "mysqldump",
      expect.anything(),
      ["--result-file", filename, "--no-data", "--routines", "--skip-comments", "test-db"],
      {},
      null,
    );
  });
});

describe.runIf(currentAdapter("Mysql2Adapter"))("MySQLStructureLoadTest", () => {
  const filename = "awesome-file.sql";
  const configuration = new HashConfig("default_env", "primary", {
    adapter: "mysql2",
    database: "test-db",
  });
  const executeArg = `SET FOREIGN_KEY_CHECKS = 0; SOURCE ${filename}; SET FOREIGN_KEY_CHECKS = 1`;
  let system: ReturnType<typeof vi.fn>;
  let previousFlags: typeof DatabaseTasks.structureLoadFlags;

  beforeEach(async () => {
    previousFlags = DatabaseTasks.structureLoadFlags;
    const childProcess = await getChildProcessAsync();
    system = vi
      .spyOn(childProcess as Required<ChildProcessAdapter>, "system")
      .mockResolvedValue({ pid: 1, status: 0, signal: null }) as ReturnType<typeof vi.fn>;
  });

  afterEach(() => {
    DatabaseTasks.structureLoadFlags = previousFlags;
    vi.restoreAllMocks();
  });

  it("structure load", async () => {
    const expectedCommand = ["--noop", "--execute", executeArg, "--database", "test-db"];
    DatabaseTasks.structureLoadFlags = ["--noop"];

    await DatabaseTasks.structureLoad(configuration, filename);

    expect(system).toHaveBeenCalledWith("mysql", expect.anything(), expectedCommand, {}, null);
  });

  it("structure load with hash extra flags for a different driver", async () => {
    const expectedCommand = ["--execute", executeArg, "--database", "test-db"];
    DatabaseTasks.structureLoadFlags = { postgresql: ["--noop"] };

    await DatabaseTasks.structureLoad(configuration, filename);

    expect(system).toHaveBeenCalledWith("mysql", expect.anything(), expectedCommand, {}, null);
  });

  it("structure load with hash extra flags for the correct driver", async () => {
    const expectedCommand = ["--noop", "--execute", executeArg, "--database", "test-db"];
    DatabaseTasks.structureLoadFlags = { mysql2: ["--noop"] };

    await DatabaseTasks.structureLoad(configuration, filename);

    expect(system).toHaveBeenCalledWith("mysql", expect.anything(), expectedCommand, {}, null);
  });
});
