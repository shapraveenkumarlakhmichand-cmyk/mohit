import React from 'react';
import { Download, FileImage, Trash2, X } from 'lucide-react';

interface AttachmentPreviewModalProps {
  attachment: {
    src: string;
    name?: string;
    title?: string;
    subtitle?: string;
  } | null;
  onClose: () => void;
  onDelete?: () => void;
}

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  attachment,
  onClose,
  onDelete,
}) => {
  if (!attachment) return null;

  const isPdf = attachment.src.startsWith('data:application/pdf');
  const fileName =
    attachment.name ||
    (isPdf ? 'document-attachment.pdf' : 'scanned-receipt.jpg');

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = attachment.src;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="attachment-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-[#0f1623] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileImage className="w-5 h-5 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2
                id="attachment-preview-title"
                className="font-display text-sm font-semibold text-slate-100 truncate"
              >
                {attachment.title || fileName}
              </h2>
              {attachment.subtitle && (
                <p className="text-[11px] text-slate-400 truncate">{attachment.subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close document preview"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-auto bg-[#0b0f17] flex items-center justify-center min-h-[260px]">
          {isPdf ? (
            <iframe
              src={attachment.src}
              title={fileName}
              className="w-full h-[60vh] rounded-lg border border-slate-700 bg-white"
            />
          ) : (
            <img
              src={attachment.src}
              alt={attachment.title || fileName}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[62vh] object-contain rounded-lg border border-slate-800 shadow-lg"
            />
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="h-10 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download</span>
            </button>
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="h-10 px-4 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Attachment</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
