import React, { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductThumbnailProps {
  src?: string;
  alt: string;
  className?: string;
  iconClassName?: string;
}

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  iconClassName = 'w-8 h-8 text-slate-400 dark:text-slate-500',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const trimmed = src?.trim() || '';
  const showImage = Boolean(trimmed) && failedSrc !== trimmed;

  if (!showImage) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 dark:bg-[#0b0f17] text-slate-400 dark:text-slate-500 select-none">
        <Package className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={trimmed}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(trimmed)}
      className={className}
    />
  );
};
