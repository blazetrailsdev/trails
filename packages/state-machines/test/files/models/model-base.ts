export class ModelBase {
  [key: string]: any;

  save(): unknown {
    this.saved = true;
    return this;
  }
}
