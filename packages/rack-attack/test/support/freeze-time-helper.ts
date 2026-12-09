import { travel, travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";

export async function freeze<T>(time: Time, block: () => Promise<T>): Promise<T> {
  travelTo(time);
  try {
    return await block();
  } finally {
    travelBack();
  }
}

export async function timeTravel<T>(time: Time | number, block: () => Promise<T>): Promise<T> {
  if (typeof time === "number") travel(time, { withUsec: true });
  else travelTo(time);
  try {
    return await block();
  } finally {
    travelBack();
  }
}

export async function withinSamePeriod<T>(block: () => Promise<T>): Promise<T> {
  return await freeze(Time.now(), block);
}
