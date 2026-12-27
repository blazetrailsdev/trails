import type { Base } from "@blazetrails/activerecord";
import Car from "./car.js";
import { Switch } from "./switch.js";
import { Vehicle } from "./vehicle.js";
import { WrittenVehicle } from "./written-vehicle.js";

type Generated<T> = Omit<T, keyof Base | "constructor">;
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Own<T> = { [K in keyof Generated<T>]: Generated<T>[K] };
export const sameMembers: Equal<Own<Vehicle>, Own<WrittenVehicle>> = true;
export const memberCount: "shiftUpBang" extends keyof Vehicle ? true : false = true;

const car = new Car();
export const honk = car.honk();
export const canDrift = car.canDrift();
export const isDrifting = car.isDrifting();
export const carStateName = car.stateName;

const toggle = new Switch();
export const level = toggle.level;
export const isAlarmActive = toggle.isAlarmActive();
export const enableAlarm = toggle.enableAlarm();

export function honkGuard(): boolean {
  // @ts-expect-error a promise is always truthy
  if (car.canDrift()) return true;
  return false;
}
