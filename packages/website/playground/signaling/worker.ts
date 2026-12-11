/**
 * The playground's share signaling (RFC 0270): it relays one SDP offer and one
 * answer per guest of a share, and forgets each once it is read or once
 * `SHARE_TTL_MS` passes. It never sees an app request or response: those go
 * peer to peer over the data channel.
 *
 * The host claims a share with a token the link does not carry, and only that
 * token reads offers and writes answers. `/shares/:share/ice` answers the ICE
 * servers for a claimed share, with TURN credentials minted from the Cloudflare
 * Calls TURN key, which stays a Worker secret.
 */

interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(options: { prefix: string }): Promise<Map<string, T>>;
  setAlarm(at: number): Promise<void>;
}

interface Namespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

interface Env {
  SHARES: Namespace;
  SHARE_TTL_MS?: string;
  ALLOWED_ORIGINS?: string;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

type Slot = { sdp: string; at: number };
type Host = { token: string; at: number; minted: number };
type IceServer = { urls: string | string[] };

const STUN = { urls: "stun:stun.cloudflare.com:3478" };
const TURN_TTL_SECONDS = 2 * 60 * 60;
const MAX_MINTS = 50;
const MAX_SDP = 64 * 1024;
const ID = /^[A-Za-z0-9_-]{8,64}$/;
const HOST_HEADER = "x-share-host";

function reply(
  request: Request,
  status: number,
  body: BodyInit | null = null,
  type = "text/plain",
): Response {
  const headers: Record<string, string> = {
    "access-control-allow-origin": request.headers.get("origin") ?? "*",
    "access-control-allow-methods": "GET, PUT, OPTIONS",
    "access-control-allow-headers": `content-type, ${HOST_HEADER}`,
    vary: "origin",
  };
  if (body != null) headers["content-type"] = type;
  return new Response(body, { status, headers });
}

/** Browsers block port 53, so a `:53` URL only stalls ICE gathering. */
function reachable(server: IceServer): IceServer {
  return { ...server, urls: [server.urls].flat().filter((url) => !/:53(\?|$)/.test(url)) };
}

async function iceServers(env: Env): Promise<IceServer[]> {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return [STUN];
  const response = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
    },
  );
  if (!response.ok) return [STUN];
  const { iceServers } = (await response.json()) as { iceServers: IceServer[] | IceServer };
  return [STUN, ...[iceServers].flat().map(reachable)].filter((s) => [s.urls].flat().length);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("origin");
    const allowed = env.ALLOWED_ORIGINS?.split(",").map((o) => o.trim());
    if (allowed && (!origin || !allowed.includes(origin))) return reply(request, 403);
    if (request.method === "OPTIONS") return reply(request, 204);
    const [, root, share] = new URL(request.url).pathname.split("/");
    if (root !== "shares" || !ID.test(share ?? "")) return reply(request, 404);
    return env.SHARES.get(env.SHARES.idFromName(share)).fetch(request);
  },
};

/**
 * One share: its host's token, and its pending offers and answers, keyed by guest.
 * `PUT /shares/:share` claims it (host), `GET /shares/:share/ice` (either side),
 * `PUT /shares/:share/offers/:guest` (guest), `GET /shares/:share/offers` (host, takes the oldest),
 * `PUT /shares/:share/answers/:guest` (host), `GET /shares/:share/answers/:guest` (guest).
 */
export class Share {
  private storage: Storage;
  private env: Env;
  private ttl: number;

  constructor(state: { storage: Storage }, env: Env) {
    this.storage = state.storage;
    this.env = env;
    this.ttl = Number(env.SHARE_TTL_MS ?? 5 * 60_000);
  }

  async fetch(request: Request): Promise<Response> {
    const [, , , kind, guest] = new URL(request.url).pathname.split("/");
    const token = request.headers.get(HOST_HEADER);
    let host = await this.storage.get<Host>("host");
    if (host && Date.now() - host.at >= this.ttl) {
      await this.storage.delete("host");
      host = undefined;
    }
    const isHost = !!host && host.token === token;
    if (kind === undefined && request.method === "PUT") {
      if (!token || !ID.test(token) || (host && !isHost)) return reply(request, 403);
      await this.touch({ token, at: Date.now(), minted: host?.minted ?? 0 });
      return reply(request, 204);
    }
    if (!host) return reply(request, 404);
    if (kind === "ice" && request.method === "GET") {
      if (host.minted >= MAX_MINTS) return reply(request, 429);
      host = { ...host, minted: host.minted + 1 };
      await this.storage.put("host", host);
      const body = JSON.stringify({ iceServers: await iceServers(this.env) });
      return reply(request, 200, body, "application/json");
    }
    if (kind !== "offers" && kind !== "answers") return reply(request, 404);
    if (guest !== undefined && !ID.test(guest)) return reply(request, 404);
    const hostSide = (kind === "offers") === (request.method === "GET");
    if (hostSide && !isHost) return reply(request, 403);
    if (isHost) await this.touch({ ...host, at: Date.now() });
    if (request.method === "PUT" && guest) {
      const sdp = await request.text();
      if (sdp.length > MAX_SDP) return reply(request, 413);
      await this.storage.put(`${kind}:${guest}`, { sdp, at: Date.now() } satisfies Slot);
      await this.storage.setAlarm(Date.now() + this.ttl);
      return reply(request, 204);
    }
    if (request.method !== "GET") return reply(request, 405);
    let slots: Map<string, Slot>;
    if (guest) {
      const slot = await this.storage.get<Slot>(`${kind}:${guest}`);
      slots = new Map(slot ? [[`${kind}:${guest}`, slot]] : []);
    } else if (kind === "offers") {
      slots = await this.storage.list<Slot>({ prefix: "offers:" });
    } else {
      return reply(request, 404);
    }
    const live = (await this.expire(slots)).sort(([, a], [, b]) => a.at - b.at);
    if (!live.length) return reply(request, 204);
    const [key, slot] = live[0];
    await this.storage.delete(key);
    return reply(
      request,
      200,
      JSON.stringify({ guest: key.slice(kind.length + 1), sdp: slot.sdp }),
      "application/json",
    );
  }

  async alarm(): Promise<void> {
    for (const prefix of ["offers:", "answers:"]) {
      await this.expire(await this.storage.list<Slot>({ prefix }));
    }
    const host = await this.storage.get<Host>("host");
    if (host && Date.now() - host.at >= this.ttl) await this.storage.delete("host");
    else if (host) await this.storage.setAlarm(host.at + this.ttl);
  }

  private async touch(host: Host): Promise<void> {
    await this.storage.put("host", host);
    await this.storage.setAlarm(Date.now() + this.ttl);
  }

  private async expire(slots: Map<string, Slot>): Promise<[string, Slot][]> {
    const live: [string, Slot][] = [];
    for (const [key, slot] of slots) {
      if (Date.now() - slot.at < this.ttl) live.push([key, slot]);
      else await this.storage.delete(key);
    }
    return live;
  }
}
