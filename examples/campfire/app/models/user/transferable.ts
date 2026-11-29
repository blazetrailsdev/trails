import { Password } from "@blazetrails/bcrypt";
import { defineModule, hours, included, extend } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import type { User } from "../user.ts";

export const TRANSFER_LINK_EXPIRY_DURATION = hours(4);

export const ClassMethods = {
  async findByTransferId(this: typeof Base, id: string): Promise<User | null> {
    return (await this.findByTokenFor("transfer", id)) as User | null;
  },
};

export const Transferable = defineModule({
  TRANSFER_LINK_EXPIRY_DURATION,

  [included](base: typeof Base): void {
    base.generatesTokenFor(
      "transfer",
      { expiresIn: TRANSFER_LINK_EXPIRY_DURATION.toI() },
      function (this: User) {
        return new Password(this.password_digest).salt.slice(-10);
      },
    );
    extend(base, ClassMethods);
  },

  transferId(this: User): string {
    return this.generateTokenFor("transfer");
  },
});
