export class UiAction extends Base {
  static {
    this.scope("clicks", function (this: any) {
      return this.where({ kind: "click" });
    });
  }

  static ofKind(kind: string) {
    return this.where({ kind });
  }

  static async latest(): Promise<UiAction | null> {
    return this.all().last();
  }

  private static hidden() {}

  static limitDefault = 5;

  label() {
    return "label";
  }
}
