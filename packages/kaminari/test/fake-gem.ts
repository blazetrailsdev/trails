import { ActiveRecord, Base } from "@blazetrails/activerecord";
import { Concern, extend, include, onLoad } from "@blazetrails/activesupport";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

type Model = typeof Base & { fakeGemDefinedMethod?: () => void };

const ClassMethods = {
  respondToMissing(this: Model, name: string, includePrivate: boolean): boolean {
    if (this !== ActiveRecord.Base && !Object.hasOwn(this, "fakeGemDefinedMethod")) {
      this.fakeGemDefinedMethod = () => {};
      if (rbObjRespondTo(this, name)) return true;
    }
    return rbCallSuper(this, ClassMethods.respondToMissing, name, includePrivate) as boolean;
  },
};

export const FakeGem = { ClassMethods };
extend(FakeGem, Concern);

onLoad("active_record", () => {
  include(ActiveRecord.Base, FakeGem);
});

export class GemDefinedModel extends Base {
  declare name: string;
  declare age: number;
}
