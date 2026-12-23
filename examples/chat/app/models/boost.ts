import { ApplicationRecord } from "./application-record.ts";
import { Current } from "./current.ts";
import type { Message } from "./message.ts";
import type { User } from "./user.ts";

export class Boost extends ApplicationRecord {
  declare content: string;
  declare message_id: number;
  declare booster_id: number;
  declare message: Promise<Message>;
  declare booster: Promise<User>;
  declare broadcastAppendTo: (...args: unknown[]) => Promise<void>;
  declare broadcastRemoveTo: (...args: unknown[]) => Promise<void>;

  static {
    this.belongsTo("message", { touch: true });
    this.belongsTo("booster", { className: "User", default: () => Current.user ?? null });

    this.scope("ordered", function () {
      return this.order(":created_at");
    });
  }
}
