import { ActiveRecordError, gemVersion } from "@blazetrails/activerecord";
import { Concern, TopLevel, Tryable, extend, isPresent } from "@blazetrails/activesupport";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { classModule, constDefined } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";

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
  constDefined(TopLevel, "ActiveRecord") && gemVersion().compare(new Gem.Version("5.1.x"))! >= 0
)) {
  rbModDefineMethod(
    ActiveRecordPatch,
    "isSavedChangeToEncrypted_password",
    function (this: { encrypted_passwordChanged(): unknown }): unknown {
      return this.encrypted_passwordChanged();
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
