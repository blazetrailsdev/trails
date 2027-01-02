export class Counter extends Base {
  static {
    this.attribute("hits", "big_integer");
    this.attribute("user_id", "big_integer");
  }
}
export interface Counter {
  get hits(): bigint;
  set hits(value: bigint | number | string);
  hitsPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  hitsChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  hitsChange(): [bigint, bigint] | null;
  hitsWillChange(): unknown;
  hitsWas(): bigint;
  hitsPreviousChange(): [bigint, bigint] | null;
  hitsPreviouslyWas(): bigint;
  restoreHits(): void;
  clearHitsChange(): void;
  isSavedChangeToHits(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToHits(): [bigint, bigint] | null;
  hitsBeforeLastSave(): bigint;
  isWillSaveChangeToHits(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  hitsChangeToBeSaved(): [bigint, bigint] | null;
  hitsInDatabase(): bigint;
  get user_id(): string | number | bigint | null | undefined;
  set user_id(value: string | number | bigint | null | undefined);
  user_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  user_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  user_idChange(): [string | number | bigint | null | undefined, string | number | bigint | null | undefined] | null;
  user_idWillChange(): unknown;
  user_idWas(): string | number | bigint | null | undefined;
  user_idPreviousChange(): [string | number | bigint | null | undefined, string | number | bigint | null | undefined] | null;
  user_idPreviouslyWas(): string | number | bigint | null | undefined;
  restoreUser_id(): void;
  clearUser_idChange(): void;
  isSavedChangeToUser_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUser_id(): [string | number | bigint | null | undefined, string | number | bigint | null | undefined] | null;
  user_idBeforeLastSave(): string | number | bigint | null | undefined;
  isWillSaveChangeToUser_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  user_idChangeToBeSaved(): [string | number | bigint | null | undefined, string | number | bigint | null | undefined] | null;
  user_idInDatabase(): string | number | bigint | null | undefined;
  id: string | number | bigint | null | undefined;
  constructor: typeof Counter;
}

