import { Relation, type Base } from "@blazetrails/activerecord";

export const PrefixVersionsInspectWithCount = {
  async inspect(this: Relation<Base>): Promise<string> {
    return `${await this.length()} versions:\n${await Relation.prototype.inspect.call(this)}`;
  },
};
