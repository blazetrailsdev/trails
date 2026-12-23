import { describe, expect, it } from "vitest";
import "../spec-helper.js";

import { Dotenv } from "../../lib/dotenv.js";

describe("Dotenv::Diff", () => {
  describe("no changes", () => {
    const subject = () => new Dotenv.Diff({ a: { A: 1 }, b: { A: 1 } });

    it("expect(subject.added).to eq({})", () => {
      expect(subject().added).toEqual({});
    });
    it("expect(subject.removed).to eq({})", () => {
      expect(subject().removed).toEqual({});
    });
    it("expect(subject.changed).to eq({})", () => {
      expect(subject().changed).toEqual({});
    });
    it("expect(subject.any?).to eq(false)", () => {
      expect(subject().isAny()).toBe(false);
    });
    it("expect(subject.env).to eq({})", () => {
      expect(subject().env).toEqual({});
    });
  });
  describe("key added", () => {
    const subject = () => new Dotenv.Diff({ a: {}, b: { A: 1 } });

    it('expect(subject.added).to eq("A" => 1)', () => {
      expect(subject().added).toEqual({ A: 1 });
    });
    it("expect(subject.removed).to eq({})", () => {
      expect(subject().removed).toEqual({});
    });
    it("expect(subject.changed).to eq({})", () => {
      expect(subject().changed).toEqual({});
    });
    it("expect(subject.any?).to eq(true)", () => {
      expect(subject().isAny()).toBe(true);
    });
    it('expect(subject.env).to eq("A" => 1)', () => {
      expect(subject().env).toEqual({ A: 1 });
    });
  });
  describe("key removed", () => {
    const subject = () => new Dotenv.Diff({ a: { A: 1 }, b: {} });

    it("expect(subject.added).to eq({})", () => {
      expect(subject().added).toEqual({});
    });
    it('expect(subject.removed).to eq("A" => 1)', () => {
      expect(subject().removed).toEqual({ A: 1 });
    });
    it("expect(subject.changed).to eq({})", () => {
      expect(subject().changed).toEqual({});
    });
    it("expect(subject.any?).to eq(true)", () => {
      expect(subject().isAny()).toBe(true);
    });
    it('expect(subject.env).to eq("A" => nil)', () => {
      expect(subject().env).toEqual({ A: null });
    });
  });
  describe("key changed", () => {
    const subject = () => new Dotenv.Diff({ a: { A: 1 }, b: { A: 2 } });

    it("expect(subject.added).to eq({})", () => {
      expect(subject().added).toEqual({});
    });
    it("expect(subject.removed).to eq({})", () => {
      expect(subject().removed).toEqual({});
    });
    it('expect(subject.changed).to eq("A" => [1, 2])', () => {
      expect(subject().changed).toEqual({ A: [1, 2] });
    });
    it("expect(subject.any?).to eq(true)", () => {
      expect(subject().isAny()).toBe(true);
    });
    it('expect(subject.env).to eq("A" => 2)', () => {
      expect(subject().env).toEqual({ A: 2 });
    });
  });
});
