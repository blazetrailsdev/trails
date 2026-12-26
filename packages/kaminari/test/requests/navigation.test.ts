import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import "../test-helper.js";
import { User } from "../fake-app/active-record/models.js";

describe("NavigationTest", () => {
  let t: IntegrationTest;
  let page: HTMLElement;

  const visit = async (path: string) => {
    await t.get(path);
    page = new JSDOM(t.response.body).window.document.body;
  };
  const within = (selector: string) => page.querySelector(`nav.pagination ${selector}`)!;
  const clickLink = (selector: string, text: string) => {
    const link = [...within(selector).querySelectorAll("a")].find((a) => a.textContent === text)!;
    return visit(link.getAttribute("href")!);
  };

  beforeEach(async ({ task }) => {
    for (let i = 1; i <= 100; i++)
      await User.createBang({ name: `user${String(i).padStart(3, "0")}` });
    t = new IntegrationTest(task.name);
    await t.beforeSetup();
  });

  afterEach(async () => {
    await User.deleteAll();
  });

  it("navigating by pagination links", async () => {
    await visit("/users");

    expect(page.textContent).not.toContain("previous page");
    expect(page.textContent).toContain("next page");

    expect(within("span.page.current").textContent).toContain("1");
    await clickLink("span.next", "Next ›");

    expect(page.textContent).toContain("previous page");
    expect(page.textContent).toContain("next page");

    expect(within("span.page.current").textContent).toContain("2");
    await clickLink("span.last", "Last »");

    expect(page.textContent).toContain("previous page");
    expect(page.textContent).not.toContain("next page");

    expect(within("span.page.current").textContent).toContain("4");
    await clickLink("span.prev", "‹ Prev");

    expect(page.textContent).toContain("previous page");
    expect(page.textContent).toContain("next page");

    expect(within("span.page.current").textContent).toContain("3");
    await clickLink("span.first", "« First");

    expect(within("span.page.current").textContent).toContain("1");

    expect(page.querySelector("div.info")!.textContent).toContain("Displaying users 1");
  });
});
