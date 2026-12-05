import { ActionController, type Parameters } from "@blazetrails/actionpack";
import { Account } from "./account.ts";
import { Open } from "./rooms/open.ts";
import { User } from "./user.ts";

export class FirstRun {
  static readonly ACCOUNT_NAME = "Campfire";
  static readonly FIRST_ROOM_NAME = "All Talk";

  static async createBang(userParams: Parameters | Record<string, unknown>): Promise<User> {
    await Account.createBang({ name: FirstRun.ACCOUNT_NAME });
    const room = new Open({ name: FirstRun.FIRST_ROOM_NAME });

    const administrator = new User(
      userParams instanceof ActionController.Parameters
        ? userParams.merge({ role: "administrator" })
        : { ...userParams, role: "administrator" },
    );
    room.creator = administrator as never;
    await room.saveBang();

    await room.memberships.grantTo(administrator);

    return administrator;
  }
}
