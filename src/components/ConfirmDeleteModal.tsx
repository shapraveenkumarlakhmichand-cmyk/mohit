import React from 'react';
import { AlertTriangle, Archive, Trash2, X } from 'lucide-react';

export interface DeleteDetailRow {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: 'default' | 'emerald' | 'rose' | 'amber' | 'cyan';
}

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  details: DeleteDetailRow[];
  warnings: string[];
  confirmLabel?: string;
  secondaryAction?: {
    label: string;
    onClick: () => void;
    tone?: 'amber' | 'cyan';
  };
  onClose: () => void;
  onConfirm: () => void;
}

const HIGHLIGHT_CLASS: Record<NonNullable<DeleteDetailRow['highlight']>, string> = {
  default: 'text-slate-900 dark:text-slate-100',
  emerald: 'text-emerald-700 dark:text-emerald-400',
  rose: 'text-rose-700 dark:text-rose-400',
  amber: 'text-amber-700 dark:text-amber-300',
  cyan: 'text-indigo-700 dark:text-cyan-400',
};

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  open,
  title,
  subtitle,
  details,
  warnings,
  confirmLabel = 'Confirm Delete',
  secondaryAction,
  onClose,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-modal-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <h3
                id="confirm-delete-modal-title"
                className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
              >
                {title}
              </h3>
              {subtitle && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {details.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3.5 space-y-2 text-xs">
              {details.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">{row.label}</span>
                  <span
                    className={`text-right font-semibold break-words ${
                      row.mono ? 'font-mono tabular-nums' : ''
                    } ${HIGHLIGHT_CLASS[row.highlight || 'default']}`}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-3.5 space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
              <p className="font-semibold">Automatic Impact &amp; Reversal:</p>
              <ul className="list-disc pl-4 space-y-1 text-[11.5px] leading-relaxed">
                {warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>

          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                secondaryAction.tone === 'cyan'
                  ? 'border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-500/25'
                  : 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-500/25'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{secondaryAction.label}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onConfirm}
            className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
