import { Duration } from "@blazetrails/activesupport";
import { DSL } from "@blazetrails/rake";
import { block } from "@blazetrails/ruby-compat/hash";
import { Room } from "../../app/models/room.ts";
import { User } from "../../app/models/user.ts";

DSL.namespace("generate", () => {
  DSL.task(
    { lines: "environment" },
    block(async () => {
      const room = (await Room.findBy({ name: "Lobby" }))!;
      const users = User.all();

      for (let i = 1; i <= 500; i++) {
        await room.messages.createBang({
          body: `Message ${i}`,
          user: await users.sample(),
          created_at: Duration.days(1).ago().plus(Duration.minutes(i)),
        });
      }
    }),
  );
});
