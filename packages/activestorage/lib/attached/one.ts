import { thenableHash } from "@blazetrails/activemodel";
import { asJson, delegateMissingTo, isPresent } from "@blazetrails/activesupport";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ActiveStorage } from "../active-storage.js";
import { Attached } from "../attached.js";
import type { Attachment } from "../app/models/active-storage/attachment.js";
import type { Blob } from "../app/models/active-storage/blob.js";
import type { CreateOne } from "./changes/create-one.js";
import { DetachOne } from "./changes/detach-one.js";
import { PurgeOne } from "./changes/purge-one.js";

type OwnMember =
  | keyof Attached
  | "purge"
  | "purgeLater"
  | "asJson"
  | "detach"
  | "attachment"
  | "load"
  | "isBlank"
  | "attach"
  | "isAttached"
  | "loadedAttachment";

type NilSafe<A extends unknown[], R> = (...args: A) => R | null;

type AllowNil<T> = {
  [K in keyof T]: T[K] extends {
    (...args: infer A1): infer R1;
    (...args: infer A2): infer R2;
    (...args: infer A3): infer R3;
    (...args: infer A4): infer R4;
  }
    ? NilSafe<A1, R1> & NilSafe<A2, R2> & NilSafe<A3, R3> & NilSafe<A4, R4>
    : T[K] | null;
};

type DelegatedAttachment = AllowNil<
  Omit<Attachment, OwnMember> & Omit<Blob, keyof Attachment | OwnMember>
>;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface One extends DelegatedAttachment {}

export class One extends Attached {
  async purge(): Promise<void> {
    await (await this.purgeOne()).purge();
  }

  async purgeLater(): Promise<void> {
    await (await this.purgeOne()).purgeLater();
  }

  async detach(): Promise<void> {
    await (await this.detachOne()).detach();
  }

  get attachment(): Attachment | null | Promise<Attachment | null> {
    return isPresent(this.change)
      ? (this.change as CreateOne).attachment
      : (rbFSend(this.record, `${this.name}Attachment`) as
          Attachment | null | Promise<Attachment | null>);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  async load(): Promise<void> {
    await this.attachment;
  }

  isBlank(): boolean {
    return !this.isAttached();
  }

  asJson(options: Record<string, unknown> | null = null): unknown {
    const attachment = this.attachment;
    if (!(attachment instanceof Promise))
      return this.isAttached() ? asJson(attachment, options) : null;
    new Thread(() => attachment);
    return thenableHash(
      () =>
        (this.isAttached() ? asJson(this.attachment, options) : null) as Record<string, unknown>,
      async () => {
        const loaded = await attachment;
        return (isPresent(loaded) ? asJson(loaded, options) : null) as Record<string, unknown>;
      },
    );
  }

  async attach(attachable: unknown): Promise<this | null> {
    await rbFSend(this.record, `${this.name}=`, attachable);
    if (this.record.isPersisted() && !this.record.isChanged) {
      if (!(await this.record.save())) return null;
    }
    return rbFSend(this.record, this.name) as this;
  }

  isAttached(): boolean {
    return isPresent(this.loadedAttachment("attached?"));
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  loadedAttachment(method: string): Attachment | null {
    const attachment = this.attachment;
    if (!(attachment instanceof Promise)) return attachment;
    new Thread(() => attachment);
    throw new RuntimeError(
      `${method} needs ${this.name}'s attachment loaded; \`await ${this.name}.load()\` first.`,
    );
  }

  /** @internal */
  private async purgeOne(): Promise<PurgeOne> {
    return new PurgeOne(this.name, this.record, await this.attachment);
  }

  /** @internal */
  private async detachOne(): Promise<DetachOne> {
    return new DetachOne(this.name, this.record, await this.attachment);
  }
}

/** @missingRailsArgs delegate_missing_to — PERMANENT */
delegateMissingTo.call(One, "attachment", {
  allowNil: true,
  nilTargetClasses: () =>
    [ActiveStorage.Attachment!, ActiveStorage.Blob!].map((klass) => {
      klass.defineAttributeMethods();
      return klass;
    }),
});

Attached.One = One;
