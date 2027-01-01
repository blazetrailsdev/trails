import { I18n } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { Nokogiri } from "@blazetrails/nokogiri";
import { Invitation } from "@blazetrails/devise-invitable/invitation.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";
import { allMessages, clearMessages, lastMessage } from "../test-helpers/letter-opener-helper.ts";

const { Teammate } = await import("../../app/models/teammate.ts");
const { SeededTeammate } = await import("../../app/models/seeded-teammate.ts");

const EMAIL = "ada@example.com";
const PASSWORD = "analytical";
const INVALID_LINK = "The invitation token provided is not valid!";

describe("InvitationsTest", () => {
  let t: ApplicationIntegrationTest;

  const texts = (selector: string) =>
    [...Nokogiri.HTML5.parse(t.response.body).css(selector)].map((node) => node.text()!.trim());

  const buttons = (selector: string) =>
    [
      ...Nokogiri.HTML5.parse(t.response.body).css(
        `${selector} button, ${selector} input[type=submit]`,
      ),
    ].map((node) => node.get("value") ?? node.text()!.trim());

  const accounts = () => texts(".account span");

  const flash = async (key: string) => (await t.flash()).get(key);

  const signIn = (email = SeededTeammate.EMAIL, password = SeededTeammate.PASSWORD) =>
    t.post("/teammates/sign-in", { params: { teammate: { email, password } } });

  const signOut = () => t.delete("/teammates/sign-out");

  const invite = (email = EMAIL) =>
    t.post("/teammates/invitation", { params: { teammate: { email } } });

  const listed = async () => {
    await t.get("/invitations");
    expect(t.response.status).toBe(200);
    const emails = texts(".invitations th");
    const statuses = texts(".invitations td:nth-child(2)");
    return emails.map((email, i) => [email, statuses[i]]);
  };

  const remaining = async () => {
    await t.get("/invitations");
    return Number(texts(".remaining")[0]);
  };

  const invitationLink = async () => {
    const message = await lastMessage();
    expect(message.subject).toBe("Invitation instructions");
    const link = message.links.find((href) => href.includes("/invitation/accept"));
    expect(link).toBeDefined();
    return link!;
  };

  const accept = (link: string, password = PASSWORD, passwordConfirmation = password) =>
    t.put("/teammates/invitation", {
      params: {
        teammate: {
          invitationToken: new URL(link).searchParams.get("invitationToken"),
          password,
          passwordConfirmation,
        },
      },
    });

  const resend = async () => {
    const [invitation] = await Invitation.pending().order({ id: "desc" }).toArray();
    await t.post(`/invitations/${invitation.id}/resend`);
  };

  const age = async () => {
    const [invitation] = await Invitation.pending().order({ id: "desc" }).toArray();
    await t.post("/demo/aged-invitation", { params: { id: invitation.id } });
  };

  beforeEach(async () => {
    await Invitation.deleteAll();
    await Teammate.deleteAll();
    await clearMessages();
    await SeededTeammate.restore();
    t = new ApplicationIntegrationTest("invitations");
  });

  it("shows the seeded teammate's login, which signs in", async () => {
    await t.get("/invitations");
    expect(texts(".seeded td")).toEqual([SeededTeammate.EMAIL, SeededTeammate.PASSWORD]);

    const [email, password] = texts(".seeded td");
    await signIn(email, password);
    expect(t.response.location).toBe("http://www.example.com/invitations");
    await t.followRedirectBang();
    expect(accounts()).toEqual([`teammate: ${SeededTeammate.EMAIL}`]);
    expect(await listed()).toEqual([]);
  });

  it("invites by email, and accepting sets a password and signs in", async () => {
    await signIn();
    await invite();
    expect(await flash("notice")).toBe(`An invitation email has been sent to ${EMAIL}.`);
    expect(t.response.location).toBe("http://www.example.com/invitations");
    expect(await listed()).toEqual([[EMAIL, "pending"]]);
    expect(await remaining()).toBe(Teammate.invitationLimit! - 1);
    await signOut();

    await signIn(EMAIL, PASSWORD);
    expect(accounts()).toEqual([]);

    const link = await invitationLink();
    await t.get(link);
    expect(t.response.status).toBe(200);
    await accept(link, PASSWORD, "difference");
    expect(t.response.status).toBe(422);
    expect(texts("a")).toContain("Decline the invitation");

    await accept(link);
    expect(await flash("notice")).toBe(
      "Your password was set successfully. You are now signed in.",
    );
    await t.followRedirectBang();
    expect(accounts()).toEqual([`teammate: ${EMAIL}`]);
    await signOut();

    await signIn(EMAIL, PASSWORD);
    expect(await flash("notice")).toBe("Signed in successfully.");
    await signOut();

    await signIn();
    expect(await listed()).toEqual([[EMAIL, "accepted"]]);
    expect(buttons(".invitations")).toEqual([]);
    expect(buttons(".demo")).toEqual(["Reset this account"]);
  });

  it("declines from the page the message links to, which removes the invitation", async () => {
    await signIn();
    await invite();
    await signOut();

    const link = await invitationLink();
    await t.get(link);
    const decline = [...Nokogiri.HTML5.parse(t.response.body).css("a")].find(
      (a) => a.text() === "Decline the invitation",
    )!;
    await t.get(decline.get("href")!);
    expect(await flash("notice")).toBe("Your invitation was removed.");
    expect(await Teammate.findBy({ email: EMAIL })).toBeNull();

    await t.get(link);
    expect(await flash("alert")).toBe(INVALID_LINK);
    await signIn();
    expect(await listed()).toEqual([]);
  });

  it("resends an invitation, whose earlier link then stops working", async () => {
    await signIn();
    await invite();
    const first = await invitationLink();

    await resend();
    expect(await flash("notice")).toBe(`An invitation email has been sent to ${EMAIL}.`);
    expect(await allMessages()).toHaveLength(2);
    const second = await invitationLink();
    expect(second).not.toBe(first);
    expect(await listed()).toEqual([[EMAIL, "pending"]]);
    expect(await remaining()).toBe(Teammate.invitationLimit! - 2);
    await signOut();

    await t.get(first);
    expect(await flash("alert")).toBe(INVALID_LINK);
    await accept(second);
    await t.followRedirectBang();
    expect(accounts()).toEqual([`teammate: ${EMAIL}`]);
  });

  it("keeps the earlier invitation when a resend is refused", async () => {
    await signIn();
    await invite();
    const link = await invitationLink();
    await t.get("/invitations");

    const refused = new Teammate({ email: EMAIL });
    refused.errors.add("email", ":invalid");
    const inviteBang = vi.spyOn(Teammate, "inviteBang").mockResolvedValue(refused);
    try {
      await resend();
    } finally {
      inviteBang.mockRestore();
    }
    expect(await flash("alert")).toBe("Email is invalid");
    expect(await flash("notice")).toBeUndefined();
    expect(await listed()).toEqual([[EMAIL, "pending"]]);
    expect(await remaining()).toBe(Teammate.invitationLimit! - 1);
    await signOut();

    await t.get(link);
    expect(t.response.status).toBe(200);
  });

  it("refuses an invitation past the limit, and a resend", async () => {
    await signIn();
    for (let i = 0; i < Teammate.invitationLimit!; i++) await invite(`guest-${i}@example.com`);
    expect(await remaining()).toBe(0);
    await clearMessages();

    await invite();
    expect(t.response.body).toContain("No invitations remaining");
    await resend();
    expect(await flash("alert")).toBe("No invitations remaining");
    expect(await Teammate.findBy({ email: EMAIL })).toBeNull();
    expect(await allMessages()).toEqual([]);
    expect(await listed()).toHaveLength(Teammate.invitationLimit!);
  });

  it("refuses an address that is not one, or is already invited", async () => {
    await signIn();
    await invite("nobody");
    expect(t.response.status).toBe(422);
    expect(t.response.body).toContain("Email is invalid");

    await invite();
    await invite();
    expect(t.response.status).toBe(422);
    expect(t.response.body).toContain("Email has already been taken");
    expect(await allMessages()).toHaveLength(1);
    expect(await remaining()).toBe(Teammate.invitationLimit! - 1);
  });

  it("ages an invitation, whose link is then refused until it is resent", async () => {
    await signIn();
    await invite();
    const link = await invitationLink();
    await t.get("/invitations");
    expect(buttons(".demo")).toEqual([`Age the invitation to ${EMAIL}`, "Reset this account"]);

    await age();
    expect(await flash("notice")).toBe(
      `The invitation to ${EMAIL} has expired. Its link is now refused.`,
    );
    expect(await listed()).toEqual([[EMAIL, "expired"]]);
    expect(buttons(".demo")).toEqual(["Reset this account"]);
    expect(buttons(".invitations")).toEqual(["Resend"]);

    await resend();
    expect(await listed()).toEqual([[EMAIL, "pending"]]);
    await age();
    const expired = await invitationLink();
    await signOut();

    for (const refused of [link, expired]) {
      await t.get(refused);
      expect(await flash("alert")).toBe(INVALID_LINK);
    }
    await accept(expired);
    expect(t.response.status).toBe(422);
    expect(accounts()).toEqual([]);
  });

  it("explains a link followed while the person who invited is signed in", async () => {
    await signIn();
    await invite();
    const link = await invitationLink();

    await t.get(link);
    expect(t.response.location).toBe("http://www.example.com/invitations");
    await t.followRedirectBang();
    expect(texts(".flash.alert")[0]).toMatch(
      /already signed in as a teammate.*If you followed the link in an invitation, sign out below/,
    );
    expect(texts("section[aria-labelledby=flow] .account button")).toEqual(["Sign out"]);
    expect(accounts()).toEqual([`teammate: ${SeededTeammate.EMAIL}`]);

    await signOut();
    await t.get(link);
    expect(t.response.status).toBe(200);
  });

  it("resets the seeded account while signed out, and sends nothing", async () => {
    await signIn();
    await invite();
    await clearMessages();
    const seeded = await Teammate.findByBang({ email: SeededTeammate.EMAIL });
    seeded.password = "difference";
    seeded.skipPasswordChangeNotificationBang();
    await seeded.saveBang();
    await signOut();
    await signIn();
    expect(accounts()).toEqual([]);

    await t.post("/demo/seeded-teammate");
    expect(t.response.location).toBe("http://www.example.com/invitations");
    expect(await allMessages()).toEqual([]);
    await signIn();
    expect(await flash("notice")).toBe("Signed in successfully.");
    expect(await remaining()).toBe(Teammate.invitationLimit!);
    expect(await listed()).toEqual([[EMAIL, "pending"]]);
  });

  it("stays signed in through a reset of an unchanged password", async () => {
    await signIn();
    await t.post("/demo/seeded-teammate");
    await t.followRedirectBang();
    expect(accounts()).toEqual([`teammate: ${SeededTeammate.EMAIL}`]);
  });

  it("asks a signed-out visitor to sign in before inviting, resending or aging", async () => {
    await signIn();
    await invite();
    await signOut();
    for (const request of [() => t.get("/teammates/invitation/new"), invite, resend, age]) {
      await request();
      expect(t.response.location).toBe("http://www.example.com/teammates/sign-in");
    }
  });

  it("leaves alone an invitation that another teammate sent", async () => {
    await signIn();
    await invite();
    await signOut();
    await accept(await invitationLink());
    await signOut();
    await signIn();
    await invite("alan@example.com");
    await signOut();
    await clearMessages();

    await signIn(EMAIL, PASSWORD);
    expect(await listed()).toEqual([]);
    for (const request of [resend, age]) {
      await request();
      expect(t.response.status).toBe(404);
    }
    expect(await allMessages()).toEqual([]);
  });

  it("offers no sign-up", async () => {
    await t.get("/teammates/sign-in");
    expect(texts("a")).not.toContain(I18n.t("devise.shared.links.sign_up"));
    await t.get("/teammates/sign-up");
    expect(t.response.status).toBe(404);
  });
});

describe("SeedsTest", () => {
  const { env } = Trails;

  beforeEach(() => Teammate.deleteAll());
  afterEach(() => {
    Trails.env = env;
  });

  it("creates the first teammate, except in production", async () => {
    Trails.env = "production";
    await Trails.application.loadSeed();
    expect(await Teammate.count()).toBe(0);

    Trails.env = env;
    await Trails.application.loadSeed();
    expect(await Teammate.count()).toBe(1);
  });
});
