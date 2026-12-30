import { rbInspect } from "@blazetrails/ruby-compat/object";

export class FakeUDPSocket {
  buffer: [string][];

  constructor() {
    this.buffer = [];
  }

  send(message: string, ..._rest: unknown[]): [string][] {
    this.buffer.push([message]);
    return this.buffer;
  }

  recv(): [string] | null {
    return this.buffer.shift() ?? null;
  }

  clear(): void {
    this.buffer = [];
  }

  toString(): string {
    return this.inspect();
  }

  inspect(): string {
    return `<FakeUDPSocket: ${rbInspect(this.buffer)}>`;
  }
}
