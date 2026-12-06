import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { KidAsKeyDigest } from "../jwk/kid-as-key-digest.js";
import { Thumbprint } from "../jwk/thumbprint.js";

export type KidGenerator = new (jwk: never) => { generate(): string };

export class JwkConfiguration {
  kidGenerator!: KidGenerator;

  constructor() {
    this.kidGeneratorType = "keyDigest";
  }

  set kidGeneratorType(value: string) {
    let kidGenerator: KidGenerator;
    switch (value) {
      case "keyDigest":
        kidGenerator = KidAsKeyDigest;
        break;
      case "rfc7638Thumbprint":
        kidGenerator = Thumbprint;
        break;
      default:
        throw new ArgumentError(`${value} is not a valid kid generator type.`);
    }
    this.kidGenerator = kidGenerator;
  }
}
