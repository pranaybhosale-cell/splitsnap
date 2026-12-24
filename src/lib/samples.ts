import { PERSON_COLORS, type SplitSnapState } from "./types";

export const CANTEEN_SAMPLE: SplitSnapState = {
  version: 1,
  mode: "receipt",
  title: "Canteen & Chai Run",
  currency: "INR",
  upiId: "you@okaxis",
  payeeName: "Aarav",
  people: [
    { id: "p1", name: "Aarav", color: PERSON_COLORS[0] },
    { id: "p2", name: "Priya", color: PERSON_COLORS[1] },
    { id: "p3", name: "Rohan", color: PERSON_COLORS[2] },
    { id: "p4", name: "Meera", color: PERSON_COLORS[3] },
  ],
  items: [
    {
      id: "i1",
      name: "Cutting Chai",
      quantity: 4,
      unitPrice: 15,
      sharedBy: ["p1", "p2", "p3", "p4"],
    },
    {
      id: "i2",
      name: "Vada Pav",
      quantity: 4,
      unitPrice: 20,
      sharedBy: ["p1", "p2", "p3", "p4"],
    },
    {
      id: "i3",
      name: "Cheese Maggi",
      quantity: 2,
      unitPrice: 60,
      sharedBy: ["p2", "p3"],
    },
    {
      id: "i4",
      name: "Cold Coffee",
      quantity: 2,
      unitPrice: 70,
      sharedBy: ["p1", "p4"],
    },
  ],
  extras: {
    taxPercent: 0,
    serviceChargePercent: 0,
    tipPercent: 0,
    discountAmount: 0,
  },
  tripExpenses: [
    {
      id: "e1",
      title: "Beach Hostel (2 Nights)",
      amount: 6400,
      paidBy: "p1",
      splitAmong: ["p1", "p2", "p3", "p4"],
      createdAt: "2026-12-20",
    },
    {
      id: "e2",
      title: "Scooter Rentals",
      amount: 1600,
      paidBy: "p2",
      splitAmong: ["p1", "p2", "p3", "p4"],
      createdAt: "2026-12-20",
    },
    {
      id: "e3",
      title: "Dinner at Shack",
      amount: 2100,
      paidBy: "p3",
      splitAmong: ["p1", "p2", "p3", "p4"],
      createdAt: "2026-12-21",
    },
    {
      id: "e4",
      title: "Auto & Petrol",
      amount: 600,
      paidBy: "p4",
      splitAmong: ["p1", "p2", "p3"],
      createdAt: "2026-12-22",
    },
  ],
  rickshawRides: [
    {
      id: "r1",
      route: "Station ↔ College",
      fare: 80,
      paidBy: "p1",
      riders: [
        { personId: "p1", weight: 1 },
        { personId: "p2", weight: 1 },
        { personId: "p3", weight: 1 },
        { personId: "p4", weight: 0.5 },
      ],
      createdAt: "09:15 AM",
    },
  ],
};

export const FRIDAY_DINNER_SAMPLE: SplitSnapState = CANTEEN_SAMPLE;

export const GOA_TRIP_SAMPLE: SplitSnapState = {
  ...CANTEEN_SAMPLE,
  mode: "trip",
  title: "Weekend Hostel Trip",
};

export const AUTO_SAMPLE: SplitSnapState = {
  ...CANTEEN_SAMPLE,
  mode: "rickshaw",
  title: "College Auto Split",
};

export const EMPTY_BILL_STATE: SplitSnapState = {
  version: 1,
  mode: "receipt",
  title: "New Bill",
  currency: "INR",
  upiId: "",
  payeeName: "",
  people: [
    { id: "p1", name: "You", color: PERSON_COLORS[0] },
    { id: "p2", name: "Friend", color: PERSON_COLORS[1] },
  ],
  items: [],
  extras: {
    taxPercent: 0,
    serviceChargePercent: 0,
    tipPercent: 0,
    discountAmount: 0,
  },
  tripExpenses: [],
  rickshawRides: [],
};
