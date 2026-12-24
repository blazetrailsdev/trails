import { Builder, type RackApp, type RackResponse } from "@blazetrails/rack";
import { Methods, type MethodsHost, type Session } from "@blazetrails/rack-test";
import { Time } from "@blazetrails/date";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "../lib/rack-timeout.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include Rack::Test::Methods` */
export interface RackTimeoutTest extends Included<typeof Methods> {}

export class RackTimeoutTest implements MethodsHost {
  declare _rackTestCurrentSession: Session | undefined;

  settings: ConstructorParameters<typeof Timeout>[1] = {};

  app(): RackApp {
    const settings = this.settings;
    return new Builder(null, {}, (b: Builder) => {
      b.use(Timeout, settings);

      b.map("/", (m: Builder) => {
        m.run((): RackResponse => [200, { "Content-Type": "text/plain" }, ["OK"]]);
      });

      b.map("/sleep", (m: Builder) => {
        m.run(() => rbFSleep());
      });
    }) as unknown as RackApp;
  }

  async withEnv(hash: Record<string, unknown>, block: () => Promise<void>): Promise<void> {
    for (const [k, v] of Object.entries(hash)) setEnv(k, String(v));
    await block();
    for (const k of Object.keys(hash)) setEnv(k, null);
  }

  timeInMsec(t = Time.now()): string {
    return `${t.tvSec()}${Math.trunc(t.tvUsec / 1000)}`;
  }

  timeInUsec(t = Time.now()): string {
    return format("%d%06d", t.tvSec(), t.tvUsec);
  }
}
include(RackTimeoutTest, Methods);
