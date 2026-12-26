import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InvalidContext } from "../../../../state-machines/lib/error.js";
import "../../../lib/state-machines-rspec/index.js";
import { Vehicle } from "./models/vehicle.js";

describe("Vehicle", () => {
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("passed_inspection?", () => {
    it("is expected to be falsey", () => {
      expect(vehicle.isPassedInspection()).toBeFalsy();
    });
  });

  const crashable = () => {
    describe("crash", () => {
      describe("having passed inspection", () => {
        beforeEach(() => {
          vi.spyOn(vehicle, "isPassedInspection").mockReturnValue(true);
        });
        // PERMANENT-SKIP: upstream marks this example pending
        it.skip("keeps running", async () => {
          const initialState = vehicle.state;
          await vehicle.crashBang();

          expect(vehicle.state).toEqual(initialState);
        });
      });

      describe("not having passed inspection", () => {
        beforeEach(() => {
          vi.spyOn(vehicle, "isPassedInspection").mockReturnValue(false);
        });
        it("stalls", async () => {
          await vehicle.crashBang();
          expect(vehicle.state).toEqual("stalled");
        });
      });
    });
  };

  const speedless = () => {
    it("does not respond to speed", async () => {
      expect(() => vehicle.speed()).toThrow(InvalidContext);
    });
  };

  describe("#initialize", () => {
    describe("seatbelt_on", () => {
      it("is expected to be falsey", () => {
        expect(vehicle.seatbeltOn).toBeFalsy();
      });
    });
    describe("time_used", () => {
      it("is expected to eq 0", () => {
        expect(vehicle.timeUsed).toEqual(0);
      });
    });
    describe("auto_shop_busy", () => {
      it("is expected to be truthy", () => {
        expect(vehicle.autoShopBusy).toBeTruthy();
      });
    });
  });

  describe("#put_on_seatbelt", () => {
    it("sets seatbelt_on to true", async () => {
      vehicle.seatbeltOn = false;
      vehicle.putOnSeatbelt();

      expect(vehicle.seatbeltOn).toBeTruthy();
    });
  });

  describe("state machines", () => {
    it("is expected to have :parked, :idling, :stalled, :first_gear, :second_gear, :third_gear", async () => {
      expect(vehicle).toHaveStates(
        "parked",
        "idling",
        "stalled",
        "first_gear",
        "second_gear",
        "third_gear",
      );
    });
    it("is expected to not have :flying", async () => {
      expect(vehicle).toRejectState("flying");
    });

    it("is expected to handle :ignite when :parked", async () => {
      await expect(vehicle).toHandleEvent("ignite", { when: "parked" });
    });
    it("is expected to reject :park, :idle, :shift_up, :shift_down, :crash, :repair when :parked", async () => {
      await expect(vehicle).toRejectEvents(
        "park",
        "idle",
        "shift_up",
        "shift_down",
        "crash",
        "repair",
        { when: "parked" },
      );
    });

    it("is expected to handle :park, :shift_up, :crash when :idling", async () => {
      await expect(vehicle).toHandleEvents("park", "shift_up", "crash", { when: "idling" });
    });
    it("is expected to reject :ignite, :idle, :shift_down, :repair when :idling", async () => {
      await expect(vehicle).toRejectEvents("ignite", "idle", "shift_down", "repair", {
        when: "idling",
      });
    });

    it("is expected to handle :ignite, :repair when :stalled", async () => {
      await expect(vehicle).toHandleEvents("ignite", "repair", { when: "stalled" });
    });
    it("is expected to reject :park, :idle, :shift_up, :shift_down, :crash when :stalled", async () => {
      await expect(vehicle).toRejectEvents("park", "idle", "shift_up", "shift_down", "crash", {
        when: "stalled",
      });
    });

    it("is expected to handle :park, :idle, :shift_up, :crash when :first_gear", async () => {
      await expect(vehicle).toHandleEvents("park", "idle", "shift_up", "crash", {
        when: "first_gear",
      });
    });
    it("is expected to reject :ignite, :shift_down, :repair when :first_gear", async () => {
      await expect(vehicle).toRejectEvents("ignite", "shift_down", "repair", {
        when: "first_gear",
      });
    });

    it("is expected to handle :shift_up, :shift_down, :crash when :second_gear", async () => {
      await expect(vehicle).toHandleEvents("shift_up", "shift_down", "crash", {
        when: "second_gear",
      });
    });
    it("is expected to reject :park, :ignite, :idle, :repair when :second_gear", async () => {
      await expect(vehicle).toRejectEvents("park", "ignite", "idle", "repair", {
        when: "second_gear",
      });
    });

    it("is expected to handle :shift_down, :crash when :third_gear", async () => {
      await expect(vehicle).toHandleEvents("shift_down", "crash", { when: "third_gear" });
    });
    it("is expected to reject :park, :ignite, :idle, :shift_up, :repair when :third_gear", async () => {
      await expect(vehicle).toRejectEvents("park", "ignite", "idle", "shift_up", "repair", {
        when: "third_gear",
      });
    });

    it("is expected to transition state to :parked from :idling, :first_gear on event :park", async () => {
      await expect(vehicle).toTransitionFrom("idling", "first_gear", {
        toState: "parked",
        onEvent: "park",
      });
    });
    it("is expected to transition state to :parked from :idling on event :park", async () => {
      await expect(vehicle).toTransitionFrom("idling", { toState: "parked", onEvent: "park" });
    });
    it("is expected to transition state to :stopped from :_any_ on event :stop", async () => {
      await expect(vehicle).toTransitionFrom("_any_", { toState: "stopped", onEvent: "stop" });
    });

    it('has an initial state of "parked"', async () => {
      expect(vehicle.isParked()).toBeTruthy();
    });

    it('has an initial alarm state of "active"', async () => {
      expect(vehicle.isAlarmActive()).toBeTruthy();
    });

    describe("around transitions", () => {
      it("updates the time used", async () => {
        const timeUsed = vi.spyOn(vehicle, "timeUsed", "set");
        vi.useFakeTimers({ toFake: ["Date"] });
        await vehicle.igniteBang();
        vi.useRealTimers();
        expect(timeUsed).toHaveBeenCalledExactlyOnceWith(0);
      });
    });

    describe("when parked", () => {
      beforeEach(() => {
        vehicle.state = "parked";
      });

      describe("speed", () => {
        it("is expected to be zero?", () => {
          expect(vehicle.speed()).toEqual(0);
        });
      });
      it("is expected not to be moving", () => {
        expect(vehicle.isMoving()).toBeFalsy();
      });

      describe("before transitions", () => {
        it("puts on a seatbelt", async () => {
          const putOnSeatbelt = vi.spyOn(vehicle, "putOnSeatbelt");
          await vehicle.igniteBang();
          expect(putOnSeatbelt).toHaveBeenCalledOnce();
        });
      });

      describe("ignite", () => {
        it("should transition to idling", async () => {
          await vehicle.igniteBang();
          expect(vehicle.isIdling()).toBeTruthy();
        });
      });
    });

    describe("when transitioning to parked", () => {
      beforeEach(() => {
        vehicle.state = "idling";
      });
      it("removes seatbelts", async () => {
        const seatbeltOn = vi.spyOn(vehicle, "seatbeltOn", "set");
        await vehicle.parkBang();
        expect(seatbeltOn).toHaveBeenCalledExactlyOnceWith(false);
      });
    });

    describe("when idling", () => {
      beforeEach(() => {
        vehicle.state = "idling";
      });

      describe("speed", () => {
        it("is expected to eq 10", () => {
          expect(vehicle.speed()).toEqual(10);
        });
      });
      it("is expected not to be moving", () => {
        expect(vehicle.isMoving()).toBeFalsy();
      });

      describe("park", () => {
        it("should transition to a parked state", async () => {
          await vehicle.parkBang();
          expect(vehicle.isParked()).toBeTruthy();
        });
      });

      describe("shift up", () => {
        it("should shift into first gear", async () => {
          await vehicle.shiftUpBang();
          expect(vehicle.isFirstGear()).toBeTruthy();
        });
      });

      describe("behaves like crashable", crashable);
    });

    describe("when stalled", () => {
      beforeEach(() => {
        vehicle.state = "stalled";
      });

      it("is expected not to be moving", () => {
        expect(vehicle.isMoving()).toBeFalsy();
      });
      describe("behaves like speedless", speedless);

      describe("ignite", () => {
        it("remains stalled", async () => {
          await vehicle.igniteBang();
          expect(vehicle.isStalled()).toBeTruthy();
        });
      });

      describe("repair", () => {
        describe("the auto shop is busy", () => {
          beforeEach(() => {
            vehicle.autoShopBusy = true;
          });
          it("remains stalled", async () => {
            await vehicle.repairBang();
            expect(vehicle.isStalled()).toBeTruthy();
          });
        });

        describe("the auto shop is not busy", () => {
          beforeEach(() => {
            vehicle.autoShopBusy = false;
          });
          it("is parked", async () => {
            await vehicle.repairBang();
            expect(vehicle.isParked()).toBeTruthy();
          });
        });
      });
    });

    describe("when in first gear", () => {
      beforeEach(() => {
        vehicle.state = "first_gear";
      });

      describe("speed", () => {
        it("is expected to eq 10", () => {
          expect(vehicle.speed()).toEqual(10);
        });
      });
      it("is expected to be moving", () => {
        expect(vehicle.isMoving()).toBeTruthy();
      });

      describe("park", () => {
        it("parks", async () => {
          await vehicle.parkBang();
          expect(vehicle.isParked()).toBeTruthy();
        });
      });

      describe("idle", () => {
        it("idles", async () => {
          await vehicle.idleBang();
          expect(vehicle.isIdling()).toBeTruthy();
        });
      });

      describe("shift up", () => {
        it("shift into second gear", async () => {
          await vehicle.shiftUpBang();
          expect(vehicle.isSecondGear()).toBeTruthy();
        });
      });

      describe("behaves like crashable", crashable);
    });

    describe("when in second gear", () => {
      beforeEach(() => {
        vehicle.state = "second_gear";
      });

      it("is expected to be moving", () => {
        expect(vehicle.isMoving()).toBeTruthy();
      });
      describe("behaves like speedless", speedless);

      describe("shift up", () => {
        it("shifts into third gear", async () => {
          await vehicle.shiftUpBang();
          expect(vehicle.isThirdGear()).toBeTruthy();
        });
      });

      describe("shift down", () => {
        it("shifts back into first gear", async () => {
          await vehicle.shiftDownBang();
          expect(vehicle.isFirstGear()).toBeTruthy();
        });
      });

      describe("behaves like crashable", crashable);
    });

    describe("when in third gear", () => {
      beforeEach(() => {
        vehicle.state = "third_gear";
      });

      it("is expected to be moving", () => {
        expect(vehicle.isMoving()).toBeTruthy();
      });
      describe("behaves like speedless", speedless);

      describe("shift down", () => {
        it("shifts back into second gear", async () => {
          await vehicle.shiftDownBang();
          expect(vehicle.isSecondGear()).toBeTruthy();
        });
      });

      describe("behaves like crashable", crashable);
    });

    describe("on ignition", () => {
      describe("when it fails", () => {
        beforeEach(() => {
          vi.spyOn(vehicle, "ignite").mockReturnValue(false);
        });
        // PERMANENT-SKIP: upstream marks this example pending
        it.skip("logs the failure", async () => {
          const logStartFailure = vi.spyOn(vehicle, "logStartFailure");
          await vehicle.ignite();
          expect(logStartFailure).toHaveBeenCalledOnce();
        });
      });
    });

    describe("on a crash", () => {
      beforeEach(() => {
        vehicle.state = "third_gear";
      });
      it("gets towed", async () => {
        const tow = vi.spyOn(vehicle, "tow");
        await vehicle.crashBang();
        expect(tow).toHaveBeenCalledOnce();
      });
    });

    describe("upon being repaired", () => {
      beforeEach(() => {
        vehicle.state = "stalled";
      });
      it("gets fixed", async () => {
        const fix = vi.spyOn(vehicle, "fix");
        await vehicle.repairBang();
        expect(fix).toHaveBeenCalledOnce();
      });
    });
  });

  describe("alarm state machines", () => {
    it("is expected to have :active == 1 on :alarm_state", async () => {
      expect(vehicle).toHaveState("active", { on: "alarm_state", value: 1 });
    });
    it("is expected to have :off == 0 on :alarm_state", async () => {
      expect(vehicle).toHaveState("off", { on: "alarm_state", value: 0 });
    });
    it("is expected to not have :broken, :ringing on :alarm_state", async () => {
      expect(vehicle).toRejectStates("broken", "ringing", { on: "alarm_state" });
    });

    it("is expected to handle :enable_alarm, :disable_alarm when :active on :alarm_state", async () => {
      await expect(vehicle).toHandleEvents("enable_alarm", "disable_alarm", {
        when: "active",
        on: "alarm_state",
      });
    });
    it("is expected to handle :enable_alarm, :disable_alarm when :off on :alarm_state", async () => {
      await expect(vehicle).toHandleEvents("enable_alarm", "disable_alarm", {
        when: "off",
        on: "alarm_state",
      });
    });

    it("is expected to transition state to :off from :active on event :disable_alarm on :alarm_state", async () => {
      await expect(vehicle).toTransitionFrom("active", {
        toState: "off",
        onEvent: "disable_alarm",
        on: "alarm_state",
      });
    });

    it("has an initial state of activated", async () => {
      expect(vehicle.isAlarmActive()).toBeTruthy();
    });

    describe("when active", () => {
      describe("enable", () => {
        it("becomes active", async () => {
          await vehicle.enableAlarmBang();
          expect(vehicle.isAlarmActive()).toBeTruthy();
        });
      });

      describe("disable", () => {
        it("turns the alarm off", async () => {
          await vehicle.disableAlarmBang();
          expect(vehicle.isAlarmOff()).toBeTruthy();
        });
      });
    });

    describe("when off", () => {
      beforeEach(() => {
        vehicle.alarm_state = 0;
      });
      describe("enable", () => {
        it("becomes active", async () => {
          await vehicle.enableAlarmBang();
          expect(vehicle.isAlarmActive()).toBeTruthy();
        });
      });

      describe("disable", () => {
        it("turns the alarm off", async () => {
          await vehicle.disableAlarmBang();
          expect(vehicle.isAlarmOff()).toBeTruthy();
        });
      });
    });
  });
});
