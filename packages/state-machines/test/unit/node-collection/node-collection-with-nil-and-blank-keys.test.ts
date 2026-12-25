import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { rbObjDup } from "@blazetrails/ruby-compat/include";

describe("NodeCollectionWithNilAndBlankKeysTest", () => {
  let collection: any;
  let blank: any;
  let nil: any;

  beforeEach(() => {
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine, { index: ["name", "value"] });
    blank = new Node("", "");
    nil = new Node(null, null);
    collection.append(blank).append(nil);
  });

  it("should find nil by nil", () => {
    expect(collection.get(null)).toBe(nil);
    expect(collection.get(null, "value")).toBe(nil);
  });

  it("should find blank by symbol and string", () => {
    expect(collection.get("")).toBe(blank);
    expect(collection.get("")).toBe(blank);
  });

  it("should find blank value by string and symbol", () => {
    expect(collection.get("", "value")).toBe(blank);
    expect(collection.get("", "value")).toBe(blank);
  });

  it("should fetch both", () => {
    expect(collection.fetch(null)).toBe(nil);
    expect(collection.fetch("")).toBe(blank);
  });

  it("should keep both keys", () => {
    expect(collection.keys()).toEqual(["", null]);
    expect(collection.keys("value")).toEqual(["", null]);
  });

  it("should not find nil by blank when only nil is indexed", () => {
    const collection: any = new NodeCollection(new Machine(newClass()));
    collection.append(new Node(null, null));
    expect(collection.get("")).toBeNull();
    expect(collection.get("")).toBeNull();
    expect(() => {
      collection.fetch("");
    }).toThrow(IndexError);
  });

  it("should not find blank by nil when only blank is indexed", () => {
    const collection: any = new NodeCollection(new Machine(newClass()));
    collection.append(new Node("", ""));
    expect(collection.get(null)).toBeNull();
    expect(() => {
      collection.fetch(null);
    }).toThrow(IndexError);
  });

  it("should not treat nil as the string nil", () => {
    let namedNil: any;
    const collection: any = new NodeCollection(new Machine(newClass()));
    collection.append((namedNil = new Node("nil", "nil")));
    collection.append(new Node(null, null));
    expect(collection.get("nil")).toBe(namedNil);
    expect(collection.get(null)).not.toBe(namedNil);
  });

  it("should keep blank when nil node is renamed", () => {
    nil.name = "parked";
    collection.update(nil);
    expect(collection.get(null)).toBeNull();
    expect(collection.get("parked")).toBe(nil);
    expect(collection.get("")).toBe(blank);
  });

  it("should keep both after being copied", () => {
    const copy: any = rbObjDup(collection);
    expect([copy.get(null).name, copy.get(null, "value").value]).toEqual([null, null]);
    expect([copy.get("").name, copy.get("", "value").value]).toEqual(["", ""]);
  });
});
