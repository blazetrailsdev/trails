import { defineModule, stripThenable } from "@blazetrails/activesupport";
import type { Relation } from "@blazetrails/activerecord";
import type { Message } from "../message.ts";
import { User } from "../user.ts";

export const Mentionee = defineModule(
  {
    async mentionees(
      this: Message & { mentionedUsers(): Promise<User[]> },
    ): Promise<Omit<Relation<User, boolean>, "then">> {
      const room = await this.room;
      return stripThenable(
        room.users.where({ id: (await this.mentionedUsers()).map((user) => user.id) }),
      );
    },
  },
  undefined,
  {
    /** @internal */
    async mentionedUsers(this: Message): Promise<User[]> {
      await this.richTextBody;
      if (this.body.body) {
        const attachables = await this.body.body.attachables();
        return [...new Set(attachables.filter((a): a is User => a instanceof User))];
      } else {
        return [];
      }
    },
  },
);
