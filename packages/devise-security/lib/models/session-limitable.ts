import type { Base } from "@blazetrails/activerecord";
import { Concern, extend } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Trails } from "@blazetrails/trailties";
import "../devise-security.js";
import "../hooks/session-limitable.js";
import { Compatibility } from "./compatibility.js";
import type { ActiveRecordPatch } from "./compatibility/active-record-patch.js";

type SessionLimitableRecord = Base &
  Pick<ActiveRecordPatch, "updateAttributeWithoutValidatonsOrCallbacks">;

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    SessionLimitable?: typeof SessionLimitable;
  }
}

export class SessionLimitable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  async updateUniqueSessionIdBang(
    this: SessionLimitableRecord,
    uniqueSessionId: string,
  ): Promise<boolean> {
    if (!this.isPersisted()) {
      throw new Compatibility.NotPersistedError("cannot update a new record");
    }

    const result = await this.updateAttributeWithoutValidatonsOrCallbacks(
      "unique_session_id",
      uniqueSessionId,
    );
    Trails.logger!.debug(
      null,
      () => `[devise-security][session_limitable] unique_session_id=${uniqueSessionId}`,
    );
    return result;
  }

  isSkipSessionLimitable(): boolean {
    return false;
  }
}

extend(SessionLimitable, Concern);
include(SessionLimitable, Compatibility);

Devise.Models!.SessionLimitable = SessionLimitable;

declare module "@blazetrails/devise/devise" {
  namespace Devise {
    namespace Models {
      interface SessionLimitable extends Compatibility {
        updateUniqueSessionIdBang(uniqueSessionId: string): Promise<boolean>;
        isSkipSessionLimitable(): boolean;
      }
    }
  }
}
