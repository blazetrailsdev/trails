/**
 * The playground's share signaling (RFC 0270): it relays one SDP offer and one
 * answer per guest of a share, and forgets each once it is read or once
 * `SHARE_TTL_MS` passes. It never sees an app request or response: those go
 * peer to peer over the data channel. `/ice` answers the ICE servers, with TURN
 * credentials minted from the Cloudflare Calls TURN key, which stays a secret.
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
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

type Slot = { sdp: string; at: number };

const STUN = { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] };
const TURN_TTL_SECONDS = 2 * 60 * 60;
const MAX_SDP = 64 * 1024;
const ID = /^[A-Za-z0-9_-]{8,64}$/;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, PUT, OPTIONS",
  "access-control-allow-headers": "content-type",
};

function reply(status: number, body: BodyInit | null = null, type = "text/plain"): Response {
  return new Response(body, {
    status,
    headers: body == null ? CORS : { ...CORS, "content-type": type },
  });
}

async function iceServers(env: Env): Promise<unknown[]> {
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
  const { iceServers } = (await response.json()) as { iceServers: unknown[] | unknown };
  return [STUN, ...[iceServers].flat()];
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return reply(204);
    const url = new URL(request.url);
    if (url.pathname === "/ice" && request.method === "GET") {
      return reply(200, JSON.stringify({ iceServers: await iceServers(env) }), "application/json");
    }
    const [, root, share] = url.pathname.split("/");
    if (root !== "shares" || !ID.test(share ?? "")) return reply(404);
    return env.SHARES.get(env.SHARES.idFromName(share)).fetch(request);
  },
};

/**
 * One share's pending offers and answers, keyed by guest:
 * `PUT /shares/:share/offers/:guest` (guest), `GET /shares/:share/offers` (host, takes the oldest),
 * `PUT /shares/:share/answers/:guest` (host), `GET /shares/:share/answers/:guest` (guest).
 */
export class Share {
  private storage: Storage;
  private ttl: number;

  constructor(state: { storage: Storage }, env: Env) {
    this.storage = state.storage;
    this.ttl = Number(env.SHARE_TTL_MS ?? 5 * 60_000);
  }

  async fetch(request: Request): Promise<Response> {
    const [, , , kind, guest] = new URL(request.url).pathname.split("/");
    if (kind !== "offers" && kind !== "answers") return reply(404);
    if (guest !== undefined && !ID.test(guest)) return reply(404);
    if (request.method === "PUT" && guest) {
      const sdp = await request.text();
      if (sdp.length > MAX_SDP) return reply(413);
      await this.storage.put(`${kind}:${guest}`, { sdp, at: Date.now() } satisfies Slot);
      await this.storage.setAlarm(Date.now() + this.ttl);
      return reply(204);
    }
    if (request.method !== "GET") return reply(405);
    if (kind === "answers" && !guest) return reply(404);
    const slots = await this.storage.list<Slot>({
      prefix: guest ? `${kind}:${guest}` : `${kind}:`,
    });
    const live = (await this.expire(slots)).sort(([, a], [, b]) => a.at - b.at);
    if (!live.length) return reply(204);
    const [key, slot] = live[0];
    await this.storage.delete(key);
    return reply(
      200,
      JSON.stringify({ guest: key.slice(kind.length + 1), sdp: slot.sdp }),
      "application/json",
    );
  }

  async alarm(): Promise<void> {
    for (const prefix of ["offers:", "answers:"]) {
      await this.expire(await this.storage.list<Slot>({ prefix }));
    }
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
