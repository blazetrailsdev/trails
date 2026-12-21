import {
  type Exchange,
  type SocketFrame,
  gathered,
  iceServers,
  receive,
  send,
  sendSocket,
  shareOrigin,
  signaling,
} from "../share/frames.ts";

type Guest = { pc: RTCPeerConnection; channel: RTCDataChannel | null; since: Date };
type Answer = {
  status: number;
  headers: [string, string][];
  body: ArrayBuffer | Uint8Array | string | null;
};

const base = import.meta.env.BASE_URL;
const ANSWER_TIMEOUT = 30_000;
const HTML = [["content-type", "text/html; charset=utf-8"]] as [string, string][];

/** The host half of **Share app** (RFC 0270): answers guests and serves their requests from the runtime. */
export function shareApp(tab: string, runtime: () => Window | null | undefined): void {
  const button = document.getElementById("share-app") as HTMLButtonElement;
  const dialog = document.getElementById("share-dialog") as HTMLDialogElement;
  const link = document.getElementById("share-link") as HTMLInputElement;
  const list = document.getElementById("share-guests")!;
  const sample = shareOrigin(crypto.randomUUID());
  if (!signaling || !sample || sample === location.origin) return;
  button.hidden = false;
  document.getElementById("popout")!.title += ". For other computers, use Share app";

  let share: string | null = null;
  let token = "";
  let origin = "";
  let poll: ReturnType<typeof setInterval> | null = null;
  const guests = new Map<string, Guest>();
  const sockets = new Map<string, MessagePort>();
  const runtimes = new Map<string, { frame: Window; end: () => void }>();
  const hostHeaders = () => ({ "x-share-host": token });

  const render = () => {
    const open = [...guests].filter(([, g]) => g.channel?.readyState === "open");
    list.textContent = open.length
      ? `Connected: ${open.map(([id, g]) => `guest ${id.slice(0, 8)} (since ${g.since.toLocaleTimeString()})`).join(", ")}`
      : "No one is connected.";
    button.textContent = open.length ? `Sharing (${open.length})` : "Share app";
  };

  const closeSockets = (prefix: string) => {
    for (const [socket, port] of sockets) {
      if (!socket.startsWith(prefix)) continue;
      port.postMessage({ type: "close", code: 1000, reason: "" });
      port.close();
      sockets.delete(socket);
      runtimes.delete(socket);
    }
  };

  const drop = (id: string) => {
    const guest = guests.get(id);
    if (!guest) return;
    guests.delete(id);
    closeSockets(`${id}:`);
    if (guest.channel?.readyState === "open") guest.channel.send(JSON.stringify({ t: "end" }));
    guest.pc.close();
    render();
  };

  const end = () => {
    if (poll) clearInterval(poll);
    poll = null;
    share = null;
    link.value = "";
    for (const id of [...guests.keys()]) drop(id);
  };

  const local = (url: URL, key: string) => {
    const at = new RegExp(`^${base}(preview|rt)/${key}(?=/|$)`).exec(url.pathname);
    if (url.origin !== origin || !at) return null;
    return `${location.origin}${base}${at[1]}/${tab}${url.pathname.slice(at[0].length)}${url.search}`;
  };

  const allowed = (href: string) => {
    let path: string;
    try {
      path = decodeURIComponent(new URL(href).pathname);
    } catch {
      return false;
    }
    if (path.includes("\\") || /\/\.{1,2}(\/|$)/.test(path)) return false;
    path = path.replace(/\/{2,}/g, "/");
    const preview = `${base}preview/${tab}`;
    if (path === preview || path.startsWith(`${preview}/`)) {
      return !/^\/trails(\/|$)/i.test(path.slice(preview.length));
    }
    return new RegExp(`^${base}rt/${tab}/\\d+/(pkg/|vfs/app/javascript/)`).test(path);
  };

  const outward = (text: string, key: string) =>
    text
      .replaceAll(`${location.origin}${base}`, `${origin}${base}`)
      .replaceAll(`${base}preview/${tab}`, `${base}preview/${key}`)
      .replaceAll(`${base}rt/${tab}/`, `${base}rt/${key}/`);

  const inward = (text: string, key: string) =>
    text
      .replaceAll(`${base}preview/${key}`, `${base}preview/${tab}`)
      .replaceAll(`${base}rt/${key}/`, `${base}rt/${tab}/`)
      .replaceAll(origin, location.origin);

  const ask = (frame: Window, message: Record<string, unknown>) => {
    const port = new MessageChannel();
    return new Promise<Answer | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), ANSWER_TIMEOUT);
      port.port1.onmessage = (event: MessageEvent<Answer>) => {
        clearTimeout(timer);
        resolve(event.data);
      };
      frame.postMessage(message, location.origin, [port.port2]);
    });
  };

  const connect = (guest: string, channel: RTCDataChannel, request: Exchange) => {
    const socket = `${guest}:${request.id}`;
    const reply = (frame: SocketFrame) => {
      if (channel.readyState !== "open") return;
      try {
        sendSocket(channel, { t: "wsf", id: request.id, frame });
      } catch {
        drop(guest);
      }
    };
    if (request.t === "wsf") {
      const port = sockets.get(socket);
      if (!port) return;
      const held = runtimes.get(socket);
      if (held && held.frame !== runtime()) return held.end();
      if (request.frame.type === "message" && typeof request.frame.data === "string") {
        port.postMessage(request.frame);
      } else if (request.frame.type === "close") {
        port.postMessage(request.frame);
        sockets.delete(socket);
        runtimes.delete(socket);
      }
      return;
    }
    if (request.t !== "ws") return;
    const refuse = () => reply({ type: "close", code: 1006, reason: "" });
    if (sockets.has(socket) || !URL.canParse(request.url)) return refuse();
    const target = new URL(request.url);
    if (target.protocol !== "ws:" && target.protocol !== "wss:") return refuse();
    target.protocol = target.protocol === "wss:" ? "https:" : "http:";
    const key = `s-${guest}`;
    const url = local(target, key);
    const frame = runtime();
    for (const held of [...runtimes.values()]) {
      if (held.frame !== frame) held.end();
    }
    if (!url || !allowed(url) || !frame) return refuse();
    const port = new MessageChannel();
    sockets.set(socket, port.port1);
    runtimes.set(socket, {
      frame,
      end: () => {
        sockets.delete(socket);
        runtimes.delete(socket);
        port.port1.close();
        reply({ type: "close", code: 1006, reason: "The app restarted." });
      },
    });
    port.port1.onmessage = (event: MessageEvent<SocketFrame>) => {
      if (event.data.type === "close") {
        sockets.delete(socket);
        runtimes.delete(socket);
      }
      reply(event.data);
    };
    port.port1.addEventListener("close", () => {
      if (sockets.get(socket) === port.port1) runtimes.get(socket)?.end();
    });
    frame.postMessage(
      { type: "host:socket", url, protocols: request.protocols, guest },
      location.origin,
      [port.port2],
    );
  };

  const forward = async (guest: string, channel: RTCDataChannel, request: Exchange) => {
    if (request.t === "ws" || request.t === "wsf") return connect(guest, channel, request);
    if (request.t !== "req") return;
    const key = `s-${guest}`;
    const reply = (status: number, headers: [string, string][], body: Uint8Array | null) =>
      send(channel, { t: "res", id: request.id, status, headers }, body);
    const url = local(new URL(request.url), key);
    if (!url || !allowed(url)) {
      return reply(403, HTML, encode("<p>The host does not share this page.</p>"));
    }
    const frame = runtime();
    const answer = frame
      ? await ask(frame, {
          type: "host:request",
          method: request.method,
          url,
          headers: request.headers
            .filter(([name]) => name.toLowerCase() !== "cookie")
            .map(([name, value]): [string, string] =>
              /^(origin|referer)$/i.test(name) ? [name, inward(value, key)] : [name, value],
            ),
          body: request.body?.slice().buffer ?? null,
          guest,
        })
      : null;
    if (!answer)
      return reply(504, HTML, encode("<p>The app did not answer; reload in a moment.</p>"));
    const textual = answer.headers.some(
      ([name, value]) =>
        name.toLowerCase() === "content-type" &&
        /^(text\/|application\/(javascript|json))/.test(value),
    );
    const headers = answer.headers
      .filter(([name]) => !textual || name.toLowerCase() !== "content-length")
      .map(([name, value]): [string, string] =>
        name.toLowerCase() === "location" ? [name, outward(value, key)] : [name, value],
      );
    let body =
      typeof answer.body === "string"
        ? encode(answer.body)
        : answer.body && new Uint8Array(answer.body);
    if (body && textual) body = encode(outward(new TextDecoder().decode(body), key));
    return reply(answer.status, headers, body);
  };

  const accept = async (current: string, id: string, sdp: string) => {
    const servers = await iceServers(current);
    if (share !== current) return;
    drop(id);
    const pc = new RTCPeerConnection({ iceServers: servers });
    const guest: Guest = { pc, channel: null, since: new Date() };
    guests.set(id, guest);
    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") drop(id);
    });
    pc.addEventListener("datachannel", ({ channel }) => {
      guest.channel = channel;
      receive(
        channel,
        (request) => {
          forward(id, channel, request).catch(() => drop(id));
        },
        () => drop(id),
      );
      channel.addEventListener("open", render);
      channel.addEventListener("close", () => drop(id));
      render();
    });
    try {
      await pc.setRemoteDescription(JSON.parse(sdp) as RTCSessionDescriptionInit);
      await pc.setLocalDescription(await pc.createAnswer());
      await fetch(`${signaling}/shares/${current}/answers/${id}`, {
        method: "PUT",
        headers: hostHeaders(),
        body: await gathered(pc),
      });
    } catch (e) {
      drop(id);
      throw e;
    }
  };

  const check = async () => {
    const current = share;
    if (!current) return;
    const response = await fetch(`${signaling}/shares/${current}/offers`, {
      headers: hostHeaders(),
    });
    if (response.status !== 200) return;
    const offer = (await response.json()) as { guest: string; sdp: string };
    await accept(current, offer.guest, offer.sdp);
  };

  const begin = async () => {
    const current = crypto.randomUUID();
    token = crypto.randomUUID();
    const claimed = await fetch(`${signaling}/shares/${current}`, {
      method: "PUT",
      headers: hostHeaders(),
    });
    if (!claimed.ok) throw new Error(`the signaling service refused the share: ${claimed.status}`);
    share = current;
    origin = shareOrigin(current)!;
    const url = new URL(`${base}share.html`, origin);
    url.search = new URLSearchParams({ share: current }).toString();
    link.value = url.href;
    poll = setInterval(() => {
      const frame = runtime();
      for (const held of [...runtimes.values()]) {
        if (held.frame !== frame) held.end();
      }
      check().catch((e: unknown) => console.warn("share signaling:", e));
    }, 1500);
  };

  button.onclick = () => {
    render();
    dialog.showModal();
    (share ? Promise.resolve() : begin()).then(
      () => link.select(),
      (e: unknown) => {
        list.textContent = `Could not start the share: ${e instanceof Error ? e.message : String(e)}`;
      },
    );
  };
  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "end") end();
    render();
  });
  addEventListener("pagehide", end);
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
