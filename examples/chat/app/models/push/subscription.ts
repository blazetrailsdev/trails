import { isPresent } from "@blazetrails/activesupport";
import { InvalidURIError, URI } from "@blazetrails/ruby-compat/uri";
import { Surfguard } from "@blazetrails/surfguard";
import {
  PrivateNetworkGuard,
  RestrictedHTTP,
} from "../../../lib/restricted-http/private-network-guard.ts";
import { Notification } from "../../../lib/web-push/notification.ts";
import { ApplicationRecord } from "../application-record.ts";
import type { User } from "../user.ts";

const PERMITTED_ENDPOINT_HOSTS = Object.freeze([
  "jmt17.google.com",
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
]);

export class Subscription extends ApplicationRecord {
  static readonly PERMITTED_ENDPOINT_HOSTS = PERMITTED_ENDPOINT_HOSTS;

  declare user_id: number;
  declare endpoint: string | null;
  declare p256dh_key: string;
  declare auth_key: string;
  declare user_agent: string | null;
  declare user: Promise<User>;

  static {
    this.tableName = "push_subscriptions";

    this.belongsTo("user");

    this.validates("endpoint", { presence: true });
    this.validate(":validateEndpointUrl");
  }

  async notification({
    badge,
    ...params
  }: {
    badge?: number;
    title: string | null;
    body: string;
    path: string;
  }): Promise<Notification> {
    badge ??= Number(await (await this.user).memberships.unread().count());
    return new Notification({
      ...params,
      badge,
      endpoint: this.endpoint!,
      endpointIpResolver: () => this.resolvedEndpointIp(),
      p256dhKey: this.p256dh_key,
      authKey: this.auth_key,
    });
  }

  async resolvedEndpointIp(): Promise<string | null> {
    try {
      if (this.isPermittedEndpointUri())
        return await PrivateNetworkGuard.resolve(this.endpointUri()!.host!);
      return null;
    } catch (e) {
      if (e instanceof RestrictedHTTP.Violation || e instanceof Surfguard.Unresolvable) return null;
      throw e;
    }
  }

  private isPermittedEndpointUri(): boolean {
    const uri = this.endpointUri();
    return uri?.scheme === "https" && uri.port === 443 && this.isPermittedEndpointHost();
  }

  private endpointUri(): InstanceType<typeof URI.Generic> | null {
    try {
      return isPresent(this.endpoint) ? URI.parse(this.endpoint!) : null;
    } catch (e) {
      if (e instanceof InvalidURIError) return null;
      throw e;
    }
  }

  private async validateEndpointUrl(): Promise<void> {
    const uri = this.endpointUri();
    if (uri == null) {
      this.errors.add("endpoint", "is not a valid URL");
    } else if (uri.scheme !== "https") {
      this.errors.add("endpoint", "must use HTTPS");
    } else if (uri.port !== 443) {
      this.errors.add("endpoint", "must use the default HTTPS port");
    } else if (!this.isPermittedEndpointHost()) {
      this.errors.add("endpoint", "is not a permitted push service");
    } else if ((await this.resolvedEndpointIp()) == null) {
      this.errors.add("endpoint", "resolves to a private or invalid IP address");
    }
  }

  private isPermittedEndpointHost(): boolean {
    const host = this.endpointUri()?.host?.toLowerCase();
    return (
      isPresent(host) &&
      PERMITTED_ENDPOINT_HOSTS.some(
        (permitted) => host === permitted || host!.endsWith(`.${permitted}`),
      )
    );
  }
}
