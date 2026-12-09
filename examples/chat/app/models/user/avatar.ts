import { defineModule, included, extend } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import type { User } from "../user.ts";

export const ClassMethods = {
  async fromAvatarToken(this: typeof Base, sid: string): Promise<User> {
    return (await this.findSignedBang(sid, { purpose: "avatar" })) as User;
  },
};

export const Avatar = defineModule({
  [included](base: typeof Base): void {
    base.hasOneAttached(
      "avatar",
      undefined,
      (attachable: { variant(name: string, options: object): void }) => {
        attachable.variant("square", { resizeToLimit: [512, 512], format: "webp" });
      },
    );
    extend(base, ClassMethods);
  },

  avatarToken(this: User): string {
    return this.signedId({ purpose: "avatar" });
  },

  async avatarVariant(this: User): Promise<unknown> {
    await this.avatar.load();
    await (
      await this.avatar.attachment
    )?.blob;
    if (this.avatar.isVariable()) return await this.avatar.variant("square")!.processed();
    return null;
  },
});
