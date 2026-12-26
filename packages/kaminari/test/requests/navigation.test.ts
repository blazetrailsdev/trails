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
  const hasContent = (element: Element, text: string) => element.textContent.includes(text);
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

    expect(!hasContent(page, "previous page")).toBeTruthy();
    expect(hasContent(page, "next page")).toBeTruthy();

    expect(hasContent(within("span.page.current"), "1")).toBeTruthy();
    await clickLink("span.next", "Next ›");

    expect(hasContent(page, "previous page")).toBeTruthy();
    expect(hasContent(page, "next page")).toBeTruthy();

    expect(hasContent(within("span.page.current"), "2")).toBeTruthy();
    await clickLink("span.last", "Last »");

    expect(hasContent(page, "previous page")).toBeTruthy();
    expect(!hasContent(page, "next page")).toBeTruthy();

    expect(hasContent(within("span.page.current"), "4")).toBeTruthy();
    await clickLink("span.prev", "‹ Prev");

    expect(hasContent(page, "previous page")).toBeTruthy();
    expect(hasContent(page, "next page")).toBeTruthy();

    expect(hasContent(within("span.page.current"), "3")).toBeTruthy();
    await clickLink("span.first", "« First");

    expect(hasContent(within("span.page.current"), "1")).toBeTruthy();

    expect(hasContent(page.querySelector("div.info")!, "Displaying users 1")).toBeTruthy();
  });
});
