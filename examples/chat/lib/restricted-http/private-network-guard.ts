import { StandardError } from "@blazetrails/ruby-compat";
import { Surfguard } from "@blazetrails/surfguard";

export class Violation extends StandardError {}

export const PrivateNetworkGuard = {
  async resolve(hostname: string): Promise<string> {
    const ip = (await Surfguard.resolvePublicIps(hostname))[0];
    if (ip == null) throw new Violation(`Attempt to access private IP via ${hostname}`);
    return ip;
  },

  isPrivateIp(ip: unknown): boolean {
    return Surfguard.isBlockedAddress(ip);
  },
};

export const RestrictedHTTP = { Violation, PrivateNetworkGuard };
