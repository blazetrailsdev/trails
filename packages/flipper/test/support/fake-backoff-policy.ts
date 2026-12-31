export class FakeBackoffPolicy {
  private _retries = 0;

  get retries(): number {
    return this._retries;
  }

  nextInterval(): number {
    this._retries += 1;
    return 0;
  }

  reset(): void {}
}
