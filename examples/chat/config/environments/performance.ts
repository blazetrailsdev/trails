import { Time } from "@blazetrails/date";
import { Trails } from "@blazetrails/trailties";

import "./production.ts";

Trails.application.configure(function () {
  this.config.assumeSsl = false;
  this.config.forceSsl = false;
  this.config.actionCable.disableRequestForgeryProtection = true;

  this.config.afterInitialize(async () => {
    const { Account } = await import("../../app/models/account.ts");
    const { Membership } = await import("../../app/models/membership.ts");
    const { Room } = await import("../../app/models/room.ts");
    const { Session } = await import("../../app/models/session.ts");
    const { User } = await import("../../app/models/user.ts");

    if (Trails.Server !== undefined && (await User.isNone())) {
      await Account.createBang({ name: "Chat" });

      const passwordDigest = new User({ password: "password" }).password_digest;
      const users = Array.from({ length: 10000 }, (_, n) => n + 1).map((i) => ({
        name: `User ${i}`,
        role: i === 1 ? "administrator" : "member",
        email_address: `user${i}@example.com`,
        password_digest: passwordDigest,
      }));
      await User.insertAll(users);

      const sessions = (await User.all()).map((user) => ({
        user_id: user.id,
        user_agent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
          "(KHTML, like Gecko) Chrome/90.0.4430.212 Safari/537.36",
        ip_address: "127.0.0.1",
        last_active_at: Time.now(),
        token: "a".repeat(19) + String(user.id).padStart(5, "0"),
      }));
      await Session.insertAll(sessions);

      const creatorId = (await User.first())!.id;

      const rooms = Array.from({ length: 201 }, (_, i) => ({
        name: `Room ${i}`,
        creator_id: creatorId,
        type: "Rooms::Closed",
      }));
      await Room.insertAll(rooms);

      for (const [index, room] of [...(await Room.all())].entries()) {
        const userIds = await User.where(`MOD(${index}, id) = 0`).ids();
        const memberships = userIds.map((userId) => ({ room_id: room.id, user_id: userId }));
        await Membership.insertAll(memberships);
      }
    }
  });
});
