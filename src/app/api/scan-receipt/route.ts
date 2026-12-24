import { NextResponse } from "next/server";
import { parseReceiptText } from "@/lib/parseReceiptText";
import type { CurrencyCode } from "@/lib/types";

interface ParsedReceiptResponse {
  currency?: CurrencyCode;
  items: Array<{ name: string; quantity: number; unitPrice: number }>;
  taxAmount?: number;
  taxPercent?: number;
  serviceChargePercent?: number;
  discountAmount?: number;
  receiptTotal?: number;
}

const RECEIPT_PROMPT = [
  "Extract every purchased item and exact financial summary from this restaurant or grocery receipt.",
  "Ignore store address, phone numbers, tax flags like F/FT, subtotals, net sales, sold items count, payment lines, and return policy.",
  "Detect currency: 'USD' for $, 'INR' for ₹/Rs, or 'EUR' for €.",
  "For weighted or multi-line items (like BANANA followed by 4.64 lb @ $0.69/lb $3.20 F), use name='BANANA', quantity=1, unitPrice=3.20.",
  "For quantity multi-line items (like OG STRAWBERRIES followed by 2 @ $6.99 ea $13.98), use name='OG STRAWBERRIES', quantity=2, unitPrice=6.99.",
  "Extract the EXACT printed tax dollar/rupee amount into taxAmount (e.g., for 'Tax: 7.00% $0.78', set taxAmount=0.78 and taxPercent=7).",
  "Set serviceChargePercent to 0 unless a service charge percentage is explicitly printed on the receipt.",
  "Use Total Savings (or sum individual discounts) as a positive number for discountAmount.",
  "Set receiptTotal to the final printed Total amount on the receipt.",
  "Return ONLY valid JSON with this exact shape:",
  '{"currency":"USD","items":[{"name":"string","quantity":1,"unitPrice":0}],"taxAmount":0,"taxPercent":0,"serviceChargePercent":0,"discountAmount":0,"receiptTotal":0}',
].join(" ");

function sanitizeCurrency(val: unknown): CurrencyCode | undefined {
  if (val === "INR" || val === "USD" || val === "EUR") return val;
  return undefined;
}

function sanitizePositiveNum(val: unknown): number | undefined {
  if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
    return Math.round(val * 100) / 100;
  }
  return undefined;
}

function sanitizeParsed(parsed: ParsedReceiptResponse): ParsedReceiptResponse {
  const cleanItems = Array.isArray(parsed.items)
    ? parsed.items
        .filter(
          (it) =>
            typeof it.name === "string" &&
            it.name.trim().length > 0 &&
            typeof it.unitPrice === "number" &&
            Number.isFinite(it.unitPrice) &&
            it.unitPrice > 0
        )
        .map((it) => ({
          name: it.name.trim(),
          quantity:
            typeof it.quantity === "number" && it.quantity > 0
              ? Math.round(it.quantity)
              : 1,
          unitPrice: Math.round(it.unitPrice * 100) / 100,
        }))
    : [];

  return {
    currency: sanitizeCurrency(parsed.currency),
    items: cleanItems,
    taxAmount: sanitizePositiveNum(parsed.taxAmount),
    taxPercent: sanitizePositiveNum(parsed.taxPercent),
    serviceChargePercent: sanitizePositiveNum(parsed.serviceChargePercent) ?? 0,
    discountAmount: sanitizePositiveNum(parsed.discountAmount) ?? 0,
    receiptTotal: sanitizePositiveNum(parsed.receiptTotal),
  };
}

function extractJsonObject(raw: string): ParsedReceiptResponse {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  const jsonStr =
    start !== -1 && end > start ? candidate.slice(start, end + 1) : candidate;
  return JSON.parse(jsonStr) as ParsedReceiptResponse;
}

export async function POST(request: Request) {
  const groqKey = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  const ocrSpaceKey = process.env.OCRSPACE_API_KEY;

  if (!groqKey && !geminiKey && !ocrSpaceKey) {
    return NextResponse.json({
      configured: false,
      message:
        "No cloud OCR key configured. Add GROQ_API_KEY (free, no card), GEMINI_API_KEY, or OCRSPACE_API_KEY in .env.local — or use local browser OCR.",
    });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { configured: true, message: "No image file provided." },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const base64 = Buffer.from(bytes).toString("base64");
    const mimeType = file.type || "image/jpeg";

    // 1) Groq Vision (free tier, no credit card, fast structured JSON)
    if (groqKey) {
      try {
        const res = await fetch(
          "https://api.groq.com/openai/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${groqKey}`,
            },
            body: JSON.stringify({
              model: "qwen/qwen3.8-27b",
              temperature: 0.1,
              response_format: { type: "json_object" },
              messages: [
                {
                  role: "user",
                  content: [
                    { type: "text", text: RECEIPT_PROMPT },
                    {
                      type: "image_url",
                      image_url: { url: `data:${mimeType};base64,${base64}` },
                    },
                  ],
                },
              ],
            }),
          }
        );

        if (res.ok) {
          const payload = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const rawText = payload.choices?.[0]?.message?.content ?? "{}";
          const clean = sanitizeParsed(extractJsonObject(rawText));
          if (clean.items.length > 0) {
            return NextResponse.json({
              configured: true,
              provider: "Groq Vision AI",
              ...clean,
            });
          }
        }
      } catch {
        // Fall through to next provider
      }
    }

    // 2) Gemini Vision
    if (geminiKey) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: RECEIPT_PROMPT },
                    { inline_data: { mime_type: mimeType, data: base64 } },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: "application/json",
                temperature: 0.1,
              },
            }),
          }
        );

        if (res.ok) {
          const payload = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const rawText =
            payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
          const clean = sanitizeParsed(extractJsonObject(rawText));
          if (clean.items.length > 0) {
            return NextResponse.json({
              configured: true,
              provider: "Gemini Vision AI",
              ...clean,
            });
          }
        }
      } catch {
        // Fall through to next provider
      }
    }

    // 3) OCR.space Engine 2 (free 25k/mo, no credit card)
    if (ocrSpaceKey) {
      try {
        const body = new FormData();
        body.append("apikey", ocrSpaceKey);
        body.append("OCREngine", "2");
        body.append("isTable", "true");
        body.append("base64Image", `data:${mimeType};base64,${base64}`);

        const res = await fetch("https://api.ocr.space/parse/image", {
          method: "POST",
          body,
        });

        if (res.ok) {
          const data = (await res.json()) as {
            ParsedResults?: Array<{ ParsedText?: string }>;
          };
          const text = data.ParsedResults?.[0]?.ParsedText ?? "";
          if (text.trim()) {
            const parsed = parseReceiptText(text);
            if (parsed.items.length > 0) {
              return NextResponse.json({
                configured: true,
                provider: "OCR.space (Engine 2)",
                items: parsed.items,
                taxPercent: parsed.taxPercent,
                discountAmount: parsed.discountAmount,
                serviceChargePercent: 0,
              });
            }
          }
        }
      } catch {
        // Fall through to client fallback
      }
    }

    return NextResponse.json({
      configured: false,
      message:
        "Cloud OCR providers didn't return items. Falling back to local browser OCR.",
    });
  } catch {
    return NextResponse.json(
      {
        configured: false,
        message: "Failed to process receipt image. Falling back to local OCR.",
      },
      { status: 500 }
    );
  }
}
