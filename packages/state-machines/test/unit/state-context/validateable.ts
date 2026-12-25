export class Validateable {
  [key: string]: any;

  constructor() {
    this.initializeStateMachines?.();
  }

  static validate(...args: any[]): any[] {
    return args;
  }
}
