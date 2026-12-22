import { ActiveRecordError } from "@blazetrails/activerecord";
import { Concern, Tryable, extend, isPresent } from "@blazetrails/activesupport";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Trails } from "@blazetrails/trailties";

type PatchedRecord = {
  updateColumn(name: string, value: unknown): Promise<unknown>;
};

export class NotPersistedError extends ActiveRecordError {}

export class ActiveRecordPatch {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  async updateAttributeWithoutValidatonsOrCallbacks(
    this: PatchedRecord,
    name: string,
    value: unknown,
  ): Promise<unknown> {
    return await this.updateColumn(name, value);
  }
}

extend(ActiveRecordPatch, Concern);

if (!(
  Trails.RAILS_VERSION.MAJOR > 5 ||
  (Trails.RAILS_VERSION.MAJOR === 5 && Trails.RAILS_VERSION.MINOR >= 1)
)) {
  rbModDefineMethod(
    ActiveRecordPatch,
    "isSavedChangeToEncrypted_password",
    function (this: Record<string, unknown>): unknown {
      return (this.encrypted_passwordChanged as () => unknown)();
    },
  );

  rbModDefineMethod(
    ActiveRecordPatch,
    "encrypted_passwordBeforeLastSave",
    function (this: Record<string, unknown>): unknown {
      return Tryable.try(hashAref(this.previousChanges as object, "encrypted_password"), "at", 0);
    },
  );

  rbModDefineMethod(
    ActiveRecordPatch,
    "isWillSaveChangeToEncrypted_password",
    function (this: Record<string, unknown>): boolean {
      return isPresent(hashAref(this.changedAttributes as object, "encrypted_password"));
    },
  );
}
