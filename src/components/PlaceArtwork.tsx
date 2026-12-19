import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { SvgMotif } from '../types/trip';

interface PlaceArtworkProps {
  imageUrl: string;
  svgMotif: SvgMotif;
  alt: string;
  destinationName: string;
  className?: string;
}

export function PlaceArtwork({
  imageUrl,
  alt,
  destinationName,
  className = '',
}: PlaceArtworkProps) {
  const [failed, setFailed] = useState(false);

  if (imageUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-surface-subtle ${className}`}>
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#183331] to-[#0D9488] dark:from-[#1A2E2B] dark:to-[#294641] text-[#E7F3F0] flex flex-col items-center justify-center p-4 text-center ${className}`}
      aria-label={`${alt} — ${destinationName}`}
    >
      <MapPin className="w-6 h-6 text-[#5EEAD4] dark:text-[#36B8AA] mb-1.5" />
      <span className="font-display text-sm font-semibold leading-snug text-white">{alt}</span>
      <span className="text-xs text-[#BDD1CE] mt-0.5">{destinationName}</span>
    </div>
  );
}
