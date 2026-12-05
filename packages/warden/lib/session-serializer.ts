import { hashAref, hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Warden } from "./namespaces.js";

export class SessionSerializer {
  readonly env: Record<string, unknown>;

  constructor(env: Record<string, unknown>) {
    this.env = env;
  }

  keyFor(scope: string): string {
    return `warden.user.${scope}.key`;
  }

  serialize(user: unknown): unknown {
    return user;
  }

  deserialize(key: unknown): unknown {
    return key;
  }

  async store(user: unknown, scope: string): Promise<unknown> {
    if (user == null || user === false) return null;
    const methodName = `${scope}_serialize`;
    const specialized = rbObjRespondTo(this, methodName);
    return await hashAset(
      this.session(),
      this.keyFor(scope),
      await (specialized ? rbFSend(this, methodName, user) : this.serialize(user)),
    );
  }

  async fetch(scope: string): Promise<unknown> {
    const key = await hashAref(this.session(), this.keyFor(scope));
    if (key == null || key === false) return null;

    const methodName = `${scope}_deserialize`;
    const user = await (rbObjRespondTo(this, methodName)
      ? rbFSend(this, methodName, key)
      : this.deserialize(key));
    if (user == null || user === false) await this.delete(scope);
    return user;
  }

  async isStored(scope: string): Promise<boolean> {
    const value = await hashAref(this.session(), this.keyFor(scope));
    return value != null && value !== false;
  }

  async delete(scope: string, _user: unknown = null): Promise<unknown> {
    return await hashDelete(this.session(), this.keyFor(scope));
  }

  session(): object {
    const session = this.env["rack.session"];
    return session != null && session !== false ? session : {};
  }
}

Warden.SessionSerializer = SessionSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SessionSerializer, null, "Warden::SessionSerializer"]]);
