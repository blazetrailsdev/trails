import { Base as Mailer } from "@blazetrails/actionmailer";
import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest, resetDatabase } from "../test-helper.ts";

function lastMailLink(): string {
  const mail = Mailer.deliveries.at(-1)!;
  const href = /href="([^"]+)"/.exec(String(mail.body().decoded()))![1].replaceAll("&amp;", "&");
  return new URL(href).pathname + new URL(href).search;
}

describe("AccountsTest", () => {
  beforeEach(async () => {
    await resetDatabase();
    Mailer.deliveries.length = 0;
  });

  it("signs up, confirms by email and signs in with the handle or the email", async () => {
    const t = new ApplicationIntegrationTest("signup");
    await t.get("/users/sign-up");
    expect(t.response.status).toBe(200);

    await t.post("/users", {
      params: {
        user: {
          email: "ada@example.com",
          handle: "ada",
          display_name: "Ada",
          password: "analytical",
          passwordConfirmation: "analytical",
        },
      },
    });
    expect(t.response.status).toBe(303);
    expect(Mailer.deliveries).toHaveLength(1);
    expect(Mailer.deliveries[0].subject()).toBe("Confirmation instructions");

    await t.post("/users/sign-in", { params: { user: { login: "ada", password: "analytical" } } });
    expect((await t.flash()).get("alert")).toBe(
      "You have to confirm your email address before continuing.",
    );

    await t.get(lastMailLink());
    expect((await t.flash()).get("notice")).toBe(
      "Your email address has been successfully confirmed.",
    );

    await t.post("/users/sign-in", { params: { user: { login: "ADA", password: "analytical" } } });
    expect((await t.flash()).get("notice")).toBe("Signed in successfully.");
    await t.get("/");
    expect(t.response.body).toContain("@ada");

    await t.delete("/users/sign-out");
    await t.post("/users/sign-in", {
      params: { user: { login: "ada@example.com", password: "analytical" } },
    });
    expect((await t.flash()).get("notice")).toBe("Signed in successfully.");
  });
});
