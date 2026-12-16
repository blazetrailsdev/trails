import { Base as Mailer } from "@blazetrails/actionmailer";
import { hours, minutes } from "@blazetrails/activesupport";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest, createUser, PASSWORD, resetDatabase } from "../test-helper.ts";

const { User } = await import("../../app/models/user.ts");

function lastMail() {
  return Mailer.deliveries.at(-1)!;
}

/** The path of the first link in the last mail Devise sent. */
function lastMailLink(): string {
  const href = /href="([^"]+)"/.exec(String(lastMail().body().decoded()))![1];
  const url = new URL(href.replaceAll("&amp;", "&"));
  return url.pathname + url.search;
}

async function signIn(
  t: ApplicationIntegrationTest,
  login = "ada",
  password = PASSWORD,
  rememberMe = "0",
) {
  await t.post("/users/sign-in", { params: { user: { login, password, rememberMe } } });
}

async function flash(t: ApplicationIntegrationTest, key: string) {
  return (await t.flash()).get(key);
}

describe("AccountsTest", () => {
  let t: ApplicationIntegrationTest;

  beforeEach(async () => {
    await resetDatabase();
    Mailer.deliveries.length = 0;
    t = new ApplicationIntegrationTest("accounts");
  });

  afterEach(() => {
    t.travelBack();
  });

  it("signs up, confirms by email and signs in with the handle or the email", async () => {
    await t.get("/users/sign-up");
    expect(t.response.status).toBe(200);

    await t.post("/users", {
      params: {
        user: {
          email: "ada@example.com",
          handle: "ada",
          display_name: "Ada",
          password: PASSWORD,
          passwordConfirmation: PASSWORD,
        },
      },
    });
    expect(t.response.status).toBe(303);
    expect(Mailer.deliveries).toHaveLength(1);
    expect(lastMail().subject()).toBe("Confirmation instructions");

    await signIn(t);
    expect(await flash(t, "alert")).toBe(
      "You have to confirm your email address before continuing.",
    );

    await t.get(lastMailLink());
    expect(await flash(t, "notice")).toBe("Your email address has been successfully confirmed.");

    await signIn(t, "ADA");
    expect(await flash(t, "notice")).toBe("Signed in successfully.");
    await t.get("/");
    expect(t.response.body).toContain("@ada");

    await t.delete("/users/sign-out");
    await signIn(t, "ada@example.com");
    expect(await flash(t, "notice")).toBe("Signed in successfully.");
  });

  it("refuses a handle that could be mistaken for an email", async () => {
    await createUser("ada");
    await t.post("/users", {
      params: {
        user: {
          email: "mallory@example.com",
          handle: "ada@example.com",
          display_name: "Mallory",
          password: PASSWORD,
          passwordConfirmation: PASSWORD,
        },
      },
    });
    expect(t.response.status).toBe(422);
    expect(t.response.body).toContain("Handle is invalid");
    expect(await User.count()).toBe(1);
  });

  it("refuses a handle that a Devise route would shadow", async () => {
    await expect(createUser("edit")).rejects.toThrow(/Handle is reserved/);
    await expect(createUser("unlock")).rejects.toThrow(/Handle is reserved/);
  });

  it("rejects a wrong password", async () => {
    await createUser("ada");
    await signIn(t, "ada", "wrong password");
    expect(t.response.status).toBe(422);
    expect(await flash(t, "alert")).toBe("Invalid login or password.");
  });

  it("tracks sign-ins", async () => {
    const user = await createUser("ada");
    await signIn(t);
    await t.delete("/users/sign-out");
    await signIn(t);
    await user.reload();
    expect(user.sign_in_count).toBe(2);
    expect(user.last_sign_in_ip).toBe("127.0.0.1");
    expect(user.current_sign_in_at).not.toBeNull();
  });

  it("locks the account after five failed attempts and unlocks it by email", async () => {
    await createUser("ada");
    for (let i = 0; i < 4; i++) await signIn(t, "ada", "wrong password");
    expect(await flash(t, "alert")).toBe(
      "You have one more attempt before your account is locked.",
    );

    await signIn(t, "ada", "wrong password");
    expect(await flash(t, "alert")).toBe("Your account is locked.");
    expect(lastMail().subject()).toBe("Unlock instructions");

    await signIn(t);
    expect(await flash(t, "alert")).toBe("Your account is locked.");

    await t.get(lastMailLink());
    expect(await flash(t, "notice")).toBe(
      "Your account has been unlocked successfully. Please sign in to continue.",
    );
    await signIn(t);
    expect(await flash(t, "notice")).toBe("Signed in successfully.");
  });

  it("unlocks a locked account after an hour", async () => {
    const user = await createUser("ada");
    await user.lockAccessBang();

    await signIn(t);
    expect(await flash(t, "alert")).toBe("Your account is locked.");

    t.travel(hours(1).plus(minutes(1)));
    await signIn(t);
    expect(await flash(t, "notice")).toBe("Signed in successfully.");
  });

  it("resets a forgotten password by email", async () => {
    await createUser("ada");
    await t.post("/users/password", { params: { user: { email: "ada@example.com" } } });
    expect(lastMail().subject()).toBe("Reset password instructions");

    const editPath = lastMailLink();
    await t.get(editPath);
    expect(t.response.status).toBe(200);
    const token = new URLSearchParams(editPath.split("?")[1]).get("reset_password_token");

    await t.put("/users/password", {
      params: {
        user: {
          reset_password_token: token,
          password: "difference engine",
          passwordConfirmation: "difference engine",
        },
      },
    });
    expect(await flash(t, "notice")).toBe(
      "Your password has been changed successfully. You are now signed in.",
    );
    expect(lastMail().subject()).toBe("Password Changed");

    await t.delete("/users/sign-out");
    await signIn(t, "ada", "difference engine");
    expect(await flash(t, "notice")).toBe("Signed in successfully.");
  });

  it("expires an idle session after thirty minutes", async () => {
    await createUser("ada");
    await signIn(t);

    t.travel(minutes(31));
    await t.get("/users/edit");
    expect(t.response.status).toBe(302);
    expect(await flash(t, "alert")).toBe("Your session expired. Please sign in again to continue.");
  });

  it("keeps a remembered user signed in past the idle timeout", async () => {
    await createUser("ada");
    await signIn(t, "ada", PASSWORD, "1");
    expect(t.cookies.get("remember_user_token")).toBeTruthy();

    t.travel(minutes(31));
    await t.get("/users/edit");
    expect(t.response.status).toBe(200);
  });

  it("updates the profile and reconfirms a changed email", async () => {
    const user = await createUser("ada");
    await signIn(t);

    await t.put("/users", {
      params: { user: { bio: "first programmer", currentPassword: PASSWORD } },
    });
    expect(await flash(t, "notice")).toBe("Your account has been updated successfully.");
    await user.reload();
    expect(user.bio).toBe("first programmer");

    await t.put("/users", {
      params: { user: { email: "countess@example.com", currentPassword: PASSWORD } },
    });
    expect(await flash(t, "notice")).toMatch(/we need to verify your new email address/);
    await user.reload();
    expect(user.email).toBe("ada@example.com");
    expect(user.unconfirmed_email).toBe("countess@example.com");
    expect(Mailer.deliveries.map((m) => [m.subject(), [...(m.to() as string[])]])).toEqual([
      ["Email Changed", ["ada@example.com"]],
      ["Confirmation instructions", ["countess@example.com"]],
    ]);

    await t.get(lastMailLink());
    await user.reload();
    expect(user.email).toBe("countess@example.com");
  });

  it("cancels the account", async () => {
    await createUser("ada");
    await signIn(t);
    await t.delete("/users");
    expect(await flash(t, "notice")).toBe(
      "Bye! Your account has been successfully cancelled. We hope to see you again soon.",
    );
    expect(await User.count()).toBe(0);
  });
});
