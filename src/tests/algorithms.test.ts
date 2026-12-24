import assert from "node:assert/strict";
import { test } from "node:test";
import {
  allocateProportionally,
  calculateBillSplit,
  splitEqually,
} from "../lib/splitBill.ts";
import { calculateTripSettlement } from "../lib/simplifyDebts.ts";
import { parseReceiptText } from "../lib/parseReceiptText.ts";

const PEOPLE = [
  { id: "p1", name: "Aarav", color: "#059669" },
  { id: "p2", name: "Priya", color: "#0284c7" },
  { id: "p3", name: "Rohan", color: "#7c3aed" },
];

test("splitEqually guarantees exact sum with zero rounding drift", () => {
  const shares = splitEqually(10000, 3); // ₹100.00 split 3 ways
  assert.deepEqual(shares, [3334, 3333, 3333]);
  assert.equal(shares.reduce((a, b) => a + b, 0), 10000);
});

test("allocateProportionally preserves exact total for uneven weights", () => {
  const shares = allocateProportionally(100, [1, 2, 4]);
  assert.equal(shares.reduce((a, b) => a + b, 0), 100);
});

test("calculateBillSplit balances grand total with GST, service, tip, and discount", () => {
  const result = calculateBillSplit(
    PEOPLE,
    [
      { id: "i1", name: "Starter", quantity: 1, unitPrice: 333.33, sharedBy: ["p1", "p2", "p3"] },
      { id: "i2", name: "Main", quantity: 2, unitPrice: 249.5, sharedBy: ["p1", "p3"] },
      { id: "i3", name: "Dessert", quantity: 1, unitPrice: 180, sharedBy: ["p2"] },
    ],
    {
      taxPercent: 5,
      serviceChargePercent: 10,
      tipPercent: 3,
      discountAmount: 75,
    }
  );

  assert.equal(result.isBalanced, true);
  assert.equal(result.allocatedTotalCents, result.grandTotalCents);
  assert.equal(result.unassignedCents, 0);
});

test("calculateBillSplit tracks unassigned items without losing total", () => {
  const result = calculateBillSplit(
    PEOPLE,
    [
      { id: "i1", name: "Assigned", quantity: 1, unitPrice: 100, sharedBy: ["p1"] },
      { id: "i2", name: "Unassigned", quantity: 1, unitPrice: 50, sharedBy: [] },
    ],
    { taxPercent: 0, serviceChargePercent: 0, tipPercent: 0, discountAmount: 0 }
  );

  assert.equal(result.subtotalCents, 15000);
  assert.equal(result.unassignedCents, 5000);
  assert.equal(result.grandTotalCents, 10000);
  assert.equal(result.isBalanced, true);
});

test("calculateTripSettlement simplifies debts while preserving net balances", () => {
  const result = calculateTripSettlement(PEOPLE, [
    { id: "e1", title: "Hotel", amount: 900, paidBy: "p1", splitAmong: ["p1", "p2", "p3"], createdAt: "2026-12-20" },
    { id: "e2", title: "Cab", amount: 600, paidBy: "p2", splitAmong: ["p1", "p2", "p3"], createdAt: "2026-12-21" },
    { id: "e3", title: "Food", amount: 300, paidBy: "p3", splitAmong: ["p1", "p2", "p3"], createdAt: "2026-12-22" },
  ]);

  const netSum = result.balances.reduce((acc, b) => acc + b.netCents, 0);
  assert.equal(netSum, 0);
  // Raw pairwise has 3 edges (p2->p1, p3->p1, p3->p2); simplified needs only 1 edge (p3->p1: ₹300)
  assert.equal(result.rawTransfers.length, 3);
  assert.equal(result.simplifiedTransfers.length, 1);
  assert.equal(result.simplifiedTransfers[0].fromId, "p3");
  assert.equal(result.simplifiedTransfers[0].toId, "p1");
  assert.equal(result.simplifiedTransfers[0].amountCents, 30000);
});

test("parseReceiptText extracts items, quantities, CGST+SGST tax, and discount", () => {
  const sample = `
    SPICE CRAFT RESTAURANT
    Table 4   Date: 24/12/2026
    2x Paneer Tikka 480.00
    Garlic Naan x4 ₹340
    Dal Makhani 360
    Subtotal 1180.00
    CGST 2.5%
    SGST 2.5%
    Discount 100
    Grand Total 1134.00
    Thank you visit again!
  `;
  const parsed = parseReceiptText(sample);
  assert.equal(parsed.items.length, 3);
  assert.deepEqual(parsed.items[0], { name: "Paneer Tikka", quantity: 2, unitPrice: 240 });
  assert.deepEqual(parsed.items[1], { name: "Garlic Naan", quantity: 4, unitPrice: 85 });
  assert.deepEqual(parsed.items[2], { name: "Dal Makhani", quantity: 1, unitPrice: 360 });
  assert.equal(parsed.taxPercent, 5);
  assert.equal(parsed.discountAmount, 100);
});

test("parseReceiptText handles multi-column POS tables, split lines, and OCR quirks", () => {
  const messy = `
    QTY ITEM RATE AMT
    Butter Chicken 2 350.00 700.00
    Cold Coffee
    180.00
    Masala Chai | 4O 00
    Total 920/-
  `;
  const parsed = parseReceiptText(messy);
  assert.equal(parsed.items.length, 3);
  assert.deepEqual(parsed.items[0], { name: "Butter Chicken", quantity: 2, unitPrice: 350 });
  assert.deepEqual(parsed.items[1], { name: "Cold Coffee", quantity: 1, unitPrice: 180 });
  assert.deepEqual(parsed.items[2], { name: "Masala Chai", quantity: 1, unitPrice: 40 });
});

test("parseReceiptText accurately parses Whole Foods US grocery receipt", () => {
  const wholeFoods = `
    WHOLE FOODS MARKET
    North Miami SSC 305-892-5500
    12150 Biscayne Blvd
    North Miami, FL 33181 2712
    BANANA
    4.64 lb @ $0.69 /lb $3.20 F
    BANANA
    2.08 lb @ $0.69 /lb $1.44 F
    GTS GINGERADE KMBCHA $9.29 FT
    LTJLY OG SALT TORT CHIPS $4.99 F
    *Sale* @ 2 for $8.89 -$0.54
    COOKIE BAR
    0.15 lb @ $12.99 /lb $1.95 FT
    Tare Weight 0.03 lb
    365WFM OG MANGO CHUNKS $5.69 F
    365WFM OG BLUEBERRY $8.29 F
    PTYPLS OG SMOOTHIE PCKT $6.99 F
    OG STRAWBERRIES
    2 @ $6.99 ea $13.98 F
    *Sale* @ $4.99 ea -$4.00
    RED SDL GRAPES $7.99 F
    HASS AVOCADO BAG 6CT $2.99 F
    BYO Bag FL -$0.20
    BAG REFUND
    2 EACH
    Subtotal: $66.80
    Total Savings: -$4.74
    Net Sales: $62.06
    Tax: 7.00% $0.78
    Total: $62.84
    Sold Items: 14
    VISA *7714 $62.84
  `;
  const parsed = parseReceiptText(wholeFoods);
  assert.equal(parsed.items.length, 11);
  assert.equal(parsed.items[0].name, "BANANA");
  assert.equal(parsed.items[0].unitPrice, 3.2);
  assert.equal(parsed.items[2].name, "GTS GINGERADE KMBCHA");
  assert.equal(parsed.items[2].unitPrice, 9.29);
  assert.equal(parsed.items[8].name, "OG STRAWBERRIES");
  assert.equal(parsed.items[8].quantity, 2);
  assert.equal(parsed.items[8].unitPrice, 6.99);
  assert.equal(parsed.taxPercent, 7);
  assert.equal(parsed.discountAmount, 4.74);
});

test("calculateBillSplit supports exact flat taxAmount matching grocery receipts", () => {
  const result = calculateBillSplit(
    [{ id: "p1", name: "Meera", color: "#d97706" }],
    [
      { id: "i1", name: "Whole Foods Subtotal", quantity: 1, unitPrice: 66.8, sharedBy: ["p1"] },
    ],
    {
      taxPercent: 7,
      taxAmount: 0.78, // selective FT tax on receipt
      serviceChargePercent: 0,
      tipPercent: 0,
      discountAmount: 4.74,
    }
  );
  assert.equal(result.taxCents, 78);
  assert.equal(result.grandTotalCents, 6284); // exact $62.84!
  assert.equal(result.isBalanced, true);
});
