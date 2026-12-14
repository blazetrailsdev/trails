import { Mail } from "../../mail.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { IO } from "@blazetrails/ruby-compat/io";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { SmtpEnvelope } from "../../smtp-envelope.js";
import { Utilities } from "../../utilities.js";
import type { Message } from "../../message.js";

export class DeliveryError extends StandardError {}

export class Sendmail {
  static readonly DEFAULTS: Record<string, unknown> = {
    location: "/usr/sbin/sendmail",
    arguments: ["-i"],
  };
  static readonly DeliveryError = DeliveryError;

  settings: Record<string, unknown>;

  constructor(values: Record<string, unknown>) {
    this.settings = { ...(this.constructor as typeof Sendmail).DEFAULTS, ...values };
    if (typeof this.settings.arguments === "string") {
      throw new ArgumentError(":arguments expected to be an Array of individual string args");
    }
  }

  destinationsFor(envelope: SmtpEnvelope): string[] | null {
    return envelope.to;
  }

  async deliverBang(mail: Message): Promise<unknown> {
    const envelope = new SmtpEnvelope(mail);

    const command: string[] = [this.settings.location as string];
    command.push(...(rbFArray(this.settings.arguments) as string[]));
    if (envelope.from) command.push("-f", envelope.from);

    const destinations = this.destinationsFor(envelope);
    if (destinations != null) {
      command.push("--");
      command.push(...destinations);
    }

    return this.popen(command, (io) => {
      io.puts(Utilities.binaryUnsafeToLf(envelope.message));
      io.flush();
    });
  }

  /** @internal */
  private async popen(
    command: string[],
    block: (io: StringIO<Uint8Array>) => unknown,
  ): Promise<unknown> {
    const result = await IO.popen(command, "w+", { err: "out" }, block);
    if (Process.lastStatus!.exitstatus() !== 0) {
      throw new DeliveryError(
        `Delivery failed with exitstatus ${Process.lastStatus!.exitstatus()}: ${rbInspect(command)}`,
      );
    }
    return result;
  }
}

Mail.Sendmail = Sendmail;
