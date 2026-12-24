# SplitSnap — Zero-Math Bill & Trip Splitter

A fast, zero-login web app for splitting itemized restaurant bills proportionally and simplifying group trip settlements — with instant **UPI QR codes** and **compressed shareable URLs**.

Built with **Next.js (App Router), TypeScript, Tailwind CSS**, and pure, unit-tested integer-math algorithms.

---

## Why This Project Exists

Most bill-splitting apps are either:
- Paywalled behind accounts and subscriptions just to split dinner, or
- Naive floating-point calculators where individual shares don't add up to the real bill total.

**SplitSnap** fixes both: open the link, tap who shared what, and get an exact settlement + scannable UPI QR code in seconds.

---

## Key Features

- **Receipt Split Mode**
  - Add/edit/delete itemized dishes with quantities and unit prices
  - Tap person chips to toggle who shared each item (`All` / `None` shortcuts)
  - Proportional GST/tax, service charge, tip, and flat discount allocation
  - **Guaranteed exact match** using integer math + Largest-Remainder rounding (zero rounding drift)
- **Trip Settle Mode**
  - Log group expenses with custom participant subsets
  - **Min-Cash-Flow debt simplification** algorithm with a live *Before vs. After* transfer comparison toggle
  - Per-person net balance visualization bars
- **Instant Sharing & Payments**
  - **Zero-backend share links** compressed straight into the URL hash using `lz-string`
  - **Scannable UPI QR codes** (`upi://pay` deep link + copyable UPI ID) when currency is set to `₹`
  - One-click **WhatsApp-ready summary** copy
- **Optional AI Receipt Scanning**
  - `/api/scan-receipt` integrates with Gemini Vision (`gemini-2.5-flash`) when `GEMINI_API_KEY` is provided in `.env.local`
  - Fails gracefully with zero crashes when unconfigured so live portfolio demos always work smoothly
- **Built-in Sample Presets**
  - *Friday Dinner* and *Goa Weekend Trip* load instantly with one click

---

## Engineering Deep Dive

### 1. Largest-Remainder Allocation (`src/lib/splitBill.ts`)
Instead of floating-point division (which often causes ₹100 split 3 ways to sum to ₹99.99), all currency calculations run in integer minor units (cents/paise). Fractional remainders are distributed to the buckets with the largest fractional part (Hamilton method), guaranteeing:

`sum(personTotals) === grandTotal`

### 2. Greedy Min-Cash-Flow Graph Algorithm (`src/lib/simplifyDebts.ts`)
Naive group tracking creates up to `O(n²)` pairwise transfers. SplitSnap computes net balances per person, then greedily matches the largest debtor with the largest creditor until all balances hit zero — reducing transfer counts dramatically while preserving every person's exact net balance.

---

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Run Algorithm Unit Tests

```bash
node --experimental-strip-types --test src/tests/algorithms.test.ts
```

### Optional: Enable AI Receipt Scanning

Create `.env.local`:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

---

## Deploy to Vercel

Push this folder to GitHub and import it into Vercel (zero config required). Optionally add `GEMINI_API_KEY` in Vercel Project Settings → Environment Variables to enable photo receipt scanning.
