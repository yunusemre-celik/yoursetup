import type { CafeItemId } from '../../types';

interface PixelCafeSpriteProps {
  itemId: CafeItemId;
  /** 3 = dolu, 2 = yarım, 1 = son yudum/lokma, 0 = boş bardak/tabak */
  level?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
};

export function PixelCafeSprite({
  itemId,
  level = 3,
  size = 'md',
  className = '',
}: PixelCafeSpriteProps) {
  const clamped = Math.max(0, Math.min(3, level));
  const cls = `${SIZE_MAP[size]} pixel-crisp select-none shrink-0 ${className}`;

  if (itemId === 'cay') {
    // Classic Turkish ince belli çay + metallic spoon + saucer (matching reference)
    return (
      <svg viewBox="0 0 24 24" className={cls} aria-label="Turkish Tea">
        {/* Hot steam when not empty */}
        {clamped > 0 && (
          <g className="animate-steam">
            <rect x="9" y="1" width="1" height="2" fill="#FFFFFF" opacity="0.7" />
            <rect x="13" y="0" width="1" height="2" fill="#FFFFFF" opacity="0.6" />
          </g>
        )}
        {/* Saucer (Çay tabağı) */}
        <rect x="3" y="20" width="18" height="2" fill="#111111" />
        <rect x="4" y="19" width="16" height="2" fill="#F1F5F9" />
        <rect x="6" y="20" width="12" height="1" fill="#DC2626" />
        <rect x="5" y="21" width="14" height="1" fill="#94A3B8" />

        {/* Spoon handle sticking out top-right */}
        <rect x="16" y="4" width="2" height="3" fill="#CBD5E1" />
        <rect x="15" y="6" width="2" height="2" fill="#94A3B8" />
        <rect x="17" y="4" width="1" height="2" fill="#FFFFFF" />

        {/* Glass outline (ince belli silhouette) */}
        <rect x="7" y="5" width="10" height="1" fill="#111111" />
        <rect x="6" y="6" width="12" height="2" fill="#111111" />
        <rect x="7" y="8" width="10" height="3" fill="#111111" />
        <rect x="6" y="11" width="12" height="7" fill="#111111" />
        <rect x="7" y="18" width="10" height="2" fill="#111111" />

        {/* Empty glass interior */}
        <rect x="7" y="6" width="10" height="2" fill="#E2E8F0" opacity="0.85" />
        <rect x="8" y="8" width="8" height="3" fill="#CBD5E1" opacity="0.65" />
        <rect x="7" y="11" width="10" height="7" fill="#CBD5E1" opacity="0.55" />
        <rect x="8" y="18" width="8" height="1" fill="#94A3B8" />

        {/* Tea liquid based on level */}
        {clamped >= 3 && (
          <>
            <rect x="8" y="8" width="8" height="3" fill="#B91C1C" />
            <rect x="9" y="8" width="6" height="1" fill="#EF4444" />
          </>
        )}
        {clamped >= 2 && (
          <>
            <rect x="7" y="11" width="10" height="4" fill="#991B1B" />
            <rect x="8" y="11" width="4" height="3" fill="#DC2626" />
          </>
        )}
        {clamped >= 1 && (
          <>
            <rect x="7" y="15" width="10" height="3" fill="#7F1D1D" />
            <rect x="8" y="18" width="8" height="1" fill="#5C1010" />
          </>
        )}

        {/* Spoon visible inside glass */}
        <rect x="13" y="9" width="2" height="3" fill="#94A3B8" opacity="0.7" />
        <rect x="11" y="12" width="2" height="4" fill="#94A3B8" opacity="0.65" />
        <rect x="9" y="15" width="3" height="2" fill="#CBD5E1" opacity="0.6" />

        {/* Glass specular highlight */}
        <rect x="8" y="6" width="2" height="1" fill="#FFFFFF" />
        <rect x="8" y="12" width="1" height="4" fill="#FFFFFF" opacity="0.45" />
      </svg>
    );
  }

  if (itemId === 'rezene') {
    // Plump yellow mug with warm fennel tea (sarı tombul fincanda rezene çayı)
    return (
      <svg viewBox="0 0 24 24" className={cls} aria-label="Herbal Tea">
        {clamped > 0 && (
          <g className="animate-steam">
            <rect x="8" y="2" width="1" height="2" fill="#FEF08A" opacity="0.85" />
            <rect x="12" y="1" width="1" height="2" fill="#FFFFFF" opacity="0.7" />
          </g>
        )}
        {/* Saucer */}
        <rect x="3" y="20" width="16" height="2" fill="#111111" />
        <rect x="4" y="19" width="14" height="2" fill="#EAB308" />
        <rect x="5" y="20" width="12" height="1" fill="#CA8A04" />

        {/* Mug handle */}
        <rect x="17" y="10" width="4" height="6" fill="#111111" />
        <rect x="17" y="11" width="3" height="4" fill="#FACC15" />
        <rect x="17" y="12" width="2" height="2" fill="#2E6F4E" />

        {/* Plump mug body outline */}
        <rect x="5" y="7" width="12" height="2" fill="#111111" />
        <rect x="4" y="9" width="14" height="9" fill="#111111" />
        <rect x="5" y="18" width="12" height="2" fill="#111111" />

        {/* Yellow ceramic body */}
        <rect x="5" y="9" width="12" height="9" fill="#FACC15" />
        <rect x="6" y="18" width="10" height="1" fill="#CA8A04" />
        <rect x="6" y="10" width="2" height="6" fill="#FEF08A" />
        <rect x="15" y="10" width="2" height="7" fill="#EAB308" />

        {/* Top opening & tea surface */}
        <rect x="6" y="8" width="10" height="2" fill="#78350F" />
        {clamped >= 3 && <rect x="6" y="8" width="10" height="2" fill="#D97706" />}
        {clamped === 2 && <rect x="6" y="9" width="10" height="1" fill="#B45309" />}
        {clamped === 1 && <rect x="7" y="9" width="8" height="1" fill="#92400E" />}
        {clamped === 0 && <rect x="6" y="8" width="10" height="2" fill="#FEF9C3" />}
        {clamped >= 2 && <rect x="7" y="8" width="3" height="1" fill="#FDE047" />}
      </svg>
    );
  }

  if (itemId === 'beypazari') {
    // Iconic green glass Beypazarı bottle (matching reference)
    return (
      <svg viewBox="0 0 24 24" className={cls} aria-label="Sparkling Water">
        {/* Bottle shadow */}
        <rect x="7" y="21" width="10" height="1" fill="#111111" opacity="0.5" />

        {/* Metal cap (only when full/unopened or rim) */}
        <rect x="9" y="1" width="6" height="2" fill="#111111" />
        <rect x="10" y="2" width="4" height="1" fill={clamped === 3 ? '#E2E8F0' : '#94A3B8'} />

        {/* Neck */}
        <rect x="9" y="3" width="6" height="5" fill="#111111" />
        <rect x="10" y="3" width="4" height="5" fill="#22C55E" />
        <rect x="10" y="3" width="1" height="5" fill="#86EFAC" />

        {/* Shoulders & Bottle body */}
        <rect x="8" y="8" width="8" height="2" fill="#111111" />
        <rect x="7" y="10" width="10" height="11" fill="#111111" />

        {/* Empty/glass upper tint */}
        <rect x="9" y="8" width="6" height="2" fill="#16A34A" />
        <rect x="8" y="10" width="8" height="10" fill={clamped > 0 ? '#15803D' : '#86EFAC'} opacity={clamped > 0 ? 1 : 0.45} />

        {/* Liquid level highlight */}
        {clamped >= 3 && <rect x="9" y="8" width="6" height="2" fill="#22C55E" />}
        {clamped >= 2 && <rect x="8" y="10" width="8" height="4" fill="#16A34A" />}
        {clamped >= 1 && <rect x="8" y="14" width="8" height="6" fill="#166534" />}

        {/* Classic white/red/green Beypazarı label band */}
        <rect x="8" y="13" width="8" height="5" fill="#F8FAFC" />
        <rect x="8" y="13" width="8" height="1" fill="#16A34A" />
        <rect x="9" y="14" width="6" height="2" fill="#DC2626" />
        <rect x="10" y="15" width="4" height="1" fill="#FFFFFF" />
        <rect x="8" y="17" width="8" height="1" fill="#16A34A" />

        {/* Glass shine */}
        <rect x="9" y="10" width="1" height="3" fill="#BBF7D0" />
      </svg>
    );
  }

  if (itemId === 'su') {
    // Crisp clear glass of water
    return (
      <svg viewBox="0 0 24 24" className={cls} aria-label="Water">
        <rect x="6" y="4" width="12" height="1" fill="#111111" />
        <rect x="6" y="5" width="12" height="15" fill="#111111" />
        <rect x="7" y="20" width="10" height="1" fill="#111111" />

        {/* Glass interior */}
        <rect x="7" y="5" width="10" height="14" fill="#E0F2FE" opacity="0.55" />

        {/* Water fill by level */}
        {clamped >= 3 && <rect x="7" y="7" width="10" height="4" fill="#38BDF8" />}
        {clamped >= 2 && <rect x="7" y="11" width="10" height="4" fill="#0EA5E9" />}
        {clamped >= 1 && <rect x="7" y="15" width="10" height="4" fill="#0284C7" />}

        {/* Water surface highlight */}
        {clamped === 3 && <rect x="7" y="7" width="10" height="1" fill="#BAE6FD" />}
        {clamped === 2 && <rect x="7" y="11" width="10" height="1" fill="#BAE6FD" />}
        {clamped === 1 && <rect x="7" y="15" width="10" height="1" fill="#BAE6FD" />}

        {/* Glass reflection */}
        <rect x="8" y="6" width="1" height="12" fill="#FFFFFF" opacity="0.7" />
      </svg>
    );
  }

  // Karışık Tost on a pixel plate
  return (
    <svg viewBox="0 0 24 24" className={cls} aria-label="Grilled Toast">
      {/* Plate */}
      <rect x="2" y="16" width="20" height="4" fill="#111111" />
      <rect x="3" y="17" width="18" height="2" fill="#F1F5F9" />
      <rect x="5" y="18" width="14" height="1" fill="#CBD5E1" />

      {clamped === 0 ? (
        /* Crumbs on empty plate */
        <>
          <rect x="8" y="16" width="1" height="1" fill="#D97706" />
          <rect x="12" y="17" width="2" height="1" fill="#B45309" />
          <rect x="15" y="16" width="1" height="1" fill="#FACC15" />
        </>
      ) : (
        <g>
          {/* Bread outline (shrinks as eaten) */}
          <rect
            x="4"
            y="8"
            width={clamped === 3 ? 16 : clamped === 2 ? 12 : 7}
            height="9"
            fill="#111111"
          />
          {/* Top toasted crust */}
          <rect
            x="5"
            y="9"
            width={clamped === 3 ? 14 : clamped === 2 ? 10 : 5}
            height="3"
            fill="#D97706"
          />
          {/* Grill marks */}
          <rect x="7" y="9" width="1" height="3" fill="#78350F" />
          {clamped >= 2 && <rect x="11" y="9" width="1" height="3" fill="#78350F" />}
          {clamped >= 3 && <rect x="15" y="9" width="1" height="3" fill="#78350F" />}

          {/* Melted kaşar cheese + sucuk layer */}
          <rect
            x="5"
            y="12"
            width={clamped === 3 ? 14 : clamped === 2 ? 10 : 5}
            height="2"
            fill="#FACC15"
          />
          <rect x="6" y="12" width="3" height="1" fill="#DC2626" />
          {clamped >= 2 && <rect x="11" y="12" width="3" height="1" fill="#DC2626" />}
          {clamped >= 3 && <rect x="16" y="12" width="2" height="1" fill="#DC2626" />}
          {/* Dripping melted cheese */}
          <rect x="9" y="14" width="2" height="1" fill="#FDE047" />

          {/* Bottom bread */}
          <rect
            x="5"
            y="14"
            width={clamped === 3 ? 14 : clamped === 2 ? 10 : 5}
            height="2"
            fill="#B45309"
          />
        </g>
      )}
    </svg>
  );
}
