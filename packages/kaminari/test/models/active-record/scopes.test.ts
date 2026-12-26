import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Base, type Relation } from "@blazetrails/activerecord";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Kaminari, ZeroPerPageOperation } from "../../../lib/index.js";
import "../../test-helper.js";
import { GemDefinedModel } from "../../fake-gem.js";
import { Admin, Device, User } from "../../fake-app/active-record/models.js";

describe("ActiveRecordModelExtensionTest", () => {
  it("Changing page_method_name", () => {
    try {
      Kaminari.configure((config) => (config.pageMethodName = "perPageKaminari"));

      const model = class extends Base {};

      expect(model).toRespondTo("perPageKaminari");
      expect(model).not.toRespondTo("page");
    } finally {
      Kaminari.configure((config) => (config.pageMethodName = "page"));
    }
  });
});

describe("ActiveRecordExtensionTest", () => {
  const assertFirstPage = async (relation: Relation<User>) => {
    expect(await relation.count()).toBe(25);
    expect((await relation.first())!.name).toBe("user001");
  };

  const assertBlankPage = async (relation: Relation<User>) => {
    expect(await relation.count()).toBe(0);
  };

  beforeAll(async () => {
    for (const m of [User, GemDefinedModel, Device]) {
      for (let i = 1; i <= 100; i++)
        await m.createBang({
          name: `user${String(i).padStart(3, "0")}`,
          age: Math.floor(i / 10),
        });
    }
  });

  afterAll(async () => {
    for (const m of [User, GemDefinedModel, Device]) await m.deleteAll();
  });

  const models = { User, Admin, GemDefinedModel, Device } as unknown as Record<string, typeof User>;
  for (const [name, modelClass] of Object.entries(models)) {
    describe(`for ${name}`, () => {
      describe("#page", () => {
        it("page 1", async () => {
          await assertFirstPage(modelClass.page(1));
        });

        it("page 2", async () => {
          const relation = modelClass.page(2);

          expect(await relation.count()).toBe(25);
          expect((await relation.first())!.name).toBe("user026");
        });

        it("page without an argument", async () => {
          await assertFirstPage(modelClass.page());
        });

        it("page < 1", async () => {
          await assertFirstPage(modelClass.page(0));
        });

        it("page > max page", async () => {
          await assertBlankPage(modelClass.page(5));
        });

        it("invalid page as a Hash", async () => {
          await assertFirstPage(modelClass.page({ page: { hacked: 100 } }));
        });

        it("invalid page as a Array", async () => {
          await assertFirstPage(modelClass.page({ page: [2, 3] }));
        });

        it("page on a Relation keeps its conditions", async () => {
          const relation = modelClass
            .where({ name: ["user001", "user002", "user030"] })
            .page(1)
            .per(2);

          expect(await relation.map((user) => user.name)).toEqual(["user001", "user002"]);
          expect(await relation.totalCount()).toBe(3);
        });

        it("page does not change the receiver", async () => {
          const relation = modelClass.where({ name: ["user001", "user002", "user030"] });
          relation.page(2).per(2).toSql();

          expect(relation.limitValue).toBeNull();
          expect(await relation.count()).toBe(3);
        });

        it("page on a none Relation", async () => {
          const relation = modelClass.none().page(1);

          expect(await relation.toArray()).toEqual([]);
          expect(await relation.totalCount()).toBe(0);
        });

        it("page in a scoping block", async () => {
          expect(
            await modelClass
              .where({ name: "user002" })
              .scoping(() => modelClass.page(1).map((user) => user.name)),
          ).toEqual(["user002"]);
        });

        it("ensure #order_values is preserved", () => {
          const relation = modelClass.order("id").page(1);

          expect([...new Set(relation.orderValues)]).toEqual(["id"]);
        });
      });

      describe("#per", () => {
        it("page 1 per 5", async () => {
          const relation = modelClass.page(1).per(5);

          expect(await relation.count()).toBe(5);
          expect((await relation.first())!.name).toBe("user001");
        });

        it("page 1 per 5 with max_per_page < 5", async () => {
          try {
            modelClass.maxPaginatesPer(4);
            const relation = modelClass.page(1).per(5);

            expect(await relation.count()).toBe(4);
          } finally {
            modelClass.maxPaginatesPer(null);
          }
        });

        it("page 1 per nil (using default)", async () => {
          expect(await modelClass.page(1).per(null).count()).toBe(modelClass.defaultPerPage());
        });

        it("page 1 per nil with max_per_page > default_per_page", async () => {
          try {
            modelClass.maxPaginatesPer(30);

            expect(await modelClass.page(1).per(null).count()).toBe(25);
          } finally {
            modelClass.maxPaginatesPer(null);
          }
        });

        it("page 1 per nil with max_per_page < default_per_page", async () => {
          try {
            modelClass.maxPaginatesPer(10);

            expect(await modelClass.page(1).per(null).count()).toBe(10);
          } finally {
            modelClass.maxPaginatesPer(null);
          }
        });

        it("page 1 per 0", async () => {
          expect(await modelClass.page(1).per(0).count()).toBe(0);
        });

        it("page 3 per 0, then per 10 (back to the first page)", async () => {
          const relation = modelClass.page(3).per(0).per(10);

          expect(await relation.count()).toBe(10);
          expect(relation.currentPage()).toBe(1);
          expect((await relation.first())!.name).toBe("user001");
        });

        it("page 1 per 0, then per 30 with max_per_page", async () => {
          try {
            modelClass.maxPaginatesPer(10);

            expect(await modelClass.page(1).per(0).per(30).count()).toBe(10);
          } finally {
            modelClass.maxPaginatesPer(null);
          }
        });

        it("per does not change the receiver", async () => {
          const relation = modelClass.page(1);
          relation.per(10);

          expect(await relation.maxPaginatesPer(50).count()).toBe(25);
        });

        describe("when max_per_page is given via model class, and `per` is not actually called", () => {
          it("with max_per_page > default_per_page", async () => {
            try {
              modelClass.maxPaginatesPer(200);

              expect(await modelClass.page(1).count()).toBe(25);
            } finally {
              modelClass.maxPaginatesPer(null);
            }
          });

          it("with max_per_page < default_per_page", async () => {
            try {
              modelClass.maxPaginatesPer(5);

              expect(await modelClass.page(1).count()).toBe(5);
            } finally {
              modelClass.maxPaginatesPer(null);
            }
          });
        });
      });

      describe("#max_paginates_per", () => {
        beforeEach(() => {
          modelClass.maxPaginatesPer(10);
        });
        afterEach(() => {
          modelClass.maxPaginatesPer(null);
        });

        describe("calling max_paginates_per() after per()", () => {
          it("when #max_paginates_per is greater than #per", async () => {
            expect(await modelClass.page(1).per(15).maxPaginatesPer(20).count()).toBe(15);
          });

          it("when #per is greater than #max_paginates_per", async () => {
            expect(await modelClass.page(1).per(30).maxPaginatesPer(20).count()).toBe(20);
          });

          it("when nil is given to #per and #max_paginates_per is specified", async () => {
            expect(await modelClass.page(1).per(null).maxPaginatesPer(20).count()).toBe(20);
          });

          it("when an invalid value is given to #per and #max_paginates_per is specified", async () => {
            expect(await modelClass.page(1).per("aho").maxPaginatesPer(20).count()).toBe(20);
            expect(await modelClass.page(1).per(-1).maxPaginatesPer(20).count()).toBe(20);
            expect(await modelClass.page(1).per(15).per("aho").maxPaginatesPer(20).count()).toBe(
              15,
            );
          });
        });

        describe("calling max_paginates_per() before per()", () => {
          it("when #max_paginates_per is greater than #per", async () => {
            expect(await modelClass.page(1).maxPaginatesPer(20).per(15).count()).toBe(15);
          });

          it("when #per is greater than #max_paginates_per", async () => {
            expect(await modelClass.page(1).maxPaginatesPer(20).per(30).count()).toBe(20);
          });

          it("when nil is given to #per and #max_paginates_per is specified", async () => {
            expect(await modelClass.page(1).maxPaginatesPer(20).per(null).count()).toBe(20);
          });
        });

        describe("calling max_paginates_per() without per()", () => {
          it("when #max_paginates_per is greater than the default per_page", async () => {
            expect(await modelClass.page(1).maxPaginatesPer(20).count()).toBe(20);
          });

          it("when #max_paginates_per is less than the default per_page", async () => {
            expect(await modelClass.page(1).maxPaginatesPer(30).count()).toBe(25);
          });
        });

        it("max_paginates_per does not change the receiver", async () => {
          const relation = modelClass.page(1);
          relation.maxPaginatesPer(20);

          expect(await relation.per(30).count()).toBe(10);
        });
      });

      describe("#padding", () => {
        it("page 1 per 5 padding 1", async () => {
          const relation = modelClass.page(1).per(5).padding(1);

          expect(await relation.count()).toBe(5);
          expect((await relation.first())!.name).toBe("user002");
        });

        it('page 1 per 5 padding "1" (as string)', async () => {
          const relation = modelClass.page(1).per(5).padding("1");

          expect(await relation.count()).toBe(5);
          expect((await relation.first())!.name).toBe("user002");
        });

        it("page 19 per 5 padding 5", async () => {
          const relation = modelClass.page(19).per(5).padding(5);

          expect(relation.currentPage()).toBe(19);
          expect(await relation.totalPages()).toBe(19);
        });

        it("page 2 per 5 padding 3, then per 10", async () => {
          const relation = modelClass.page(2).per(5).padding(3).per(10);

          expect(relation.currentPage()).toBe(2);
          expect((await relation.first())!.name).toBe("user014");
        });

        it("page 2 per 5 padding 3, then max_paginates_per 4", async () => {
          const relation = modelClass.page(2).per(5).padding(3).maxPaginatesPer(4);

          expect(await relation.count()).toBe(4);
          expect(relation.currentPage()).toBe(2);
          expect((await relation.first())!.name).toBe("user008");
        });

        it("padding does not change the receiver", async () => {
          const relation = modelClass.page(2).per(5);
          relation.padding(3);

          expect(relation.currentPage()).toBe(2);
          expect(await relation.totalPages()).toBe(20);
          expect((await relation.first())!.name).toBe("user006");
        });

        it("Negative padding", () => {
          expect(() => modelClass.page(1).per(5).padding(-1)).toThrow(ArgumentError);
        });
      });

      describe("#total_pages", () => {
        it("per 25 (default)", async () => {
          expect(await modelClass.page().totalPages()).toBe(4);
        });

        it("per 7", async () => {
          expect(await modelClass.page(2).per(7).totalPages()).toBe(15);
        });

        it("per 65536", async () => {
          expect(await modelClass.page(50).per(65536).totalPages()).toBe(1);
        });

        it("per 0", async () => {
          await expect(modelClass.page(50).per(0).totalPages()).rejects.toThrow(
            ZeroPerPageOperation,
          );
        });

        it("per -1 (using default)", async () => {
          expect(await modelClass.page(5).per(-1).totalPages()).toBe(4);
        });

        it('per "String value that can not be converted into Number" (using default)', async () => {
          expect(await modelClass.page(5).per("aho").totalPages()).toBe(4);
        });

        it('per "String value that has a Number on the second line" (using default)', async () => {
          expect(await modelClass.page(5).per("aho\n10").totalPages()).toBe(4);
        });

        it("with max_pages < total pages count from database", async () => {
          try {
            modelClass.maxPages(3);

            expect(await modelClass.page().totalPages()).toBe(3);
          } finally {
            modelClass.maxPages(null);
          }
        });

        it("with max_pages > total pages count from database", async () => {
          try {
            modelClass.maxPages(11);

            expect(await modelClass.page().totalPages()).toBe(4);
          } finally {
            modelClass.maxPages(null);
          }
        });

        it("with max_pages is nil (default)", async () => {
          modelClass.maxPages(null);

          expect(await modelClass.page().totalPages()).toBe(4);
        });

        it("with per(nil) using default", async () => {
          expect(await modelClass.page().per(null).totalPages()).toBe(4);
        });
      });

      describe("#current_page", () => {
        it("any page, per 0", () => {
          expect(() => modelClass.page().per(0).currentPage()).toThrow(ZeroPerPageOperation);
        });

        it("page 1", () => {
          expect(modelClass.page().currentPage()).toBe(1);
        });

        it("page 2", () => {
          expect(modelClass.page(2).per(3).currentPage()).toBe(2);
        });
      });

      describe("#current_per_page", () => {
        it("per 0", () => {
          expect(modelClass.page().per(0).currentPerPage()).toBe(0);
        });

        it("no per specified", () => {
          expect(modelClass.page().currentPerPage()).toBe(modelClass.defaultPerPage());
        });

        it("per specified as 42", () => {
          expect(modelClass.page().per(42).currentPerPage()).toBe(42);
        });
      });

      describe("#next_page", () => {
        it("page 1", async () => {
          expect(await modelClass.page().nextPage()).toBe(2);
        });

        it("page 5", async () => {
          expect(await modelClass.page(5).nextPage()).toBeNull();
        });
      });

      describe("#prev_page", () => {
        it("page 1", async () => {
          expect(await modelClass.page().prevPage()).toBeNull();
        });

        it("page 3", async () => {
          expect(await modelClass.page(3).prevPage()).toBe(2);
        });

        it("page 5", async () => {
          expect(await modelClass.page(5).prevPage()).toBeNull();
        });
      });

      describe("#first_page?", () => {
        it("on first page", () => {
          expect(modelClass.page(1).per(10).isFirstPage()).toBe(true);
        });

        it("not on first page", () => {
          expect(modelClass.page(5).per(10).isFirstPage()).toBe(false);
        });
      });

      describe("#last_page?", () => {
        it("on last page", async () => {
          expect(await modelClass.page(10).per(10).isLastPage()).toBe(true);
        });

        it("within range", async () => {
          expect(await modelClass.page(1).per(10).isLastPage()).toBe(false);
        });

        it("out of range", async () => {
          expect(await modelClass.page(11).per(10).isLastPage()).toBe(false);
        });
      });

      describe("#out_of_range?", () => {
        it("on last page", async () => {
          expect(await modelClass.page(10).per(10).isOutOfRange()).toBe(false);
        });

        it("within range", async () => {
          expect(await modelClass.page(1).per(10).isOutOfRange()).toBe(false);
        });

        it("out of range", async () => {
          expect(await modelClass.page(11).per(10).isOutOfRange()).toBe(true);
        });
      });

      describe("#paginated?", () => {
        it("before calling page", () => {
          expect(modelClass.isPaginated()).toBe(false);
        });

        it("on a relation without calling page", () => {
          expect(modelClass.where({ id: 1 }).isPaginated()).toBe(false);
          expect(modelClass.limit(10).isPaginated()).toBe(false);
        });

        it("after calling page", () => {
          expect(modelClass.page(1).isPaginated()).toBe(true);
        });

        it("after calling page and unscoping limit", () => {
          expect(modelClass.page(1).unscope(":limit").isPaginated()).toBe(false);
        });
      });

      describe("#count", () => {
        it("page 1", async () => {
          expect(await modelClass.page().count()).toBe(25);
        });

        it("page 2", async () => {
          expect(await modelClass.page(2).count()).toBe(25);
        });
      });

      it("chained with .group", async () => {
        const relation = modelClass.group("age").page(2).per(5);
        expect(await relation.totalCount()).toBe(11);
        expect(await relation.totalPages()).toBe(3);
      });

      it("activerecord descendants", () => {
        expect(Base.descendants.length).not.toBe(0);
      });
    });
  }
});
