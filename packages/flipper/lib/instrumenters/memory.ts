import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { Struct } from "@blazetrails/ruby-compat/struct";

export class Event extends Struct.new("name", "payload", "result") {
  declare name: string;
  declare payload: Record<string, unknown>;
  declare result: unknown;
}

export class Memory {
  static readonly Event: typeof Event = Event;

  /** @internal */
  private _events: Event[];

  get events(): Event[] {
    return this._events;
  }

  constructor() {
    this._events = [];
  }

  async instrument<T>(
    name: string,
    payload: Record<string, unknown> = {},
    block?: (payload: Record<string, unknown>) => T | Promise<T>,
  ): Promise<T | null> {
    let result: T | null = null;
    try {
      payload = { ...payload };

      if (block) result = await block(payload);
      return result;
    } catch (e) {
      if (throwDataP(e)) throw e;
      payload.exception = [rbObjClassname(e), (e as Error).message];
      payload.exception_object = e;
      throw e;
    } finally {
      this._events.push(new Event(name, payload, result));
    }
  }

  eventsByName(name: string): Event[] {
    return this._events.filter((event) => event.name === name);
  }

  eventByName(name: string): Event | null {
    return this.eventsByName(name)[0] ?? null;
  }

  reset(): void {
    this._events = [];
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Memory, null, "Flipper::Instrumenters::Memory"],
  [() => Event, null, "Flipper::Instrumenters::Memory::Event"],
]);
