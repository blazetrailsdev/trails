import { Trails } from "@blazetrails/trailties";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { ArgumentError, atExit, prepend } from "@blazetrails/ruby-compat";
import { Request } from "@blazetrails/web-push";
import { Subscription } from "../../app/models/push/subscription.ts";
import { Pool } from "../../lib/web-push/pool.ts";

const x = Trails.application.config.x as unknown as { webPushPool: Pool };

x.webPushPool = new Pool({
  invalidSubscriptionHandler: async (subscriptionId: unknown) => {
    await Trails.application.executor.wrap(async () => {
      Trails.logger?.info(`Destroying push subscription: ${String(subscriptionId)}`);
      await (await Subscription.findBy({ id: subscriptionId }))?.destroy();
    });
  },
});

atExit(() => {
  x.webPushPool.shutdown().catch((e: unknown) => {
    Trails.logger?.error(`Error shutting down WebPush::Pool: ${(e as Error).message}`);
  });
});

type RequestHost = {
  _options: {
    endpointIp?: string;
    sslTimeout?: number;
    openTimeout?: number;
    readTimeout?: number;
    connection?: { request(http: HTTP, req: unknown): Promise<unknown> };
  };
  uri(): { host: string; port: number; requestUri(): string };
  headers(): Record<string, string>;
  body(): string | Uint8Array;
  verifyResponse(resp: unknown): void;
};

/** Campfire's `WebPush::PersistentRequest`, prepended onto `WebPush::Request`. */
export const PersistentRequest = {
  async perform(this: RequestHost): Promise<unknown> {
    const endpointIp = this._options.endpointIp;
    if (!endpointIp)
      throw new ArgumentError("Push deliveries must be pinned to a resolved endpoint IP");

    const http = new HTTP(this.uri().host, this.uri().port, null);
    http.ipaddr = endpointIp;
    http.useSsl = true;
    if (this._options.sslTimeout != null) http.sslTimeout = this._options.sslTimeout;
    if (this._options.openTimeout != null) http.openTimeout = this._options.openTimeout;
    if (this._options.readTimeout != null) http.readTimeout = this._options.readTimeout;

    const req = new HTTP.Post(this.uri().requestUri(), this.headers());
    req.body = this.body();

    const resp = this._options.connection
      ? await this._options.connection.request(http, req)
      : await http.request(req);
    this.verifyResponse(resp);

    return resp;
  },
};

prepend(Request, PersistentRequest);
