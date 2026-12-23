import { DescendantsTracker } from "@blazetrails/activesupport";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbObjIvarGet, TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Rollback, RecordInvalid } from "../../lib/index.js";
import { afterAllTransactionsCommit } from "../../lib/active-record.js";
import { deprecator } from "../../lib/deprecator.js";

import { adapterType } from "../support/test-adapter.js";
import { itIfSupports } from "../support/supports.js";
import { inMemoryDb } from "../support/adapter-helper.js";
import { fixtures } from "../support/use-fixtures.js";
import { Topic as CanonicalTopic } from "../models/topic.js";
import { Movie } from "../models/movie.js";
import { CpkBook } from "../models/cpk.js";
import { Author } from "../models/author.js";
import { Book } from "../models/book.js";
import { Base } from "../../lib/base.js";
import { assertNoQueries } from "../../lib/testing/query-assertions.js";
import { StatementInvalid, RecordNotUnique } from "../../lib/errors.js";
import { ArgumentError } from "@blazetrails/activemodel";
import {
  assertCalled,
  assertNotCalled,
} from "@blazetrails/activesupport/testing/method-call-assertions";
import {
  assertNoDifference,
  assertNothingRaised,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { assertNotDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import { ARUnit2Model } from "../models/arunit2-model.js";
import "../models/reply.js";
import "../models/topic.js";

const Topic = CanonicalTopic;

class SomeError extends StandardError {}

describe("TransactionTest", () => {
  const { topics } = fixtures(["topics", "developers", "authors", "authorAddresses", "posts"], {
    usesTransaction: [
      "successful with return outside inner transaction",
      "number of transactions in commit",
      "rollback when commit raises",
      "transactions state from rollback",
      "transactions state from commit",
      "mark transaction state as committed",
      "mark transaction state as rolledback",
      "mark transaction state as nil",
      "rollback on composite key model",
      "restore composite id after rollback",
      "rollback dirty changes",
      "rollback dirty changes multiple saves",
      "rollback dirty changes then retry save",
      "rollback dirty changes then retry save on new record with autosave association",
      "update should rollback on failure",
      "update should rollback on failure!",
      "rolling back in a callback rollbacks before save",
      "restore frozen state after double destroy",
      "restore new record after double save",
      "restore previously new record after double save",
    ],
  });

  let first: any;
  let second: any;
  beforeEach(async () => {
    first = await Topic.find(1);
    second = await Topic.find(2);
  });

  it("transaction open?", async () => {
    expect(Topic.currentTransaction().isClosed()).toBeTruthy();

    let committedTransaction: any = null;
    await Topic.transaction(async () => {
      expect(Topic.currentTransaction().isOpen()).toBeTruthy();
      committedTransaction = Topic.currentTransaction();
    });
    expect(committedTransaction.isClosed()).toBeTruthy();

    let rolledbackTransaction: any = null;
    await assertRaises([SomeError], {}, () =>
      Topic.transaction(async () => {
        expect(Topic.currentTransaction().isOpen()).toBeTruthy();
        rolledbackTransaction = Topic.currentTransaction();
        throw new SomeError();
      }),
    );
    expect(rolledbackTransaction.isClosed()).toBeTruthy();
  });

  it("after all transactions commit", async () => {
    let called = 0;
    await afterAllTransactionsCommit(() => {
      called += 1;
    });
    expect(called).toBe(1);

    await afterAllTransactionsCommit(() => {
      called += 1;
    });
    expect(called).toBe(2);

    called = 0;
    await Topic.transaction(async () => {
      await afterAllTransactionsCommit(() => {
        called += 1;
      });
      expect(called).toBe(0);
    });
    expect(called).toBe(1);

    called = 0;
    await Topic.transaction(async () => {
      await Topic.transaction(
        async () => {
          await afterAllTransactionsCommit(() => {
            called += 1;
          });
          expect(called).toBe(0);
        },
        { requiresNew: true },
      );
      expect(called).toBe(0);
    });
    expect(called).toBe(1);

    called = 0;
    await Topic.transaction(async () => {
      await afterAllTransactionsCommit(() => {
        called += 1;
      });
      expect(called).toBe(0);
      throw new Rollback();
    });
    expect(called).toBe(0);

    called = 0;
    await Topic.transaction(async (tx) => {
      (rbObjIvarGet(tx, "@internal_transaction") as { invalidateBang(): void }).invalidateBang();
      await afterAllTransactionsCommit(() => {
        called += 1;
      });
      expect(called).toBe(1);
    });
    expect(called).toBe(1);
  });

  it("after current transaction commit multidb nested transactions", async () => {
    let called = 0;
    await ARUnit2Model.transaction(async () => {
      await Topic.transaction(async () => {
        await afterAllTransactionsCommit(() => {
          called += 1;
        });
        expect(called).toBe(0);
      });
      expect(called).toBe(0);
    });
    expect(called).toBe(1);
  });

  it("transaction after commit callback", async () => {
    let called = 0;
    await Topic.currentTransaction().afterCommit(() => {
      called += 1;
    });
    expect(called).toBe(1);

    await Topic.currentTransaction().afterCommit(() => {
      called += 1;
    });
    expect(called).toBe(2);

    called = 0;
    await Topic.transaction(async () => {
      await Topic.currentTransaction().afterCommit(() => {
        called += 1;
      });
      expect(called).toBe(0);
    });
    expect(called).toBe(1);

    called = 0;
    await Topic.transaction(async () => {
      await Topic.transaction(
        async () => {
          await Topic.currentTransaction().afterCommit(() => {
            called += 1;
          });
          expect(called).toBe(0);
        },
        { requiresNew: true },
      );
      expect(called).toBe(0);
    });
    expect(called).toBe(1);

    called = 0;
    await Topic.transaction(async () => {
      await Topic.currentTransaction().afterCommit(() => {
        called += 1;
      });
      expect(called).toBe(0);
      throw new Rollback();
    });
    expect(called).toBe(0);

    called = 0;
    await ARUnit2Model.transaction(async () => {
      await Topic.transaction(async () => {
        await Topic.currentTransaction().afterCommit(() => {
          called += 1;
        });
        expect(called).toBe(0);
      });
      expect(called).toBe(1);
    });
    expect(called).toBe(1);

    let committedTransaction: any = null;
    await Topic.transaction(async () => {
      committedTransaction = Topic.currentTransaction();
    });
    expect(() => committedTransaction.afterCommit(() => {})).toThrow(
      /Cannot register callbacks on a finalized transaction/,
    );
  });

  it("transaction after rollback callback", async () => {
    let called = 0;
    Topic.currentTransaction().afterRollback(() => {
      called += 1;
    });
    expect(called).toBe(0);

    called = 0;
    await Topic.transaction(async () => {
      Topic.currentTransaction().afterRollback(() => {
        called += 1;
      });
      expect(called).toBe(0);
    });
    expect(called).toBe(0);

    called = 0;
    await Topic.transaction(async () => {
      Topic.currentTransaction().afterRollback(() => {
        called += 1;
      });
      expect(called).toBe(0);
      throw new Rollback();
    });
    expect(called).toBe(1);

    called = 0;
    await Topic.transaction(async () => {
      Topic.currentTransaction().afterRollback(() => {
        called += 1;
      });
      await Topic.transaction(
        async () => {
          throw new Rollback();
        },
        { requiresNew: true },
      );
    });
    expect(called).toBe(0);

    called = 0;
    await Topic.transaction(async () => {
      await assertNothingRaised(async () => {
        await Topic.transaction(
          async () => {
            Topic.currentTransaction().afterRollback(() => {
              called += 1;
            });
            throw new Rollback();
          },
          { requiresNew: true },
        );
      });
      expect(called).toBe(1);
    });
    expect(called).toBe(1);

    let committedTransaction: any = null;
    await Topic.transaction(async () => {
      committedTransaction = Topic.currentTransaction();
    });
    expect(() => committedTransaction.afterRollback(() => {})).toThrow(
      /Cannot register callbacks on a finalized transaction/,
    );
  });

  it("blank?", async () => {
    expect(Topic.currentTransaction().isBlank()).toBeTruthy();
    await Topic.transaction(async () => {
      expect(Topic.currentTransaction().isBlank()).toBeFalsy();
    });
  });

  it("rollback dirty changes", async () => {
    const topic = (await Topic.find((topics("fifth") as any).id)) as any;

    await Base.transaction(async () => {
      await topic.update({ title: "Ruby on Rails" });
      throw new Rollback();
    });

    expect(topic.changes.get("title")).toEqual(["The Fifth Topic of the day", "Ruby on Rails"]);
  });

  it("transaction does not apply default scope", async () => {
    const topic = (await Topic.find((topics("fifth") as any).id)) as any;
    await (Topic.where().not({ id: topic.id }) as any).transaction(async () => {
      expect(await Topic.find(topic.id)).not.toBeNull();
    });
  });

  it("rollback dirty changes multiple saves", async () => {
    const topic = (await Topic.find((topics("fifth") as any).id)) as any;

    await Base.transaction(async () => {
      await topic.update({ title: "Ruby on Rails" });
      await topic.update({ title: "Another Title" });
      throw new Rollback();
    });

    expect(topic.changes.get("title")).toEqual(["The Fifth Topic of the day", "Another Title"]);
  });

  it("rollback dirty changes then retry save", async () => {
    const topic = (await Topic.find((topics("fifth") as any).id)) as any;

    await Base.transaction(async () => {
      await topic.update({ title: "Ruby on Rails" });
      throw new Rollback();
    });

    const titleChange = ["The Fifth Topic of the day", "Ruby on Rails"];
    expect(topic.changes.get("title")).toEqual(titleChange);

    expect(await topic.save()).toBeTruthy();

    expect(topic.savedChanges.get("title")).toEqual(titleChange);
    expect((await topic.reload()).title).toBe(topic.title);
  });

  it("rollback dirty changes then retry save on new record", async () => {
    const topic = new Topic({ title: "Ruby on Rails" }) as any;

    await Base.transaction(async () => {
      await topic.save();
      throw new Rollback();
    });

    const titleChange = [null, "Ruby on Rails"];
    expect(topic.changes.get("title")).toEqual(titleChange);

    expect(await topic.save()).toBeTruthy();

    expect(topic.savedChanges.get("title")).toEqual(titleChange);
    expect((await topic.reload()).title).toBe(topic.title);
  });

  it("rollback dirty changes then retry save on new record with autosave association", async () => {
    const author = new Author({ name: "DHH" }) as any;
    const book = (await Book.createBang({})) as any;
    await author.books.push(book);

    await author.transaction(async () => {
      await author.saveBang();
      throw new Rollback();
    });

    await author.saveBang();
    expect((await (await book.reload()).author).id).toBe(author.id);
  });

  it("persisted in a model with custom primary key after failed save", async () => {
    const movie = (await Movie.create({})) as any;
    expect(movie.isPersisted()).toBeFalsy();
  });

  it("raise after destroy", async () => {
    expect(first.isFrozen()).toBeFalsy();

    await assertRaises([RuntimeError], {}, () =>
      Topic.transaction(async () => {
        await first.destroy();
        expect(first.isFrozen()).toBeTruthy();
        throw new RuntimeError();
      }),
    );

    expect(first.isFrozen()).toBeFalsy();
  });

  it("successful", async () => {
    await Topic.transaction(async () => {
      first.approved = true;
      second.approved = false;
      await first.save();
      await second.save();
    });

    expect(((await Topic.find(1)) as any).approved).toBeTruthy();
    expect(((await Topic.find(2)) as any).approved).toBeFalsy();
  });

  it("add to null transaction", async () => {
    const topic = new Topic() as any;
    await expect(topic.addToTransaction()).resolves.not.toThrow();
  });

  it("successful with return outside inner transaction", async () => {
    let committed = false;
    const connection = await (Topic as any).leaseConnection();
    const original = connection.commitDbTransaction.bind(connection);
    const spy = vi
      .spyOn(connection as Record<string, () => unknown>, "commitDbTransaction")
      .mockImplementation(async () => {
        committed = true;
        return original();
      });

    try {
      await Topic.transaction(async () => {
        await Topic.transaction(
          async () => {
            first.approved = true;
            second.approved = false;
            await first.save();
            await second.save();
          },
          { requiresNew: true },
        );
        return;
      });
      expect(committed).toBeTruthy();

      expect(((await Topic.find(1)) as any).approved).toBeTruthy();
      expect(((await Topic.find(2)) as any).approved).toBeFalsy();
    } finally {
      spy.mockRestore();
    }
  });

  it("deprecation on ruby timeout outside inner transaction", async () => {
    await assertNotDeprecated(deprecator(), async () => {
      await kernelCatch(async (timeout) => {
        await Topic.transaction(async () => {
          await Topic.transaction(
            async () => {
              first.approved = true;
              await first.saveBang();
            },
            { requiresNew: true },
          );

          kernelThrow(timeout);
        });
      });
    });

    expect((await Topic.find(1)).approved, "First should have been approved").toBeTruthy();
  });

  it("break from transaction commits", async () => {
    await first.transaction(async () => {
      expect(first.approved).toBeFalsy();
      await first.updateBang({ approved: true });

      if (true as boolean) return;

      expect(first.approved).toBeTruthy();
      await first.updateBang({ approved: false });
    });

    expect(((await Topic.find(1)) as any).approved).toBeTruthy();
    expect(((await Topic.find(2)) as any).approved).toBeTruthy();
  });

  it("throw from transaction commits", async () => {
    await kernelCatch(":not_an_error", async () => {
      await first.transaction(async () => {
        expect(first.approved).toBeFalsy();
        await first.updateBang({ approved: true });

        kernelThrow(":not_an_error");

        expect(first.approved).toBeTruthy();
        await first.updateBang({ approved: false });
      });
    });
    expect((await Topic.find(1)).approved, "First should have been approved").toBeTruthy();
    expect((await Topic.find(2)).approved, "Second should have been approved").toBeTruthy();
  });

  async function _testReturnFromTransaction71Behavior() {
    await first.transaction(async () => {
      expect(first.approved).toBeFalsy();
      await first.updateBang({ approved: true });

      if (true as boolean) return;

      expect(first.approved).toBeTruthy();
      await first.updateBang({ approved: false });
    });
  }

  it("return from transaction commits", async () => {
    await _testReturnFromTransaction71Behavior();
    expect(((await Topic.find(1)) as any).approved).toBeTruthy();
    expect(((await Topic.find(2)) as any).approved).toBeTruthy();
  });

  it("number of transactions in commit", async () => {
    let num: number | undefined;
    const connection = await (Topic as any).leaseConnection();
    const original = connection.commitDbTransaction.bind(connection);
    const spy = vi
      .spyOn(connection as Record<string, () => unknown>, "commitDbTransaction")
      .mockImplementation(async () => {
        num = connection.transactionManager.openTransactions;
        return original();
      });

    try {
      await Topic.transaction(async () => {
        first.approved = true;
        await first.saveBang();
      });
      expect(num).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("successful with instance method", async () => {
    await first.transaction(async () => {
      first.approved = true;
      second.approved = false;
      await first.save();
      await second.save();
    });

    expect(((await Topic.find(1)) as any).approved).toBeTruthy();
    expect(((await Topic.find(2)) as any).approved).toBeFalsy();
  });

  it("failing on exception", async () => {
    try {
      await Topic.transaction(async () => {
        first.approved = true;
        second.approved = false;
        await first.save();
        await second.save();
        throw new RuntimeError("Bad things!");
      });
    } catch {}

    expect(first.approved).toBeTruthy();
    expect(second.approved).toBeFalsy();

    expect(((await Topic.find(1)) as any).approved).toBeFalsy();
    expect(((await Topic.find(2)) as any).approved).toBeTruthy();
  });

  it("raising exception in callback rollbacks in save", async () => {
    first.afterSaveForTransaction = () => {
      throw new RuntimeError("Make the transaction rollback");
    };

    first.approved = true;
    const e = await assertRaises([RuntimeError], {}, async () => {
      await first.save();
    });
    expect(e.message).toBe("Make the transaction rollback");
    expect(((await Topic.find(1)) as any).approved).toBeFalsy();
  });

  it("rolling back in a callback rollbacks before save", async () => {
    first.beforeSaveForTransaction = () => {
      throw new Rollback();
    };
    expect(first.approved).toBeFalsy();

    await assertNotCalled(first, "rolledbackBang", null, async () => {
      await Topic.transaction(async () => {
        first.approved = true;
        await first.saveBang();
      });
    });

    expect(((await Topic.find(first.id)) as any).approved).toBeFalsy();
  });

  it("raising exception in nested transaction restore state in save", async () => {
    const topic = new Topic() as any;
    topic.afterSaveForTransaction = () => {
      throw new RuntimeError("Make the transaction rollback");
    };

    await expect(
      Topic.transaction(async () => {
        await topic.save();
      }),
    ).rejects.toThrow("Make the transaction rollback");

    expect(topic.isNewRecord()).toBeTruthy();
  });

  it("transaction state is cleared when record is persisted", async () => {
    const author = (await Author.createBang({ name: "foo" })) as any;
    author.name = null;
    expect(await author.save()).toBeFalsy();
    expect(author.isNewRecord()).toBeFalsy();
  });

  it("update should rollback on failure", async () => {
    const author = (await Author.find(1)) as any;
    const postsCount = await author.posts.size();
    expect(postsCount > 0).toBeTruthy();
    const status = await author.update({ name: null, postIds: [] });
    expect(status).toBeFalsy();
    expect(await (await author.posts.reload()).size()).toBe(postsCount);
  });

  it("update should rollback on failure!", async () => {
    const author = (await Author.find(1)) as any;
    const postsCount = await author.posts.size();
    expect(postsCount > 0).toBeTruthy();
    await expect(author.updateBang({ name: null, postIds: [] })).rejects.toThrow(RecordInvalid);
    expect(await (await author.posts.reload()).size()).toBe(postsCount);
  });

  it("cancellation from before destroy rollbacks in destroy", async () => {
    first.beforeDestroyForTransaction = async () => {
      await Book.create({});
      kernelThrow(":abort");
    };
    const nbooksBeforeDestroy = await Book.count();
    const status = await first.destroy();
    expect(status).toBeFalsy();
    await first.reload();
    expect(await Book.count()).toBe(nbooksBeforeDestroy);
  });

  for (const filter of ["validation", "save"] as const) {
    const hook =
      filter === "validation" ? "beforeValidationForTransaction" : "beforeSaveForTransaction";

    it(`cancellation from before filters rollbacks in ${filter}`, async () => {
      first[hook] = async () => {
        await Book.create({});
        kernelThrow(":abort");
      };
      const nbooksBeforeSave = await Book.count();
      const originalAuthorName = first.author_name;
      first.author_name += "_this_should_not_end_up_in_the_db";
      const status = await first.save();
      expect(status).toBeFalsy();
      expect((await first.reload()).author_name).toBe(originalAuthorName);
      expect(await Book.count()).toBe(nbooksBeforeSave);
    });

    it(`cancellation from before filters rollbacks in ${filter}!`, async () => {
      first[hook] = async () => {
        await Book.create({});
        kernelThrow(":abort");
      };
      const nbooksBeforeSave = await Book.count();
      const originalAuthorName = first.author_name;
      first.author_name += "_this_should_not_end_up_in_the_db";

      try {
        await first.saveBang();
      } catch {}

      expect((await first.reload()).author_name).toBe(originalAuthorName);
      expect(await Book.count()).toBe(nbooksBeforeSave);
    });
  }

  it("callback rollback in create", async () => {
    class CallbackRollbackTopic extends Topic {}
    (CallbackRollbackTopic.prototype as any).afterCreateForTransaction = function () {
      throw new RuntimeError("Make the transaction rollback");
    };
    constSet(TopLevel, "CallbackRollbackTopic", CallbackRollbackTopic);
    DescendantsTracker.registerSubclass(Topic, CallbackRollbackTopic);

    const newTopic = new CallbackRollbackTopic({
      title: "A new topic",
      author_name: "Ben",
      author_email_address: "ben@example.com",
      content: "Have a nice day",
      approved: false,
    }) as any;

    const newRecordSnapshot = !newTopic.isPersisted();
    const idPresent = newTopic.hasAttribute(Topic.primaryKey);
    const idSnapshot = newTopic.id;

    for (let i = 0; i < 2; i++) {
      newTopic.approved = true;
      const e = await assertRaises([RuntimeError], {}, async () => {
        await newTopic.save();
      });
      expect(e.message).toBe("Make the transaction rollback");
      expect(!newTopic.isPersisted()).toBe(newRecordSnapshot);
      if (idSnapshot == null) {
        expect(newTopic.id).toBeNull();
      } else {
        expect(newTopic.id).toBe(idSnapshot);
      }
      expect(newTopic.hasAttribute(Topic.primaryKey)).toBe(idPresent);
    }
  });

  it("callback rollback in create with record invalid exception", async () => {
    class RecordInvalidTopic extends Topic {}
    (RecordInvalidTopic.prototype as any).afterCreateForTransaction = function () {
      throw new RecordInvalid(new Author() as any);
    };
    constSet(TopLevel, "RecordInvalidTopic", RecordInvalidTopic);
    DescendantsTracker.registerSubclass(Topic, RecordInvalidTopic);

    const newTopic = (await RecordInvalidTopic.create({ title: "A new topic" })) as any;
    expect(newTopic.isPersisted()).toBeFalsy();
    expect(newTopic.id).toBeNull();
  });

  it("callback rollback in create with rollback exception", async () => {
    class RollbackTopic extends Topic {}
    (RollbackTopic.prototype as any).afterCreateForTransaction = function () {
      throw new Rollback();
    };
    constSet(TopLevel, "RollbackTopic", RollbackTopic);
    DescendantsTracker.registerSubclass(Topic, RollbackTopic);

    const newTopic = (await RollbackTopic.create({ title: "A new topic" })) as any;
    expect(newTopic.isPersisted()).toBeFalsy();
    expect(newTopic.id).toBeNull();
  });

  it("nested explicit transactions", async () => {
    await Topic.transaction(async () => {
      await Topic.transaction(async () => {
        first.approved = true;
        second.approved = false;
        await first.save();
        await second.save();
      });
    });

    expect(((await Topic.find(1)) as any).approved).toBeTruthy();
    expect(((await Topic.find(2)) as any).approved).toBeFalsy();
  });

  it("nested transaction with new transaction applies parent state on rollback", async () => {
    const topicOne = new Topic({ title: "A new topic" }) as any;
    const topicTwo = new Topic({ title: "Another new topic" }) as any;

    await Topic.transaction(async () => {
      await topicOne.save();
      await Topic.transaction(
        async () => {
          await topicTwo.save();
          expect(topicOne.isPersisted()).toBeTruthy();
          expect(topicTwo.isPersisted()).toBeTruthy();
        },
        { requiresNew: true },
      );
      throw new Rollback();
    });

    expect(topicOne.isPersisted()).toBeFalsy();
    expect(topicTwo.isPersisted()).toBeFalsy();
  });

  it("nested transaction without new transaction applies parent state on rollback", async () => {
    const topicOne = new Topic({ title: "A new topic" }) as any;
    const topicTwo = new Topic({ title: "Another new topic" }) as any;

    await Topic.transaction(async () => {
      await topicOne.save();
      await Topic.transaction(async () => {
        await topicTwo.save();
        expect(topicOne.isPersisted()).toBeTruthy();
        expect(topicTwo.isPersisted()).toBeTruthy();
      });
      throw new Rollback();
    });

    expect(topicOne.isPersisted()).toBeFalsy();
    expect(topicTwo.isPersisted()).toBeFalsy();
  });

  it("double nested transaction applies parent state on rollback", async () => {
    const topicOne = new Topic({ title: "A new topic" }) as any;
    const topicTwo = new Topic({ title: "Another new topic" }) as any;
    const topicThree = new Topic({ title: "Another new topic of course" }) as any;

    await Topic.transaction(async () => {
      await topicOne.save();
      await Topic.transaction(async () => {
        await topicTwo.save();
        await Topic.transaction(async () => {
          await topicThree.save();
        });
      });
      expect(topicOne.isPersisted()).toBeTruthy();
      expect(topicTwo.isPersisted()).toBeTruthy();
      expect(topicThree.isPersisted()).toBeTruthy();
      throw new Rollback();
    });

    expect(topicOne.isPersisted()).toBeFalsy();
    expect(topicTwo.isPersisted()).toBeFalsy();
    expect(topicThree.isPersisted()).toBeFalsy();
  });

  it("manually rolling back a transaction", async () => {
    await Topic.transaction(async () => {
      first.approved = true;
      second.approved = false;
      await first.save();
      await second.save();
      throw new Rollback();
    });

    expect(first.approved).toBeTruthy();
    expect(second.approved).toBeFalsy();

    expect(((await Topic.find(1)) as any).approved).toBeFalsy();
    expect(((await Topic.find(2)) as any).approved).toBeTruthy();
  });

  it("invalid keys for transaction", async () => {
    await expect(Topic.transaction(async () => {}, { nested: true } as any)).rejects.toThrow(
      ArgumentError,
    );
  });

  itIfSupports("savepoints", "force savepoint in nested transaction", async () => {
    await Topic.transaction(async () => {
      first.approved = true;
      second.approved = false;
      await first.saveBang();
      await second.saveBang();

      try {
        await Topic.transaction(
          async () => {
            first.approved = false;
            await first.saveBang();
            throw new RuntimeError();
          },
          { requiresNew: true },
        );
      } catch {}
    });

    expect((await first.reload()).approved).toBeTruthy();
    expect((await second.reload()).approved).toBeFalsy();
  });

  itIfSupports("savepoints", "force savepoint on instance", async () => {
    await first.transaction(async () => {
      first.approved = true;
      second.approved = false;
      await first.saveBang();
      await second.saveBang();

      try {
        await second.transaction(
          async () => {
            first.approved = false;
            await first.saveBang();
            throw new RuntimeError();
          },
          { requiresNew: true },
        );
      } catch {}
    });

    expect((await first.reload()).approved).toBeTruthy();
    expect((await second.reload()).approved).toBeFalsy();
  });

  itIfSupports("savepoints", "no savepoint in nested transaction without force", async () => {
    await Topic.transaction(async () => {
      first.approved = true;
      second.approved = false;
      await first.saveBang();
      await second.saveBang();

      try {
        await Topic.transaction(async () => {
          first.approved = false;
          await first.saveBang();
          throw new RuntimeError();
        });
      } catch {}
    });

    expect((await first.reload()).approved).toBeFalsy();
    expect((await second.reload()).approved).toBeFalsy();
  });

  itIfSupports("savepoints", "many savepoints", async () => {
    let one: string, two: string, three: string;

    await Topic.transaction(async () => {
      first.content = "One";
      await first.saveBang();

      try {
        await Topic.transaction(
          async () => {
            first.content = "Two";
            await first.saveBang();

            try {
              await Topic.transaction(
                async () => {
                  first.content = "Three";
                  await first.saveBang();

                  try {
                    await Topic.transaction(
                      async () => {
                        first.content = "Four";
                        await first.saveBang();
                        throw new RuntimeError();
                      },
                      { requiresNew: true },
                    );
                  } catch {}

                  three = (await first.reload()).content;
                  throw new RuntimeError();
                },
                { requiresNew: true },
              );
            } catch {}

            two = (await first.reload()).content;
            throw new RuntimeError();
          },
          { requiresNew: true },
        );
      } catch {}

      one = (await first.reload()).content;
    });

    expect(one!).toBe("One");
    expect(two!).toBe("Two");
    expect(three!).toBe("Three");
  });

  itIfSupports("savepoints", "using named savepoints", async () => {
    const connection = await (Topic as any).leaseConnection();
    await Topic.transaction(async () => {
      first.approved = true;
      await first.saveBang();
      await connection.createSavepoint("first");

      first.approved = false;
      await first.saveBang();
      await connection.rollbackToSavepoint("first");
      expect((await first.reload()).approved).toBeTruthy();

      first.approved = false;
      await first.saveBang();
      await connection.releaseSavepoint("first");
      expect((await first.reload()).approved).toBeFalsy();
    });
  });

  it("rollback when commit raises", async () => {
    const connection = await (Topic as any).leaseConnection();

    await assertCalled(connection, "beginDbTransaction", null, {}, async () => {
      const spy = vi
        .spyOn(connection as Record<string, () => unknown>, "commitDbTransaction")
        .mockImplementation(async () => {
          throw new RuntimeError("OH NOES");
        });
      try {
        await assertCalled(connection, "rollbackDbTransaction", null, {}, async () => {
          const e = await assertRaises([RuntimeError], {}, async () => {
            await Topic.transaction(async () => {
              await connection.materializeTransactions();
            });
          });
          expect(e.message).toBe("OH NOES");
        });
      } finally {
        spy.mockRestore();
      }
    });
  });

  it("rollback when saving a frozen record", async () => {
    const topic = new Topic({ title: "test" }) as any;
    topic.freeze();
    const e = await assertRaises([FrozenError], {}, async () => {
      await topic.save();
    });
    expect(e.message).toMatch(/frozen/i);
    expect(topic.isPersisted()).toBeFalsy();
    expect(topic.id).toBeNull();
    expect(topic.isFrozen()).toBeTruthy();
  });

  it.skip("rollback when thread killed", () => {
    // PERMANENT-SKIP: Ruby Thread semantics — Thread.kill aborts a thread
  });

  it("restore active record state for all records in a transaction", async () => {
    const topicWithoutCallbacks = class extends Base {
      static {
        this._tableName = "topics";
      }
    };

    const topic1 = new Topic({ title: "test_1" }) as any;
    const topic2 = new Topic({ title: "test_2" }) as any;
    const topic3 = new topicWithoutCallbacks({ title: "test_3" }) as any;

    await Topic.transaction(async () => {
      expect(await topic1.save()).toBeTruthy();
      expect(await topic2.save()).toBeTruthy();
      expect(await topic3.save()).toBeTruthy();
      await first.save();
      await second.destroy();
      expect(topic1.isPersisted()).toBeTruthy();
      expect(topic1.id).not.toBeNull();
      expect(topic2.isPersisted()).toBeTruthy();
      expect(topic2.id).not.toBeNull();
      expect(topic3.isPersisted()).toBeTruthy();
      expect(topic3.id).not.toBeNull();
      expect(first.isPersisted()).toBeTruthy();
      expect(first.id).not.toBeNull();
      expect(second.isDestroyed()).toBeTruthy();
      throw new Rollback();
    });

    expect(topic1.isPersisted()).toBeFalsy();
    expect(topic1.id).toBeNull();
    expect(topic2.isPersisted()).toBeFalsy();
    expect(topic2.id).toBeNull();
    expect(topic3.isPersisted()).toBeFalsy();
    expect(topic3.id).toBeNull();
    expect(first.isPersisted()).toBeTruthy();
    expect(first.id).not.toBeNull();
    expect(second.isDestroyed()).toBeFalsy();
  });

  it("restore frozen state after double destroy", async () => {
    const topic = (await Topic.create({})) as any;
    const reply = await topic.replies.create({});

    await Topic.transaction(async () => {
      await topic.destroy();
      await reply.destroy();
      throw new Rollback();
    });

    expect(reply.isFrozen()).toBeFalsy();
    expect(topic.isFrozen()).toBeFalsy();
  });

  it("restore new record after double save", async () => {
    const topic = new Topic() as any;

    await Topic.transaction(async () => {
      await topic.saveBang();
      await topic.saveBang();
      throw new Rollback();
    });

    expect(topic.id).toBeNull();
    expect(topic.isNewRecord()).toBeTruthy();
  });

  it("dont restore new record in subsequent transaction", async () => {
    const topic = new Topic() as any;

    await Topic.transaction(async () => {
      await topic.saveBang();
      await topic.saveBang();
    });

    await Topic.transaction(async () => {
      await topic.saveBang();
      throw new Rollback();
    });

    expect(topic.isPersisted()).toBeTruthy();
    expect(topic.isNewRecord()).toBeFalsy();
  });

  it("restore previously new record after double save", async () => {
    const topic = (await Topic.createBang({})) as any;

    await Topic.transaction(async () => {
      await topic.saveBang();
      await topic.saveBang();
      throw new Rollback();
    });

    expect(topic.isPreviouslyNewRecord()).toBeTruthy();
  });

  it("restore composite id after rollback", async () => {
    const book = (await CpkBook.createBang({ id: [1, 2] })) as any;

    try {
      await CpkBook.transaction(async () => {
        await book.updateBang({ id: [42, 42] });
        throw new Rollback();
      });

      expect(book.id).toEqual([1, 2]);
    } finally {
      await CpkBook.deleteAll();
    }
  });

  it("rollback on composite key model", async () => {
    try {
      await CpkBook.createBang({ id: [1, 3], title: "Charlotte's Web" });
      const bookTwoUnpersisted = new CpkBook({ id: [1, 3] }) as any;

      await expect(
        CpkBook.transaction(async () => {
          await bookTwoUnpersisted.saveBang();
        }),
      ).rejects.toThrow(RecordNotUnique);
    } finally {
      await CpkBook.deleteAll();
    }
  });

  it("restore id after rollback", async () => {
    const topic = new Topic() as any;

    await Topic.transaction(async () => {
      await topic.saveBang();
      throw new Rollback();
    });

    expect(topic.id).toBeNull();
  });

  it("restore custom primary key after rollback", async () => {
    const movie = new Movie({ name: "foo" }) as any;

    await Movie.transaction(async () => {
      await movie.saveBang();
      throw new Rollback();
    });

    expect(movie.movieid).toBeNull();
  });

  it("assign id after rollback", async () => {
    const topic = (await Topic.createBang({})) as any;

    await Topic.transaction(async () => {
      await topic.saveBang();
      throw new Rollback();
    });

    topic.id = null;
    expect(topic.id).toBeNull();
  });

  it("assign custom primary key after rollback", async () => {
    const movie = (await Movie.createBang({ name: "foo" })) as any;

    await Movie.transaction(async () => {
      await movie.saveBang();
      throw new Rollback();
    });

    movie.movieid = null;
    expect(movie.movieid).toBeNull();
  });

  it("read attribute after rollback", async () => {
    const topic = new Topic() as any;

    await Topic.transaction(async () => {
      await topic.saveBang();
      throw new Rollback();
    });

    expect(topic.readAttribute("id")).toBeNull();
  });

  it("read attribute with custom primary key after rollback", async () => {
    const movie = new Movie({ name: "foo" }) as any;

    await Movie.transaction(async () => {
      await movie.saveBang();
      throw new Rollback();
    });

    expect(movie.readAttribute("movieid")).toBeNull();
  });

  it("write attribute after rollback", async () => {
    const topic = (await Topic.createBang({})) as any;

    await Topic.transaction(async () => {
      await topic.saveBang();
      throw new Rollback();
    });

    topic.writeAttribute("id", null);
    expect(topic.id).toBeNull();
  });

  it("write attribute with custom primary key after rollback", async () => {
    const movie = (await Movie.createBang({ name: "foo" })) as any;

    await Movie.transaction(async () => {
      await movie.saveBang();
      throw new Rollback();
    });

    movie.writeAttribute("movieid", null);
    expect(movie.movieid).toBeNull();
  });

  it("rollback of frozen records", async () => {
    const topic = (await Topic.create({})) as any;
    topic.freeze();

    await Topic.transaction(async () => {
      await topic.destroy();
      throw new Rollback();
    });

    expect(topic.isFrozen()).toBeTruthy();
  });

  it("rollback for freshly persisted records", async () => {
    const topic = (await Topic.create({})) as any;

    await Topic.transaction(async () => {
      await topic.destroy();
      throw new Rollback();
    });

    expect(topic.isPersisted()).toBeTruthy();
  });

  it("transactions state from rollback", async () => {
    const { TransactionManager } =
      await import("../../lib/connection-adapters/abstract/transaction.js");
    const connection = await (Topic as any).leaseConnection();
    const txn = await new TransactionManager(connection).beginTransaction();

    expect(txn.open).toBeTruthy();
    expect(txn.state.isRolledback()).toBeFalsy();
    expect(txn.state.committed).toBeFalsy();

    await txn.rollback();

    expect(txn.state.isRolledback()).toBeTruthy();
    expect(txn.state.committed).toBeFalsy();
  });

  it("transactions state from commit", async () => {
    const { TransactionManager } =
      await import("../../lib/connection-adapters/abstract/transaction.js");
    const connection = await (Topic as any).leaseConnection();
    const txn = await new TransactionManager(connection).beginTransaction();

    expect(txn.open).toBeTruthy();
    expect(txn.state.isRolledback()).toBeFalsy();
    expect(txn.state.committed).toBeFalsy();

    await txn.commit();

    expect(txn.state.isRolledback()).toBeFalsy();
    expect(txn.state.committed).toBeTruthy();
  });

  it("mark transaction state as committed", async () => {
    const { TransactionManager } =
      await import("../../lib/connection-adapters/abstract/transaction.js");
    const connection = await (Topic as any).leaseConnection();
    const txn = await new TransactionManager(connection).beginTransaction();

    await txn.rollback();

    expect(txn.state.commitBang()).toBe("committed");
  });

  it("mark transaction state as rolledback", async () => {
    const { TransactionManager } =
      await import("../../lib/connection-adapters/abstract/transaction.js");
    const connection = await (Topic as any).leaseConnection();
    const txn = await new TransactionManager(connection).beginTransaction();

    await txn.commit();

    expect(txn.state.rollbackBang()).toBe("rolledback");
  });

  it("mark transaction state as nil", async () => {
    const { TransactionManager } =
      await import("../../lib/connection-adapters/abstract/transaction.js");
    const connection = await (Topic as any).leaseConnection();
    const txn = await new TransactionManager(connection).beginTransaction();

    await txn.commit();

    expect(txn.state.nullifyBang()).toBeNull();
  });
});

describe.skipIf(inMemoryDb())("TransactionTest", () => {
  const { topics } = fixtures(["topics"], {
    usesTransaction: [
      "rollback dirty changes even with raise during rollback removes from pool",
      "rollback dirty changes even with raise during rollback doesnt commit transaction",
      "connection removed from pool when commit raises and rollback raises",
      "connection removed from pool when begin raises after successfully beginning a transaction",
    ],
  });

  it("rollback dirty changes even with raise during rollback removes from pool", async () => {
    const topic = (await Topic.find((topics("fifth") as any).id)) as any;

    const connection = await (Topic as any).leaseConnection();
    const pool = (Topic as any).connectionPool();
    connection.rollbackDbTransaction = async () => {
      throw new Rollback();
    };

    await Topic.transaction(async () => {
      topic.title = "Trails is broken";
      await topic.save();
      throw new Rollback();
    });

    expect(await connection.active()).toBeFalsy();
    expect(pool.connections.includes(connection)).toBeFalsy();
  });

  it("rollback dirty changes even with raise during rollback doesnt commit transaction", async () => {
    const topic = (await Topic.find((topics("fifth") as any).id)) as any;

    const connection = await (Topic as any).leaseConnection();
    connection.rollbackDbTransaction = async () => {
      throw new Rollback();
    };

    await Topic.transaction(async () => {
      topic.title = "Trails is broken";
      await topic.save();
      throw new Rollback();
    });

    await topic.reload();

    await Topic.transaction(async () => {
      topic.content = "Ruby on Rails - modified";
      await topic.save();
    });

    expect((await topic.reload()).title).toBe("The Fifth Topic of the day");
  });

  it("connection removed from pool when commit raises and rollback raises", async () => {
    const topic = (await Topic.find((topics("fifth") as any).id)) as any;

    const connection = await (Topic as any).leaseConnection();
    const pool = (Topic as any).connectionPool();
    connection.transactionManager.commitTransaction = async () => {
      throw new RuntimeError("commit failed");
    };
    connection.transactionManager.rollbackTransaction = async () => {
      throw new RuntimeError("rollback failed");
    };

    const exception = await assertRaises([RuntimeError], {}, async () => {
      await Topic.transaction(async () => {
        topic.title = "Updated title";
        await topic.save();
      });
    });
    expect(exception.message).toBe("rollback failed");

    expect(await connection.active()).toBeFalsy();
    expect(pool.connections.includes(connection)).toBeFalsy();
    expect((await topic.reload()).title).toBe("The Fifth Topic of the day");
  });

  it("connection removed from pool when begin raises after successfully beginning a transaction", async () => {
    const connection = await (Topic as any).leaseConnection();
    const pool = (Topic as any).connectionPool();
    await connection.disableLazyTransactionsBang();
    connection.beginDbTransaction = async () => {
      throw new RuntimeError("begin failed");
    };

    const exception = await assertRaises([RuntimeError], {}, async () => {
      await Topic.transaction(async () => {});
    });
    expect(exception.message).toBe("begin failed");

    expect(await connection.active()).toBeFalsy();
    expect(pool.connections.includes(connection)).toBeFalsy();
  });

  it.skip("connection removed from pool when thread killed in begin after successfully beginning a transaction", () => {
    // PERMANENT-SKIP: Ruby Thread semantics — Thread.kill mid-transaction; JS
  });
});

describe("TransactionTest", () => {
  const { self } = fixtures(["topics"], {
    usesTransaction: [
      "savepoints name",
      "releasing named savepoints",
      "empty transaction is not materialized",
      "unprepared statement materializes transaction",
      "prepared statement materializes transaction",
      "nested transactions skip excess savepoints",
      "nested transactions after disable lazy transactions",
      "savepoint does not materialize transaction",
      "raising does not materialize transaction",
      "accessing raw connection materializes transaction",
      "accessing raw connection disables lazy transactions",
      "checking in connection reenables lazy transactions",
      "transactions can be manually materialized",
      "transaction rollback with primarykeyless tables",
      "sqlite add column in transaction",
      "sqlite default transaction mode is immediate",
    ],
  });

  afterEach(async () => {
    (await (Topic as any).leaseConnection()).enableLazyTransactionsBang();
  });

  it("savepoints name", async () => {
    const connection = await (Topic as any).leaseConnection();
    await Topic.transaction(async () => {
      await Topic.deleteAll();

      expect(connection.currentSavepointName()).toBeNull();
      expect(connection.currentTransaction().savepointName).toBeNull();

      await Topic.transaction(
        async () => {
          await Topic.deleteAll();

          expect(connection.currentSavepointName()).toBe("active_record_1");
          expect(connection.currentTransaction().savepointName).toBe("active_record_1");

          await Topic.transaction(
            async () => {
              expect(connection.currentSavepointName()).toBe("active_record_2");
              expect(connection.currentTransaction().savepointName).toBe("active_record_2");
            },
            { requiresNew: true },
          );

          expect(connection.currentSavepointName()).toBe("active_record_1");
          expect(connection.currentTransaction().savepointName).toBe("active_record_1");
        },
        { requiresNew: true },
      );
    });
  });

  it("releasing named savepoints", async () => {
    const connection = await (Topic as any).leaseConnection();
    await Topic.transaction(async () => {
      await connection.materializeTransactions();

      await connection.createSavepoint("another");
      await connection.releaseSavepoint("another");

      await expect(connection.releaseSavepoint("another")).rejects.toThrow(StatementInvalid);
    });
  });

  it("empty transaction is not materialized", async () => {
    await assertNoQueries(async () => {
      await Topic.transaction(async () => {});
    });
  });

  it("unprepared statement materializes transaction", async () => {
    await self().assertQueriesMatch(/BEGIN|COMMIT/i, { includeSchema: true }, async () => {
      await Topic.transaction(async () => {
        await Topic.where("1=1").first();
      });
    });
  });

  it("nested transactions skip excess savepoints", async () => {
    const actualQueries = await self().captureSql({ includeSchema: true }, async () => {
      await Topic.transaction(
        async () => {
          await Topic.transaction(
            async () => {
              await Topic.deleteAll();
              await Topic.transaction(
                async () => Topic.transaction(async () => Topic.deleteAll(), { requiresNew: true }),
                { requiresNew: true },
              );
            },
            { requiresNew: true },
          );
          await Topic.deleteAll();
        },
        { requiresNew: true },
      );
    });

    const expectedQueries = [
      /BEGIN/i,
      /DELETE/i,
      /^SAVEPOINT/i,
      /DELETE/i,
      /^RELEASE/i,
      /DELETE/i,
      /COMMIT/i,
    ];
    expect(actualQueries.length).toBe(expectedQueries.length);
    expectedQueries.forEach((expected, i) => expect(actualQueries[i]).toMatch(expected));
  });

  it("nested transactions after disable lazy transactions", async () => {
    const connection = await (Topic as any).leaseConnection();
    await connection.disableLazyTransactionsBang();

    const actualQueries = await self().captureSql({ includeSchema: true }, async () => {
      await Topic.transaction(
        async () => {
          await Topic.transaction(
            async () => {
              await Topic.deleteAll();
              await Topic.transaction(
                async () => Topic.transaction(async () => {}, { requiresNew: true }),
                { requiresNew: true },
              );
            },
            { requiresNew: true },
          );
          await Topic.deleteAll();
        },
        { requiresNew: true },
      );
    });

    const expectedQueries = [/BEGIN/i, /DELETE/i, /^SAVEPOINT/i, /^RELEASE/i, /DELETE/i, /COMMIT/i];
    expect(actualQueries.length).toBe(expectedQueries.length);
    expectedQueries.forEach((expected, i) => expect(actualQueries[i]).toMatch(expected));
  });

  it("prepared statement materializes transaction", async (ctx) => {
    const conn = (await Topic.leaseConnection()) as any;
    ctx.skip(!conn.preparedStatements);
    await Topic.first();

    await self().assertQueriesMatch(/BEGIN|COMMIT/i, { includeSchema: true }, async () => {
      await Topic.transaction(async () => {
        await Topic.first();
      });
    });
  });

  it("savepoint does not materialize transaction", async () => {
    await assertNoQueries(async () => {
      await Topic.transaction(async () => {
        await Topic.transaction(async () => {}, { requiresNew: true });
      });
    });
  });

  it("raising does not materialize transaction", async () => {
    await assertNoQueries(async () => {
      await assertRaises([RuntimeError], {}, () =>
        Topic.transaction(async () => {
          throw new RuntimeError("Expected");
        }),
      );
    });
  });

  it("accessing raw connection materializes transaction", async () => {
    const connection = await (Topic as any).leaseConnection();
    await self().assertQueriesMatch(/BEGIN|COMMIT/i, { includeSchema: true }, async () => {
      await Topic.transaction(async () => {
        await connection.rawConnection();
      });
    });
  });

  it("accessing raw connection disables lazy transactions", async () => {
    const connection = await (Topic as any).leaseConnection();
    await connection.rawConnection();
    await self().assertQueriesMatch(/BEGIN|COMMIT/i, { includeSchema: true }, async () => {
      await Topic.transaction(async () => {});
    });
  });

  it("checking in connection reenables lazy transactions", async () => {
    const connection = await Topic.connectionPool().checkout();
    await connection.rawConnection();
    Topic.connectionPool().checkin(connection);

    await assertNoQueries(async () => {
      await connection.transaction(async () => {});
    });
  });

  it("transactions can be manually materialized", async () => {
    const connection = await (Topic as any).leaseConnection();
    await self().assertQueriesMatch(/BEGIN|COMMIT/i, { includeSchema: true }, async () => {
      await Topic.transaction(async () => {
        await connection.materializeTransactions();
      });
    });
  });

  it("transaction rollback with primarykeyless tables", async () => {
    const connection = (await Base.leaseConnection()) as any;
    await connection.createTable(
      "transaction_without_primary_keys",
      { force: true, id: false },
      (t: any) => {
        t.integer("thing_id");
      },
    );

    try {
      class K extends Base {
        static {
          this._tableName = "transaction_without_primary_keys";
          this.primaryKey = null as any;
          this.attribute("thing_id", "integer");
          this.afterCommit(() => {});
        }
      }
      await assertNoDifference(
        () => K.count(),
        null,
        async () => {
          await K.transaction(async () => {
            await K.createBang({});
            throw new Rollback();
          });
        },
      );
    } finally {
      await connection.dropTable("transaction_without_primary_keys", { ifExists: true });
    }
  });

  it.skipIf(adapterType !== "sqlite")("sqlite add column in transaction", async () => {
    const connection = await (Topic as any).leaseConnection();
    try {
      await assertNothingRaised(async () => {
        await (Topic as any).resetColumnInformation();
        await connection.addColumn("topics", "stuff", "string");
        expect((await connection.columns("topics")).map((c: any) => c.name)).toContain("stuff");

        await (Topic as any).resetColumnInformation();
        await connection.removeColumn("topics", "stuff");
        expect((await connection.columns("topics")).map((c: any) => c.name)).not.toContain("stuff");
      });

      if (connection.supportsDdlTransactions()) {
        await assertNothingRaised(async () => {
          await Topic.transaction(async () => {
            await connection.addColumn("topics", "stuff", "string");
          });
        });
      } else {
        await Topic.transaction(async () => {
          await assertRaises([StatementInvalid], {}, async () => {
            await connection.addColumn("topics", "stuff", "string");
          });
          throw new Rollback();
        });
      }
    } finally {
      try {
        await connection.removeColumn("topics", "stuff");
      } catch {}
      await (Topic as any).resetColumnInformation();
    }
  });

  it.skipIf(adapterType !== "sqlite")("sqlite default transaction mode is immediate", async () => {
    const connection = await (Topic as any).leaseConnection();
    await self().assertQueriesMatch(/BEGIN IMMEDIATE TRANSACTION/i, {}, async () => {
      await Topic.transaction(async () => {
        await connection.materializeTransactions();
      });
    });
  });
});

describe("TransactionsWithTransactionalFixturesTest", () => {
  fixtures(["topics"]);

  itIfSupports("savepoints", "automatic savepoint in outer transaction", async () => {
    const first = (await Topic.find(1)) as any;

    try {
      await Topic.transaction(async () => {
        first.approved = true;
        await first.saveBang();
        throw new RuntimeError();
      });
    } catch {
      expect((await first.reload()).approved).toBeFalsy();
    }
  });

  itIfSupports("savepoints", "no automatic savepoint for inner transaction", async () => {
    const first = (await Topic.find(1)) as any;

    await Topic.transaction(async () => {
      first.approved = true;
      await first.saveBang();

      try {
        await Topic.transaction(async () => {
          first.approved = false;
          await first.saveBang();
          throw new RuntimeError();
        });
      } catch {}
    });

    expect((await first.reload()).approved).toBeFalsy();
  });
});

describe("TransactionUUIDTest", () => {
  fixtures(["topics"]);

  it("the uuid is lazily computed", async () => {
    await Topic.transaction(async () => {
      const txn = Topic.currentTransaction();
      expect((txn as any)._uuid).toBeNull();
    });
  });

  it("the uuid for regular transactions is generated and memoized", async () => {
    await Topic.transaction(async () => {
      const txn = Topic.currentTransaction();
      const uuid = txn.uuid();
      expect(uuid).toMatch(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
      expect(txn.uuid()).toBe(uuid);
    });
  });

  it("the uuid for null transactions is nil", async () => {
    const { Transaction } = await import("../../lib/transaction.js");
    expect(Transaction.NULL_TRANSACTION.uuid()).toBeNull();
  });
});

describe("ConcurrentTransactionTest", () => {
  it.skip("transaction per thread", () => {
    // PERMANENT-SKIP: Ruby Thread semantics — spawns threads asserting
  });
  it.skip("transaction isolation  read committed", () => {
    // PERMANENT-SKIP: Ruby Thread semantics — uses Thread.new to assert
  });
});
