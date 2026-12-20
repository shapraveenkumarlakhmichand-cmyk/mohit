import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Eraser,
  Image as ImageIcon,
  PenTool,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';

interface OwnerSignaturePadProps {
  currentSignatureBase64: string;
  signatureError: string | null;
  onClearError: () => void;
  onSaveDrawnSignature: (base64Png: string) => void;
  onUploadSignatureFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveSignature: () => void;
}

type SignatureMode = 'draw' | 'upload';

const CANVAS_WIDTH = 640;
const CANVAS_HEIGHT = 220;

export const OwnerSignaturePad: React.FC<OwnerSignaturePadProps> = ({
  currentSignatureBase64,
  signatureError,
  onClearError,
  onSaveDrawnSignature,
  onUploadSignatureFile,
  onRemoveSignature,
}) => {
  const [mode, setMode] = useState<SignatureMode>('draw');
  const [hasStrokes, setHasStrokes] = useState(false);
  const [padWarning, setPadWarning] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isDrawingRef = useRef(false);
  const historyRef = useRef<ImageData[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#0f172a';
  }, [mode]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / (rect.width || 1);
    const scaleY = canvas.height / (rect.height || 1);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    onClearError();
    setPadWarning(null);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Save snapshot before stroke for Undo
    try {
      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
      historyRef.current.push(snap);
      if (historyRef.current.length > 30) {
        historyRef.current.shift();
      }
    } catch {
      // Ignore snapshot errors
    }

    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCanvasPoint(e);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.01, y + 0.01);
    ctx.stroke();

    isDrawingRef.current = true;
    setHasStrokes(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCanvasPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    const ctx = canvas?.getContext('2d');
    ctx?.closePath();
  };

  const handleClearCanvas = () => {
    setPadWarning(null);
    onClearError();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [];
    setHasStrokes(false);
  };

  const handleUndoStroke = () => {
    setPadWarning(null);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const previous = historyRef.current.pop();
    if (!previous) {
      handleClearCanvas();
      return;
    }
    ctx.putImageData(previous, 0, 0);
    setHasStrokes(historyRef.current.length > 0);
  };

  const handleSavePad = () => {
    setPadWarning(null);
    onClearError();
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) {
      setPadWarning('Please draw your signature inside the pad before saving.');
      return;
    }
    // Exports transparent-background PNG with crisp black ink
    const dataUrl = canvas.toDataURL('image/png');
    onSaveDrawnSignature(dataUrl);
  };

  const activeError = signatureError || padWarning;

  return (
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
      <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
          Owner Signature
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Draw on screen or upload an image. Saved as Base64 PNG for bills and backups.
        </p>
      </div>

      {/* Mode Tabs */}
      <div
        role="tablist"
        aria-label="Owner signature input method"
        className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'draw'}
          onClick={() => {
            setMode('draw');
            setPadWarning(null);
            onClearError();
          }}
          className={`h-9 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            mode === 'draw'
              ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <PenTool className="w-3.5 h-3.5 shrink-0" />
          <span>Draw Signature</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === 'upload'}
          onClick={() => {
            setMode('upload');
            setPadWarning(null);
            onClearError();
          }}
          className={`h-9 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            mode === 'upload'
              ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          <span>Upload Signature Image</span>
        </button>
      </div>

      {activeError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 px-3 py-2.5 text-xs text-red-800 dark:text-red-200"
        >
          <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span>{activeError}</span>
        </div>
      )}

      {mode === 'draw' ? (
        <div className="space-y-3">
          {/* Crisp white drawing surface with transparent-background ink canvas */}
          <div className="relative rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 bg-white overflow-hidden">
            {!hasStrokes && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400 select-none px-4 text-center">
                <span className="text-xs font-medium">Sign here using mouse or finger</span>
                <span className="text-[11px] text-slate-400 mt-0.5">
                  Saves with transparent background &amp; dark ink for invoices
                </span>
              </div>
            )}
            <div className="pointer-events-none absolute left-5 right-5 bottom-6 border-b border-slate-200" />
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              className="w-full h-40 block cursor-crosshair touch-none select-none"
            />
          </div>

          {/* 3 action buttons below pad */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleUndoStroke}
              disabled={!hasStrokes}
              className="h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={handleClearCanvas}
              className="h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Eraser className="w-3.5 h-3.5 text-amber-500" />
              <span>Clear</span>
            </button>

            <button
              type="button"
              onClick={handleSavePad}
              className="h-10 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save Signature</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <input
            ref={fileInputRef}
            id="owner-signature-upload"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={onUploadSignatureFile}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full h-11 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 text-slate-600 dark:text-cyan-400" />
            <span>
              {currentSignatureBase64 ? 'Replace Signature Image' : 'Upload Signature Image'}
            </span>
          </button>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            Supports PNG, JPG, WEBP, or SVG up to 2 MB.
          </p>
        </div>
      )}

      {/* Live Preview on white paper box */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Saved Invoice Signature Preview
          </span>
          {currentSignatureBase64 && (
            <button
              type="button"
              onClick={() => {
                if (fileInputRef.current) fileInputRef.current.value = '';
                onRemoveSignature();
              }}
              className="inline-flex items-center gap-1 text-red-600 dark:text-rose-400 hover:text-red-700 dark:hover:text-rose-300 font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-3 min-h-[92px] flex flex-col items-center justify-center text-center">
          {currentSignatureBase64 ? (
            <img
              src={currentSignatureBase64}
              alt="Owner signature preview"
              referrerPolicy="no-referrer"
              className="max-h-20 max-w-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-1 py-1 text-slate-400">
              <ImageIcon className="w-5 h-5" />
              <span className="text-[11px]">No signature saved yet</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
