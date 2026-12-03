import { describe, expect, it } from "vitest";
import { fixture, useTestCase } from "../../test-helper.ts";
import type { Room } from "../../../app/models/room.ts";
import { Open } from "../../../app/models/rooms/open.ts";
import { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

describe("Rooms::OpenTest", () => {
  useTestCase();

  it("grants access to all users after creation", async () => {
    const room = (await Open.createBang({
      name: "My open room with everyone!",
      creator: await users("david"),
    })) as Open;
    expect(await room.users.count()).toEqual(await User.count());
  });

  it("grants access to all users after becoming open", async () => {
    const room = (await rooms("watercooler")).becomesBang(Open) as Open;
    await room.saveBang();
    expect(await room.users.count()).toEqual(await User.count());
  });
});
