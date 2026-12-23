export class CustomListener {
  readonly events: unknown[][] = [];

  call(...args: unknown[]): void {
    this.events.push(args);
  }
}
