import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Fail2Ban } from "./fail2ban.js";

export class Allow2Ban extends Fail2Ban {
  /** @internal */
  protected static override keyPrefix(): string {
    return "allow2ban";
  }

  /** @internal */
  protected static override async failBang(
    discriminator: unknown,
    bantime: number,
    findtime: number,
    maxretry: number,
  ): Promise<boolean> {
    const count = await (
      await this.cache()
    ).count(`${this.keyPrefix()}:count:${rbObjAsString(discriminator)}`, findtime);
    if (count >= maxretry) {
      await this.banBang(discriminator, bantime);
    }
    return false;
  }
}
