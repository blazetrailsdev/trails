import { InvalidSignature, MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { asJson, classAttribute, type Duration, included } from "@blazetrails/activesupport";
import type { AbstractModel, Base } from "./base.js";
import type { Relation } from "./relation.js";
import { UnknownPrimaryKey } from "./errors.js";

export { InvalidSignature };

export const TokenFor = {
  [included](base: object): void {
    classAttribute.call(base, "tokenDefinitions", {
      instanceAccessor: false,
      instancePredicate: false,
      default: {},
    });
    classAttribute.call(base, "generatedTokenVerifier", {
      instanceAccessor: false,
      instancePredicate: false,
    });
  },
};

export class TokenDefinition {
  readonly definingClass: AbstractModel;
  readonly purpose: string;
  readonly expiresIn: number | Duration | undefined;
  readonly block: ((record: any) => unknown) | undefined;

  constructor(
    definingClass: AbstractModel,
    purpose: string,
    expiresIn: number | Duration | undefined,
    block: ((record: any) => unknown) | undefined,
  ) {
    this.definingClass = definingClass;
    this.purpose = purpose;
    this.expiresIn = expiresIn;
    this.block = block;
  }

  fullPurpose(): string {
    return [this.definingClass.name, this.purpose, this.expiresIn ?? ""].join("\n");
  }

  messageVerifier(): MessageVerifier {
    return this.definingClass.generatedTokenVerifier!;
  }

  payloadFor(model: Base): unknown[] {
    return this.block
      ? [asJson(model.id), asJson(this.block.call(model, model))]
      : [asJson(model.id)];
  }

  generateToken(model: Base): string {
    return this.messageVerifier().generate(this.payloadFor(model), {
      purpose: this.fullPurpose(),
      expiresIn: this.expiresIn,
    });
  }

  async resolveToken(
    token: string,
    block: (id: unknown) => Promise<Base | null>,
  ): Promise<Base | null> {
    const payload = this.messageVerifier().verified(token, { purpose: this.fullPurpose() }) as
      unknown[] | null;
    let model: Base | null = null;
    if (payload != null) model = await block(payload[0]);
    return model && rbEqual(this.payloadFor(model), payload) ? model : null;
  }
}

export class RelationMethods<T extends Base = Base> {
  async findByTokenFor(this: Relation<T>, purpose: string, token: string): Promise<T | null> {
    if (this.model.primaryKey == null) throw new UnknownPrimaryKey(this);
    return (await fetch<TokenDefinition>(this.model.tokenDefinitions, purpose).resolveToken(
      token,
      (id) => this.findBy(new Map([[this.model.primaryKey, [id]]])),
    )) as T | null;
  }

  async findByTokenForBang(this: Relation<T>, purpose: string, token: string): Promise<T> {
    const record = await fetch<TokenDefinition>(this.model.tokenDefinitions, purpose).resolveToken(
      token,
      (id) => this.find(id),
    );
    if (!record) throw new InvalidSignature();
    return record as T;
  }
}

export type TokenDefinitionsHash = Readonly<Record<string, TokenDefinition>>;

export function generatesTokenFor(
  this: AbstractModel,
  purpose: string,
  { expiresIn }: { expiresIn?: number | Duration } = {},
  block?: (record: any) => unknown,
): void {
  this.tokenDefinitions = {
    ...this.tokenDefinitions,
    [purpose]: new TokenDefinition(this, purpose, expiresIn, block),
  };
}

export function generateTokenFor(this: Base, purpose: string): string {
  return fetch<TokenDefinition>(this.constructor.tokenDefinitions, purpose).generateToken(this);
}

export async function findByTokenFor<T extends AbstractModel>(
  this: T,
  purpose: string,
  token: string,
): Promise<InstanceType<T> | null> {
  return this.all<T>().findByTokenFor(purpose, token);
}

export async function findByTokenForBang<T extends AbstractModel>(
  this: T,
  purpose: string,
  token: string,
): Promise<InstanceType<T>> {
  return this.all<T>().findByTokenForBang(purpose, token);
}
