/* global __ENV, open */
import ws from "k6/ws";
import http from "k6/http";
import papaparse from "https://jslib.k6.io/papaparse/5.1.1/index.js";
import { SharedArray } from "k6/data";

const turboSignedStreamNames = [
  "InJvb21zIg==--54acd827f0a7db144c75316a9fc488c0a949f9635b1e47956ce1bd9d1cf2c41d",
  "IloybGtPaTh2WTJoaGRDOVZjMlZ5THpFOnJvb21zIg==--6f84439e8c25bc282a90270887477c4e59c6cde8ffd027ced42f86229a418fd5",
];
const roomMessagesSignedStreamName =
  "IloybGtPaTh2WTJoaGRDOVNiMjl0Y3pvNlEyeHZjMlZrTHpFOm1lc3NhZ2VzIg==--c223ce353a66c50bfede1ab071b3e15d881b01102f77cfa5afa36cd856e1a61b";

const dummyCookies = new SharedArray("another data name", function () {
  return papaparse.parse(open("cookies.txt"), { header: false }).data;
});

const host = __ENV.HOST == "localhost" ? "host.docker.internal" : __ENV.HOST;
const port = __ENV.PORT ? `:${__ENV.PORT}` : "";
const users = parseInt(__ENV.USERS);

export const options = {
  discardResponseBodies: true,
  scenarios: {
    sockets: {
      executor: "constant-arrival-rate",
      duration: "60s",
      rate: Math.ceil(users / 3.0),
      timeUnit: "1s",
      preAllocatedVUs: users,
      env: { SCENARIO: "sockets" },
      gracefulStop: "0s",
    },
    messages: {
      executor: "shared-iterations",
      iterations: 1,
      vus: 1,
      startTime: "30s",
      env: { SCENARIO: "messages" },
      gracefulStop: "0s",
    },
  },
};

export default function () {
  if (__ENV.SCENARIO == "sockets") {
    sockets();
  } else if (__ENV.SCENARIO == "messages") {
    messages();
  }
}

export function sockets() {
  const cookie = dummyCookies[Math.floor(Math.random() * parseInt(__ENV.USERS))][0];
  const url = `ws://${host}${port}/cable`;
  const params = {
    headers: { Origin: `http://localhost`, Cookie: `session_token=${cookie}` },
  };

  ws.connect(url, params, function (socket) {
    socket.on("open", function open() {
      socket.send(
        JSON.stringify({
          command: "subscribe",
          identifier: '{"channel":"PresenceChannel", "room_id":1}',
        }),
      );
      socket.send(
        JSON.stringify({ command: "subscribe", identifier: '{"channel":"UnreadRoomsChannel"}' }),
      );
      socket.send(
        JSON.stringify({ command: "subscribe", identifier: '{"channel":"HeartbeatChannel"}' }),
      );
      socket.send(
        JSON.stringify({
          command: "subscribe",
          identifier: `{"channel":"RoomMessagesChannel", "signed_stream_name":"${roomMessagesSignedStreamName}"}`,
        }),
      );
      turboSignedStreamNames.forEach((signedStreamName) => {
        socket.send(
          JSON.stringify({
            command: "subscribe",
            identifier: `{"channel":"Turbo::StreamsChannel", "signed_stream_name":"${signedStreamName}"}`,
          }),
        );
      });

      socket.on("message", function (message) {
        if (message.includes("confirm_subscription")) {
          console.log("Subscription confirmed");
        } else if (message.includes("append")) {
          console.log("Message received");
        }
      });
    });

    socket.on("error", function (e) {
      if (e.error() != "websocket: close sent") {
        console.log("An unexpected error occurred: ", e.error());
      }
    });
  });
}

export function messages() {
  const cookie = `session_token=${dummyCookies[0][0]}`;

  const response = http.get(`http://${host}${port}/rooms/1`, {
    headers: { Cookie: cookie },
    responseType: "text",
  });
  const csrfToken = response.body.match(/<meta name="csrf-token" content="([^"]*)"/i)[1];

  const postHeaders = {
    Cookie: cookie,
    Accept: "text/vnd.turbo-stream.html, text/html, application/xhtml+xml",
  };

  const payload = {
    "message[body]": "Hello from k6",
    "message[client_message_id]": Math.random().toString(36),
    authenticity_token: csrfToken,
  };

  for (let i = 0; i < 100; i++) {
    http.post(`http://${host}${port}/rooms/1/messages`, payload, {
      headers: postHeaders,
      responseType: "text",
    });
  }
}
