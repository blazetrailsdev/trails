export class DecodeConfiguration {
  verifyExpiration: boolean;
  verifyNotBefore: boolean;
  verifyIss: boolean;
  verifyIat: boolean;
  verifyJti: boolean;
  verifyAud: boolean;
  verifySub: boolean;
  leeway: number;
  algorithms: unknown[];
  requiredClaims: string[];
  enforceHmacKeyLength: boolean;

  constructor() {
    this.verifyExpiration = true;
    this.verifyNotBefore = true;
    this.verifyIss = false;
    this.verifyIat = false;
    this.verifyJti = false;
    this.verifyAud = false;
    this.verifySub = false;
    this.leeway = 0;
    this.algorithms = ["HS256"];
    this.requiredClaims = [];
    this.enforceHmacKeyLength = false;
  }

  toH(): Record<string, unknown> {
    return {
      verifyExpiration: this.verifyExpiration,
      verifyNotBefore: this.verifyNotBefore,
      verifyIss: this.verifyIss,
      verifyIat: this.verifyIat,
      verifyJti: this.verifyJti,
      verifyAud: this.verifyAud,
      verifySub: this.verifySub,
      leeway: this.leeway,
      algorithms: this.algorithms,
      requiredClaims: this.requiredClaims,
      enforceHmacKeyLength: this.enforceHmacKeyLength,
    };
  }
}
