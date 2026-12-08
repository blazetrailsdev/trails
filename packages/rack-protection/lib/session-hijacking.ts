import type { RackEnv } from "@blazetrails/rack";
import { hasKey, hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";

export class SessionHijacking extends Base {
  static {
    this.defaultReaction("dropSession");
    this.defaultOptions({ trackingKey: "tracking", track: ["HTTP_USER_AGENT"] });
  }

  override isAccepts(env: RackEnv): unknown {
    const session = this.session(env);
    const key = this.options.trackingKey;
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- the session may be a Rack::Session::Abstract::SessionHash
    if (hasKey(session, key)) {
      return Object.entries(hashAref(session, key) as Record<string, unknown>).every(
        ([k, v]) => v === this.encode(env[k]),
      );
    } else {
      hashAset(session, key, {});
      const track = this.options.track as string[];
      for (const k of track) {
        (hashAref(session, key) as Record<string, unknown>)[k] = this.encode(env[k]);
      }
      return track;
    }
  }

  encode(value: unknown): string {
    return rbObjAsString(value).toLowerCase();
  }
}
