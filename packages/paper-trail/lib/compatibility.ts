import { isPresent } from "@blazetrails/activesupport";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { PaperTrail } from "./namespaces.js";

const ACTIVERECORD_GTE = ">= 7.1";
const ACTIVERECORD_LT = "< 8.2";

const E_INCOMPATIBLE_AR = `      PaperTrail %s is not compatible with ActiveRecord %s. We allow PT
      contributors to install incompatible versions of ActiveRecord, and this
      warning can be silenced with an environment variable, but this is a bad
      idea for normal use. Please install a compatible version of ActiveRecord
      instead (%s). Please see the discussion in paper_trail/compatibility.rb
      for details.
`;

export const Compatibility = {
  ACTIVERECORD_GTE,
  ACTIVERECORD_LT,
  E_INCOMPATIBLE_AR,

  checkActiverecord(arVersion: InstanceType<typeof Gem.Version>): void {
    if (arVersion?.constructor !== Gem.Version) throw new TypeError();
    if (isPresent(ENV["PT_SILENCE_AR_COMPAT_WARNING"])) return;
    const req = new Gem.Requirement([ACTIVERECORD_GTE, ACTIVERECORD_LT]);
    if (!req.isSatisfiedBy(arVersion)) {
      warn(format(E_INCOMPATIBLE_AR, PaperTrail.gemVersion(), arVersion, req));
    }
  },
};
