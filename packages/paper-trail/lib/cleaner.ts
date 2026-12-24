import { last } from "@blazetrails/ruby-compat/array";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { days } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Relation } from "@blazetrails/activerecord";
import { PaperTrail } from "./namespaces.js";
import type { VersionClass, VersionRecord } from "./version-concern.js";

/** @noRailsEquivalent PERMANENT */
export interface CleanVersionsOptions {
  keeping?: number;
  date?: "all" | Temporal.PlainDate | { toDate(): Temporal.PlainDate };
  itemId?: unknown;
}

export const Cleaner = {
  async cleanVersionsBang(options: CleanVersionsOptions = {}): Promise<void> {
    const { keeping, date, itemId } = {
      keeping: 1,
      date: "all" as const,
      itemId: null,
      ...options,
    };
    for (const itemVersions of (await gatherVersions(itemId, date)).values()) {
      for (const dateVersions of groupVersionsByDate(itemVersions).values()) {
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- a negative count raises ArgumentError
        dateVersions.splice(dateVersions.length - last(dateVersions, keeping).length);
        for (const version of dateVersions) await version.destroy();
      }
    }
  },
};

/** @internal */
async function gatherVersions(
  itemId: unknown = null,
  date: NonNullable<CleanVersionsOptions["date"]> = "all",
): Promise<Map<unknown, VersionRecord[]>> {
  if (!(date === "all" || rbObjRespondTo(date, "toDate"))) {
    throw new ArgumentError("Expected date to be a Timestamp or :all");
  }
  let versions: VersionClass | Relation<VersionRecord> =
    itemId != null && itemId !== false
      ? PaperTrail.Version.where({ item_id: itemId })
      : PaperTrail.Version;
  versions = (versions as VersionClass).order(PaperTrail.Version.timestampSortOrder());
  if (date !== "all") {
    const toDate = "toDate" in date ? date.toDate() : Temporal.PlainDate.from(date);
    versions = (versions as unknown as VersionClass).between(toDate, days(1).since(toDate));
  }

  if ((versions as unknown) === PaperTrail.Version) versions = PaperTrail.Version.all();
  return versions.groupBy((version) => version.item_id);
}

/** @internal */
function groupVersionsByDate(versions: VersionRecord[]): Map<unknown, VersionRecord[]> {
  return groupBy(versions, (v) => v.created_at!.toDate());
}
