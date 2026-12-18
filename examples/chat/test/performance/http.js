/* global __ENV, __VU, __ITER, open */
// HTTP mix for the chat benchmark. Runs unchanged against upstream Campfire on the
// same seed (seed.ts): it uses only Campfire's URLs, its session_token cookie and
// markup both apps render.
import http from "k6/http";
import { check, fail } from "k6";
import { SharedArray } from "k6/data";

// Weights, out of 100.
//  ROOM_PAGE 35: opening a room is the request every visit starts with.
//  PAGE_BEFORE 25: scrolling back through history, the commonest read after it.
//  PAGE_AFTER 10: catching up after reconnecting, rarer than scrolling back.
//  POST_MESSAGE 20: chat is write-heavy; one post per four or five reads.
//  SEARCH 10: occasional, and the most expensive query in the app.
export const MIX = { ROOM_PAGE: 35, PAGE_BEFORE: 25, PAGE_AFTER: 10, POST_MESSAGE: 20, SEARCH: 10 };

// The seed's layout (seed.ts): room 1 holds every user and 10,000 messages
// (ids 1..10000); room n+1 (n = 1..200) holds the users dividing n and 100 messages.
// User u (1..200) is a member of rooms 1 and u+1.
export const SEEDED_USERS = 200;
const ALL_HANDS_MESSAGES = 10000;
const ROOM_MESSAGES = 100;
const PAGE_SIZE = 40;
export const SEARCH_TERMS = ["deploy", "budget", "outage", "benchmark", "roadmap", "webhook"];

const cookies = new SharedArray("cookies", () =>
  open("cookies.txt")
    .split("\n")
    .filter((line) => line !== ""),
);

export const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3000";

export const options = {
  discardResponseBodies: false,
  scenarios: {
    mix: {
      executor: "constant-vus",
      vus: parseInt(__ENV.VUS || "32"),
      duration: __ENV.DURATION || "60s",
    },
  },
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
  },
};

function random(n) {
  return Math.floor(Math.random() * n);
}

export function visitor() {
  const user = 1 + random(SEEDED_USERS);
  const room = random(2) === 0 ? 1 : user + 1;
  const first = room === 1 ? 1 : ALL_HANDS_MESSAGES + (room - 2) * ROOM_MESSAGES + 1;
  const count = room === 1 ? ALL_HANDS_MESSAGES : ROOM_MESSAGES;
  return {
    room,
    first,
    count,
    params: { headers: { Cookie: `session_token=${cookies[user - 1]}` }, redirects: 0 },
  };
}

export function roomPage(v) {
  const res = http.get(`${BASE_URL}/rooms/${v.room}`, v.params);
  check(res, {
    "room page 200": (r) => r.status === 200,
    "room page is the room": (r) =>
      r.body.includes(`<meta name="current-room-id" content="${v.room}">`) &&
      r.body.includes('class="message__body"'),
  });
  if (res.status !== 200) fail(`room page ${v.room}: ${res.status}`);
  return res;
}

export function pageBefore(v) {
  const before = v.first + PAGE_SIZE + random(v.count - PAGE_SIZE);
  const res = http.get(`${BASE_URL}/rooms/${v.room}/messages?before=${before}`, v.params);
  check(res, {
    "page before 200": (r) => r.status === 200,
    "page before has messages": (r) => r.body.includes(`id="message_${before - 1}"`),
  });
}

export function pageAfter(v) {
  const after = v.first + random(v.count - PAGE_SIZE);
  const res = http.get(`${BASE_URL}/rooms/${v.room}/messages?after=${after}`, v.params);
  check(res, {
    "page after 200": (r) => r.status === 200,
    "page after has messages": (r) => r.body.includes(`id="message_${after + 1}"`),
  });
}

export function postMessage(v) {
  const page = roomPage(v);
  const token = page.html().find('meta[name="csrf-token"]').attr("content");
  const clientMessageId = `bench-${__VU}-${__ITER}-${random(1e9)}`;
  const res = http.post(
    `${BASE_URL}/rooms/${v.room}/messages`,
    {
      authenticity_token: token,
      "message[body]": `<div>benchmark message ${clientMessageId}</div>`,
      "message[client_message_id]": clientMessageId,
    },
    {
      ...v.params,
      headers: { ...v.params.headers, Accept: "text/vnd.turbo-stream.html, text/html" },
    },
  );
  check(res, {
    "post 200": (r) => r.status === 200,
    "post appends the message": (r) =>
      r.body.includes('<turbo-stream action="append"') && r.body.includes(clientMessageId),
  });
}

export function search(v) {
  const term = SEARCH_TERMS[random(SEARCH_TERMS.length)];
  const res = http.get(`${BASE_URL}/searches?q=${term}`, v.params);
  check(res, {
    "search 200": (r) => r.status === 200,
    "search finds messages": (r) =>
      r.body.includes('id="message-area"') && r.body.includes('class="message__body"'),
  });
}

export default function () {
  const v = visitor();
  const roll = random(100);
  let bound = MIX.ROOM_PAGE;
  if (roll < bound) return roomPage(v);
  if (roll < (bound += MIX.PAGE_BEFORE)) return pageBefore(v);
  if (roll < (bound += MIX.PAGE_AFTER)) return pageAfter(v);
  if (roll < bound + MIX.POST_MESSAGE) return postMessage(v);
  return search(v);
}
