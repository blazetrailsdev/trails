import "./core.js";
import "./actionview.js";
import "./activerecord.js";
import { Kaminari as KaminariSeat } from "./namespaces.js";
import { VERSION } from "./version.js";

export const Kaminari = Object.assign(KaminariSeat, { VERSION });
