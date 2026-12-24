import { describe } from "vitest";
import { Callbacks, ValidationsCallbacks } from "@blazetrails/activemodel";
import { extend, include } from "@blazetrails/activesupport";
import { Devise, type TwoFactorBackupable } from "@blazetrails/devise-two-factor";
import { twoFactorBackupable } from "@blazetrails/devise-two-factor/spec-helpers";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbModAttrReader, rbModAttrWriter, TopLevel } from "@blazetrails/ruby-compat/object";

interface TwoFactorBackupableDouble extends TwoFactorBackupable {
  otp_backup_codes: unknown;
}

class TwoFactorBackupableDouble {
  declare static defineModelCallbacks: (...callbacks: string[]) => void;
  declare static devise: (...modules: (string | { stretches: number })[]) => void;

  static encrypts(..._attrs: unknown[]): void {}

  static {
    constSet(TopLevel, "TwoFactorBackupableDouble", this);
    extend(this, Callbacks);
    include(this, ValidationsCallbacks);
    extend(this, Devise.Models!);

    rbModAttrReader(this, "otp_secret");
    rbModAttrWriter(this, "otp_secret");

    this.defineModelCallbacks("update");

    this.devise("twoFactorAuthenticatable", "twoFactorBackupable", { stretches: 1 });

    rbModAttrReader(this, "otp_backup_codes");
    rbModAttrWriter(this, "otp_backup_codes");
  }

  async saveBang(_: unknown): Promise<boolean> {
    return true;
  }
}

describe("Devise::Models::TwoFactorBackupable", () => {
  describe("When included in a class", () => {
    twoFactorBackupable(() => new TwoFactorBackupableDouble());
  });
});
