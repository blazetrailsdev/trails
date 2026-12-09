import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Keynav } from "../../../../lib/index.js";
import { Pet, rows, useModels } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";

describe("Pagy::KeynavJsPaginator Specs", () => {
  useModels();

  const collection = () => Pet.order(":id");
  const paginate = async (app: MockApp) =>
    (await app.pagy("keynavJs", collection(), { limit: 10 })) as [Keynav, unknown];

  it("paginates with defaults (page 1)", async () => {
    const app = new MockApp({ params: {} });
    const [pagy, records] = await paginate(app);

    expect(pagy).toBeInstanceOf(Pagy.Keyset.Keynav);
    expect((await rows(records)).length).toBe(10);
    expect(pagy.next).toBe(2);
  });

  it("paginates page 2 with token", async () => {
    const secret = "secret_key";

    const tokenJson = JSON.stringify([secret, "store_key", 2, 2, [10], null]);
    const token = Pagy.B64.urlsafeEncode(tokenJson);

    const app = new MockApp({ params: { page: token }, cookies: { pagy: secret } });
    const [pagy, records] = await paginate(app);

    expect((await rows(records))[0].id).toBe(11);
    expect(pagy.page).toBe(2);
  });

  it("resets pagination if cookie mismatches", async () => {
    const secret = "expected_key";
    const tokenJson = JSON.stringify([secret, "store_key", 2, 2, [10], null]);
    const token = Pagy.B64.urlsafeEncode(tokenJson);

    const app = new MockApp({ params: { page: token }, cookies: { pagy: "wrong_key" } });
    const [pagy, records] = await paginate(app);

    expect(pagy.page).toBe(1);
    expect((await rows(records))[0].id).toBe(1);
  });

  it("resets pagination if the cookie is missing", async () => {
    const token = Pagy.B64.urlsafeEncode(JSON.stringify([null, "store_key", 2, 2, [10], null]));
    const app = new MockApp({ params: { page: token } });
    const [pagy, records] = await paginate(app);

    expect(pagy.page).toBe(1);
    expect((await rows(records))[0].id).toBe(1);
  });

  it("treats a page param that is not an array as first page", async () => {
    for (const notArray of [5, "key", true, { key: 1 }]) {
      const token = Pagy.B64.urlsafeEncode(JSON.stringify(notArray));
      const app = new MockApp({ params: { page: token }, cookies: { pagy: "key" } });
      const [pagy, records] = await paginate(app);

      expect(pagy.page).toBe(1);
      expect((await rows(records))[0].id).toBe(1);
    }
  });

  it("does not reflect a malformed last in the helpers", async () => {
    const injection = '"><img src=x onerror=alert(1)>';
    const token = Pagy.B64.urlsafeEncode(
      JSON.stringify(["key", "store_key", 1, injection, null, [50]]),
    );
    const app = new MockApp({ params: { page: token }, cookies: { pagy: "key" } });
    const [pagy] = await paginate(app);

    expect(pagy.page).toBe(1);
    expect(pagy.last).toBe(2);
    expect(pagy.infoTag()).not.toContain(injection);
    expect(pagy.inputNavJs()).not.toContain(injection);
  });

  it("limits the records of a forged cutoff", async () => {
    const token = Pagy.B64.urlsafeEncode(
      JSON.stringify(["key", "store_key", 1, 2, null, [1_000_000], null]),
    );
    const app = new MockApp({ params: { page: token }, cookies: { pagy: "key" } });
    const [pagy, records] = await paginate(app);

    expect(pagy.page).toBe(1);
    expect((await rows(records)).length).toBe(10);
  });

  it("falls back to Countless if page param contains space", async () => {
    const app = new MockApp({ params: { page: "2 3" } });
    const [pagy] = await paginate(app);

    expect(pagy).toBeInstanceOf(Pagy.Offset.Countless);
  });

  it("treats malformed base64 page param as first page", async () => {
    const app = new MockApp({ params: { page: "NOT_BASE64" } });
    const [pagy, records] = await paginate(app);

    expect(pagy).toBeInstanceOf(Pagy.Keyset.Keynav);
    expect(pagy.page).toBe(1);
    expect((await rows(records))[0].id).toBe(1);
  });

  it("treats malformed JSON page param as first page", async () => {
    const app = new MockApp({ params: { page: "aGVsbG8" } });
    const [pagy, records] = await paginate(app);

    expect(pagy).toBeInstanceOf(Pagy.Keyset.Keynav);
    expect(pagy.page).toBe(1);
    expect((await rows(records))[0].id).toBe(1);
  });
});
