import { resolveMx } from "node:dns/promises";
import { EachValidator } from "@blazetrails/activemodel";
import type { ValidatableRecord } from "@blazetrails/activemodel/validator";
import { isBlank } from "@blazetrails/activesupport";
import { IDNA } from "@blazetrails/addressable/idna/pure";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/classpath";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";

const LOCAL_PART = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*(?=\n?$)/i;
const DOMAIN_PART =
  /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?=\n?$)/i;

export class EmailValidator extends EachValidator {
  isValidateMx(): boolean {
    return this.options.validateMx == null || this.options.validateMx === true;
  }

  isAllowIdn(): boolean {
    return this.options.allowIdn == null || this.options.allowIdn === true;
  }

  /**
   * @inventedArm try — PERMANENT
   * @inventedArm rescue — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  async isHasMx(domain: string): Promise<boolean> {
    let mx: unknown[] = [];
    try {
      mx = await resolveMx(domain);
    } catch (e) {
      if (!(e instanceof Error && "code" in e)) throw e;
    }
    return mx.length > 0;
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  convertIdn(domainPart: string | null): string | null {
    if (this.isAllowIdn()) {
      try {
        return IDNA.toAscii(domainPart);
      } catch (e) {
        if (!IDNA.CONVERSION_ERRORS.some((klass) => e instanceof klass)) throw e;
      }
    }
    return domainPart;
  }

  override async validateEach(
    record: ValidatableRecord,
    attribute: string,
    value: unknown,
  ): Promise<void> {
    if (!isBlank(value)) {
      let valid = true;
      let localPart: string | null = null;
      let domainPart: string | null = null;

      if (valid) {
        [localPart = null, domainPart = null] = stringSplit(rbObjAsString(value), "@", 2);
      }

      domainPart = this.convertIdn(domainPart);

      if (valid) {
        if (!(localPart != null && LOCAL_PART.test(localPart))) valid = false;
        if (!(domainPart != null && DOMAIN_PART.test(domainPart))) valid = false;
      }

      if (valid && this.isValidateMx()) {
        if (!(await this.isHasMx(domainPart!))) valid = false;
      }

      if (!valid) record.errors.add(attribute, ":invalid");
    }
  }
}

constSet(TopLevel, "EmailValidator", EmailValidator);
