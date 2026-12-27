import type { Base } from "@blazetrails/activerecord";
import Car from "./car.js";
import { Lamp } from "./lamp.js";
import { Switch } from "./switch.js";
import { Tanker } from "./tanker.js";
import { Truck } from "./truck.js";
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
export const isHonking = car.isState("honking") || car.isState("parked");
export const fireHonk = car.fireStateEvent("honk");
export const fireIgnite = car.fireStateEvent("ignite");
export const carStateName = car.stateName;

const toggle = new Switch();
export const level = toggle.level;
export const isAlarmActive = toggle.isAlarmActive();
export const enableAlarm = toggle.enableAlarm();

export const dimBang = new Lamp().dimBang();
export const canDim = new Lamp().canDim();

export function unknownNames(): unknown[] {
  // @ts-expect-error no such state
  const state = car.isState("flying");
  // @ts-expect-error no such event
  const event = car.fireStateEvent("fly");
  return [state, event];
}

export function honkGuard(): boolean {
  // @ts-expect-error a promise is always truthy
  if (car.canDrift()) return true;
  return false;
}

const tanker = new Tanker();
export const leak = tanker.leak();
export const isLeaking =
  tanker.isLeaking() || tanker.isStatus("leaking") || tanker.isStatus("empty");
export const isAlarmMuted = tanker.isAlarmMuted();
export const muteAlarm = tanker.muteAlarm();
export const reopened: [
  "isState" extends keyof Tanker ? true : false,
  "isMuted" extends keyof Tanker ? true : false,
  "alarmStateEvent" extends keyof Tanker ? true : false,
  "statusEvent" extends keyof Tanker ? true : false,
] = [false, false, false, true];

export const humanStateName = Vehicle.humanStateName("parked");
export const humanStateEventName =
  Car.humanStateEventName("honk") + Car.humanStateEventName("park");
export const humanStatusName = Tanker.humanStatusName("leaking") + Tanker.humanStatusName("empty");
export const writtenName = WrittenVehicle.humanStateName("stalled");
export const withState = Vehicle.withState("parked");
export const withStates = Vehicle.withStates("parked", ["idling", "stalled"]);
export const withoutState = Vehicle.where({}).withoutState("parked").withoutStates("idling");
export const carWithState = Car.withState("honking", "parked");
export const carRelation = Car.where({}).withState("honking");
export const writtenWithState = WrittenVehicle.withState("first_gear");
export const withAlarms = Truck.withAlarms("off");
export const withoutAlarmState = Tanker.withoutAlarmState("muted", "off");
export const ownWithoutStatuses = Truck.withoutStatuses("anything");
export const inheritedWithoutStatuses = Tanker.withoutStatuses("anything");

export function unknownClassNames(): unknown[] {
  return [
    // @ts-expect-error no such state
    Vehicle.humanStateName("flying"),
    // @ts-expect-error no such event
    Vehicle.humanStateEventName("fly"),
    // @ts-expect-error no such state
    Vehicle.withState("flying"),
    // @ts-expect-error no such state
    Vehicle.where({}).withoutStates("flying"),
    // @ts-expect-error no such state
    WrittenVehicle.withState("flying"),
    // @ts-expect-error the plural is alarms
    Truck.withAlarmStates("off"),
  ];
}
