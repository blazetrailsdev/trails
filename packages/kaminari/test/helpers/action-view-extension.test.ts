import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MissingTemplate, OutputBuffer } from "@blazetrails/actionview";
import { numberWithDelimiter } from "@blazetrails/actionview/helpers/number-helper";
import { TestCase } from "@blazetrails/actionview/test-case";
import { ActionController } from "@blazetrails/actionpack";
import { htmlSafe, I18n, inflections, Notifications, SafeBuffer } from "@blazetrails/activesupport";
import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import { File } from "@blazetrails/ruby-compat/file";
import { Kaminari, Paginator } from "../../lib/index.js";
import "../test-helper.js";
import { Address, User } from "../fake-app/active-record/models.js";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the view answers for every helper by name. */
type Any = any;

class ActionViewExtensionTest extends TestCase {}

const createUsers = async (count: number) => {
  for (let i = 0; i < count; i++) await User.createBang({ name: `user${i}` });
};

describe("ActionViewExtensionTest", () => {
  let tc: Any;
  let view: Any;
  const params = { controller: "users", action: "index" };

  beforeEach(async ({ task }) => {
    tc = new ActionViewExtensionTest(task.name);
    await tc.beforeSetup();
    tc.setup();
    tc.outputBuffer = new OutputBuffer();
    I18n.setAvailableLocales(["en", "de", "fr"]);
    I18n.setLocale("en");
    view = tc.view();
  });

  afterEach(async () => {
    await User.deleteAll();
  });

  describe("#paginate", () => {
    beforeEach(() => createUsers(50));

    it("returns a String", async () => {
      const users = User.page(1);
      expect(await view.paginate(users, { params })).toBeInstanceOf(SafeBuffer);
    });

    it("escaping the pagination for javascript", async () => {
      const users = User.page(1);
      const pagination = await view.paginate(users, { params });
      expect(() => view.escapeJavascript(pagination)).not.toThrow();
    });

    it("allows for overriding params with the :params option", async () => {
      view.params.set("controller", "addresses");
      view.params.set("action", "new");
      const users = User.page(1);

      expect(String(await view.paginate(users, { params }))).toMatch("/users?page=2");
    });

    it("ignores request params that are reserved url_for options", async () => {
      const users = User.page(1);
      const expected = String(await view.paginate(users, { params }));

      for (const key of [
        "host",
        "protocol",
        "port",
        "subdomain",
        "domain",
        "tldLength",
        "trailingSlash",
        "anchor",
        "params",
        "pathParams",
      ]) {
        try {
          view.params.set(key, "x");
          expect(
            String(await view.paginate(users, { params })),
            `?${key}=x should not affect the links`,
          ).toBe(expected);
        } finally {
          view.params.delete(key);
        }
      }
    });

    it("accepts reserved url_for options given via the :params option", async () => {
      const users = User.page(1);

      expect(String(await view.paginate(users, { params: { ...params, anchor: "list" } }))).toMatch(
        "/users?page=2#list",
      );
    });

    describe("generating URLs", () => {
      const hrefs = (html: unknown): string[] =>
        [...new Set([...String(html).matchAll(/href="([^"]*)"/g)].map((m) => m[1]))].sort();

      const wrapUrlFor = (block: (options: Any, urlFor: () => string) => string) => {
        const original = view.urlFor;
        view.urlFor = function (...args: Any[]) {
          const superMethod = () => original.apply(this, args);
          return typeof args[0] === "object" ? block(args[0], superMethod) : superMethod();
        };
      };

      it("generates the URL for each page", async () => {
        const users = User.page(3).per(5);

        expect(hrefs(await view.paginate(users, { params: { ...params, q: "foo" } }))).toEqual([
          "/users?page=10&amp;q=foo",
          "/users?page=2&amp;q=foo",
          "/users?page=4&amp;q=foo",
          "/users?page=5&amp;q=foo",
          "/users?page=6&amp;q=foo",
          "/users?page=7&amp;q=foo",
          "/users?q=foo",
        ]);
      });

      it("format given as a top level option", async () => {
        const users = User.page(3).per(5);

        expect(hrefs(await view.paginate(users, { format: "turbo_stream", params }))).toEqual([
          "/users.turbo_stream",
          "/users.turbo_stream?page=10",
          "/users.turbo_stream?page=2",
          "/users.turbo_stream?page=4",
          "/users.turbo_stream?page=5",
          "/users.turbo_stream?page=6",
          "/users.turbo_stream?page=7",
        ]);
      });

      it("calls url_for only for the first page, the first other page, and the URL with the placeholder", async () => {
        let count = 0;
        wrapUrlFor((_, urlFor) => {
          count += 1;
          return urlFor();
        });

        await view.paginate(User.page(3).per(5), { params });
        expect(count).toBe(3);
      });

      it("with a friendly route setting", async () => {
        const users = User.page(3).per(5);

        expect(
          hrefs(
            await view.paginate(users, { params: { controller: "addresses", action: "index" } }),
          ),
        ).toEqual([
          "/addresses",
          "/addresses/page/10",
          "/addresses/page/2",
          "/addresses/page/4",
          "/addresses/page/5",
          "/addresses/page/6",
          "/addresses/page/7",
        ]);
      });

      it("with a nested param_name", async () => {
        const users = User.page(3).per(5);

        expect(
          hrefs(await view.paginate(users, { paramName: "user[page]", params })).filter((href) =>
            /=\d+$/.test(href),
          ),
        ).toEqual([
          "/users?user%5Bpage%5D=10",
          "/users?user%5Bpage%5D=2",
          "/users?user%5Bpage%5D=4",
          "/users?user%5Bpage%5D=5",
          "/users?user%5Bpage%5D=6",
          "/users?user%5Bpage%5D=7",
        ]);
      });

      it("config.params_on_first_page == true", async () => {
        try {
          Kaminari.config().paramsOnFirstPage = true;
          const users = User.page(3).per(5);

          expect(hrefs(await view.paginate(users, { params }))).toEqual([
            "/users?page=1",
            "/users?page=10",
            "/users?page=2",
            "/users?page=4",
            "/users?page=5",
            "/users?page=6",
            "/users?page=7",
          ]);
        } finally {
          Kaminari.config().paramsOnFirstPage = false;
        }
      });

      it("falls back to url_for for each page when the URL with the placeholder does not build the same URL", async () => {
        wrapUrlFor((_, urlFor) =>
          urlFor().replace(/page=(\d+)/, (_m, page) => `page=${BigInt(page).toString(16)}`),
        );
        const users = User.page(3).per(5);

        expect(hrefs(await view.paginate(users, { params }))).toEqual([
          "/users",
          "/users?page=2",
          "/users?page=4",
          "/users?page=5",
          "/users?page=6",
          "/users?page=7",
          "/users?page=a",
        ]);
      });

      it("falls back to url_for for each page when the URL with the placeholder cannot be generated", async () => {
        wrapUrlFor((options, urlFor) => {
          if (Number(options.page) > 1000)
            throw new ActionController.UrlGenerationError("no route");
          return urlFor();
        });
        const users = User.page(3).per(5);

        expect(hrefs(await view.paginate(users, { params }))).toEqual([
          "/users",
          "/users?page=10",
          "/users?page=2",
          "/users?page=4",
          "/users?page=5",
          "/users?page=6",
          "/users?page=7",
        ]);
      });
    });

    describe("rendering the partials", () => {
      it("looks up each partial template only once", async () => {
        const paths: string[] = [];
        const lookupContext = view.lookupContext;
        for (const finder of ["find", "findBang"]) {
          const original = lookupContext[finder];
          if (typeof original !== "function") continue;
          lookupContext[finder] = function (name: string, ...args: unknown[]) {
            paths.push(name);
            return original.call(this, name, ...args);
          };
        }

        await view.paginate(User.page(3).per(5), { params });
        expect(paths.sort()).toEqual([
          "/kaminari/first-page",
          "/kaminari/gap",
          "/kaminari/last-page",
          "/kaminari/next-page",
          "/kaminari/page",
          "/kaminari/paginator",
          "/kaminari/prev-page",
        ]);
      });

      it("instruments rendering each partial", async () => {
        const partials: string[] = [];
        const subscriber = Notifications.subscribe(
          "render_partial.action_view",
          (...args: unknown[]) => {
            partials.push(File.basename((args.at(-1) as { identifier: string }).identifier));
          },
        );
        try {
          await view.paginate(User.page(3).per(5), { params });
          const counts: Record<string, number> = {};
          for (const partial of partials) counts[partial] = (counts[partial] ?? 0) + 1;
          expect(counts).toEqual({
            "_paginator.html.tse": 1,
            "_first-page.html.tse": 1,
            "_prev-page.html.tse": 1,
            "_page.html.tse": 7,
            "_gap.html.tse": 1,
            "_next-page.html.tse": 1,
            "_last-page.html.tse": 1,
          });
        } finally {
          Notifications.unsubscribe(subscriber);
        }
      });

      it("renders the HTML partials when the formats do not include :html", async () => {
        view.lookupContext.formats = [":text"];

        expect(String(await view.paginate(User.page(3).per(5), { params }))).toMatch(
          /<nav class="pagination"/,
        );
      });

      it("raises MissingTemplate when the theme has no partial", async () => {
        await expect(
          view.paginate(User.page(3).per(5), { theme: "no_such_theme", params }),
        ).rejects.toThrow(MissingTemplate);
      });
    });

    it("accepts :theme option", async () => {
      const users = User.page(1);
      tc.controller.appendViewPath(File.expandPath("../fake-app/views", import.meta.dirname));

      const html = String(await view.paginate(users, { theme: "bootstrap", params }));
      expect(html).toMatch(/bootstrap-paginator/);
      expect(html).toMatch(/bootstrap-page-link/);
    });

    it("accepts :views_prefix option", async () => {
      const users = User.page(1);
      tc.controller.appendViewPath(File.expandPath("../fake-app/views", import.meta.dirname));

      expect(String(await view.paginate(users, { viewsPrefix: "alternative/", params }))).toBe(
        "  <b>1</b>\n",
      );
    });

    it("accepts :paginator_class option", async () => {
      const users = User.page(1);
      const customPaginator = class extends Paginator {
        override async toString(): Promise<string> {
          return "CUSTOM PAGINATION";
        }
      };

      expect(await view.paginate(users, { paginatorClass: customPaginator, params })).toBe(
        "CUSTOM PAGINATION",
      );
    });

    it("total_pages: 3", async () => {
      const users = User.page(1);
      expect(String(await view.paginate(users, { totalPages: 3, params }))).toMatch(
        /<a href="\/users\?page=3">Last/,
      );
    });

    it("accepts :data option", async () => {
      const users = User.page(3).per(10);

      const html = String(
        await view.paginate(users, {
          data: { turboFrame: "users", action: "click->pagination#go" },
          params,
        }),
      );
      const links = html.match(/<a [^>]*>/g)!;
      expect(links.length).toBe(8);
      for (const link of links) {
        expect(link).toMatch(/data-turbo-frame="users"/);
        expect(link).toMatch(/data-action="click-&gt;pagination#go"/);
      }
    });

    it("does not render data attributes by default", async () => {
      const users = User.page(3).per(10);

      expect(String(await view.paginate(users, { params }))).not.toMatch(/data-/);
    });

    it("accepts :data option together with :remote option", async () => {
      const users = User.page(3).per(10);

      const html = String(
        await view.paginate(users, { remote: true, data: { turboFrame: "users" }, params }),
      );
      for (const link of html.match(/<a [^>]*>/g)!) {
        expect(link).toMatch(/data-remote="true"/);
        expect(link).toMatch(/data-turbo-frame="users"/);
      }
    });

    it("page: 20 (out of range)", async () => {
      const users = User.page(20);

      const html = String(await view.paginate(users, { params }));
      expect(html).not.toMatch(/Last/);
      expect(html).not.toMatch(/Next/);
    });
  });

  describe("#link_to_previous_page", () => {
    beforeEach(() => createUsers(60));

    describe("having previous pages", () => {
      it("the default behaviour", async () => {
        const users = User.page(3);
        let html = String(await view.linkToPreviousPage(users, "Previous", { params }));
        expect(html).toMatch(/page=2/);
        expect(html).toMatch(/rel="prev"/);

        html = String(
          await view.linkToPreviousPage(users, "Previous", { params }, () => "At the Beginning"),
        );
        expect(html).toMatch(/page=2/);
        expect(html).toMatch(/rel="prev"/);
      });

      it("overriding rel=", async () => {
        const users = User.page(3);
        expect(
          String(await view.linkToPreviousPage(users, "Previous", { rel: "external", params })),
        ).toMatch(/rel="external"/);
      });

      it("format given as a top level option", async () => {
        const users = User.page(3);
        const html = String(
          await view.linkToPreviousPage(users, "Previous", { format: "turbo_stream", params }),
        );

        expect(html).toMatch(/\/users\.turbo_stream\?page=2/);
        expect(html).not.toMatch(/format=/);
      });

      it("with params", async () => {
        const users = User.page(3);
        view.params.set("status", "active");

        expect(String(await view.linkToPreviousPage(users, "Previous", { params }))).toMatch(
          /status=active/,
        );
      });
    });

    it("the first page", async () => {
      const users = User.page(1);

      expect(await view.linkToPreviousPage(users, "Previous", { params })).toBeNull();
      expect(
        await view.linkToPreviousPage(users, "Previous", { params }, () => "At the Beginning"),
      ).toBe("At the Beginning");
    });

    it("out of range", async () => {
      const users = User.page(5);

      expect(await view.linkToPreviousPage(users, "Previous", { params })).toBeNull();
      expect(
        await view.linkToPreviousPage(users, "Previous", { params }, () => "At the Beginning"),
      ).toBe("At the Beginning");
    });

    it("#link_to_previous_page accepts ActionController::Parameters", async () => {
      const users = User.page(3);
      const params = new ActionController.Parameters({
        controller: "users",
        action: "index",
        status: "active",
      });

      const html = String(await view.linkToPreviousPage(users, "Previous", { params }));

      expect(html).toMatch(/page=2/);
      expect(html).toMatch(/rel="prev"/);
      expect(html).toMatch(/status=active/);
    });
  });

  describe("#link_to_next_page", () => {
    beforeEach(() => createUsers(50));

    describe("having more page", () => {
      it("the default behaviour", async () => {
        const users = User.page(1);
        const html = String(await view.linkToNextPage(users, "More", { params }));

        expect(html).toMatch(/page=2/);
        expect(html).toMatch(/rel="next"/);
      });

      it("overriding rel=", async () => {
        const users = User.page(1);

        expect(
          String(await view.linkToNextPage(users, "More", { rel: "external", params })),
        ).toMatch(/rel="external"/);
      });

      it("format given as a top level option", async () => {
        const users = User.page(1);
        const html = String(
          await view.linkToNextPage(users, "More", { format: "turbo_stream", params }),
        );

        expect(html).toMatch(/\/users\.turbo_stream\?page=2/);
        expect(html).not.toMatch(/format=/);
      });

      it("with params", async () => {
        const users = User.page(1);
        view.params.set("status", "active");

        expect(String(await view.linkToNextPage(users, "More", { params }))).toMatch(
          /status=active/,
        );
      });
    });

    it("the last page", async () => {
      const users = User.page(2);

      expect(await view.linkToNextPage(users, "More", { params })).toBeNull();
    });

    it("out of range", async () => {
      const users = User.page(5);

      expect(await view.linkToNextPage(users, "More", { params })).toBeNull();
    });

    it("#link_to_next_page accepts ActionController::Parameters", async () => {
      const users = User.page(1);
      const params = new ActionController.Parameters({
        controller: "users",
        action: "index",
        status: "active",
      });

      const html = String(await view.linkToNextPage(users, "More", { params }));

      expect(html).toMatch(/page=2/);
      expect(html).toMatch(/rel="next"/);
      expect(html).toMatch(/status=active/);
    });
  });

  describe("#page_entries_info", () => {
    const info = async (collection: unknown, options?: object) =>
      String(await view.pageEntriesInfo(collection, options));

    describe("on a model without namespace", () => {
      describe("having no entries", () => {
        it("with default entry name", async () => {
          const users = User.page(1).per(25);
          expect(await info(users)).toBe("No users found");
        });

        it('setting the entry name option to "member"', async () => {
          const users = User.page(1).per(25);
          expect(await info(users, { entryName: "member" })).toBe("No members found");
        });
      });

      describe("having 1 entry", () => {
        beforeEach(async () => {
          await User.createBang({ name: "user1" });
        });

        it("with default entry name", async () => {
          const users = User.page(1).per(25);
          expect(await info(users)).toBe("Displaying <b>1</b> user");
        });

        it('setting the entry name option to "member"', async () => {
          const users = User.page(1).per(25);
          expect(await info(users, { entryName: "member" })).toBe("Displaying <b>1</b> member");
        });
      });

      describe("having more than 1 but less than a page of entries", () => {
        beforeEach(() => createUsers(10));

        it("with default entry name", async () => {
          const users = User.page(1).per(25);
          expect(await info(users)).toBe("Displaying <b>all 10</b> users");
        });

        it('setting the entry name option to "member"', async () => {
          const users = User.page(1).per(25);
          expect(await info(users, { entryName: "member" })).toBe(
            "Displaying <b>all 10</b> members",
          );
        });

        it("an out of range page", async () => {
          const users = User.page(3).per(25);
          expect(await info(users)).toBe("No users found");
        });
      });

      describe("having more than one page of entries", () => {
        beforeEach(() => createUsers(50));

        describe("the first page", () => {
          it("with default entry name", async () => {
            const users = User.page(1).per(25);
            expect(await info(users)).toBe("Displaying users <b>1–25</b> of <b>50</b> in total");
          });

          it('setting the entry name option to "member"', async () => {
            const users = User.page(1).per(25);
            expect(await info(users, { entryName: "member" })).toBe(
              "Displaying members <b>1–25</b> of <b>50</b> in total",
            );
          });
        });

        describe("the next page", () => {
          it("with default entry name", async () => {
            const users = User.page(2).per(25);
            expect(await info(users)).toBe("Displaying users <b>26–50</b> of <b>50</b> in total");
          });

          it('setting the entry name option to "member"', async () => {
            const users = User.page(2).per(25);
            expect(await info(users, { entryName: "member" })).toBe(
              "Displaying members <b>26–50</b> of <b>50</b> in total",
            );
          });
        });

        describe("the last page", () => {
          it("with default entry name", async () => {
            try {
              User.maxPages(4);
              const users = User.page(4).per(10);

              expect(await info(users)).toBe("Displaying users <b>31–40</b> of <b>40</b> in total");
            } finally {
              User.maxPages(null);
            }
          });
        });

        it("an out of range page", async () => {
          const users = User.page(9).per(10);
          expect(await info(users)).toBe("No users found");
        });

        it("it accepts a decorated object", async () => {
          class PageInfoPresenter extends SimpleDelegator {
            totalCount() {
              return numberWithDelimiter(1_000);
            }
          }

          const users = new PageInfoPresenter(User.page(1).per(25));

          expect(await info(users)).toBe("Displaying users <b>1–25</b> of <b>1,000</b> in total");
        });

        it("escapes the entry name option", async () => {
          const users = User.page(1).per(25);
          expect(await info(users, { entryName: "<script>alert(1)</script>member" })).toBe(
            "Displaying &lt;script&gt;alert(1)&lt;/script&gt;members <b>1–25</b> of <b>50</b> in total",
          );
        });

        it("does not escape an html_safe entry name option", async () => {
          const users = User.page(1).per(25);
          expect(await info(users, { entryName: htmlSafe("<i>new</i> member") })).toBe(
            "Displaying <i>new</i> members <b>1–25</b> of <b>50</b> in total",
          );
        });
      });
    });

    describe("I18n", () => {
      beforeEach(() => createUsers(50));

      const translations = {
        helpers: {
          page_entries_info: {
            one_page: {
              display_entries: {
                one: "Displaying <b>1</b> %{entry_name}",
                other: "Displaying <b>all %{count}</b> %{entry_name}",
              },
            },
            more_pages: {
              display_entries:
                "Displaying %{entry_name} <b>%{first}–%{last}</b> of <b>%{total}</b> in total",
            },
          },
        },
      };

      it("page_entries_info translates entry", async () => {
        const users = User.page(1).per(25);
        try {
          I18n.backend().storeTranslations("en", {
            [String(User.i18nScope)]: { models: { user: { one: "person", other: "people" } } },
          });

          expect(await info(users)).toBe("Displaying people <b>1–25</b> of <b>50</b> in total");
        } finally {
          await I18n.reloadBang();
        }
      });

      describe("with any other locale", () => {
        afterEach(async () => {
          await I18n.reloadBang();
        });

        describe(":de", () => {
          beforeEach(() => {
            I18n.setLocale("de");
            I18n.backend().storeTranslations("de", translations);
          });

          it("with default entry name", async () => {
            const users = User.page(1).per(50);
            expect(await info(users, { entryName: "Benutzer" })).toBe(
              "Displaying <b>all 50</b> Benutzer",
            );
          });

          it("the last page with default entry name", async () => {
            const users = User.page(5).per(10);
            expect(await info(users, { entryName: "Benutzer" })).toBe(
              "Displaying Benutzer <b>41–50</b> of <b>50</b> in total",
            );
          });
        });
      });

      describe(":fr", () => {
        beforeEach(() => {
          I18n.setLocale("fr");
          inflections("fr", (inflect) => {
            inflect.plural(/$/, "s");
            inflect.singular(/s$/, "");
          });
          I18n.backend().storeTranslations("fr", translations);
        });

        describe("having 1 entry", () => {
          beforeEach(async () => {
            await User.deleteAll();
            await User.createBang({ name: "user1" });
          });

          it("with default entry name", async () => {
            const users = User.page(1).per(25);
            expect(await info(users, { entryName: "utilisateur" })).toBe(
              "Displaying <b>1</b> utilisateur",
            );
          });
        });

        it("having multiple entries with default entry name", async () => {
          const users = User.page(1).per(50);
          expect(await info(users, { entryName: "utilisateur" })).toBe(
            "Displaying <b>all 50</b> utilisateurs",
          );
        });

        it("the last page with default entry name", async () => {
          const users = User.page(5).per(10);
          expect(await info(users, { entryName: "utilisateur" })).toBe(
            "Displaying utilisateurs <b>41–50</b> of <b>50</b> in total",
          );
        });
      });
    });

    describe("on a model with namespace", () => {
      const createAddresses = async (count: number) => {
        for (let i = 0; i < count; i++) await Address.createBang({});
      };

      afterEach(async () => {
        await Address.deleteAll();
      });

      it("having no entries", async () => {
        const addresses = Address.page(1).per(25);
        expect(await info(addresses)).toBe("No addresses found");
      });

      describe("having 1 entry", () => {
        beforeEach(() => createAddresses(1));

        it("with default entry name", async () => {
          const addresses = Address.page(1).per(25);
          expect(await info(addresses)).toBe("Displaying <b>1</b> address");
        });

        it('setting the entry name option to "place"', async () => {
          const addresses = Address.page(1).per(25);
          expect(await info(addresses, { entryName: "place" })).toBe("Displaying <b>1</b> place");
        });
      });

      describe("having more than 1 but less than a page of entries", () => {
        beforeEach(() => createAddresses(10));

        it("with default entry name", async () => {
          const addresses = Address.page(1).per(25);
          expect(await info(addresses)).toBe("Displaying <b>all 10</b> addresses");
        });

        it('setting the entry name option to "place"', async () => {
          const addresses = Address.page(1).per(25);
          expect(await info(addresses, { entryName: "place" })).toBe(
            "Displaying <b>all 10</b> places",
          );
        });
      });

      describe("having more than one page of entries", () => {
        beforeEach(() => createAddresses(50));

        describe("the first page", () => {
          it("with default entry name", async () => {
            const addresses = Address.page(1).per(25);
            expect(await info(addresses)).toBe(
              "Displaying addresses <b>1–25</b> of <b>50</b> in total",
            );
          });

          it('setting the entry name option to "place"', async () => {
            const addresses = Address.page(1).per(25);
            expect(await info(addresses, { entryName: "place" })).toBe(
              "Displaying places <b>1–25</b> of <b>50</b> in total",
            );
          });
        });

        describe("the next page", () => {
          it("with default entry name", async () => {
            const addresses = Address.page(2).per(25);
            expect(await info(addresses)).toBe(
              "Displaying addresses <b>26–50</b> of <b>50</b> in total",
            );
          });

          it('setting the entry name option to "place"', async () => {
            const addresses = Address.page(2).per(25);
            expect(await info(addresses, { entryName: "place" })).toBe(
              "Displaying places <b>26–50</b> of <b>50</b> in total",
            );
          });
        });
      });
    });

    describe("on a PaginatableArray", () => {
      it("with a non-empty array", async () => {
        const numbers = Kaminari.paginateArray(["one", "two", "three"]).page(1);

        expect(await info(numbers)).toBe("Displaying <b>all 3</b> entries");
      });

      it("with an empty array and total_count option", async () => {
        const users = Kaminari.paginateArray([], { totalCount: 50 }).page(1).per(1);
        expect(await info(users, { entryName: "user" })).toBe(
          "Displaying users <b>1–1</b> of <b>50</b> in total",
        );
      });

      it("an out of range page", async () => {
        const numbers = Kaminari.paginateArray(Array.from({ length: 30 }, (_, i) => i + 1))
          .page(9)
          .per(10);
        expect(await info(numbers)).toBe("No entries found");
      });
    });
  });

  describe("#rel_next_prev_link_tags", () => {
    beforeEach(() => createUsers(31));

    it("the first page", async () => {
      const users = User.page(1).per(10);
      const html = String(await view.relNextPrevLinkTags(users, { params }));

      expect(html).not.toMatch(/rel="prev"/);
      expect(html).toMatch(/rel="next"/);
      expect(html).toMatch(/\?page=2/);
    });

    it("the second page", async () => {
      const users = User.page(2).per(10);
      const html = String(await view.relNextPrevLinkTags(users, { params }));

      expect(html).toMatch(/rel="prev"/);
      expect(html).not.toMatch(/\?page=1/);
      expect(html).toMatch(/rel="next"/);
      expect(html).toMatch(/\?page=3/);
    });

    it("the last page", async () => {
      const users = User.page(4).per(10);
      const html = String(await view.relNextPrevLinkTags(users, { params }));

      expect(html).toMatch(/rel="prev"/);
      expect(html).toMatch(/\?page=3"/);
      expect(html).not.toMatch(/rel="next"/);
    });
  });

  describe("#path_to_next_page", () => {
    beforeEach(() => createUsers(2));

    it("the first page", async () => {
      const users = User.page(1).per(1);
      expect(await view.pathToNextPage(users, { params })).toBe("/users?page=2");
    });

    it("the last page", async () => {
      const users = User.page(2).per(1);
      expect(await view.pathToNextPage(users, { params })).toBeNull();
    });

    it("format option", async () => {
      const users = User.page(1).per(1);
      expect(
        await view.pathToNextPage(users, { params: { ...params, format: "turbo_stream" } }),
      ).toBe("/users.turbo_stream?page=2");
    });

    it("format given as a top level option", async () => {
      const users = User.page(1).per(1);
      expect(await view.pathToNextPage(users, { format: "turbo_stream", params })).toBe(
        "/users.turbo_stream?page=2",
      );
    });
  });

  describe("#path_to_prev_page", () => {
    beforeEach(() => createUsers(3));

    it("the first page", async () => {
      const users = User.page(1).per(1);
      expect(await view.pathToPrevPage(users, { params })).toBeNull();
    });

    it("the second page", async () => {
      const users = User.page(2).per(1);
      expect(await view.pathToPrevPage(users, { params })).toBe("/users");
    });

    it("the last page", async () => {
      const users = User.page(3).per(1);
      expect(await view.pathToPrevPage(users, { params })).toBe("/users?page=2");
    });
  });

  describe("#next_page_url", () => {
    beforeEach(() => createUsers(2));

    it("the first page", async () => {
      const users = User.page(1).per(1);
      expect(await view.nextPageUrl(users, { params })).toBe("http://test.host/users?page=2");
    });

    it("format given as a top level option", async () => {
      const users = User.page(1).per(1);
      expect(await view.nextPageUrl(users, { format: "turbo_stream", params })).toBe(
        "http://test.host/users.turbo_stream?page=2",
      );
    });

    it("the last page", async () => {
      const users = User.page(2).per(1);
      expect(await view.nextPageUrl(users, { params })).toBeNull();
    });
  });

  describe("#prev_page_url", () => {
    beforeEach(() => createUsers(3));

    it("the first page", async () => {
      const users = User.page(1).per(1);
      expect(await view.prevPageUrl(users, { params })).toBeNull();
    });

    it("the second page", async () => {
      const users = User.page(2).per(1);
      expect(await view.prevPageUrl(users, { params })).toBe("http://test.host/users");
    });

    it("the last page", async () => {
      const users = User.page(3).per(1);
      expect(await view.prevPageUrl(users, { params })).toBe("http://test.host/users?page=2");
    });

    it("format given as a top level option", async () => {
      const users = User.page(3).per(1);
      expect(await view.prevPageUrl(users, { format: "turbo_stream", params })).toBe(
        "http://test.host/users.turbo_stream?page=2",
      );
    });
  });
});
