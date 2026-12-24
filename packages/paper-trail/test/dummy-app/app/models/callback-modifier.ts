import { Base } from "@blazetrails/activerecord";
import { Concern, extend, type Extended } from "@blazetrails/activesupport";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

interface Modifier extends Base {
  some_content: string | null;
  deleted: boolean | null;
}

const InstanceMethods = {
  async testDestroy(this: Modifier): Promise<void> {
    await this.transaction(async () => {
      await this.runCallbacks("destroy", async () => {
        this.deleted = true;
        await this.saveBang();
      });
    });
  },

  isFlaggedDeleted(this: Modifier): boolean {
    return !!this.deleted;
  },
};

export const CallbackModifier = InstanceMethods as typeof InstanceMethods &
  Extended<typeof Concern>;
extend(CallbackModifier, Concern);
CallbackModifier.included(null, function (this: typeof Base) {
  this.tableName = "callback_modifiers";
});

class ModifierRecord extends ApplicationRecord {
  declare some_content: string | null;
  declare deleted: boolean | null;
  declare testDestroy: () => Promise<void>;
  declare isFlaggedDeleted: () => boolean;

  static {
    this.abstractClass = true;
  }
}

export class BeforeDestroyModifier extends ModifierRecord {
  static {
    constSet(TopLevel, "BeforeDestroyModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    this.paperTrail.onDestroy("before");
  }
}

export class NoArgDestroyModifier extends ModifierRecord {
  static {
    constSet(TopLevel, "NoArgDestroyModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    this.paperTrail.onDestroy();
  }
}

export class UpdateModifier extends ModifierRecord {
  static {
    constSet(TopLevel, "UpdateModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    this.paperTrail.onUpdate();
  }
}

export class CreateModifier extends ModifierRecord {
  static {
    constSet(TopLevel, "CreateModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    this.paperTrail.onCreate();
  }
}

export class DefaultModifier extends ModifierRecord {
  static {
    constSet(TopLevel, "DefaultModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail();
  }
}

export class AfterDestroyModifier extends ModifierRecord {
  static {
    constSet(TopLevel, "AfterDestroyModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    if (!Base.belongsToRequiredByDefault) this.paperTrail.onDestroy("after");
  }
}
