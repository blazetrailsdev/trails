import { ActionController } from "@blazetrails/actionpack";
import { Time } from "@blazetrails/date";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { allMessages, clearMessages } from "../test-helpers/letter-opener-helper.ts";
import { pageOf } from "../test-helpers/page-helper.ts";

const { User } = await import("../../app/models/user.ts");

const EMAIL = "ada@example.com";
const PASSWORD = "analytical";
const START = "/users/auth/developer";
const PAGE = "http://www.example.com/developer-sign-in";

describe("DeveloperSignInTest", () => {
  let t: ApplicationIntegrationTest;
  let page: ReturnType<typeof pageOf>;

  const developer = async (email: string) => {
    await t.post(START);
    expect(page.texts("h1")).toEqual(["User Info"]);
    const query = new URLSearchParams({ name: "Ada", email });
    await t.get(`${page.nodes("form")[0].get("action")}?${query}`);
  };

  const signOut = () => t.delete("/users/sign-out");

  const createUser = () =>
    User.createBang({ email: EMAIL, password: PASSWORD, confirmed_at: Time.now() });

  const signIn = () =>
    t.post("/users/sign-in", { params: { user: { email: EMAIL, password: PASSWORD } } });

  beforeEach(async () => {
    await User.deleteAll();
    await clearMessages();
    t = new ApplicationIntegrationTest("developer-sign-in");
    page = pageOf(t);
  });

  afterEach(() => {
    ActionController.Base.allowForgeryProtection = false;
  });

  it("creates an account for a new email, and signs in to it again", async () => {
    for (const email of [EMAIL, " Ada@Example.com"]) {
      await developer(email);
      expect(t.response.location).toBe(PAGE);
      expect(await page.flash("notice")).toBe("Successfully authenticated from Developer account.");
      await t.followRedirectBang();
      expect(page.accounts()).toEqual([`user: ${EMAIL}`]);
      await signOut();
    }

    expect(await User.count()).toBe(1);
    const user = (await User.first())!;
    expect([user.provider, user.uid]).toEqual(["developer", EMAIL]);
    expect(await allMessages()).toEqual([]);
  });

  it("refuses the email of a password account, until that account links it", async () => {
    const user = await createUser();
    await developer(EMAIL);
    expect(t.response.location).toBe(PAGE);
    expect(await page.flash("alert")).toBe(
      'Could not authenticate you from Developer because "Email has already been taken".',
    );
    await t.followRedirectBang();
    expect(page.accounts()).toEqual([]);
    expect(t.response.body).toMatch(/proves\s+nothing about who owns the email/);
    expect((await user.reload()).uid).toBeNull();

    await developer("grace@example.com");
    await signOut();
    await signIn();
    await developer("grace@example.com");
    expect(await page.flash("alert")).toContain("already signs in to another account");
    await developer("countess@example.com");
    expect(await page.flash("notice")).toBe("countess@example.com is now linked to this account.");
    await t.followRedirectBang();
    expect(page.texts(".linked strong")).toEqual(["countess@example.com"]);
    await signOut();

    await developer("countess@example.com");
    await t.followRedirectBang();
    expect(page.accounts()).toEqual([`user: ${EMAIL}`]);
  });

  it("comes back to the page when the form has no email", async () => {
    await developer("");
    expect(t.response.location).toBe(PAGE);
    expect(await page.flash("alert")).toBe(
      'Could not authenticate you from Developer because "you gave no email".',
    );
    expect(await User.count()).toBe(0);
  });

  it("does not sign in to a locked account", async () => {
    await developer(EMAIL);
    await signOut();
    await User.updateAll({ locked_at: Time.now() });
    await developer(EMAIL);
    expect(await page.flash("alert")).toBe("Your account is locked.");
  });

  it("refuses a GET, and a POST without the page's token", async () => {
    await t.get(START);
    expect(t.response.status).toBe(404);

    ActionController.Base.allowForgeryProtection = true;
    await t.post(START);
    expect(t.response.location).toBe(PAGE);
    expect(await page.flash("alert")).toBe(
      'Could not authenticate you from Developer because "Actioncontroller::invalidauthenticitytoken".',
    );

    await t.get("/developer-sign-in");
    const token = page.nodes(`form[action='${START}'] input[name=authenticity_token]`)[0];
    await t.post(START, { params: { authenticity_token: token.get("value") } });
    expect(page.texts("h1")).toEqual(["User Info"]);
  });
});
