import { Time } from "@blazetrails/date";
import { defineModule, included, seconds, extend } from "@blazetrails/activesupport";
import { Range } from "@blazetrails/ruby-compat";
import type { Base, Relation } from "@blazetrails/activerecord";

export const CONNECTION_TTL = seconds(60);

interface Host extends Base {
  connected_at: Time | null;
  connections: number;
  isConnected(): boolean;
  incrementConnections(): Promise<void>;
  decrementConnections(): Promise<void>;
}

type HostClass = typeof Base & {
  connected(): Relation<Base>;
  connect(membership: Base, connections: number): Promise<number>;
};

export const ClassMethods = {
  async disconnectAll(this: HostClass): Promise<number> {
    return await this.connected().updateAll({
      connected_at: null,
      connections: 0,
      updated_at: Time.current(),
    });
  },

  async connect(this: typeof Base, membership: Base, connections: number): Promise<number> {
    return await this.where({ id: membership.id }).updateAll({
      connections,
      connected_at: Time.current(),
      unread_at: null,
    });
  },
};

export const Connectable = defineModule({
  CONNECTION_TTL,

  [included](base: typeof Base): void {
    base.scope("connected", function () {
      return this.where({ connected_at: new Range(CONNECTION_TTL.ago(), null) });
    });
    base.scope("disconnected", function () {
      return this.where({ connected_at: [null, new Range(null, CONNECTION_TTL.ago(), true)] });
    });
    extend(base, ClassMethods);
  },

  isConnected(this: Host): boolean {
    return this.connected_at != null && !this.connected_at.isBefore(CONNECTION_TTL.ago());
  },

  async present(this: Host): Promise<void> {
    await (this.constructor as HostClass).connect(
      this,
      this.isConnected() ? this.connections + 1 : 1,
    );
  },

  async connected(this: Host): Promise<void> {
    await this.incrementConnections();
    await this.touch("connected_at");
  },

  async disconnected(this: Host): Promise<void> {
    await this.decrementConnections();
    if (this.connections < 1) await this.updateBang({ connected_at: null });
  },

  async refreshConnection(this: Host): Promise<void> {
    if (!this.isConnected()) await this.incrementConnections();
    await this.touch("connected_at");
  },

  async incrementConnections(this: Host): Promise<void> {
    if (this.isConnected()) await this.incrementBang("connections", { touch: true });
    else await this.updateBang({ connections: 1 });
  },

  async decrementConnections(this: Host): Promise<void> {
    if (this.isConnected()) await this.decrementBang("connections", { touch: true });
    else await this.updateBang({ connections: 0 });
  },
});
