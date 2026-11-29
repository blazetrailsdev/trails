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
    // Bound to the password, so changing it also ends sign-in links made before.
    base.generatesTokenFor(
      "transfer",
      { expiresIn: TRANSFER_LINK_EXPIRY_DURATION },
      function (this: User) {
        return this.passwordSalt()?.slice(-10) ?? null;
      },
    );
    extend(base, ClassMethods);
  },

  transferId(this: User): string {
    return this.generateTokenFor("transfer");
  },
});
