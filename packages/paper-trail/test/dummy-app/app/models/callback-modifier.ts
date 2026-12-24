import { Base } from "@blazetrails/activerecord";
import { Concern, extend, type Extended } from "@blazetrails/activesupport";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

interface Modifier extends Base {
  some_content: string | null;
  deleted: boolean | null;
}

type Modified = Modifier & typeof InstanceMethods;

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

export interface BeforeDestroyModifier extends Modified {
  some_content: string | null;
}
export class BeforeDestroyModifier extends ApplicationRecord {
  static {
    constSet(TopLevel, "BeforeDestroyModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    this.paperTrail.onDestroy("before");
  }
}

export const AfterDestroyModifier: typeof BeforeDestroyModifier | null =
  Base.belongsToRequiredByDefault
    ? null
    : class AfterDestroyModifier extends ApplicationRecord {
        declare some_content: string | null;
        declare deleted: boolean | null;
        declare testDestroy: () => Promise<void>;
        declare isFlaggedDeleted: () => boolean;

        static {
          constSet(TopLevel, "AfterDestroyModifier", this);
          include(this, CallbackModifier);
          this.hasPaperTrail({ on: [] });
          this.paperTrail.onDestroy("after");
        }
      };

export interface NoArgDestroyModifier extends Modified {
  some_content: string | null;
}
export class NoArgDestroyModifier extends ApplicationRecord {
  static {
    constSet(TopLevel, "NoArgDestroyModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    this.paperTrail.onDestroy();
  }
}

export interface UpdateModifier extends Modified {
  some_content: string | null;
}
export class UpdateModifier extends ApplicationRecord {
  static {
    constSet(TopLevel, "UpdateModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    this.paperTrail.onUpdate();
  }
}

export interface CreateModifier extends Modified {
  some_content: string | null;
}
export class CreateModifier extends ApplicationRecord {
  static {
    constSet(TopLevel, "CreateModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail({ on: [] });
    this.paperTrail.onCreate();
  }
}

export interface DefaultModifier extends Modified {
  some_content: string | null;
}
export class DefaultModifier extends ApplicationRecord {
  static {
    constSet(TopLevel, "DefaultModifier", this);
    include(this, CallbackModifier);
    this.hasPaperTrail();
  }
}
