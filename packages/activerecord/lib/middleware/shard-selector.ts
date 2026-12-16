import type { RackApp, RackResponse } from "@blazetrails/rack";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Base } from "../base.js";
import { constantize, TopLevel } from "@blazetrails/activesupport";
import { Middleware } from "../namespaces.js";

export type ShardRequest = InstanceType<NonNullable<typeof TopLevel.ActionDispatch>["Request"]> & {
  method: string;
  [key: string]: unknown;
};

type ShardResolverFn = (request: ShardRequest) => string;

export class ShardSelector {
  readonly resolver: ShardResolverFn;
  readonly options: { lock?: boolean | null; className?: string | null };

  private readonly app: RackApp | { call: RackApp };

  constructor(
    app: RackApp | { call: RackApp },
    resolver: ShardResolverFn,
    options: { lock?: boolean | null; className?: string | null } = {},
  ) {
    this.app = app;
    this.resolver = resolver;
    this.options = options;
  }

  async call(env: Record<string, unknown>): Promise<unknown> {
    const request = new TopLevel.ActionDispatch!.Request(env) as ShardRequest;

    const shard = this.selectedShard(request);

    return this.setShard(shard, () => rbProcCall(this.app, env) as Promise<RackResponse>);
  }

  /** @internal */
  selectedShard(request: ShardRequest): string {
    return this.resolver(request);
  }

  private async setShard<T>(shard: string, block: () => T | Promise<T>): Promise<T> {
    const klass = (
      this.options.className != null ? constantize(this.options.className) : Base
    ) as typeof Base;

    return klass.connectedTo({ shard }, () =>
      klass.prohibitShardSwapping(
        () => block(),
        fetch<boolean | null>(this.options as Record<string, unknown>, "lock", true),
      ),
    );
  }
}

Middleware.ShardSelector = ShardSelector;
