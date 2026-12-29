import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionview/test-case";
import { I18n } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import "../test-helper.js";
import { User } from "../fake-app/active-record/models.js";

class OverridesTest extends TestCase {}

describe("overriding kaminari from the app", () => {
  let tc: OverridesTest;
  const params = { controller: "users", action: "index" };

  beforeEach(async ({ task }) => {
    tc = new OverridesTest(task.name);
    await tc.beforeSetup();
    tc.setup();
    I18n.setLocale("en");
    for (let i = 0; i < 30; i++) await User.createBang({ name: `user${i}` });
  });

  afterEach(async () => {
    await User.deleteAll();
    await I18n.reloadBang();
  });

  it("renders an app partial in place of the gem's and keeps the gem's others", async () => {
    const dir = Dir.mktmpdir();
    try {
      FileUtils.mkdirP(File.join(dir, "kaminari"));
      File.write(File.join(dir, "kaminari/_page.html.tse"), "<i><%= page %></i>");
      tc.controller.prependViewPath(dir);

      const html = String(await tc.view().paginate(User.page(1), { params }));
      expect(html).toContain("<i>1</i>");
      expect(html).toContain("<i>2</i>");
      expect(html).not.toContain('class="page');
      expect(html).toContain('<span class="next">');
    } finally {
      FileUtils.rmRf(dir);
    }
  });

  it("answers two overlapping paginate calls on one view as two sequential ones", async () => {
    const view = tc.view();
    const buffer = view.outputBuffer;
    const paginate = async (page: number) =>
      String(await view.paginate(User.page(page), { params }));
    const sequential = [await paginate(1), await paginate(2)];

    expect(await Promise.all([paginate(1), paginate(2)])).toEqual(sequential);
    expect(view.outputBuffer).toBe(buffer);
  });

  it("reads the gem's strings from kaminari.yml and lets the app override them", async () => {
    const users = User.page(1);
    expect(I18n.t("views.pagination.next")).toBe("Next &rsaquo;");
    expect(String(await tc.view().pageEntriesInfo(users))).toBe(
      "Displaying users <b>1–25</b> of <b>30</b> in total",
    );

    I18n.backend().storeTranslations("en", {
      views: { pagination: { next: "Weiter" } },
      helpers: { page_entries_info: { more_pages: { display_entries: "%{total} in all" } } },
    });
    expect(String(await tc.view().pageEntriesInfo(users))).toBe("30 in all");
    expect(String(await tc.view().paginate(users, { params }))).toContain(">Weiter</a>");
  });

  it("looks up a theme and a views prefix as they are spelled", async () => {
    const dir = Dir.mktmpdir();
    try {
      FileUtils.mkdirP(File.join(dir, "my_admin/kaminari/my_theme"));
      File.write(File.join(dir, "my_admin/kaminari/my_theme/_paginator.html.tse"), "mine");
      tc.controller.prependViewPath(dir);

      const options = { viewsPrefix: "my_admin", theme: "my_theme", params };
      expect(String(await tc.view().paginate(User.page(1), options))).toBe("mine");
    } finally {
      FileUtils.rmRf(dir);
    }
  });

  it("takes a block in place of the options", async () => {
    const [first, last] = [User.page(1), User.page(2)];
    expect(await tc.view().linkToPreviousPage(first, "Previous", () => "start")).toBe("start");
    expect(await tc.view().linkToNextPage(last, "More", () => "end")).toBe("end");
  });

  it("restores the view's output buffer after a render that raises", async () => {
    const view = tc.view();
    const outputBuffer = view.outputBuffer;
    await expect(view.paginate(User.page(1), { theme: "no_such_theme", params })).rejects.toThrow();
    expect(view.outputBuffer).toBe(outputBuffer);
  });

  it("renders two paginations at once without mixing their markup", async () => {
    const view = tc.view();
    const alone = String(await view.paginate(User.page(1).per(10), { params }));
    const [a, b] = await Promise.all([
      tc.view().paginate(User.page(1).per(10), { params }),
      (await otherView()).paginate(User.page(1).per(10), { params }),
    ]);
    expect(String(a)).toBe(alone);
    expect(String(b)).toBe(alone);
  });

  async function otherView() {
    const other = new OverridesTest("other");
    await other.beforeSetup();
    other.setup();
    return other.view();
  }
});
