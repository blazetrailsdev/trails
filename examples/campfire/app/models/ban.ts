import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { ApplicationRecord } from "./application-record.ts";
import type { User } from "./user.ts";

export class Ban extends ApplicationRecord {
  declare ip_address: string;
  declare user: Promise<User>;

  static {
    this.belongsTo("user");

    this.validate(":ipAddressIsPublic");
  }

  static async isBanned(ipAddress: string | null): Promise<boolean> {
    return await this.isExists({ ip_address: ipAddress });
  }

  private ipAddressIsPublic(): void {
    try {
      const ip = new IPAddr(this.ip_address);

      if (ip.isLoopback() || ip.isPrivate() || ip.isLinkLocal()) {
        this.errors.add("ip_address", "cannot be a private or internal IP address");
      }
    } catch (e) {
      if (!(e instanceof IPAddr.InvalidAddressError)) throw e;
      this.errors.add("ip_address", "is not a valid IP address");
    }
  }
}
