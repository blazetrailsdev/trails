import { beforeEach, describe, expect, it } from "vitest";
import { RecordNotFound } from "@blazetrails/activerecord";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

describe("Autocompletable::UsersControllerTest", () => {
  const t = useIntegrationTest();
  const parsedBody = () => t().response.parsedBody() as unknown as { get(key: string): unknown }[];

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("search returns matching users", async () => {
    await t().get(t().autocompletableUsersUrl({ format: "json" }), { params: { query: "da" } });

    t().assertResponse(":success");
    expect(parsedBody()[0].get("name")).toEqual("David");
  });

  it("search results escape HTML in names", async () => {
    await (await users("david")).updateBang({ name: "David <script>alert(123)</script>" });

    await t().get(t().autocompletableUsersUrl({ format: "json" }), { params: { query: "da" } });

    t().assertResponse(":success");
    expect(parsedBody()[0].get("name")).toEqual("David &lt;script&gt;alert(123)&lt;/script&gt;");
  });

  it("room search returns matching users", async () => {
    await t().get(
      t().autocompletableUsersUrl({ room_id: (await rooms("hq")).id, format: "json" }),
      { params: { query: "da" } },
    );

    t().assertResponse(":success");
    expect(parsedBody()[0].get("name")).toEqual("David");
  });

  it("room search is scoped by membership", async () => {
    await t().signIn("kevin");

    const watercooler = await rooms("watercooler");
    const ids = (await (await users("kevin")).rooms.toArray()).map((r) => r.id);
    expect(ids).not.toContain(watercooler.id);

    await expect(
      t().get(t().autocompletableUsersUrl({ room_id: watercooler.id, format: "json" }), {
        params: { query: "da" },
      }),
    ).rejects.toThrow(RecordNotFound);
  });
});
