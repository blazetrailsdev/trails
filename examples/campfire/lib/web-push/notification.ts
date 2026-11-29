import { Trails } from "@blazetrails/trailties";
import { WebPush } from "@blazetrails/web-push";

export interface NotificationOptions {
  title: string;
  body: string;
  path: string;
  badge: number;
  endpoint: string;
  endpointIpResolver: () => Promise<string | null>;
  p256dhKey: string;
  authKey: string;
}

export class Notification {
  private title: string;
  private body: string;
  private path: string;
  private badge: number;
  private endpoint: string;
  private endpointIpResolver: () => Promise<string | null>;
  private p256dhKey: string;
  private authKey: string;

  constructor({
    title,
    body,
    path,
    badge,
    endpoint,
    endpointIpResolver,
    p256dhKey,
    authKey,
  }: NotificationOptions) {
    this.title = title;
    this.body = body;
    this.path = path;
    this.badge = badge;
    this.endpoint = endpoint;
    this.endpointIpResolver = endpointIpResolver;
    this.p256dhKey = p256dhKey;
    this.authKey = authKey;
  }

  async deliver({ connection = null }: { connection?: unknown } = {}): Promise<unknown> {
    const endpointIp = await this.endpointIpResolver();
    if (endpointIp) {
      return await WebPush.payloadSend({
        message: this.encodedMessage(),
        endpoint: this.endpoint,
        endpointIp,
        p256dh: this.p256dhKey,
        auth: this.authKey,
        vapid: this.vapidIdentification(),
        connection,
        urgency: "high",
      } as never);
    }
    return null;
  }

  private vapidIdentification(): Record<string, unknown> {
    const vapid = (Trails.configuration!.x as unknown as { vapid: Record<string, unknown> }).vapid;
    return { subject: "mailto:support@37signals.com", ...vapid };
  }

  private encodedMessage(): string {
    return JSON.stringify({
      title: this.title,
      options: {
        body: this.body,
        icon: this.iconPath(),
        data: { path: this.path, badge: this.badge },
      },
    });
  }

  private iconPath(): string {
    return (
      Trails.application.routes().urlHelpers() as unknown as { accountLogoPath(): string }
    ).accountLogoPath();
  }
}
