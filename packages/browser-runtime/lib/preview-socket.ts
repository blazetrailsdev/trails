import "./preview-fetch.ts";
import { TabSocket } from "./tab-socket.ts";

globalThis.WebSocket = TabSocket as unknown as typeof WebSocket;
