"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  ScanLine,
  SwitchCamera,
  Trash2,
  Upload,
  X,
  AlertCircle,
} from "lucide-react";
import {
  parseReceiptText,
  type ParsedReceiptLine,
} from "@/lib/parseReceiptText";
import { preprocessReceiptImage } from "@/lib/preprocessImage";
import { CURRENCIES, type CurrencyCode } from "@/lib/types";

interface ReceiptScannerModalProps {
  open: boolean;
  currency: CurrencyCode;
  existingItemCount: number;
  onClose: () => void;
  onImport: (payload: {
    items: ParsedReceiptLine[];
    currency?: CurrencyCode;
    taxAmount?: number;
    taxPercent?: number;
    serviceChargePercent?: number;
    discountAmount?: number;
    replaceExisting: boolean;
    engineLabel: string;
  }) => void;
}

type ScannerTab = "camera" | "upload" | "paste";

export function ReceiptScannerModal({
  open,
  currency,
  existingItemCount,
  onClose,
  onImport,
}: ReceiptScannerModalProps) {
  const [tab, setTab] = useState<ScannerTab>("camera");
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");

  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("");
  const [errorText, setErrorText] = useState<string | null>(null);

  const [engineLabel, setEngineLabel] = useState<string>("");
  const [rawOcrText, setRawOcrText] = useState<string>("");
  const [showRawText, setShowRawText] = useState(false);
  const [parsedItems, setParsedItems] = useState<ParsedReceiptLine[] | null>(
    null
  );
  const [taxPercent, setTaxPercent] = useState<number | undefined>(undefined);
  const [taxAmount, setTaxAmount] = useState<number | undefined>(undefined);
  const [serviceChargePercent, setServiceChargePercent] = useState<
    number | undefined
  >(undefined);
  const [detectedCurrency, setDetectedCurrency] = useState<
    CurrencyCode | undefined
  >(undefined);
  const [receiptTotal, setReceiptTotal] = useState<number | undefined>(
    undefined
  );
  const [discountAmount, setDiscountAmount] = useState<number | undefined>(
    undefined
  );
  const [replaceExisting, setReplaceExisting] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currencySymbol = CURRENCIES[currency].symbol;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (facing: "environment" | "user") => {
      stopCamera();
      setCameraError(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          "Live camera isn't available in this browser context. Use Upload Photo or Paste Text instead."
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraActive(true);
      } catch {
        setCameraError(
          "Camera permission was blocked or no camera was found. You can still upload a receipt photo."
        );
      }
    },
    [stopCamera]
  );

  // Start/stop camera cleanly with modal open & tab state
  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    if (tab === "camera" && !previewUrl && parsedItems === null) {
      void startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, tab, facingMode, previewUrl, parsedItems, startCamera, stopCamera]);

  // Revoke object URLs on change/unmount
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetCapture = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSelectedFile(null);
    setParsedItems(null);
    setErrorText(null);
    setStatusText("");
    setProgress(0);
    setTaxPercent(undefined);
    setTaxAmount(undefined);
    setServiceChargePercent(undefined);
    setDetectedCurrency(undefined);
    setReceiptTotal(undefined);
    setDiscountAmount(undefined);
    setReplaceExisting(true);
    setEngineLabel("");
    setRawOcrText("");
    setShowRawText(false);
  };

  const handleClose = () => {
    stopCamera();
    resetCapture();
    onClose();
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], "receipt-capture.jpg", {
          type: "image/jpeg",
        });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
        setSelectedFile(file);
        stopCamera();
      },
      "image/jpeg",
      0.92
    );
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setSelectedFile(file);
    setParsedItems(null);
    setErrorText(null);
  };

  const runSmartScan = async (file: File) => {
    setScanning(true);
    setErrorText(null);
    setProgress(10);
    setStatusText("Checking AI scanner...");

    try {
      // 1) Try Gemini Vision API first if configured on server
      const formData = new FormData();
      formData.append("image", file);
      const aiRes = await fetch("/api/scan-receipt", {
        method: "POST",
        body: formData,
      }).catch(() => null);

      if (aiRes && aiRes.ok) {
        const aiData = (await aiRes.json()) as {
          configured?: boolean;
          provider?: string;
          currency?: CurrencyCode;
          items?: ParsedReceiptLine[];
          taxAmount?: number;
          taxPercent?: number;
          serviceChargePercent?: number;
          discountAmount?: number;
          receiptTotal?: number;
        };
        if (aiData.configured && aiData.items && aiData.items.length > 0) {
          setParsedItems(aiData.items);
          setDetectedCurrency(aiData.currency);
          setTaxAmount(aiData.taxAmount);
          setTaxPercent(aiData.taxPercent);
          setServiceChargePercent(aiData.serviceChargePercent ?? 0);
          setDiscountAmount(aiData.discountAmount);
          setReceiptTotal(aiData.receiptTotal);
          setEngineLabel(aiData.provider || "Cloud Vision AI");
          setProgress(100);
          setStatusText("Done");
          setScanning(false);
          return;
        }
      }

      // 2) Fallback: Preprocess image + local Tesseract.js OCR (PSM 6 for receipt tables)
      setStatusText("Enhancing image contrast...");
      setProgress(18);
      const enhancedBlob = await preprocessReceiptImage(file).catch(() => file);

      setStatusText("Running local OCR...");
      setProgress(25);

      const { createWorker, PSM } = await import("tesseract.js");
      const worker = await createWorker("eng", 1, {
        logger: (m) => {
          if (m.status === "recognizing text") {
            setProgress(30 + Math.round(m.progress * 65));
            setStatusText(
              `Reading receipt text... ${Math.round(m.progress * 100)}%`
            );
          } else if (m.status) {
            setStatusText(
              m.status.charAt(0).toUpperCase() + m.status.slice(1) + "..."
            );
          }
        },
      });

      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        preserve_interword_spaces: "1",
      });

      const ocrResult = await worker.recognize(enhancedBlob);
      await worker.terminate();

      const extractedText = ocrResult.data.text || "";
      setRawOcrText(extractedText);

      const parsed = parseReceiptText(extractedText);
      setTaxPercent(parsed.taxPercent);
      setDiscountAmount(parsed.discountAmount);
      setParsedItems(parsed.items);
      setEngineLabel("Local Browser OCR (Enhanced)");
      setProgress(100);

      if (parsed.items.length === 0) {
        setShowRawText(true);
        setErrorText(
          "Couldn't auto-detect priced rows. Expand the raw text below to clean up lines and click Re-Parse, or add rows manually."
        );
      }
    } catch {
      setErrorText(
        "Scanning failed. Make sure the image is readable, or paste the receipt text manually."
      );
    } finally {
      setScanning(false);
    }
  };

  const handleParseText = () => {
    const parsed = parseReceiptText(pastedText);
    setTaxPercent(parsed.taxPercent);
    setDiscountAmount(parsed.discountAmount);
    setParsedItems(parsed.items);
    setEngineLabel("Smart Text Parser");
    if (parsed.items.length === 0) {
      setErrorText(
        "No items found. Format lines like 'Paneer Tikka 480' or '2x Garlic Naan 170'."
      );
    } else {
      setErrorText(null);
    }
  };

  const updateParsedItem = (
    idx: number,
    patch: Partial<ParsedReceiptLine>
  ) => {
    setParsedItems((prev) =>
      prev ? prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)) : prev
    );
  };

  const removeParsedItem = (idx: number) => {
    setParsedItems((prev) =>
      prev ? prev.filter((_, i) => i !== idx) : prev
    );
  };

  const handleConfirmImport = () => {
    if (!parsedItems || parsedItems.length === 0) return;
    onImport({
      items: parsedItems.filter((it) => it.name.trim() && it.unitPrice > 0),
      currency: detectedCurrency,
      taxAmount,
      taxPercent,
      serviceChargePercent,
      discountAmount,
      replaceExisting,
      engineLabel,
    });
    handleClose();
  };

  const previewCurrencySymbol = CURRENCIES[currency].symbol;
  const computedSubtotal = (parsedItems ?? []).reduce(
    (acc, it) => acc + it.quantity * it.unitPrice,
    0
  );
  const computedTax =
    taxAmount !== undefined
      ? taxAmount
      : Math.max(0, computedSubtotal - (discountAmount ?? 0)) *
        ((taxPercent ?? 0) / 100);
  const computedGrandTotal =
    Math.max(0, computedSubtotal - (discountAmount ?? 0)) + computedTax;
  const totalMatchesReceipt =
    receiptTotal !== undefined &&
    Math.abs(computedGrandTotal - receiptTotal) <= 0.05;

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Scan Receipt"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-200 dark:ring-emerald-500/30">
              <ScanLine className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Scan Receipt
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Works offline with local OCR (no API key needed)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
            aria-label="Close scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        {parsedItems === null && (
          <div className="grid grid-cols-3 gap-1 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/70 p-1.5">
            <button
              type="button"
              onClick={() => {
                resetCapture();
                setTab("camera");
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                tab === "camera"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Live Camera
            </button>
            <button
              type="button"
              onClick={() => {
                resetCapture();
                setTab("upload");
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                tab === "upload"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Photo
            </button>
            <button
              type="button"
              onClick={() => {
                resetCapture();
                setTab("paste");
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                tab === "paste"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Paste Text
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {parsedItems !== null ? (
            /* Step 2: Review Extracted Items */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200 dark:ring-emerald-500/30">
                  <Check className="h-3.5 w-3.5" />
                  Scanned via {engineLabel}
                </span>
                <button
                  type="button"
                  onClick={resetCapture}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800"
                >
                  <RefreshCw className="h-3 w-3" />
                  Scan another
                </button>
              </div>

              {errorText && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorText}</span>
                </div>
              )}

              <div className="space-y-2">
                {parsedItems.map((it, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-2"
                  >
                    <input
                      type="text"
                      value={it.name}
                      onChange={(e) =>
                        updateParsedItem(idx, { name: e.target.value })
                      }
                      className="col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) =>
                        updateParsedItem(idx, {
                          quantity: Math.max(
                            1,
                            parseInt(e.target.value || "1", 10) || 1
                          ),
                        })
                      }
                      className="col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-1.5 py-1.5 text-center text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                      aria-label="Qty"
                    />
                    <div className="relative col-span-3">
                      <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[10px] text-slate-400">
                        {currencySymbol}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.unitPrice}
                        onChange={(e) =>
                          updateParsedItem(idx, {
                            unitPrice: Math.max(
                              0,
                              parseFloat(e.target.value || "0") || 0
                            ),
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-1.5 pr-1.5 pl-5 text-right text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                        aria-label="Price"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeParsedItem(idx)}
                      className="col-span-1 flex justify-center rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  setParsedItems((prev) => [
                    ...(prev ?? []),
                    { name: "", quantity: 1, unitPrice: 0 },
                  ])
                }
                className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 transition hover:border-emerald-400 hover:text-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add missing row
              </button>

              {rawOcrText && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  >
                    <span>Raw scanned text (edit &amp; re-parse)</span>
                    {showRawText ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {showRawText && (
                    <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 p-3">
                      <textarea
                        rows={5}
                        value={rawOcrText}
                        onChange={(e) => setRawOcrText(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 font-mono text-[11px] text-slate-800 dark:text-slate-200 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const reparsed = parseReceiptText(rawOcrText);
                          setParsedItems(reparsed.items);
                          setTaxPercent(reparsed.taxPercent);
                          setDiscountAmount(reparsed.discountAmount);
                          setErrorText(
                            reparsed.items.length === 0
                              ? "Still no items detected. Put each item and price on one line like: Paneer Tikka 480"
                              : null
                          );
                        }}
                        className="rounded-lg bg-slate-900 dark:bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-emerald-500"
                      >
                        Re-parse text
                      </button>
                    </div>
                  )}
                </div>
              )}

              {(taxAmount !== undefined ||
                taxPercent !== undefined ||
                discountAmount !== undefined ||
                receiptTotal !== undefined ||
                detectedCurrency !== undefined) && (
                <div className="space-y-1.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {detectedCurrency && (
                      <span>
                        Currency:{" "}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {CURRENCIES[detectedCurrency].label}
                        </strong>
                      </span>
                    )}
                    {taxAmount !== undefined ? (
                      <span>
                        Exact Tax:{" "}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {previewCurrencySymbol}
                          {taxAmount.toFixed(2)}
                        </strong>
                      </span>
                    ) : (
                      taxPercent !== undefined && (
                        <span>
                          Tax:{" "}
                          <strong className="text-slate-900 dark:text-slate-100">
                            {taxPercent}%
                          </strong>
                        </span>
                      )
                    )}
                    {discountAmount !== undefined && discountAmount > 0 && (
                      <span>
                        Discount:{" "}
                        <strong className="text-emerald-700 dark:text-emerald-300">
                          −{previewCurrencySymbol}
                          {discountAmount.toFixed(2)}
                        </strong>
                      </span>
                    )}
                  </div>
                  {receiptTotal !== undefined && (
                    <div
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        totalMatchesReceipt
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      <Check className="h-3 w-3" />
                      {totalMatchesReceipt
                        ? `Matches receipt total: ${previewCurrencySymbol}${receiptTotal.toFixed(2)}`
                        : `Computed ${previewCurrencySymbol}${computedGrandTotal.toFixed(2)} vs receipt ${previewCurrencySymbol}${receiptTotal.toFixed(2)}`}
                    </div>
                  )}
                </div>
              )}

              {existingItemCount > 0 && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    Replace existing {existingItemCount} bill items &amp; reset
                    old preset extras
                  </span>
                </label>
              )}

              <button
                type="button"
                disabled={parsedItems.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {replaceExisting && existingItemCount > 0
                  ? `Load ${parsedItems.length} Scanned ${parsedItems.length === 1 ? "Item" : "Items"}`
                  : `Add ${parsedItems.length} ${parsedItems.length === 1 ? "Item" : "Items"} to Bill`}
              </button>
            </div>
          ) : tab === "paste" ? (
            /* Paste Raw Receipt Text */
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste receipt lines from Zomato, Swiggy, email, or notes:
              </p>
              <textarea
                rows={7}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={`2x Paneer Tikka 480\nGarlic Naan x4 340\nDal Makhani 360\nCGST 2.5%\nSGST 2.5%\nDiscount 100`}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
              />
              {errorText && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorText}</span>
                </div>
              )}
              <button
                type="button"
                disabled={!pastedText.trim()}
                onClick={handleParseText}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-50"
              >
                <ScanLine className="h-4 w-4" />
                Extract Items
              </button>
            </div>
          ) : previewUrl ? (
            /* Captured / Uploaded Image Preview + Scan Trigger */
            <div className="space-y-3">
              <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Receipt preview"
                  className="max-h-72 w-full object-contain"
                />
              </div>

              {scanning && (
                <div className="space-y-1.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 p-3">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                      {statusText}
                    </span>
                    <span className="tabular-nums">{progress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {errorText && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs text-rose-800 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorText}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={resetCapture}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" />
                  Retake
                </button>
                <button
                  type="button"
                  disabled={scanning || !selectedFile}
                  onClick={() => selectedFile && void runSmartScan(selectedFile)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {scanning ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Scanning...
                    </>
                  ) : (
                    <>
                      <ScanLine className="h-4 w-4" />
                      Extract Items
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : tab === "camera" ? (
            /* Live Camera Viewfinder */
            <div className="space-y-3">
              <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-slate-950">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                {cameraActive && (
                  <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-emerald-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.3)]" />
                )}
                {!cameraActive && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <span className="text-xs">Opening camera...</span>
                  </div>
                )}
                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <AlertCircle className="h-7 w-7 text-amber-400" />
                    <p className="text-xs text-slate-200">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => setTab("upload")}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Upload Photo Instead
                    </button>
                  </div>
                )}
              </div>

              <canvas ref={canvasRef} className="hidden" />

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) =>
                      prev === "environment" ? "user" : "environment"
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  <SwitchCamera className="h-4 w-4" />
                  Flip
                </button>
                <button
                  type="button"
                  disabled={!cameraActive}
                  onClick={handleCapturePhoto}
                  className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  Capture Receipt
                </button>
              </div>
            </div>
          ) : (
            /* Upload Photo Dropzone */
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileChange(e.dataTransfer.files?.[0]);
              }}
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-6 py-12 text-center transition hover:border-emerald-400"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white dark:bg-slate-900 text-emerald-600 shadow-2xs ring-1 ring-slate-200">
                <Upload className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Drop a receipt photo here
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  JPG, PNG, or WebP — processed locally in your browser
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl bg-slate-900 dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:hover:bg-emerald-500"
              >
                Choose Photo
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
