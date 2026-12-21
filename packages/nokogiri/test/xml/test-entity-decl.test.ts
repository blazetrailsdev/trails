import { beforeEach, describe, expect, it } from "vitest";
import { NoMethodError, rbFSend, rbInspect } from "@blazetrails/ruby-compat";
import { rbObjId } from "@blazetrails/ruby-compat/object";
import "../../lib/index.js";
import { isJruby } from "../../lib/version/info.js";
import { Document } from "../../lib/xml/document.js";
import { EntityDecl } from "../../lib/xml/entity-decl.js";
import type { NodeSet } from "../../lib/xml/node-set.js";

describe("TestEntityDecl", () => {
  let xml: Document;
  let entities: NodeSet;
  let entityDecl: EntityDecl;

  beforeEach(() => {
    xml = Document.parse(`<?xml version="1.0"?><?TEST-STYLE PIDATA?>
<!DOCTYPE staff SYSTEM "staff.dtd" [
   <!ENTITY ent1 "es">
   <!ENTITY nocontent "">
]>
<root />
`);

    entities = xml.internalSubset!.children;
    entityDecl = entities.first() as unknown as EntityDecl;
  });

  it("constants", () => {
    expect(EntityDecl.INTERNAL_GENERAL).toBe(1);
    expect(EntityDecl.EXTERNAL_GENERAL_PARSED).toBe(2);
    expect(EntityDecl.EXTERNAL_GENERAL_UNPARSED).toBe(3);
    expect(EntityDecl.INTERNAL_PARAMETER).toBe(4);
    expect(EntityDecl.EXTERNAL_PARAMETER).toBe(5);
    expect(EntityDecl.INTERNAL_PREDEFINED).toBe(6);
  });

  it("create typed entity", () => {
    const entity = xml.createEntity("foo", EntityDecl.INTERNAL_GENERAL, null, null, null);
    expect(entity.entityType).toBe(EntityDecl.INTERNAL_GENERAL);
    expect(entity.name).toBe("foo");
  });

  it("new", () => {
    const entity = new EntityDecl("foo", xml, EntityDecl.INTERNAL_GENERAL, null, null, null);
    expect(entity.entityType).toBe(EntityDecl.INTERNAL_GENERAL);
    expect(entity.name).toBe("foo");
  });

  it("create default args", () => {
    const entity = xml.createEntity("foo");
    expect(entity.entityType).toBe(EntityDecl.INTERNAL_GENERAL);
    expect(entity.name).toBe("foo");
  });

  it("external id", () => {
    expect(entityDecl.externalId).toBeNull();
  });

  it("system id", () => {
    expect(entityDecl.systemId).toBeNull();
  });

  it("entity type", () => {
    expect(entityDecl.entityType).toBe(1);
  });

  it("original content", () => {
    expect(entityDecl.originalContent).toBe("es");
    // eslint-disable-next-line vitest/no-conditional-in-test -- mirrors test_entity_decl.rb:68
    if (isJruby()) {
      // eslint-disable-next-line vitest/no-conditional-expect
      expect((entities.toA()[1] as unknown as EntityDecl).originalContent).toBeNull();
    } else {
      // eslint-disable-next-line vitest/no-conditional-expect
      expect((entities.toA()[1] as unknown as EntityDecl).originalContent).toBe("");
    }
  });

  it("content", () => {
    expect(entityDecl.content).toBe("es");
    // eslint-disable-next-line vitest/no-conditional-in-test -- mirrors test_entity_decl.rb:77
    if (isJruby()) {
      // eslint-disable-next-line vitest/no-conditional-expect
      expect((entities.toA()[1] as unknown as EntityDecl).content).toBeNull();
    } else {
      // eslint-disable-next-line vitest/no-conditional-expect
      expect((entities.toA()[1] as unknown as EntityDecl).content).toBe("");
    }
  });

  it("type", () => {
    expect(entities.first()!.type).toBe(17);
  });

  it("class", () => {
    expect(entities.first()!).toBeInstanceOf(EntityDecl);
  });

  it("attributes", () => {
    expect(() => rbFSend(entityDecl, "attributes")).toThrow(NoMethodError);
  });

  it("namespace", () => {
    expect(() => rbFSend(entityDecl, "namespace")).toThrow(NoMethodError);
  });

  it("namespace definitions", () => {
    expect(() => rbFSend(entityDecl, "namespaceDefinitions")).toThrow(NoMethodError);
  });

  it("line", () => {
    expect(() => rbFSend(entityDecl, "line")).toThrow(NoMethodError);
  });

  it("line=", () => {
    expect(() => rbFSend(entityDecl, "line=", 1)).toThrow(NoMethodError);
  });

  it("inspect", () => {
    expect(entityDecl.inspect()).toBe(
      `#<Nokogiri::XML::EntityDecl:0x${rbObjId(entityDecl).toString(16)} ${rbInspect(entityDecl.toString())}>`,
    );
  });
});
