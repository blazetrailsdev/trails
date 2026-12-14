import { describe, expect, it } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import { fixture, useTestCase } from "../../test-helper.ts";
import { Current } from "../../../app/models/current.ts";
import type { Room } from "../../../app/models/room.ts";
import { Direct } from "../../../app/models/rooms/direct.ts";
import { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const ids = async (relation: { pluck(c: string): Promise<unknown[]> }) =>
  new Set(await relation.pluck("id"));

async function queriesDuring(block: () => Promise<unknown>): Promise<number> {
  let count = 0;
  const counter = (...args: unknown[]) => {
    const payload = args.at(-1) as { name?: string; cached?: boolean };
    if (!(payload.name === "SCHEMA" || payload.cached)) count += 1;
  };
  await Notifications.subscribed(counter, "sql.active_record", block);
  return count;
}

describe("Rooms::DirectTest", () => {
  useTestCase();

  it("create room for same users", async () => {
    const room = await Direct.findOrCreateFor([await users("david"), await users("kevin")]);
    const userIds = await ids(room.users);
    expect(userIds.has((await users("david")).id)).toBeTruthy();
    expect(userIds.has((await users("kevin")).id)).toBeTruthy();
    expect(userIds.has((await users("jason")).id)).toBeFalsy();
  });

  it("only one room will exist for the same users", async () => {
    const room1 = await Direct.findOrCreateFor([await users("david"), await users("kevin")]);
    const room2 = await Direct.findOrCreateFor([await users("kevin"), await users("david")]);
    expect(room1.id).toEqual(room2.id);
  });

  it("default involvement for new users", async () => {
    const room = await Direct.findOrCreateFor([await users("david"), await users("kevin")]);
    const memberships = await room.memberships.toArray();
    expect(memberships.every((m) => m.isInvolvedInEverything())).toBeTruthy();
  });

  it("find the room with exactly the same users", async () => {
    Current.user = await users("david");
    const group = await Direct.findOrCreateFor([
      await users("david"),
      await users("kevin"),
      await users("jason"),
    ]);

    expect((await Direct.findOrCreateFor([await users("kevin"), await users("david")])).id).toEqual(
      (await fixture<Room>("rooms", "david_and_kevin")).id,
    );
    expect(
      (
        await Direct.findOrCreateFor(
          User.where({
            id: [(await users("jason")).id, (await users("kevin")).id, (await users("david")).id],
          }),
        )
      ).id,
    ).toEqual(group.id);
    expect(
      await ids((await Direct.findOrCreateFor([await users("david"), await users("jz")])).users),
    ).toEqual(new Set([(await users("david")).id, (await users("jz")).id]));
    expect(
      await ids((await Direct.findOrCreateFor([await users("jason"), await users("kevin")])).users),
    ).toEqual(new Set([(await users("jason")).id, (await users("kevin")).id]));
  });

  it("finding a room takes the same queries however many direct rooms the account has", async () => {
    Current.user = await users("david");
    const [david, jz, jason, kevin] = await Promise.all(
      ["david", "jz", "jason", "kevin"].map(users),
    );
    await Direct.createFor({}, { users: [david, jz] });
    const before = await queriesDuring(() =>
      Direct.findOrCreateFor(User.where({ id: [david.id, jz.id] })),
    );

    for (let i = 0; i < 5; i++) {
      await Direct.createFor(
        {},
        {
          users: [
            jason,
            (await User.createBang({
              name: `Guest ${i}`,
              email_address: `guest${i}@example.com`,
              password: "secret123456",
            })) as User,
          ],
        },
      );
    }
    await Direct.createFor({}, { users: [kevin, jz] });

    expect(
      await queriesDuring(() => Direct.findOrCreateFor(User.where({ id: [kevin.id, jz.id] }))),
    ).toEqual(before);
  });
});
