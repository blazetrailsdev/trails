import { travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";

export const start = Time.utc(2023, 1, 1);

export async function freeze<T>(time: Time, block: () => T | Promise<T>): Promise<T> {
  travelTo(time);
  try {
    return await block();
  } finally {
    travelTo(start);
  }
}
