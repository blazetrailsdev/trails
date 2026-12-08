import { Concern, extend } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import { Like } from "../../like.ts";

export const Likeable = {
  async likeBy(this: Base, userId: number | bigint): Promise<boolean> {
    return (
      (await Like.insert({ user_id: userId, post_id: this.id }, { returning: [":post_id"] })).rows
        .length > 0
    );
  },
};

extend(Likeable, Concern).included(null, function (this: typeof Base) {
  this.hasMany("likes");
});
