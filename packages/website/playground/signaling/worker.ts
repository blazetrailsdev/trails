/**
 * Share signaling (RFC 0270): relays one SDP offer and answer per guest and
 * forgets each once read or after `SHARE_TTL_MS`. Only the claiming host's
 * token reads offers and writes answers; a claimed id is never claimed again.
 *
 * Each `<share>.<SHARE_DOMAIN>` is an origin of its own, where the Worker serves
 * the playground build at `PLAYGROUND_URL`: Pages takes no wildcard domain.
 */
interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(options: { prefix: string }): Promise<Map<string, T>>;
  setAlarm(at: number): Promise<void>;
  getAlarm(): Promise<number | null>;
}

interface Namespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

interface Env {
  SHARES: Namespace;
  SHARE_TTL_MS?: string;
  ALLOWED_ORIGINS?: string;
  SHARE_DOMAIN?: string;
  PLAYGROUND_URL?: string;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

type Slot = { sdp: string; at: number };
type Host = { token: string; at: number; window: number; minted: number };
type IceServer = { urls: string | string[] };

const STUN = { urls: "stun:stun.cloudflare.com:3478" };
const TURN_TTL_SECONDS = 2 * 60 * 60;
const MINTS_PER_MINUTE = 30;
const CLAIM_TTL = 30 * 24 * 60 * 60_000;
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

/** An `https://*.example.com` entry admits an origin one label below `example.com`. */
function admits(entry: string, origin: string): boolean {
  const [before, after] = entry.trim().split("*");
  if (after === undefined) return before === origin;
  const label = origin.slice(before.length, -after.length);
  return origin === `${before}${label}${after}` && /^[a-z0-9-]+$/.test(label);
}

async function playground(request: Request, url: URL, root: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response(null, { status: 405 });
  const target = new URL(url.pathname + url.search, root);
  if (!target.href.startsWith(root)) return new Response(null, { status: 404 });
  return fetch(target, { method: request.method });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (env.SHARE_DOMAIN && env.PLAYGROUND_URL && url.hostname.endsWith(`.${env.SHARE_DOMAIN}`)) {
      return playground(request, url, env.PLAYGROUND_URL);
    }
    const origin = request.headers.get("origin");
    const allowed = env.ALLOWED_ORIGINS?.split(",");
    if (allowed && (!origin || !allowed.some((entry) => admits(entry, origin)))) {
      return reply(request, 403);
    }
    if (request.method === "OPTIONS") return reply(request, 204);
    const [, root, share] = url.pathname.split("/");
    if (root !== "shares" || !ID.test(share ?? "")) return reply(request, 404);
    return env.SHARES.get(env.SHARES.idFromName(share)).fetch(request);
  },
};

/** One share: `PUT /`, `GET ice`, `PUT|GET offers[/:guest]`, `PUT|GET answers/:guest`. */
export class Share {
  private storage: Storage;
  private ttl: number;

  constructor(
    state: { storage: Storage },
    private env: Env,
  ) {
    this.storage = state.storage;
    this.ttl = Number(env.SHARE_TTL_MS ?? 5 * 60_000);
  }

  async fetch(request: Request): Promise<Response> {
    const [, , , kind, guest] = new URL(request.url).pathname.split("/");
    const token = request.headers.get(HOST_HEADER);
    let host = await this.storage.get<Host>("host");
    const isHost = !!host && host.token === token;
    if (kind === undefined && request.method === "PUT") {
      if (!token || !ID.test(token) || (host && !isHost)) return reply(request, 403);
      await this.touch(host ?? { token, at: Date.now(), window: Date.now(), minted: 0 });
      return reply(request, 204);
    }
    if (!host || (!isHost && Date.now() - host.at >= this.ttl)) return reply(request, 404);
    if (kind === "ice" && request.method === "GET") {
      if (Date.now() - host.window >= 60_000) host = { ...host, window: Date.now(), minted: 0 };
      if (host.minted >= MINTS_PER_MINUTE) return reply(request, 429);
      host = { ...host, minted: host.minted + 1 };
      await this.storage.put("host", host);
      const body = JSON.stringify({ iceServers: await iceServers(this.env) });
      return reply(request, 200, body, "application/json");
    }
    if (kind !== "offers" && kind !== "answers") return reply(request, 404);
    if (guest !== undefined && !ID.test(guest)) return reply(request, 404);
    const hostSide = (kind === "offers") === (request.method === "GET");
    if (hostSide && !isHost) return reply(request, 403);
    if (isHost) await this.touch(host);
    if (request.method === "PUT" && guest) {
      const sdp = await request.text();
      if (sdp.length > MAX_SDP) return reply(request, 413);
      await this.storage.put(`${kind}:${guest}`, { sdp, at: Date.now() } satisfies Slot);
      await this.schedule();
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
    let left = 0;
    for (const prefix of ["offers:", "answers:"]) {
      left += (await this.expire(await this.storage.list<Slot>({ prefix }))).length;
    }
    const host = await this.storage.get<Host>("host");
    if (left) await this.storage.setAlarm(Date.now() + this.ttl);
    else if (host && Date.now() - host.at >= CLAIM_TTL) await this.storage.delete("host");
    else if (host) await this.storage.setAlarm(host.at + CLAIM_TTL);
  }

  private async touch(host: Host): Promise<void> {
    await this.storage.put("host", { ...host, at: Date.now() });
    await this.schedule();
  }

  private async schedule(): Promise<void> {
    const at = await this.storage.getAlarm();
    if (at === null || at > Date.now() + this.ttl)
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
