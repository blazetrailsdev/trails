import { describe, it, expect, beforeEach } from "vitest";

import { Notifications } from "@blazetrails/activesupport";
import type { NotificationEvent } from "@blazetrails/activesupport";
import {
  assertNoNotifications,
  assertNotification,
  captureNotifications,
} from "@blazetrails/activesupport/testing/notification-assertions";
import { Base } from "../../lib/index.js";
import { fixtures } from "../support/use-fixtures.js";
import "../support/canonical-model-index.js";
import { Book } from "../models/book.js";
import { Author } from "../models/author.js";
import { ClothingItem } from "../models/clothing-item.js";
import { Lesson } from "../models/lesson.js";
import { Student } from "../models/student.js";

describe("InstrumentationTest", () => {
  fixtures(["books", "authors"]);

  beforeEach(async () => {
    await Base.schemaCache().add(Book.tableName!);
  });

  it("payload name on load", async () => {
    await Book.create({ name: "test book" });
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/SELECT/)) {
        expect(event.payload.name).toBe("Book Load");
      }
    });
    try {
      await Book.first();
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on create", async () => {
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/INSERT/)) {
        expect(event.payload.name).toBe("Book Create");
      }
    });
    try {
      await Book.create({ name: "test book" });
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on update", async () => {
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/UPDATE/)) {
        expect(event.payload.name).toBe("Book Update");
      }
    });
    try {
      const book = await Book.create({ name: "test book", format: "paperback" });
      await book.updateAttribute("format", "ebook");
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on update all", async () => {
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/UPDATE/)) {
        expect(event.payload.name).toBe("Book Update All");
      }
    });
    try {
      await Book.updateAll({ format: "ebook" });
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on destroy", async () => {
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/DELETE/)) {
        expect(event.payload.name).toBe("Book Destroy");
      }
    });
    try {
      const book = await Book.create({ name: "test book" });
      await book.destroy();
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on delete all", async () => {
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/DELETE/)) {
        expect(event.payload.name).toBe("Book Delete All");
      }
    });
    try {
      await Book.deleteAll();
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on pluck", async () => {
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/SELECT/)) {
        expect(event.payload.name).toBe("Book Pluck");
      }
    });
    try {
      await Book.pluck("name");
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on count", async () => {
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/SELECT/)) {
        expect(event.payload.name).toBe("Book Count");
      }
    });
    try {
      await Book.count();
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on grouped count", async () => {
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/SELECT/)) {
        expect(event.payload.name).toBe("Book Count");
      }
    });
    try {
      await Book.group("status").count();
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload row count on select all", async () => {
    for (let i = 0; i < 10; i++) await Book.create({ name: "row count book 1" });
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/SELECT/)) {
        expect(event.payload.row_count).toBe(10);
      }
    });
    try {
      await Book.where({ name: "row count book 1" });
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload row count on pluck", async () => {
    for (let i = 0; i < 10; i++) await Book.create({ name: "row count book 2" });
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/SELECT/)) {
        expect(event.payload.row_count).toBe(10);
      }
    });
    try {
      await Book.where({ name: "row count book 2" }).pluck("name");
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload row count on raw sql", async () => {
    for (let i = 0; i < 10; i++) await Book.create({ name: "row count book 3" });
    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (String(event.payload.sql).match(/SELECT/)) {
        expect(event.payload.row_count).toBe(10);
      }
    });
    try {
      await (
        await Base.leaseConnection()
      ).execute("SELECT * FROM books WHERE name='row count book 3';");
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload row count on cache", async () => {
    const events: any[] = [];
    const callback = (event: any) => {
      const payload = event.payload;
      if (String(payload.sql).includes("SELECT")) events.push(payload);
    };

    await Book.create({ name: "row count book" });
    const subscriber = Notifications.subscribe("sql.active_record", callback);
    try {
      await ((await Base.leaseConnection()) as any).cache(async () => {
        await Book.first();
        await Book.first();
      });

      expect(events.length).toBe(2);
      expect(events[0].cached).toBeFalsy();
      expect(events[1].cached).toBeTruthy();

      expect(events[0].row_count).toBe(1);
      expect(events[1].row_count).toBe(1);
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload name on eager load", async () => {
    await Base.schemaCache().add(Author.tableName!);
    const notification = await captureNotifications("sql.active_record", () =>
      Book.eagerLoad("author").toArray(),
    );
    expect(notification[0].payload.name).toBe("Book Eager Load");
  });

  it("payload connection with query cache disabled", async () => {
    await assertNotification(
      "sql.active_record",
      { connection: await ClothingItem.leaseConnection() },
      () => Book.first(),
    );
  });

  it("payload connection with query cache enabled", async () => {
    const connection = await ClothingItem.leaseConnection();

    const notifications = await captureNotifications("sql.active_record", () =>
      Book.cache(async () => {
        await Book.first();
        await Book.first();
      }),
    );

    const payloads = notifications
      .filter((n) => /SELECT/.test(String(n.payload.sql)))
      .map((n) => n.payload);

    expect(payloads.length).toBe(2);
    expect(payloads[0].connection).toBe(connection);
    expect(payloads[1].connection).toBe(connection);
  });

  it("payload affected rows", async () => {
    const affectedRowValues: unknown[] = [];

    await Notifications.subscribed(
      (event: NotificationEvent) => {
        affectedRowValues.push(event.payload.affected_rows);
      },
      "sql.active_record",
      async () => {
        await Book.insertAllBang(
          [{ name: "One" }, { name: "Two" }, { name: "Three" }, { name: "Four" }],
          { returning: false },
        );

        await Book.where({ name: ["One", "Two", "Three"] }).pluck("id");

        await Book.where({ name: ["One", "Two", "Three"] }).updateAll({ status: "published" });

        await Book.where({ name: ["Three", "Four"] }).deleteAll();

        await Book.where({ name: ["Three", "Four"] }).deleteAll();
      },
    );

    expect(affectedRowValues[0]).toBe(4);
    expect(affectedRowValues[1]).not.toEqual(affectedRowValues[0]);
    expect(affectedRowValues[2]).toBe(3);
    expect(affectedRowValues[3]).toBe(2);
    expect(affectedRowValues[4]).toBe(0);
  });

  it("payload affected rows cascade", async () => {
    const affectedRowValues: unknown[] = [];

    await Notifications.subscribed(
      (event: NotificationEvent) => {
        if (!["SCHEMA", "TRANSACTION"].includes(event.payload.name as string)) {
          affectedRowValues.push(event.payload.affected_rows);
        }
      },
      "sql.active_record",
      async () => {
        const l = await Lesson.createBang({ name: "Algebra" });
        await l.students.createBang({ name: "Jim" });

        await Student.deleteAll();
      },
    );

    expect(affectedRowValues.length).toBe(4);
    expect(affectedRowValues[3]).toBe(1);
  });

  it("no instantiation notification when no records", async () => {
    const author = await Author.create({ id: 100, name: "David" });

    await assertNoNotifications("instantiation.active_record", async () => {
      await Author.where({ id: 0 });
      await author.books;
    });
  });
});

function transactionInSqlActiveRecordPayloadTests(): void {
  it("payload without an open transaction", async () => {
    let asserted = false;

    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (event.payload.name === "Book Count") {
        expect(event.payload.transaction ?? null).toBeNull();
        asserted = true;
      }
    });
    try {
      await Book.count();

      expect(asserted).toBeTruthy();
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("payload with an open transaction", async () => {
    let asserted = false;
    let expectedTransaction: unknown = null;

    const subscriber = Notifications.subscribe("sql.active_record", (event: any) => {
      if (event.payload.name === "Book Count") {
        expect(event.payload.transaction).toBe(expectedTransaction);
        asserted = true;
      }
    });
    try {
      await Book.transaction(async (transaction) => {
        expectedTransaction = transaction;
        await Book.count();
      });

      expect(asserted).toBeTruthy();
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });
}

describe("TransactionInSqlActiveRecordPayloadTest", () => {
  fixtures(["books"]);

  transactionInSqlActiveRecordPayloadTests();
});

describe("TransactionInSqlActiveRecordPayloadNonTransactionalTest", () => {
  fixtures(["books"], {
    usesTransaction: ["payload without an open transaction", "payload with an open transaction"],
  });

  transactionInSqlActiveRecordPayloadTests();
});
