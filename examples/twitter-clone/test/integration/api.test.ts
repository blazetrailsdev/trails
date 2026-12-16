import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest, createUser, PASSWORD, resetDatabase } from "../test-helper.ts";

async function signIn(t: ApplicationIntegrationTest, login: string): Promise<void> {
  await t.post("/users/sign-in", { params: { user: { login, password: PASSWORD } } });
}

describe("ApiTest", () => {
  beforeEach(resetDatabase);

  it("creates tweets, follows and likes over HTTP as the signed-in user", async () => {
    await createUser("alice");
    await createUser("bob");

    const bob = new ApplicationIntegrationTest("bob");
    await signIn(bob, "bob");
    await bob.post("/users/bob/tweets", { params: { body: "hello from bob" }, as: ":json" });
    expect(bob.response.status).toBe(201);
    const tweetId = JSON.parse(bob.response.body).id;

    const t = new ApplicationIntegrationTest("alice");
    await signIn(t, "alice@example.com");
    await t.post("/users/alice/follow/bob");
    expect(t.response.status).toBe(201);

    await t.get("/users/alice/timeline");
    expect(t.response.status).toBe(200);
    const timeline = JSON.parse(t.response.body);
    expect(timeline.map((tw: { author: string; body: string }) => [tw.author, tw.body])).toEqual([
      ["bob", "hello from bob"],
    ]);

    await t.get("/users/bob/tweets");
    expect(JSON.parse(t.response.body)).toHaveLength(1);

    await t.post(`/tweets/${tweetId}/like`, { as: ":json" });
    expect(t.response.status).toBe(201);
    expect(JSON.parse(t.response.body).likes).toBe(1);

    await t.get("/users/bob");
    expect(JSON.parse(t.response.body)).toMatchObject({
      handle: "bob",
      followers: 1,
      following: 0,
    });
    expect(JSON.parse(t.response.body)).not.toHaveProperty("encrypted_password");
  });

  it("requires a signed-in user to write, and only as themselves", async () => {
    await createUser("alice");
    await createUser("bob");

    const t = new ApplicationIntegrationTest("anonymous");
    await t.post("/users/alice/tweets", { params: { body: "hi" }, as: ":json" });
    expect(t.response.status).toBe(401);
    expect(JSON.parse(t.response.body).error).toBe(
      "You need to sign in or sign up before continuing.",
    );

    await t.post("/users/alice/follow/bob");
    expect(t.response.status).toBe(302);
    expect(t.response.location).toBe("http://www.example.com/users/sign-in");

    await t.get("/users/alice/tweets");
    expect(t.response.status).toBe(200);

    await signIn(t, "alice");
    await t.post("/users/bob/tweets", { params: { body: "hi" }, as: ":json" });
    expect(t.response.status).toBe(403);
    expect(JSON.parse(t.response.body).error).toBe("Signed in as alice, not bob");
  });

  it("maps record errors to HTTP statuses", async () => {
    await createUser("alice");
    const t = new ApplicationIntegrationTest("errors");
    await t.get("/users/nobody");
    expect(t.response.status).toBe(404);
    expect(JSON.parse(t.response.body).error).toMatch(/User/);

    await signIn(t, "alice");
    await t.post("/users/alice/tweets", { params: { body: "" }, as: ":json" });
    expect(t.response.status).toBe(422);
    expect(JSON.parse(t.response.body).error).toMatch(/Body can't be blank/);
  });
});
