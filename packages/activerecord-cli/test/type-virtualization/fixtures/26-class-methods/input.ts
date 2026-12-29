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

  static sorted<T extends typeof UiAction>(this: T, direction = "desc"): Relation<InstanceType<T>> {
    return this.order({ id: direction });
  }

  private static hidden() {}

  static limitDefault = 5;

  label() {
    return "label";
  }
}
