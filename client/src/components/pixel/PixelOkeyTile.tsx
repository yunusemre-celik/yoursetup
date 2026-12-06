import type { OkeyColor, OkeyTile } from '../../types';

interface PixelOkeyTileProps {
  tile?: OkeyTile;
  faceDown?: boolean;
  isOkey?: boolean;
  isPlayableLayoff?: boolean;
  selected?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const TILE_COLOR_HEX: Record<OkeyColor, string> = {
  red: '#DC2626',
  blue: '#1D4ED8',
  black: '#111827',
  yellow: '#D97706',
};

const SIZE_CLS: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-6 h-9',
  sm: 'w-8 h-12',
  md: 'w-10 h-14',
};

export function PixelOkeyTile({
  tile,
  faceDown = false,
  isOkey = false,
  isPlayableLayoff = false,
  selected = false,
  size = 'md',
  className = '',
}: PixelOkeyTileProps) {
  const cls = `${SIZE_CLS[size]} pixel-crisp select-none shrink-0 ${className}`;

  if (faceDown || !tile) {
    return (
      <svg viewBox="0 0 20 28" className={cls} aria-label="Okey Tile">
        <rect x="0" y="0" width="20" height="28" fill="#111111" />
        <rect x="1" y="1" width="18" height="26" fill="#E8D8A4" />
        <rect x="2" y="2" width="16" height="24" fill="#F7E9B8" />
        <rect x="1" y="25" width="18" height="2" fill="#C4B07B" />
        {/* Subtle back center emblem */}
        <rect x="8" y="12" width="4" height="4" fill="#D5C28E" />
      </svg>
    );
  }

  const numColor = tile.isFalseJoker
    ? '#16A34A'
    : TILE_COLOR_HEX[tile.color as OkeyColor] ?? '#111827';

  return (
    <svg
      viewBox="0 0 20 28"
      className={cls}
      aria-label={tile.isFalseJoker ? 'False Okey' : `${tile.color} ${tile.number}`}
    >
      {/* Crisp 1px outer black outline (or gold highlight if Okey / selected) */}
      <rect
        x="0"
        y="0"
        width="20"
        height="28"
        fill={selected ? '#FFE600' : isOkey ? '#F59E0B' : '#111111'}
      />
      <rect x="1" y="1" width="18" height="26" fill="#111111" />
      {/* Classic ivory/cream pixel tile face (matching Okey/Rummy reference) */}
      <rect x="2" y="2" width="16" height="24" fill="#F7E9B8" />
      {/* 3D bottom lip shading */}
      <rect x="2" y="24" width="16" height="2" fill="#D5C28E" />
      {/* Top-left subtle specular pixel */}
      <rect x="2" y="2" width="15" height="1" fill="#FFF7D6" />

      {tile.isFalseJoker ? (
        <g>
          {/* Pixel Clover / Star for Sahte Okey */}
          <rect x="8" y="6" width="4" height="4" fill="#16A34A" />
          <rect x="6" y="8" width="8" height="4" fill="#16A34A" />
          <rect x="8" y="10" width="4" height="4" fill="#16A34A" />
          <rect x="9" y="9" width="2" height="2" fill="#FFE600" />
          <text
            x="10"
            y="22"
            textAnchor="middle"
            fill="#16A34A"
            fontSize="6"
            fontWeight="700"
            fontFamily="'Inter', system-ui, sans-serif"
          >
            F.O
          </text>
        </g>
      ) : (
        <g>
          {/* Bold pixel number */}
          <text
            x="10"
            y="14"
            textAnchor="middle"
            fill={numColor}
            fontSize={tile.number >= 10 ? '9.5' : '11'}
            fontWeight="700"
            fontFamily="'Inter', system-ui, sans-serif"
          >
            {tile.number}
          </text>
          {/* Classic bottom center dot — or red bullseye ◎ if playable layoff ("işlek taş") */}
          {isPlayableLayoff ? (
            <g>
              <rect x="7" y="16" width="6" height="6" fill="#DC2626" />
              <rect x="8" y="17" width="4" height="4" fill="#F7E9B8" />
              <rect x="9" y="18" width="2" height="2" fill="#DC2626" />
            </g>
          ) : (
            <>
              <rect x="8" y="17" width="4" height="4" fill="#E6D5A1" />
              <rect x="9" y="18" width="2" height="2" fill={numColor} />
            </>
          )}
          {isOkey && (
            /* Tiny golden crown pixel at top-right for actual Okey */
            <rect x="14" y="3" width="3" height="3" fill="#F59E0B" />
          )}
        </g>
      )}
    </svg>
  );
}
