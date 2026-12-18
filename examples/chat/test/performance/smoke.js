// Makes each request of the HTTP mix once; run before every measured run.
import { pageAfter, pageBefore, postMessage, roomPage, search, visitor } from "./http.js";

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: { checks: ["rate==1"], http_req_failed: ["rate==0"] },
};

export default function () {
  const v = visitor();
  roomPage(v);
  pageBefore(v);
  pageAfter(v);
  postMessage(v);
  search(v);
}
