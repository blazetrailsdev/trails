import { TabSocket } from "./tab-socket.ts";

const { adapters } = await import("@rails/actioncable/src");
adapters.WebSocket = TabSocket as unknown as typeof WebSocket;
await import("@hotwired/turbo-rails");
