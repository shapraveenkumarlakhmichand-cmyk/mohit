import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Plus,
  ScanBarcode,
  Search,
  Upload,
  VideoOff,
  X,
} from 'lucide-react';
import { formatINR } from '../services/storageService';
import { InventoryItem } from '../types/erp';
import { playScanBeep } from '../utils/soundFeedback';
import { ProductThumbnail } from './ProductThumbnail';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  mode?: 'pos-scan' | 'pick-code';
  inventory: InventoryItem[];
  onClose: () => void;
  onLocateItem?: (query: string) => void;
  onAddToCart?: (item: InventoryItem) => { ok: boolean; error?: string };
  onAddToCartWithQty?: (item: InventoryItem, qty: number) => { ok: boolean; error?: string };
  onCodeCaptured?: (code: string) => void;
}

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: ImageBitmapSource) => Promise<BarcodeDetectorResult[]>;
}

type BarcodeDetectorConstructor = new (options?: {
  formats?: string[];
}) => BarcodeDetectorInstance;

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  mode = 'pos-scan',
  inventory,
  onClose,
  onLocateItem,
  onAddToCart,
  onAddToCartWithQty,
  onCodeCaptured,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [bulkQty, setBulkQty] = useState('1');
  const [isDecodingImage, setIsDecodingImage] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [scannerEngine, setScannerEngine] = useState<'native' | 'html5-qrcode' | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanFlash, setScanFlash] = useState(false);
  const [scanBanner, setScanBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const html5ContainerId = 'pos-html5-qrcode-reader';
  const html5FileContainerId = 'pos-html5-qrcode-file-tmp';

  const stopCamera = useCallback(async () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (html5QrRef.current) {
      try {
        if (html5QrRef.current.isScanning) {
          await html5QrRef.current.stop();
        }
        html5QrRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      html5QrRef.current = null;
    }
    setCameraActive(false);
    setScannerEngine(null);
  }, []);

  const triggerVisualFlash = useCallback(() => {
    setScanFlash(true);
    window.setTimeout(() => setScanFlash(false), 320);
  }, []);

  const handleDetectedCode = useCallback(
    (rawCode: string, fromCamera: boolean) => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;

      // Cooldown guard for continuous camera frames
      const now = Date.now();
      if (
        fromCamera &&
        lastScanRef.current.code === cleaned &&
        now - lastScanRef.current.at < 1300
      ) {
        return;
      }
      lastScanRef.current = { code: cleaned, at: now };

      if (mode === 'pick-code') {
        playScanBeep(true);
        triggerVisualFlash();
        onCodeCaptured?.(cleaned);
        stopCamera();
        onClose();
        return;
      }

      // POS Scan mode: find exact barcode/SKU match first, then fallback to contains
      const lower = cleaned.toLowerCase();
      const matched =
        inventory.find(
          (i) =>
            i.barcode?.trim().toLowerCase() === lower || i.sku.trim().toLowerCase() === lower
        ) ||
        inventory.find(
          (i) =>
            (i.barcode?.toLowerCase().includes(lower) ?? false) ||
            i.sku.toLowerCase().includes(lower) ||
            i.name.toLowerCase() === lower
        );

      setCodeInput(cleaned);

      if (!matched) {
        playScanBeep(false);
        setScanBanner({
          type: 'error',
          text: `No stock item found for barcode "${cleaned}".`,
        });
        return;
      }

      if (onAddToCartWithQty || onAddToCart) {
        const parsedQty = Number(bulkQty);
        const effQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;
        const res = onAddToCartWithQty
          ? onAddToCartWithQty(matched, effQty)
          : onAddToCart!(matched);
        if (!res.ok) {
          playScanBeep(false);
          setScanBanner({
            type: 'error',
            text: res.error || `Cannot add ${matched.name}.`,
          });
          return;
        }
        playScanBeep(true);
        triggerVisualFlash();
        setScanBanner({
          type: 'success',
          text: `Scanned & added +${effQty} ${matched.unit}: ${matched.name} (${formatINR(matched.unitPrice)})`,
        });
      }
    },
    [
      bulkQty,
      inventory,
      mode,
      onAddToCart,
      onAddToCartWithQty,
      onClose,
      onCodeCaptured,
      stopCamera,
      triggerVisualFlash,
    ]
  );

  useEffect(() => {
    if (isOpen) {
      setCodeInput('');
      setCameraError(null);
      setScanBanner(null);
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
    } else {
      void stopCamera();
    }
    return () => {
      void stopCamera();
    };
  }, [isOpen, stopCamera]);

  // Native BarcodeDetector polling loop when native engine is active
  useEffect(() => {
    if (!cameraActive || scannerEngine !== 'native' || !videoRef.current) return;

    const win = window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor };
    if (!win.BarcodeDetector) return;

    const detector = new win.BarcodeDetector({
      formats: [
        'ean_13',
        'ean_8',
        'upc_a',
        'upc_e',
        'code_128',
        'code_39',
        'code_93',
        'itf',
        'qr_code',
      ],
    });

    const intervalId = window.setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      try {
        const codes = await detector.detect(video);
        const raw = codes[0]?.rawValue?.trim();
        if (raw) {
          handleDetectedCode(raw, true);
        }
      } catch {
        // Ignore transient frame errors
      }
    }, 280);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [cameraActive, scannerEngine, handleDetectedCode]);

  const startCamera = async () => {
    setCameraError(null);
    setScanBanner(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser. Use the USB/manual barcode input below.'
      );
      return;
    }

    const win = window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor };

    // 1. Prefer native hardware-accelerated BarcodeDetector when available
    if (win.BarcodeDetector) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        streamRef.current = stream;
        setScannerEngine('native');
        setCameraActive(true);
        window.setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
        }, 60);
        return;
      } catch {
        // Fall through to html5-qrcode or error if camera denied
      }
    }

    // 2. Fallback to html5-qrcode for universal mobile browser support (iOS Safari, Firefox, etc.)
    try {
      setScannerEngine('html5-qrcode');
      setCameraActive(true);
      window.setTimeout(async () => {
        try {
          const scanner = new Html5Qrcode(html5ContainerId);
          html5QrRef.current = scanner;
          await scanner.start(
            { facingMode: 'environment' },
            {
              fps: 10,
              qrbox: { width: 250, height: 150 },
            },
            (decodedText) => {
              handleDetectedCode(decodedText, true);
            },
            () => {
              // Ignore per-frame decode misses
            }
          );
        } catch {
          setCameraError(
            'Could not access rear camera. Grant camera permission or use a USB/manual barcode entry.'
          );
          void stopCamera();
        }
      }, 80);
    } catch {
      setCameraError('Unable to initialize camera barcode scanner.');
      void stopCamera();
    }
  };

  const handleImageFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    setScanBanner(null);
    setIsDecodingImage(true);
    try {
      const win = window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor };
      if (win.BarcodeDetector && typeof createImageBitmap === 'function') {
        try {
          const bitmap = await createImageBitmap(file);
          const detector = new win.BarcodeDetector({
            formats: [
              'ean_13',
              'ean_8',
              'upc_a',
              'upc_e',
              'code_128',
              'code_39',
              'code_93',
              'itf',
              'qr_code',
            ],
          });
          const codes = await detector.detect(bitmap);
          bitmap.close?.();
          const raw = codes[0]?.rawValue?.trim();
          if (raw) {
            handleDetectedCode(raw, false);
            return;
          }
        } catch {
          // Fall through to html5-qrcode file scan
        }
      }

      const fileScanner = new Html5Qrcode(html5FileContainerId);
      try {
        const decodedText = await fileScanner.scanFile(file, false);
        handleDetectedCode(decodedText, false);
      } finally {
        try {
          fileScanner.clear();
        } catch {
          // Ignore cleanup errors
        }
      }
    } catch {
      playScanBeep(false);
      setCameraError(
        'Could not detect a barcode in that photo. Try a sharper close-up or enter the code manually.'
      );
    } finally {
      setIsDecodingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  if (!isOpen) return null;

  const normalizedQuery = codeInput.trim().toLowerCase();
  const matches = normalizedQuery
    ? inventory.filter((item) => {
        const skuMatch = item.sku.toLowerCase().includes(normalizedQuery);
        const barcodeMatch = item.barcode?.toLowerCase().includes(normalizedQuery) ?? false;
        const nameMatch = item.name.toLowerCase().includes(normalizedQuery);
        return skuMatch || barcodeMatch || nameMatch;
      })
    : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/70 dark:bg-black/80 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <ScanBarcode className="w-5 h-5 text-indigo-700 dark:text-cyan-400" />
            <h2
              id="barcode-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              {mode === 'pick-code' ? 'Scan Product Barcode' : 'Camera & USB Barcode Scanner'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopCamera();
              onClose();
            }}
            aria-label="Close barcode scanner"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Hardware Wedge / Manual Entry Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDetectedCode(codeInput, false);
            }}
            className="space-y-2"
          >
            <label
              htmlFor="barcode-finder-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              USB / Bluetooth Scanner or Manual Barcode Entry (Press Enter)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  id="barcode-finder-input"
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="Scan barcode or type SKU..."
                  className="w-full h-11 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500"
                />
              </div>
              <button
                type="button"
                onClick={cameraActive ? () => void stopCamera() : () => void startCamera()}
                className={`h-11 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  cameraActive
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                }`}
              >
                {cameraActive ? (
                  <>
                    <VideoOff className="w-4 h-4" />
                    <span>Stop Camera</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    <span>Start Rear Camera</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleImageFileScan(e)}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={isDecodingImage}
                  onClick={() => imageInputRef.current?.click()}
                  className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                  <span>{isDecodingImage ? 'Reading Photo...' : 'Scan from Photo / Upload'}</span>
                </button>
                <div id={html5FileContainerId} className="hidden" aria-hidden="true" />
              </div>

              {mode === 'pos-scan' && (
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="scanner-bulk-qty"
                    className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
                  >
                    Scan Qty:
                  </label>
                  <input
                    id="scanner-bulk-qty"
                    type="number"
                    min={1}
                    step="any"
                    value={bulkQty}
                    onChange={(e) => setBulkQty(e.target.value)}
                    placeholder="1"
                    className="w-20 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-center font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              )}
            </div>
          </form>

          {/* Visual Flash & Camera Viewport */}
          {cameraActive && (
            <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-black aspect-video flex items-center justify-center">
              {scannerEngine === 'native' ? (
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              ) : (
                <div id={html5ContainerId} className="w-full h-full" />
              )}

              {/* Aim Reticle */}
              <div className="pointer-events-none absolute inset-6 border-2 border-cyan-400/60 rounded-lg" />

              {/* Visual Scan Confirmation Flash */}
              {scanFlash && (
                <div className="pointer-events-none absolute inset-0 bg-emerald-400/35 border-4 border-emerald-400 transition-opacity" />
              )}
            </div>
          )}

          {cameraError && (
            <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          )}

          {scanBanner && (
            <div
              role="status"
              className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                scanBanner.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                  : 'border-red-200 dark:border-rose-500/40 bg-red-50 dark:bg-rose-500/15 text-red-800 dark:text-rose-200'
              }`}
            >
              {scanBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-rose-400 shrink-0" />
              )}
              <span>{scanBanner.text}</span>
            </div>
          )}

          {/* Matching items preview when searching */}
          {mode === 'pos-scan' && (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {!normalizedQuery ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2 text-center">
                  Tap &ldquo;Start Rear Camera&rdquo; on mobile or scan directly with a hardware scanner.
                </p>
              ) : matches.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2 text-center">
                  No matching stock item for &ldquo;{codeInput}&rdquo;.
                </p>
              ) : (
                matches.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0">
                        <ProductThumbnail
                          src={item.photoUrl}
                          alt={item.name}
                          iconClassName="w-4 h-4 text-slate-400"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                          {item.sku}
                          {item.barcode ? ` · ${item.barcode}` : ''} · {formatINR(item.unitPrice)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {onLocateItem && (
                        <button
                          type="button"
                          onClick={() => {
                            onLocateItem(item.barcode || item.sku || item.name);
                            void stopCamera();
                            onClose();
                          }}
                          className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Find
                        </button>
                      )}
                      {(onAddToCartWithQty || onAddToCart) && (
                        <button
                          type="button"
                          onClick={() => {
                            const parsedQty = Number(bulkQty);
                            const effQty =
                              Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;
                            const res = onAddToCartWithQty
                              ? onAddToCartWithQty(item, effQty)
                              : onAddToCart!(item);
                            if (res.ok) {
                              playScanBeep(true);
                              triggerVisualFlash();
                              setScanBanner({
                                type: 'success',
                                text: `Added +${effQty} ${item.unit} of ${item.name} to bill`,
                              });
                            } else if (res.error) {
                              playScanBeep(false);
                              setScanBanner({ type: 'error', text: res.error });
                            }
                          }}
                          className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end">
            <button
              type="button"
              onClick={() => {
                void stopCamera();
                onClose();
              }}
              className="h-10 px-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
