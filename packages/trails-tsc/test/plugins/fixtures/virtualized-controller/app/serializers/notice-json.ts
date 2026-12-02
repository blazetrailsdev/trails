import { origin } from "notice-origin";

export interface NoticeJson {
  id: number;
  text: string;
}

export function serializeNotices(): NoticeJson[] {
  return [];
}

export function noticeOrigin() {
  return origin();
}
