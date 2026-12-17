import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import type { NotificationEvent } from "@blazetrails/activesupport";
import { assertNothingRaised, assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { Base, TransactionIsolationError } from "../../lib/index.js";
import {
  defaultTransactionIsolationLevel,
  withTransactionIsolationLevel,
} from "../../lib/active-record.js";
import { ARUnit2Model } from "../models/arunit2-model.js";
import { adapterType } from "../support/test-adapter.js";
import { currentAdapter } from "../support/adapter-helper.js";
import { adapterSupports } from "../support/supports.js";
import { fixtures } from "../support/use-fixtures.js";
import { transactionIsolationLevels } from "../../lib/connection-adapters/abstract/database-statements.js";

describe("TransactionIsolationUnsupportedTest", () => {
  fixtures({}, { useTransactionalTests: false });

  it.skipIf(adapterSupports("transaction_isolation") && !currentAdapter("SQLite3Adapter"))(
    "setting the isolation level raises an error",
    async () => {
      class Tag extends Base {
        declare name: unknown;
        static {
          this._tableName = "tags";
        }
      }
      await expect(
        Tag.transaction(
          async () => {
            await Tag.count();
          },
          { isolation: ":serializable" },
        ),
      ).rejects.toThrow(TransactionIsolationError);
    },
  );

  it.skipIf(adapterSupports("transaction_isolation") && !currentAdapter("SQLite3Adapter"))(
    "current_transaction.isolation returns nil when no transaction",
    async () => {
      class Tag extends Base {
        static {
          this._tableName = "tags";
        }
      }
      expect((await Tag.leaseConnection()).currentTransaction().isolation).toBeNull();
    },
  );
});

describe("TransactionIsolationTest", () => {
  fixtures({}, { useTransactionalTests: false });

  class Tag extends Base {
    declare name: string;
    static {
      this._tableName = "tags";
    }
  }

  class Tag2 extends Base {
    static {
      this._tableName = "tags";
    }
  }

  class Dog extends ARUnit2Model {
    static {
      this._tableName = "dogs";
    }
  }

  beforeAll(async () => {
    if (adapterType === "sqlite" || !adapterSupports("transaction_isolation")) return;
    await Tag.establishConnection(":arunit");
    await Tag2.establishConnection(":arunit");
    await Dog.establishConnection(":arunit2");
  });

  afterAll(async () => {
    if (adapterType === "sqlite" || !adapterSupports("transaction_isolation")) return;
    try {
      await Tag.destroyAll();
      await Dog.destroyAll();
    } finally {
      await Tag.removeConnection();
      await Tag2.removeConnection();
      await Dog.removeConnection();
    }
  });

  beforeEach(async () => {
    if (adapterType === "sqlite" || !adapterSupports("transaction_isolation")) return;
    await Tag.destroyAll();
    await Dog.destroyAll();
  });

  it.skipIf(
    adapterType === "sqlite" ||
      !adapterSupports("transaction_isolation") ||
      !(":read_uncommitted" in transactionIsolationLevels()),
  )("read uncommitted", async () => {
    await Tag.transaction(
      async () => {
        expect(await Tag.count()).toBe(0);
        await Tag2.create({});
        expect(await Tag.count()).toBe(1);
      },
      { isolation: ":read_uncommitted" },
    );
  });

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "read committed",
    async () => {
      await Tag.transaction(
        async () => {
          expect(await Tag.count()).toBe(0);
          await Tag2.transaction(async () => {
            await Tag2.create({});
            expect(await Tag.count()).toBe(0);
          });
        },
        { isolation: ":read_committed" },
      );
      expect(await Tag.count()).toBe(1);
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "pool_transaction_isolation_level",
    async () => {
      expect(Tag.poolTransactionIsolationLevel()).toBeNull();

      const events: string[] = [];
      await Notifications.subscribed(
        (event: NotificationEvent) => {
          events.push(event.payload.sql as string);
        },
        "sql.active_record",
        async () => {
          await Tag.withPoolTransactionIsolationLevel(":read_committed", async () => {
            expect(Tag.poolTransactionIsolationLevel()).toBe(":read_committed");
            await Tag.transaction(async () => {
              await Tag.createBang({ name: "jon" });
            });
          });
        },
      );
      assertBeginIsolationLevelEvent(events);
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "pool_transaction_isolation_level cannot be set within open transaction",
    async () => {
      await assertRaises([TransactionIsolationError], {}, async () => {
        await Tag.transaction(async () => {
          await Tag.withPoolTransactionIsolationLevel(":read_committed", async () => {});
        });
      });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "pool_transaction_isolation_level but transaction overrides isolation",
    async () => {
      expect(Tag.poolTransactionIsolationLevel()).toBeNull();

      const events: string[] = [];
      await Notifications.subscribed(
        (event: NotificationEvent) => {
          events.push(event.payload.sql as string);
        },
        "sql.active_record",
        async () => {
          await Tag.withPoolTransactionIsolationLevel(":read_committed", async () => {
            expect(Tag.poolTransactionIsolationLevel()).toBe(":read_committed");

            await Tag.transaction(
              async () => {
                await Tag.createBang({ name: "jon" });
              },
              { isolation: ":repeatable_read" },
            );
          });
        },
      );

      assertBeginIsolationLevelEvent(events, { isolation: "REPEATABLE READ" });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "with_transaction_isolation_level explicit transaction",
    async () => {
      expect(defaultTransactionIsolationLevel()).toBeNull();

      const events: string[] = [];
      await Notifications.subscribed(
        (event: NotificationEvent) => {
          events.push(event.payload.sql as string);
        },
        "sql.active_record",
        async () => {
          expect(Tag.connectionPool().poolTransactionIsolationLevel).toBeNull();
          expect(Dog.connectionPool().poolTransactionIsolationLevel).toBeNull();

          await withTransactionIsolationLevel(":read_committed", async () => {
            expect(defaultTransactionIsolationLevel()).toBe(":read_committed");
            await Tag.transaction(async () => {
              expect(Tag.connectionPool().poolTransactionIsolationLevel).toBe(":read_committed");
              expect(Dog.connectionPool().poolTransactionIsolationLevel).toBe(":read_committed");

              await Tag.createBang({ name: "jon" });
              await Dog.createBang();
            });
          });
        },
      );

      expect(Tag.connectionPool().poolTransactionIsolationLevel).toBeNull();
      expect(Dog.connectionPool().poolTransactionIsolationLevel).toBeNull();
      assertBeginIsolationLevelEvent(events, { count: 2 });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "with_transaction_isolation_level implicit transaction",
    async () => {
      expect(defaultTransactionIsolationLevel()).toBeNull();

      const events: string[] = [];
      await Notifications.subscribed(
        (event: NotificationEvent) => {
          events.push(event.payload.sql as string);
        },
        "sql.active_record",
        async () => {
          await withTransactionIsolationLevel(":read_committed", async () => {
            expect(defaultTransactionIsolationLevel()).toBe(":read_committed");

            await Tag.createBang({ name: "jon" });
            await Dog.createBang();
          });
        },
      );

      assertBeginIsolationLevelEvent(events, { count: 2 });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "with_transaction_isolation_level cannot be set within open transaction",
    async () => {
      await Tag.transaction(async () => {
        await assertRaises([TransactionIsolationError], {}, async () => {
          await withTransactionIsolationLevel(":repeatable_read", async () => {
            await Tag.createBang({ name: "some tag" });
          });
        });
      });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "with_transaction_isolation_level cannot be changed within the block",
    async () => {
      await Tag.transaction(async () => {
        await assertRaises([TransactionIsolationError], {}, async () => {
          await withTransactionIsolationLevel(":repeatable_read", async () => {
            await Tag.transaction(async () => {
              await withTransactionIsolationLevel(":serializable", async () => {
                await assertRaises([], {}, async () => {
                  await Tag.createBang({ name: "some tag" });
                });
              });
            });
          });
        });
      });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "with_transaction_isolation_level but transaction overrides isolation",
    async () => {
      expect(defaultTransactionIsolationLevel()).toBeNull();

      const events: string[] = [];
      await Notifications.subscribed(
        (event: NotificationEvent) => {
          events.push(event.payload.sql as string);
        },
        "sql.active_record",
        async () => {
          await withTransactionIsolationLevel(":read_committed", async () => {
            expect(defaultTransactionIsolationLevel()).toBe(":read_committed");

            await Dog.transaction(
              async () => {
                await Dog.createBang();
              },
              { isolation: ":repeatable_read" },
            );
          });
        },
      );

      assertBeginIsolationLevelEvent(events, { isolation: "REPEATABLE READ" });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "specifying the same isolation level should not raise an error",
    async () => {
      await assertNothingRaised(async () => {
        await Tag.transaction(
          async () => {
            await Tag.createBang();

            await Tag.transaction(
              async () => {
                await Tag.createBang();
              },
              { isolation: ":read_committed" },
            );
          },
          { isolation: ":read_committed" },
        );
      });
    },
  );

  it.skipIf(
    adapterType === "sqlite" ||
      !adapterSupports("transaction_isolation") ||
      !(":repeatable_read" in transactionIsolationLevels()),
  )("repeatable read", async () => {
    const tag = await Tag.create({ name: "jon" });

    await Tag.transaction(
      async () => {
        await tag.reload();
        const t2 = await Tag2.find(tag.id);
        await t2.update({ name: "emily" });

        await tag.reload();
        expect(tag.name).toBe("jon");
      },
      { isolation: ":repeatable_read" },
    );

    await tag.reload();
    expect(tag.name).toBe("emily");
  });

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "serializable",
    async () => {
      await Tag.transaction(
        async () => {
          await assertNothingRaised(async () => {
            await Tag.create({});
          });
        },
        { isolation: ":serializable" },
      );
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "setting isolation when joining a transaction raises an error",
    async () => {
      await Tag.transaction(async () => {
        await expect(
          Tag.transaction(async () => {}, { isolation: ":serializable" }),
        ).rejects.toThrow(TransactionIsolationError);
      });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "setting isolation when starting a nested transaction raises error",
    async () => {
      await Tag.transaction(async () => {
        await expect(
          Tag.transaction(async () => {}, { requiresNew: true, isolation: ":serializable" }),
        ).rejects.toThrow(TransactionIsolationError);
      });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "current_transaction.isolation returns nil when no transaction",
    async () => {
      expect((await Tag.leaseConnection()).currentTransaction().isolation).toBeNull();
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "current_transaction.isolation returns explicitly set isolation level",
    async () => {
      await Tag.transaction(
        async () => {
          expect((await Tag.leaseConnection()).currentTransaction().isolation).toBe(
            ":read_committed",
          );
        },
        { isolation: ":read_committed" },
      );
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "current_transaction.isolation returns parent isolation for nested transactions",
    async () => {
      await Tag.transaction(
        async () => {
          await Tag.transaction(async () => {
            expect((await Tag.leaseConnection()).currentTransaction().isolation).toBe(
              ":read_committed",
            );
          });
        },
        { isolation: ":read_committed" },
      );
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "current_transaction.isolation returns nil for transactions without explicit isolation",
    async () => {
      await Tag.transaction(async () => {
        expect((await Tag.leaseConnection()).currentTransaction().isolation).toBeNull();
      });
    },
  );

  function assertBeginIsolationLevelEvent(
    events: string[],
    { isolation = "READ COMMITTED", count = 1 }: { isolation?: string; count?: number } = {},
  ): void {
    if (currentAdapter("PostgreSQLAdapter")) {
      expect(
        events.filter((event) => new RegExp(`BEGIN ISOLATION LEVEL ${isolation}`).test(event))
          .length,
      ).toBe(count);
    } else {
      expect(
        events.filter((event) =>
          new RegExp(`SET TRANSACTION ISOLATION LEVEL ${isolation}`).test(event),
        ).length,
      ).toBe(count);
    }
  }
});

describe("TransactionIsolationWithTransactionalTestsTest", () => {
  fixtures({});

  class Tag extends Base {
    static {
      this._tableName = "tags";
    }
  }

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "starting a transaction with isolation does not raise an error",
    async () => {
      await assertNothingRaised(async () => {
        await Tag.transaction(
          async () => {
            await Tag.createBang();
          },
          { isolation: ":read_committed" },
        );
      });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "starting a transaction with isolation sets the isolation level",
    async () => {
      await Tag.transaction(
        async () => {
          expect((await Tag.leaseConnection()).currentTransaction().isolation).toBe(
            ":read_committed",
          );
        },
        { isolation: ":read_committed" },
      );
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "starting a transaction with a different isolation level raises an error",
    async () => {
      await Tag.transaction(
        async () => {
          await Tag.createBang();

          await assertRaises([TransactionIsolationError], {}, async () => {
            await Tag.transaction(
              async () => {
                await Tag.createBang();
              },
              { isolation: ":repeatable_read" },
            );
          });
        },
        { isolation: ":read_committed" },
      );
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "specifying the same isolation level does not raise an error",
    async () => {
      await assertNothingRaised(async () => {
        await Tag.transaction(
          async () => {
            await Tag.createBang();

            await Tag.transaction(
              async () => {
                await Tag.createBang();
              },
              { isolation: ":read_committed" },
            );
          },
          { isolation: ":read_committed" },
        );
      });
    },
  );

  it.skipIf(adapterType === "sqlite" || !adapterSupports("transaction_isolation"))(
    "invalid isolation level raises TransactionIsolationError",
    async () => {
      await assertRaises([TransactionIsolationError], {}, async () => {
        await Tag.transaction(
          async () => {
            await Tag.createBang();
          },
          { isolation: ":unknown_level" },
        );
      });
    },
  );
});
