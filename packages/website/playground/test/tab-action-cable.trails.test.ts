import { describe, expect, it, vi } from "vitest";
import { ClientSocket } from "@blazetrails/actioncable/connection/client-socket.js";
import { WebSocket } from "@blazetrails/actioncable/connection/web-socket.js";
import {
  TAB_PORT_HEADER,
  refuseUpgrade,
  seatPort,
} from "@blazetrails/browser-runtime/websocket-driver.ts";
import { TabSocket } from "@blazetrails/browser-runtime/tab-socket.ts";

vi.mock(
  "../../../actioncable/node_modules/websocket-driver/lib/websocket/driver.js",
  () => import("@blazetrails/browser-runtime/websocket-driver.ts"),
);

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

function upgradeEnv(port: MessagePort, protocols: string[], id = seatPort(port)) {
  return {
    REQUEST_METHOD: "GET",
    HTTP_HOST: "localhost",
    REQUEST_URI: "/preview/0/cable",
    HTTP_CONNECTION: "Upgrade",
    HTTP_UPGRADE: "websocket",
    HTTP_SEC_WEBSOCKET_PROTOCOL: protocols.join(", "),
    [`HTTP_${TAB_PORT_HEADER.toUpperCase().replaceAll("-", "_")}`]: id,
  };
}

function pair() {
  const events: unknown[][] = [];
  const target = {
    onOpen: () => events.push(["open"]),
    onMessage: (data: unknown) => events.push(["message", data]),
    onError: (message: string) => events.push(["error", message]),
    onClose: (reason: string, code: number) => events.push(["close", reason, code]),
  };
  let server: WebSocket | null = null;
  const client = new TabSocket(
    "ws://localhost/preview/0/cable",
    ["actioncable-v1-json", "actioncable-unsupported"],
    (port, _url, protocols) => {
      server = new WebSocket(upgradeEnv(port, protocols), target, null);
    },
  );
  return { client, server: server!, events };
}

describe("tab Action Cable transport", () => {
  it("is possible only for an upgrade the runtime seated a port for", () => {
    const target = { onOpen() {}, onMessage() {}, onError() {}, onClose() {} };
    const plain = { REQUEST_METHOD: "GET", HTTP_CONNECTION: "Upgrade", HTTP_UPGRADE: "websocket" };
    expect(new WebSocket(plain, target, null).isPossible()).toBeNull();
    const { port1 } = new MessageChannel();
    const socket = new WebSocket(upgradeEnv(port1, []), target, null);
    expect(socket.isPossible()).toBeInstanceOf(ClientSocket);
    port1.close();
  });

  it("opens, negotiates the protocol and carries messages both ways", async () => {
    const { client, server, events } = pair();
    const received: unknown[] = [];
    client.onmessage = (e) => received.push((e as MessageEvent).data);
    expect(server.rackResponse()).toEqual([-1, {}, []]);
    expect(server.isAlive()).toBe(true);
    expect(server.protocol).toBe("actioncable-v1-json");
    await tick();
    expect(client.readyState).toBe(TabSocket.OPEN);
    expect(client.protocol).toBe("actioncable-v1-json");

    expect(server.transmit('{"type":"welcome"}')).toBe(true);
    client.send('{"command":"subscribe"}');
    await tick();
    expect(received).toEqual(['{"type":"welcome"}']);
    expect(events).toEqual([["open"], ["message", '{"command":"subscribe"}']]);
  });

  it("closes both ends through the closing handshake when the server closes", async () => {
    const { client, server, events } = pair();
    let closed: CloseEvent | null = null;
    client.onclose = (e) => (closed = e as CloseEvent);
    server.rackResponse();
    expect(() => server.close(1001)).toThrow(
      "Failed to execute 'close' on WebSocket: The code must be either 1000, or between 3000 and 4999. 1001 is neither.",
    );
    expect(server.close(1000, "bye")).toBe(true);
    expect(server.isAlive()).toBe(false);
    expect(server.transmit("late")).toBe(false);
    await tick();
    expect(client.readyState).toBe(TabSocket.CLOSED);
    expect(closed!.reason).toBe("bye");
    expect(events.at(-1)).toEqual(["close", "bye", 1000]);
    expect(server.close()).toBe(false);
  });

  it("tells the server when the client closes, and fires onclose asynchronously", async () => {
    const { client, server, events } = pair();
    server.rackResponse();
    await tick();
    let closed = false;
    client.onclose = () => (closed = true);
    expect(() => client.close(1001)).toThrow(DOMException);
    client.close(1000, "leaving");
    expect(client.readyState).toBe(TabSocket.CLOSING);
    expect(closed).toBe(false);
    await tick();
    expect(server.isAlive()).toBe(false);
    expect(events.at(-1)).toEqual(["close", "leaving", 1000]);
    expect(closed).toBe(true);
  });

  it("fails the client's handshake when the app refuses the upgrade", async () => {
    const closes: unknown[] = [];
    const target = { onOpen() {}, onMessage() {}, onError() {}, onClose: () => closes.push(1) };
    let id = "";
    const client = new TabSocket("ws://localhost/preview/0/cable", [], (port) => {
      id = seatPort(port);
      new WebSocket(upgradeEnv(port, [], id), target, null);
    });
    const seen: string[] = [];
    client.onerror = () => seen.push("error");
    client.onclose = (e) => seen.push(`close ${(e as CloseEvent).code}`);
    refuseUpgrade(id);
    await tick();
    expect(client.readyState).toBe(TabSocket.CLOSED);
    expect(seen).toEqual(["error", "close 1006"]);
    expect(closes).toEqual([]);
  });

  it("delivers a message transmitted before the driver starts once it opens", async () => {
    const { client, server } = pair();
    const received: unknown[] = [];
    client.onmessage = (e) => received.push((e as MessageEvent).data);
    expect(server.transmit("early")).toBe(true);
    server.rackResponse();
    await tick();
    expect(received).toEqual(["early"]);
  });
});
