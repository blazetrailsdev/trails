import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { allMessages, clearMessages, lastMessage } from "../test-helpers/letter-opener-helper.ts";
import { pageOf } from "../test-helpers/page-helper.ts";

const { Member } = await import("../../app/models/member.ts");

const EMAIL = "ada@example.com";
const SENT = "A login link has been sent to your email address.";

describe("MagicLinkTest", () => {
  let t: ApplicationIntegrationTest;
  let page: ReturnType<typeof pageOf>;

  const signUp = (email = EMAIL) => t.post("/members", { params: { member: { email } } });

  const askForLink = async (attributes: Record<string, string> = {}) => {
    await t.post("/members/sign-in", { params: { member: { email: EMAIL, ...attributes } } });
    return (await allMessages()).at(-1)?.links[0] ?? "";
  };

  const expectSignedIn = async () => {
    expect(await page.flash("notice")).toBe("Signed in successfully.");
    await t.followRedirectBang();
    expect(page.accounts()).toEqual([`member: ${EMAIL}`]);
  };

  const expectRefused = async (link: string) => {
    await t.get(link);
    expect(page.texts(".flash.alert")).toEqual(["Invalid or expired login link."]);
    expect(page.accounts()).toEqual([]);
  };

  beforeEach(async () => {
    await Member.deleteAll();
    await clearMessages();
    t = new ApplicationIntegrationTest("magic-link");
    page = pageOf(t);
  });

  it("signs up with only an email, and signs in by the link in the message", async () => {
    await signUp();
    expect(await page.flash("notice")).toBe(`Welcome! ${SENT}`);
    await t.followRedirectBang();
    expect(page.accounts()).toEqual([]);
    await t.get((await lastMessage()).links[0]);
    await expectSignedIn();
  });

  it("signs in by a link, more than once, and keeps its token out of the log", async () => {
    await Member.createBang({ email: EMAIL });
    const link = await askForLink();
    expect(await page.flash("notice")).toContain(SENT);
    for (let i = 0; i < 2; i++) {
      await t.get(link);
      expect(t.request.filteredPath()).toMatch(/token[^=]*=\[FILTERED\]/);
      await expectSignedIn();
      await t.delete("/members/sign-out");
    }
  });

  it("refuses an unknown email, and a sign-up with one that is taken or not an email", async () => {
    await askForLink();
    expect(t.response.status).toBe(422);
    expect(t.response.body).toContain("Could not find a user for that email address");

    await Member.createBang({ email: EMAIL });
    for (const email of [EMAIL, "nobody"]) {
      await signUp(email);
      expect(t.response.status).toBe(422);
    }
    expect(await allMessages()).toEqual([]);
  });

  it("refuses a changed link, and the expired one that the demo button makes", async () => {
    await Member.createBang({ email: EMAIL });
    const link = await askForLink();
    await expectRefused(
      link.replace(/(token[^=]*=)(.)/, (_m, key, c) => key + (c === "a" ? "b" : "a")),
    );

    await t.get(link);
    await t.post("/demo/expired-magic-link");
    expect(page.accounts()).toEqual([]);
    await expectRefused(page.nodes("main a")[0].get("href")!);
  });

  it("carries Remember me through the link", async () => {
    await Member.createBang({ email: EMAIL });
    for (const rememberMe of ["0", "1"]) {
      await t.get(await askForLink({ rememberMe }));
      expect(Boolean(t.cookies.get("remember_member_token"))).toBe(rememberMe === "1");
      if (rememberMe === "0") await t.delete("/members/sign-out");
    }
    t.cookies.delete("_devise_gallery_session");
    await t.get("/magic-link");
    expect(page.accounts()).toEqual([`member: ${EMAIL}`]);
  });

  it("shows members no password field, and other accounts theirs", async () => {
    for (const [path, count] of [
      ["/members/sign-up", 0],
      ["/members/sign-in", 0],
      ["/users/sign-in", 1],
      ["/teammates/sign-in", 1],
    ] as const) {
      await t.get(path);
      expect(page.nodes("input[type=password]")).toHaveLength(count);
    }
  });
});
