/* eslint-disable @typescript-eslint/no-explicit-any */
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
    expect(namespaced).toRespondTo("isUnapproved");
    expect(namespaced.isUnapproved()).toBeTruthy();

    expect(namespaced.aasm("review_status").currentState).toBe("unapproved");
    expect(namespaced).toRespondTo("isReviewUnapproved");
    expect(namespaced.isReviewUnapproved()).toBeTruthy();

    expect(namespaced.aasm("car").currentState).toBe("unsold");
    expect(namespaced).toRespondTo("isCarUnsold");
    expect(namespaced.isCarUnsold()).toBeTruthy();
  });

  it("allows transitions to other states", async () => {
    expect(namespaced).toRespondTo("approve");
    expect(namespaced).toRespondTo("approveBang");
    await namespaced.approveBang();
    expect(namespaced).toRespondTo("isApproved");
    expect(namespaced.isApproved()).toBeTruthy();

    expect(namespaced).toRespondTo("approveReview");
    expect(namespaced).toRespondTo("approveReviewBang");
    await namespaced.approveReviewBang();
    expect(namespaced).toRespondTo("isReviewApproved");
    expect(namespaced.isReviewApproved()).toBeTruthy();

    expect(namespaced).toRespondTo("sellCar");
    expect(namespaced).toRespondTo("sellCarBang");
    await namespaced.sellCarBang();
    expect(namespaced).toRespondTo("isCarSold");
    expect(namespaced.isCarSold()).toBeTruthy();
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
    expect(namespaced).not.toRespondTo("sell");
    expect(namespaced).not.toRespondTo("sellBang");
    expect(namespaced).not.toRespondTo("maySell");
    expect(namespaced).not.toRespondTo("return");
    expect(namespaced).not.toRespondTo("returnBang");
    expect(namespaced).not.toRespondTo("mayReturn");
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
