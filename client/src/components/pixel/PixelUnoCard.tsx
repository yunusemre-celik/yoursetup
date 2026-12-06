import type { UnoCard, UnoColor } from '../../types';

interface PixelUnoCardProps {
  card?: UnoCard;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  activeWildColor?: UnoColor | null;
  className?: string;
}

const COLOR_HEX: Record<UnoColor, { fill: string; dark: string; text: string }> = {
  red: { fill: '#E51919', dark: '#A80E0E', text: '#E51919' },
  blue: { fill: '#1238FF', dark: '#0B23A8', text: '#1238FF' },
  green: { fill: '#38D600', dark: '#238F00', text: '#249400' },
  yellow: { fill: '#FFE600', dark: '#C4A800', text: '#C49A00' },
};

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'w-8 h-12',
  sm: 'w-12 h-[68px]',
  md: 'w-[68px] h-[98px]',
  lg: 'w-[86px] h-[124px]',
};

function labelForValue(val: UnoCard['value']): string {
  switch (val) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'W';
    case 'wild4':
      return '+4';
    default:
      return val;
  }
}

export function PixelUnoCard({
  card,
  faceDown = false,
  size = 'md',
  activeWildColor,
  className = '',
}: PixelUnoCardProps) {
  const sizeCls = SIZE_CLASSES[size];

  if (faceDown || !card) {
    return (
      <svg
        viewBox="0 0 28 40"
        className={`${sizeCls} pixel-crisp select-none shrink-0 ${className}`}
        aria-label="UNO Kartı"
      >
        {/* Outer white border */}
        <rect x="0" y="0" width="28" height="40" fill="#FFFFFF" />
        {/* Stepped black frame */}
        <rect x="2" y="1" width="24" height="38" fill="#0B0B0D" />
        <rect x="1" y="2" width="26" height="36" fill="#0B0B0D" />
        {/* Inner dark body */}
        <rect x="3" y="3" width="22" height="34" fill="#18181B" />
        {/* Red diagonal pixel oval */}
        <rect x="12" y="7" width="8" height="3" fill="#E51919" />
        <rect x="9" y="10" width="13" height="4" fill="#E51919" />
        <rect x="6" y="14" width="16" height="6" fill="#E51919" />
        <rect x="5" y="20" width="17" height="6" fill="#E51919" />
        <rect x="7" y="26" width="13" height="4" fill="#E51919" />
        <rect x="9" y="30" width="8" height="3" fill="#E51919" />
        {/* Yellow pixel UNO badge */}
        <text
          x="14"
          y="23"
          textAnchor="middle"
          fill="#FFE600"
          stroke="#0B0B0D"
          strokeWidth="1.2"
          paintOrder="stroke"
          fontSize="7.5"
          fontWeight="700"
          fontFamily="'Inter', system-ui, sans-serif"
        >
          UNO
        </text>
      </svg>
    );
  }

  const isWild = card.color === 'wild';
  const palette =
    card.color === 'wild'
      ? { fill: '#0B0B0D', dark: '#000000', text: '#0B0B0D' }
      : COLOR_HEX[card.color];
  const label = labelForValue(card.value);
  const cornerTextColor = card.color === 'yellow' ? '#0B0B0D' : '#FFFFFF';
  const ringHex = isWild && activeWildColor ? COLOR_HEX[activeWildColor].fill : null;

  return (
    <svg
      viewBox="0 0 28 40"
      className={`${sizeCls} pixel-crisp select-none shrink-0 ${className}`}
      aria-label={`${card.color} ${card.value}`}
    >
      {/* Crisp outer white card frame */}
      <rect x="0" y="0" width="28" height="40" fill="#FFFFFF" />
      {/* Optional active wild color indicator frame */}
      {ringHex && <rect x="0" y="0" width="28" height="40" fill={ringHex} />}
      {ringHex && <rect x="1" y="1" width="26" height="38" fill="#FFFFFF" />}

      {/* Stepped black pixel outline */}
      <rect x="2" y="1" width="24" height="38" fill="#0B0B0D" />
      <rect x="1" y="2" width="26" height="36" fill="#0B0B0D" />

      {/* Main retro color body */}
      <rect x="3" y="3" width="22" height="34" fill={palette.fill} />
      <rect x="2" y="4" width="24" height="32" fill={palette.fill} />

      {/* Subtle 1px bottom-right pixel shade */}
      <rect x="3" y="36" width="22" height="1" fill={palette.dark} />
      <rect x="25" y="4" width="1" height="32" fill={palette.dark} />

      {/* Iconic white stepped diagonal pixel oval (matching reference) */}
      <rect x="14" y="6" width="8" height="2" fill="#FFFFFF" />
      <rect x="11" y="8" width="13" height="3" fill="#FFFFFF" />
      <rect x="8" y="11" width="17" height="4" fill="#FFFFFF" />
      <rect x="5" y="15" width="20" height="5" fill="#FFFFFF" />
      <rect x="3" y="20" width="20" height="5" fill="#FFFFFF" />
      <rect x="3" y="25" width="17" height="4" fill="#FFFFFF" />
      <rect x="4" y="29" width="13" height="3" fill="#FFFFFF" />
      <rect x="6" y="32" width="8" height="2" fill="#FFFFFF" />

      {/* Center Artwork */}
      {isWild ? (
        <g>
          {/* 4 overlapping pixel mini-cards exactly like reference */}
          {/* Green */}
          <rect x="5" y="20" width="6" height="9" fill="#0B0B0D" />
          <rect x="6" y="21" width="4" height="7" fill="#38D600" />
          {/* Blue */}
          <rect x="9" y="14" width="6" height="9" fill="#0B0B0D" />
          <rect x="10" y="15" width="4" height="7" fill="#1238FF" />
          {/* Red */}
          <rect x="13" y="17" width="6" height="9" fill="#0B0B0D" />
          <rect x="14" y="18" width="4" height="7" fill="#E51919" />
          <rect x="15" y="19" width="2" height="2" fill="#FF6B6B" />
          {/* Yellow */}
          <rect x="17" y="10" width="6" height="9" fill="#0B0B0D" />
          <rect x="18" y="11" width="4" height="7" fill="#FFE600" />
        </g>
      ) : (
        <text
          x="14"
          y={label.length > 1 ? '23.5' : '24.5'}
          textAnchor="middle"
          fill={palette.text}
          stroke="#0B0B0D"
          strokeWidth="1.4"
          paintOrder="stroke"
          fontSize={label.length > 1 ? '10.5' : '13.5'}
          fontWeight="700"
          fontFamily="'Inter', system-ui, sans-serif"
        >
          {label}
        </text>
      )}

      {/* Top-Left Corner Index */}
      <text
        x="3.5"
        y="9.5"
        textAnchor="start"
        fill={cornerTextColor}
        stroke="#0B0B0D"
        strokeWidth="0.9"
        paintOrder="stroke"
        fontSize="6.5"
        fontWeight="700"
        fontFamily="'Inter', system-ui, sans-serif"
      >
        {label}
      </text>

      {/* Bottom-Right Corner Index */}
      <text
        x="24.5"
        y="35.5"
        textAnchor="end"
        fill={cornerTextColor}
        stroke="#0B0B0D"
        strokeWidth="0.9"
        paintOrder="stroke"
        fontSize="6.5"
        fontWeight="700"
        fontFamily="'Inter', system-ui, sans-serif"
      >
        {label}
      </text>
    </svg>
  );
}
