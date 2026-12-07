import type {} from "@blazetrails/vitest-matchers";
import { describe, it, expect, beforeEach } from "vitest";
import {
  NameError,
  Struct,
  extend,
  rbObjIvarSet,
  rbObjRemoveInstanceVariable,
} from "@blazetrails/ruby-compat";
import "../../lib/did-you-mean.js";

type CorrectableNameError = NameError & {
  corrections: string[];
  detailedMessage(options?: { highlight?: boolean }): string;
};

function assertCorrection(expected: string | string[], array: string[]): void {
  expect(array).toEqual(Array.isArray(expected) ? expected : [expected]);
}

function getMessage(err: CorrectableNameError): string {
  return err.detailedMessage({ highlight: false });
}

function captureNameError(block: () => unknown): CorrectableNameError {
  try {
    block();
  } catch (e) {
    return e as CorrectableNameError;
  }
  throw new Error("expected NameError");
}

function raiseUndefined(name: string, receiver: unknown = {}): never {
  throw new NameError(
    `undefined local variable or method '${name}' for an instance of Object`,
    name,
    { receiver },
  );
}

class User {
  emailAddress: string | null = "email_address@address.net";

  constructor() {
    rbObjIvarSet(this, "@first_name", null);
    rbObjIvarSet(this, "@last_name", null);
  }

  firstName(): void {}

  toS(): string {
    return raiseUndefined("email_address", this);
  }

  private ciaCodename(): string {
    return "Alexa";
  }
}

const UserModule = {
  fromModule(): void {},
};

describe("VariableNameCheckTest", () => {
  let user: User;

  beforeEach(() => {
    user = extend(new User(), UserModule);
  });

  it("corrections include instance method", () => {
    const block = () => raiseUndefined("flrstName", user);
    expect(block).toThrow(NameError);
    const error = captureNameError(block);

    rbObjRemoveInstanceVariable(user, "@first_name");
    rbObjRemoveInstanceVariable(user, "@last_name");

    assertCorrection("firstName", error.corrections);
    expect(getMessage(error)).toMatch("Did you mean?  firstName");
  });

  it("corrections include method from module", () => {
    const block = () => raiseUndefined("fr0mModule", user);
    expect(block).toThrow(NameError);
    const error = captureNameError(block);

    assertCorrection("fromModule", error.corrections);
    expect(getMessage(error)).toMatch("Did you mean?  fromModule");
  });

  // PERMANENT-SKIP: `NameError#local_variables` reads the raising frame's binding (`variable_name_checker.rb:70`); a JS frame exposes no local-variable table, so no error carries one.
  it.skip("corrections include local variable name", () => {
    const person = null;
    const error = captureNameError(() => raiseUndefined("eprson"));

    assertCorrection("person", error.corrections);
    expect(getMessage(error)).toMatch("Did you mean?  person");
    void person;
  });

  it("corrections include ruby predefined objects", () => {
    expect(() => raiseUndefined("fals")).toThrow(NameError);
    const falseError = captureNameError(() => raiseUndefined("fals"));

    expect(() => raiseUndefined("treu")).toThrow(NameError);
    const trueError = captureNameError(() => raiseUndefined("treu"));

    expect(() => raiseUndefined("nul")).toThrow(NameError);
    const nilError = captureNameError(() => raiseUndefined("nul"));

    expect(() => raiseUndefined("__FIEL__")).toThrow(NameError);
    const fileError = captureNameError(() => raiseUndefined("__FIEL__"));

    assertCorrection("false", falseError.corrections);
    expect(getMessage(falseError)).toMatch("Did you mean?  false");

    assertCorrection("true", trueError.corrections);
    expect(getMessage(trueError)).toMatch("Did you mean?  true");

    assertCorrection("nil", nilError.corrections);
    expect(getMessage(nilError)).toMatch("Did you mean?  nil");

    assertCorrection("__FILE__", fileError.corrections);
    expect(getMessage(fileError)).toMatch("Did you mean?  __FILE__");
  });

  it("suggests yield", () => {
    expect(() => raiseUndefined("yeild")).toThrow(NameError);
    const error = captureNameError(() => raiseUndefined("yeild"));

    assertCorrection("yield", error.corrections);
    expect(getMessage(error)).toMatch("Did you mean?  yield");
  });

  it("corrections include instance variable name", () => {
    expect(() => user.toS()).toThrow(NameError);
    const error = captureNameError(() => user.toS());

    assertCorrection("@email_address", error.corrections);
    expect(getMessage(error)).toMatch("Did you mean?  @email_address");
  });

  it("corrections include private method", () => {
    const block = () => raiseUndefined("ciaCodeName", user);
    expect(block).toThrow(NameError);
    const error = captureNameError(block);

    assertCorrection("ciaCodename", error.corrections);
    expect(getMessage(error)).toMatch("Did you mean?  ciaCodename");
  });

  // PERMANENT-SKIP: Ruby class variables (`@@does_exist`) have no trails model; a `@@x` ports as a static field, which `Module#class_variables` (`variable_name_checker.rb:75-76`) cannot tell from any other static.
  it.skip("corrections include class variable name", () => {
    const error = captureNameError(() => raiseUndefined("@@doesnt_exist", user));

    assertCorrection("@@does_exist", error.corrections);
    expect(getMessage(error)).toMatch("Did you mean?  @@does_exist");
  });

  it("struct name error", () => {
    const value = new (Struct.new("doesExist"))();
    const block = () => {
      throw new NameError("no member 'doesnt_exist' in struct", "doesntExist", {
        receiver: value,
      });
    };
    expect(block).toThrow(NameError);
    const error = captureNameError(block);

    assertCorrection(["doesExist", "doesExist="], error.corrections);
    expect(getMessage(error)).toMatch("Did you mean?  doesExist");
  });

  it("exclude typical incorrect suggestions", () => {
    expect(() => raiseUndefined("foo")).toThrow(NameError);
    const error = captureNameError(() => raiseUndefined("foo"));
    expect(error.corrections).toBeEmpty();
  });

  // PERMANENT-SKIP: the test evals source against the caller's `binding` to define a local and a method of one name; JS has no binding to eval into and no local-variable table to read (`NameError#local_variables`).
  it.skip("exclude duplicates with same name", () => {
    const error = captureNameError(() => raiseUndefined("zar"));

    assertCorrection(["bar"], error.corrections);
  });
});
