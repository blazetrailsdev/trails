// @ts-expect-error -- npm openid ships no types for its HTTP module
import http from "openid/http.js";
import { Utils } from "@blazetrails/rack";

export interface HTTPResponse {
  code: number;
  headers: Record<string, string>;
  body: string;
}

export interface Fetcher {
  fetch(url: string, body?: string | null, headers?: object | null): Promise<HTTPResponse>;
}

type Callback = (body: unknown, headers?: Record<string, string>, code?: number) => void;

let fetcher: Fetcher | null = null;

export function setFetcher(value: Fetcher): void {
  fetcher = value;
}

function fetch(url: string, body: string | null, callback: Callback): void {
  if (fetcher == null) throw new Error("no fetcher set");
  fetcher.fetch(url, body).then((res) => callback(res.body, res.headers, res.code), callback);
}

http.get = (url: string, _params: unknown, callback: Callback) => fetch(url, null, callback);
http.post = (url: string, data: Record<string, string>, callback: Callback) =>
  fetch(url, Utils.buildQuery(data), callback);
