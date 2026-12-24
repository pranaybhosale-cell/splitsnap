"use client";

import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import { buildUpiUri, formatMoney } from "@/lib/upi";
import type { CurrencyCode } from "@/lib/types";

interface QrPayModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  payerName: string;
  payeeName: string;
  upiId: string;
  amountCents: number;
  currency: CurrencyCode;
  note: string;
}

export function QrPayModal({
  open,
  onClose,
  title,
  payerName,
  payeeName,
  upiId,
  amountCents,
  currency,
  note,
}: QrPayModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!open) return null;

  const hasUpi = currency === "INR" && upiId.trim().length > 0;
  const upiUri = hasUpi
    ? buildUpiUri({ upiId, payeeName, amountCents, note })
    : "";

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard API may be unavailable on non-secure origins
    }
  };

  const formattedAmount = formatMoney(amountCents, currency);
  const reminderText = hasUpi
    ? `Hey ${payerName}, your share for ${title} is ${formattedAmount}. You can pay via UPI: ${upiId.trim()}`
    : `Hey ${payerName}, your share for ${title} is ${formattedAmount}.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Payment details for ${payerName}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-emerald-600 uppercase">
              {hasUpi ? "UPI Instant Pay" : "Payment Summary"}
            </p>
            <h3 className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
              {payerName} owes {formattedAmount}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {hasUpi ? (
          <>
            <div className="mx-auto mb-4 flex w-fit flex-col items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
              <QRCodeSVG value={upiUri} size={184} level="M" includeMargin />
              <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                Scan with GPay, PhonePe, or Paytm
              </p>
            </div>

            <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">UPI ID</p>
                <p className="truncate font-mono text-sm font-medium text-slate-800 dark:text-slate-200">
                  {upiId.trim()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(upiId.trim(), "upi")}
                className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 shadow-2xs ring-1 ring-slate-200 transition hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {copiedKey === "upi" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={upiUri}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                <ExternalLink className="h-4 w-4" />
                Open UPI App
              </a>
              <button
                type="button"
                onClick={() => copyText(reminderText, "msg")}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                {copiedKey === "msg" ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy Reminder
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 p-3 text-sm text-amber-900 dark:text-amber-200">
              {currency === "INR"
                ? "Add a UPI ID in the breakdown panel to generate a scannable QR code."
                : "UPI QR codes are available when currency is set to INR (₹)."}
            </div>
            <button
              type="button"
              onClick={() => copyText(reminderText, "msg")}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:hover:bg-emerald-500"
            >
              {copiedKey === "msg" ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  Reminder Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy Payment Reminder
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
