import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Rollback } from "@blazetrails/activerecord";
import { camelize, type TimeWithZone } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./helpers/active-record.js";

const fixtures = File.expandPath("fixtures/ruby-written", import.meta.dirname);

type Row = Record<string, unknown>;

interface Expected {
  vehicles: { id: number; states: Row; state_names: Record<string, string> }[];
  scopes: { scope: string; states: string[]; ids: number[] }[];
  transitions: Record<string, Row[]>;
  fired: {
    id: number;
    event: string;
    args: string[];
    transition_class: string;
    vehicle: Row;
    transition: Row;
  }[];
}

const expected = JSON.parse(File.read(File.join(fixtures, "expected.json"))) as Expected;

class RubyWrittenRecord extends ApplicationRecord {
  static {
    this.abstractClass = true;
  }
}

class VehicleStateTransition extends RubyWrittenRecord {
  static {
    this.belongsTo("vehicle");
  }
}
constSet(TopLevel, "VehicleStateTransition", VehicleStateTransition);

class VehicleAlarmStateTransition extends RubyWrittenRecord {
  static {
    this.belongsTo("vehicle");
  }
}
constSet(TopLevel, "VehicleAlarmStateTransition", VehicleAlarmStateTransition);

class VehicleInsuranceStateTransition extends RubyWrittenRecord {
  static {
    this.belongsTo("vehicle");
  }
}
constSet(TopLevel, "VehicleInsuranceStateTransition", VehicleInsuranceStateTransition);

const transitionClasses: Record<string, typeof RubyWrittenRecord> = {
  VehicleStateTransition,
  VehicleAlarmStateTransition,
  VehicleInsuranceStateTransition,
};

class Vehicle extends RubyWrittenRecord {
  static {
    constSet(TopLevel, "Vehicle", this);

    this.stateMachine("state", { initial: "parked" }, (machine: any) => {
      machine.auditTrail({ context: ["context", "driver"] });
      machine.state("scrapped", { value: null });
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      machine.event("shift_up", (event: any) =>
        event.transition({ idling: "first_gear", first_gear: "second_gear" }),
      );
      machine.event("park", (event: any) =>
        event.transition({ from: ["idling", "first_gear"], to: "parked" }),
      );
      machine.event("scrap", (event: any) => event.transition({ from: event.any, to: "scrapped" }));
      machine.event("restore", (event: any) => event.transition({ scrapped: "parked" }));
    });

    this.stateMachine("alarm_state", { initial: "active", namespace: "alarm" }, (machine: any) => {
      machine.auditTrail({ context: "context" });
      machine.state("active", { value: 10 });
      machine.state("off", { value: 0 });
      machine.state("going_off", { value: 25 });
      machine.event("enable", (event: any) => event.transition({ off: "active" }));
      machine.event("disable", (event: any) =>
        event.transition({ from: ["active", "going_off"], to: "off" }),
      );
      machine.event("trigger", (event: any) => event.transition({ active: "going_off" }));
    });

    this.stateMachine("insurance_state", { initial: "uninsured" }, (machine: any) => {
      machine.auditTrail();
      machine.event("buy", (event: any) => event.transition({ uninsured: "fully_insured" }));
      machine.event("claim", (event: any) => event.transition({ fully_insured: "under_review" }));
      machine.event("lapse", (event: any) =>
        event.transition({ from: ["fully_insured", "under_review"], to: "uninsured" }),
      );
    });
  }

  context(transition: any): unknown {
    return transition.args?.[0] ?? null;
  }
}

const plain = ({ created_at, ...attributes }: Row): Row => ({
  ...attributes,
  created_at: (created_at as TimeWithZone).utc().strftime("%Y-%m-%dT%H:%M:%S.%6NZ"),
});

describe("vehicles written by Ruby's state_machines", () => {
  let directory: string;

  beforeAll(async () => {
    directory = Dir.mktmpdir();
    const database = File.join(directory, "vehicles.sqlite3");
    FileUtils.cp(File.join(fixtures, "vehicles.sqlite3"), database);
    await RubyWrittenRecord.establishConnection({ adapter: "sqlite3", database });
  });

  afterAll(async () => {
    await RubyWrittenRecord.removeConnection();
    FileUtils.rmRf(directory);
  });

  for (const { id, states, state_names } of expected.vehicles) {
    it(`reads the states of vehicle ${id} as Ruby does`, async () => {
      const vehicle = await Vehicle.find(id);
      for (const [name, state] of Object.entries(states)) {
        expect(vehicle[name]).toBe(state);
        expect(vehicle[camelize(`${name}_name`, false)]).toBe(state_names[name]);
      }
    });
  }

  for (const { scope, states, ids } of expected.scopes) {
    it(`finds the vehicles Ruby finds for ${scope}(${states.join(", ")})`, async () => {
      const relation = (Vehicle as any)[camelize(scope, false)](...states);
      expect(await relation.order("id").ids()).toEqual(ids);
    });
  }

  for (const [name, rows] of Object.entries(expected.transitions)) {
    it(`reads every ${name} as Ruby does`, async () => {
      const transitions = await transitionClasses[name].order("id");
      expect(transitions.map((transition) => plain(transition.attributes))).toEqual(rows);
    });
  }

  for (const { id, event, args, transition_class, ...row } of expected.fired) {
    it(`writes what Ruby writes when ${event} fires on vehicle ${id}`, async () => {
      const klass = transitionClasses[transition_class];
      const count = expected.transitions[transition_class].length;
      const written: Row = {};
      await Vehicle.transaction(async () => {
        const vehicle = await Vehicle.find(id);
        await vehicle[`${camelize(event, false)}Bang`](...args);
        const connection = await Vehicle.leaseConnection();
        written.vehicle = await connection.selectOne(`SELECT * FROM vehicles WHERE id = ${id}`);
        written.transitions = await klass.order("id").offset(count);
        throw new Rollback();
      });

      const [transition, ...others] = written.transitions as ApplicationRecord[];
      expect(others).toEqual([]);
      const { created_at, ...attributes } = transition.attributes;
      expect(created_at).toBeTruthy();
      expect(attributes).toEqual(row.transition);
      expect(written.vehicle).toEqual(row.vehicle);
    });
  }
});
