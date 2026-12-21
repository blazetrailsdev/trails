import { Logger } from "@blazetrails/activesupport";
import { assertCalledWith } from "@blazetrails/activesupport/testing/method-call-assertions";
import { fixtures } from "../../../support/use-fixtures.js";
import { currentAdapter } from "../../../support/adapter-helper.js";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { leaseMysqlAdapter, Mysql2Adapter } from "./test-helper.js";
import { SQLWarning } from "../../../../lib/errors.js";
import { Base } from "../../../../lib/base.js";
import type { Mysql2Result } from "@blazetrails/mysql2";

describe.runIf(currentAdapter("Mysql2Adapter"))("Mysql2Adapter", () => {
  const { self } = fixtures([]);

  beforeEach(() => {
    self()._originalDbWarningsAction = "ignore";
  });

  let adapter: Mysql2Adapter;
  beforeEach(async () => {
    adapter = await leaseMysqlAdapter();
    await adapter.execute(`SELECT 1 FROM (SELECT 1) AS clear_warnings`);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("WarningsTest", () => {
    it("db_warnings_action :raise on warning", async () => {
      await self().withDbWarningsAction("raise", undefined, async () => {
        const error = await assertRaises([SQLWarning], {}, () =>
          adapter.execute(`SELECT 1 + 'foo'`),
        );

        expect(error.connectionPool).toEqual(adapter.pool);
      });
    });

    it("db_warnings_action :ignore on warning", async () => {
      await self().withDbWarningsAction("ignore", undefined, async () => {
        const result = (await adapter.execute(`SELECT 1 + 'foo' AS v`)) as Mysql2Result<unknown[]>;
        expect(result.toA()[0]).toEqual([1]);
      });
    });

    it("db_warnings_action :log on warning", async () => {
      await self().withDbWarningsAction("log", undefined, async () => {
        const mysqlWarning = `[ActiveRecord::SQLWarning] Truncated incorrect DOUBLE value: 'foo' (1292)`;
        const previousLogger = Base.logger;
        Base.logger = new Logger(null);
        try {
          await assertCalledWith(Base.logger, "warn", [mysqlWarning], {}, async () => {
            await adapter.execute(`SELECT 1 + 'foo'`);
          });
        } finally {
          Base.logger = previousLogger;
        }
      });
    });

    it("db_warnings_action :report on warning", async () => {
      const { ActiveSupport, ErrorReporter } = await import("@blazetrails/activesupport");
      const previousReporter = ActiveSupport.errorReporter;
      const errorReporter = new ErrorReporter();
      const events: Error[] = [];
      errorReporter.subscribe({
        report: (error) => {
          events.push(error);
        },
      });
      ActiveSupport.errorReporter = errorReporter;
      try {
        await self().withDbWarningsAction("report", undefined, async () => {
          await adapter.execute(`SELECT 1 + 'foo'`);

          const warningEvent = events[0];

          expect(warningEvent).toBeInstanceOf(SQLWarning);
          expect(warningEvent.message).toEqual(`Truncated incorrect DOUBLE value: 'foo'`);
        });
      } finally {
        ActiveSupport.errorReporter = previousReporter;
      }
    });

    it("db_warnings_action custom proc on warning", async () => {
      let warningMessage: string | null = null;
      let warningLevel: string | null = null;
      const warningAction = (warning: SQLWarning) => {
        warningMessage = warning.message;
        warningLevel = warning.level;
      };

      await self().withDbWarningsAction(warningAction, undefined, async () => {
        await adapter.execute(`SELECT 1 + 'foo'`);

        expect(warningMessage).toEqual(`Truncated incorrect DOUBLE value: 'foo'`);
        expect(warningLevel).toEqual("Warning");
      });
    });

    it("db_warnings_action allows a list of warnings to ignore", async () => {
      await self().withDbWarningsAction("raise", [/Truncated incorrect DOUBLE value/], async () => {
        const result = (await adapter.execute(`SELECT 1 + 'foo' AS v`)) as Mysql2Result<unknown[]>;
        expect(result.toA()[0]).toEqual([1]);
      });
    });

    it("db_warnings_action allows a list of codes to ignore", async () => {
      await self().withDbWarningsAction("raise", ["1292"], async () => {
        const result = (await adapter.execute(`SELECT 1 + 'foo' AS v`)) as Mysql2Result<unknown[]>;
        expect(result.toA()[0]).toEqual([1]);
      });
    });

    it("db_warnings_action ignores note level warnings", async () => {
      await self().withDbWarningsAction("raise", undefined, async () => {
        const result = (await adapter.execute(
          "DROP TABLE IF EXISTS non_existent_table_warnings_test",
        )) as Mysql2Result | null;

        expect(result?.toA() ?? []).toEqual([]);
      });
    });

    it("db_warnings_action handles when warning_count does not match returned warnings", async () => {
      await self().withDbWarningsAction("raise", undefined, async () => {
        vi.spyOn(
          (await adapter.rawConnection()) as NonNullable<typeof adapter._rawConnection>,
          "warningCount",
          "get",
        ).mockReturnValue(1);
        const error = await assertRaises([SQLWarning], {}, () => adapter.execute(`SELECT 'x'`));

        const expected = `Query had warning_count=1 but \`SHOW WARNINGS\` did not return the warnings. Check MySQL logs or database configuration.`;
        expect(error.message).toEqual(expected);
      });
    });
  });
});
