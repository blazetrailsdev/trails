import type { Base } from "@blazetrails/activerecord";
import { Time } from "@blazetrails/date";
import { classModule } from "@blazetrails/ruby-compat/include";
import { Devise } from "../namespaces.js";
import "../modules.js";
import "../hooks/trackable.js";

interface Request {
  remoteIp: string | null;
}

type Overridden =
  | "isValidForAuthentication"
  | "isActiveForAuthentication"
  | "inactiveMessage"
  | "unauthenticatedMessage"
  | "authenticatableSalt"
  | "serializableHash"
  | "inspect"
  | "isSendEmailChangedNotification";

type TrackableRecord = Base &
  Omit<Trackable, Overridden> & {
    current_sign_in_at: Time | null;
    last_sign_in_at: Time | null;
    current_sign_in_ip: string | null;
    last_sign_in_ip: string | null;
    sign_in_count: number | null;
  };

export class Trackable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static requiredFields(_klass: unknown): string[] {
    return [
      "current_sign_in_at",
      "current_sign_in_ip",
      "last_sign_in_at",
      "last_sign_in_ip",
      "sign_in_count",
    ];
  }

  updateTrackedFields(this: TrackableRecord, request: Request): void {
    let [oldCurrent, newCurrent]: [unknown, unknown] = [this.current_sign_in_at, Time.now().utc()];
    this.last_sign_in_at = (oldCurrent ?? newCurrent) as Time;
    this.current_sign_in_at = newCurrent as Time;

    [oldCurrent, newCurrent] = [this.current_sign_in_ip, this.extractIpFrom(request)];
    this.last_sign_in_ip = (oldCurrent ?? newCurrent) as string | null;
    this.current_sign_in_ip = newCurrent as string | null;

    this.sign_in_count ??= 0;
    this.sign_in_count += 1;
  }

  async updateTrackedFieldsBang(
    this: TrackableRecord,
    request: Request,
  ): Promise<boolean | null | undefined> {
    if (this.isNewRecord()) return null;

    this.updateTrackedFields(request);
    return await this.save({ validate: false });
  }

  /** @internal */
  extractIpFrom(request: Request): string | null {
    return request.remoteIp;
  }
}

Devise.Models!.Trackable = Trackable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      interface Trackable {
        updateTrackedFields(request: Request): void;
        updateTrackedFieldsBang(request: Request): Promise<boolean | null | undefined>;
        extractIpFrom(request: Request): string | null;
      }
    }
  }
}
