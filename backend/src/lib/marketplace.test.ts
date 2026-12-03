import { describe, expect, it } from "vitest";
import {
  calculateCartTotal,
  calculatePreOrderInstallments,
  createOrderNumber,
  validateCoupon,
  verifyPaystackSignature,
} from "./marketplace.js";

describe("marketplace logic", () => {
  it("calculates subtotal, shipping, and total with discounts", () => {
    const totals = calculateCartTotal(
      [
        { id: "p1", name: "Rice", unitPrice: 2500, quantity: 2, discount: 0 },
        {
          id: "p2",
          name: "Phone",
          unitPrice: 125000,
          quantity: 1,
          discount: 20000,
        },
      ],
      3500,
      0.07,
    );

    expect(totals.subtotal).toBe(110000);
    expect(totals.discountTotal).toBe(20000);
    expect(totals.shipping).toBe(3500);
    expect(totals.tax).toBe(7700);
    expect(totals.total).toBe(121200);
  });

  it("applies coupon rules and expiration", () => {
    const result = validateCoupon(
      {
        code: "SAVE10",
        type: "percentage",
        value: 10,
        minOrderValue: 5000,
        expiresAt: new Date(Date.now() + 60_000),
        maxDiscount: 3000,
      },
      12000,
    );

    expect(result.valid).toBe(true);
    expect(result.discount).toBe(1200);
  });

  it("charges half of preorder items now and keeps regular items and fees due now", () => {
    expect(
      calculatePreOrderInstallments({
        total: 11500,
        subtotal: 10000,
        preOrderSubtotal: 4001,
      }),
    ).toEqual({ upfrontAmount: 9499.5, deliveryBalance: 2000.5 });
  });

  it("allocates discounts proportionally across preorder and regular items", () => {
    expect(
      calculatePreOrderInstallments({
        total: 10500,
        subtotal: 10000,
        preOrderSubtotal: 4000,
        discount: 1000,
      }),
    ).toEqual({ upfrontAmount: 8700, deliveryBalance: 1800 });
  });

  it("generates order numbers using date and counter metadata", () => {
    expect(createOrderNumber("MH")).toMatch(/^MH\d{8}\d{4}$/);
  });

  it("verifies Paystack webhook signatures", () => {
    const payload = JSON.stringify({
      event: "charge.success",
      data: { id: "evt_1" },
    });
    const signature = verifyPaystackSignature(payload, "secret");

    expect(signature).toBeTruthy();
  });
});
