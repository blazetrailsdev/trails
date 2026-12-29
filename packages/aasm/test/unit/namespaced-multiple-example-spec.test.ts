/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { NamespacedMultipleExample } from "../models/namespaced-multiple-example.js";
import { statics } from "../support/statics.js";
import "../test-helper.js";

describe("state machine", () => {
  let namespaced: any;
  beforeEach(() => {
    namespaced = new NamespacedMultipleExample();
  });

  it("starts with an initial state", async () => {
    expect(namespaced.aasm("status").currentState).toBe("unapproved");
    expect(rbObjRespondTo(namespaced, "isUnapproved")).toBe(true);
    expect(namespaced.isUnapproved()).toBe(true);

    expect(namespaced.aasm("review_status").currentState).toBe("unapproved");
    expect(rbObjRespondTo(namespaced, "isReviewUnapproved")).toBe(true);
    expect(namespaced.isReviewUnapproved()).toBe(true);

    expect(namespaced.aasm("car").currentState).toBe("unsold");
    expect(rbObjRespondTo(namespaced, "isCarUnsold")).toBe(true);
    expect(namespaced.isCarUnsold()).toBe(true);
  });

  it("allows transitions to other states", async () => {
    expect(rbObjRespondTo(namespaced, "approve")).toBe(true);
    expect(rbObjRespondTo(namespaced, "approveBang")).toBe(true);
    await namespaced.approveBang();
    expect(rbObjRespondTo(namespaced, "isApproved")).toBe(true);
    expect(namespaced.isApproved()).toBe(true);

    expect(rbObjRespondTo(namespaced, "approveReview")).toBe(true);
    expect(rbObjRespondTo(namespaced, "approveReviewBang")).toBe(true);
    await namespaced.approveReviewBang();
    expect(rbObjRespondTo(namespaced, "isReviewApproved")).toBe(true);
    expect(namespaced.isReviewApproved()).toBe(true);

    expect(rbObjRespondTo(namespaced, "sellCar")).toBe(true);
    expect(rbObjRespondTo(namespaced, "sellCarBang")).toBe(true);
    await namespaced.sellCarBang();
    expect(rbObjRespondTo(namespaced, "isCarSold")).toBe(true);
    expect(namespaced.isCarSold()).toBe(true);
  });

  it("denies transitions to other states", async () => {
    await expect(namespaced.unapprove()).rejects.toThrow(InvalidTransition);
    await expect(namespaced.unapproveBang()).rejects.toThrow(InvalidTransition);
    await namespaced.approve();
    await expect(namespaced.approve()).rejects.toThrow(InvalidTransition);
    await expect(namespaced.approveBang()).rejects.toThrow(InvalidTransition);
    await namespaced.unapprove();

    await expect(namespaced.unapproveReview()).rejects.toThrow(InvalidTransition);
    await expect(namespaced.unapproveReviewBang()).rejects.toThrow(InvalidTransition);
    await namespaced.approveReview();
    await expect(namespaced.approveReview()).rejects.toThrow(InvalidTransition);
    await expect(namespaced.approveReviewBang()).rejects.toThrow(InvalidTransition);
    await namespaced.unapproveReview();

    await expect(namespaced.returnCar()).rejects.toThrow(InvalidTransition);
    await expect(namespaced.returnCarBang()).rejects.toThrow(InvalidTransition);
    await namespaced.sellCar();
    await expect(namespaced.sellCar()).rejects.toThrow(InvalidTransition);
    await expect(namespaced.sellCarBang()).rejects.toThrow(InvalidTransition);
    await namespaced.returnCar();
  });

  it("does not define plain-named methods for namespaced events", async () => {
    expect(rbObjRespondTo(namespaced, "sell")).toBe(false);
    expect(rbObjRespondTo(namespaced, "sellBang")).toBe(false);
    expect(rbObjRespondTo(namespaced, "maySell")).toBe(false);
    expect(rbObjRespondTo(namespaced, "return")).toBe(false);
    expect(rbObjRespondTo(namespaced, "returnBang")).toBe(false);
    expect(rbObjRespondTo(namespaced, "mayReturn")).toBe(false);
  });

  it("defines constants for each state name", async () => {
    expect(statics(NamespacedMultipleExample).STATE_UNAPPROVED).toBe("unapproved");
    expect(statics(NamespacedMultipleExample).STATE_APPROVED).toBe("approved");

    expect(statics(NamespacedMultipleExample).STATE_REVIEW_UNAPPROVED).toBe("unapproved");
    expect(statics(NamespacedMultipleExample).STATE_REVIEW_APPROVED).toBe("approved");

    expect(statics(NamespacedMultipleExample).STATE_CAR_UNSOLD).toBe("unsold");
    expect(statics(NamespacedMultipleExample).STATE_CAR_SOLD).toBe("sold");
  });
});
