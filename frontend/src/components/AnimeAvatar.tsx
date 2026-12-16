import React from 'react';
import type { AvatarConfig } from '../types';

export const FALLBACK_AVATAR: AvatarConfig = {
  bodyType: 'standard',
  faceShape: 'oval',
  skinTone: '#FDE2D2',
  eyes: 'sparkle',
  eyebrows: 'natural',
  mouth: 'smile',
  frontHair: 'bangs',
  backHair: 'bob',
  hairColor: '#2B2D42',
  top: 'hoodie',
  topColor: '#2563EB',
  bottom: 'jeans',
  coat: 'none',
  shoes: 'sneakers',
  hat: 'none',
  glasses: 'none',
  earrings: 'none',
  bag: 'crossbody',
  accessory: 'camera',
  bgColor: '#DBEAFE',
};

interface AnimeAvatarProps {
  config?: Partial<AvatarConfig> | null;
  size?: number;
  className?: string;
  showFullBody?: boolean;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

export const AnimeAvatar: React.FC<AnimeAvatarProps> = ({
  config,
  size = 64,
  className = '',
  showFullBody = false,
  svgRef,
}) => {
  const c: AvatarConfig = { ...FALLBACK_AVATAR, ...(config || {}) };
  const shoulderW = c.bodyType === 'athletic' ? 56 : c.bodyType === 'slim' ? 44 : 50;
  const jawRx = c.faceShape === 'round' ? 30 : c.faceShape === 'sharp' ? 25 : 27;
  const viewBox = showFullBody ? '0 0 160 210' : '0 0 160 160';

  // Compatibility: cap flattens high hair crown
  const effectiveBackHair =
    c.hat === 'cap' && (c.backHair === 'ponytail' || c.backHair === 'twin_tails') ? 'bob' : c.backHair;

  return (
    <svg
      ref={svgRef}
      width={size}
      height={showFullBody ? Math.round(size * 1.31) : size}
      viewBox={viewBox}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      style={{ borderRadius: showFullBody ? 16 : '50%', display: 'block', flexShrink: 0 }}
    >
      {/* Background */}
      <rect width="160" height={showFullBody ? 210 : 160} fill={c.bgColor} />
      <circle cx="80" cy="82" r="64" fill="#FFFFFF" fillOpacity="0.35" />

      {/* Back Hair */}
      {effectiveBackHair === 'long_straight' && (
        <path
          d="M42 62 C36 95 36 135 44 155 L116 155 C124 135 124 95 118 62 Z"
          fill={c.hairColor}
        />
      )}
      {effectiveBackHair === 'bob' && (
        <path
          d="M44 64 C38 88 40 112 52 118 L108 118 C120 112 122 88 116 64 Z"
          fill={c.hairColor}
        />
      )}
      {effectiveBackHair === 'ponytail' && (
        <path d="M98 48 C122 44 132 75 122 108 C114 96 110 76 96 62 Z" fill={c.hairColor} />
      )}
      {effectiveBackHair === 'twin_tails' && (
        <g fill={c.hairColor}>
          <path d="M46 56 C24 66 20 105 32 132 C42 118 46 92 50 70 Z" />
          <path d="M114 56 C136 66 140 105 128 132 C118 118 114 92 110 70 Z" />
        </g>
      )}
      {effectiveBackHair === 'short' && (
        <ellipse cx="80" cy="64" rx="35" ry="32" fill={c.hairColor} />
      )}

      {/* Full Body Legs & Shoes */}
      {showFullBody && (
        <g>
          {c.bottom === 'skirt' ? (
            <>
              <path d="M60 148 L100 148 L108 176 L52 176 Z" fill="#1E293B" />
              <rect x="65" y="176" width="10" height="20" fill={c.skinTone} />
              <rect x="85" y="176" width="10" height="20" fill={c.skinTone} />
            </>
          ) : (
            <>
              <rect
                x="62"
                y="148"
                width="15"
                height={c.bottom === 'shorts' ? 22 : 46}
                rx="4"
                fill={c.bottom === 'cargo' ? '#475569' : '#1D4ED8'}
              />
              <rect
                x="83"
                y="148"
                width="15"
                height={c.bottom === 'shorts' ? 22 : 46}
                rx="4"
                fill={c.bottom === 'cargo' ? '#475569' : '#1D4ED8'}
              />
              {c.bottom === 'shorts' && (
                <>
                  <rect x="64" y="170" width="11" height="24" fill={c.skinTone} />
                  <rect x="85" y="170" width="11" height="24" fill={c.skinTone} />
                </>
              )}
            </>
          )}
          {/* Shoes */}
          <ellipse
            cx="69"
            cy="198"
            rx="10"
            ry="5"
            fill={c.shoes === 'boots' ? '#292524' : c.shoes === 'loafers' ? '#78350F' : '#F8FAFC'}
          />
          <ellipse
            cx="91"
            cy="198"
            rx="10"
            ry="5"
            fill={c.shoes === 'boots' ? '#292524' : c.shoes === 'loafers' ? '#78350F' : '#F8FAFC'}
          />
        </g>
      )}

      {/* Torso / Top */}
      <path
        d={`M${80 - shoulderW / 2} 118 C${80 - shoulderW / 2} 106, ${80 + shoulderW / 2} 106, ${80 + shoulderW / 2} 118 L${80 + shoulderW / 2 + 4} 162 L${80 - shoulderW / 2 - 4} 162 Z`}
        fill={c.topColor}
      />
      {/* Top Details */}
      {c.top === 'sailor' && (
        <path d="M62 112 L80 132 L98 112 Z" fill="#FFFFFF" stroke="#1E3A8A" strokeWidth="2" />
      )}
      {c.top === 'shirt' && (
        <path d="M70 110 L80 124 L90 110" fill="none" stroke="#FFFFFF" strokeWidth="2.5" />
      )}
      {c.top === 'hoodie' && (
        <path d="M64 114 Q80 124 96 114" fill="none" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="2.5" />
      )}

      {/* Coat */}
      {c.coat !== 'none' && (
        <g>
          <path
            d={`M${80 - shoulderW / 2 - 2} 115 L68 115 L68 162 L${80 - shoulderW / 2 - 6} 162 Z`}
            fill={c.coat === 'trench' ? '#D6B88D' : c.coat === 'denim_jacket' ? '#1E40AF' : '#64748B'}
          />
          <path
            d={`M${80 + shoulderW / 2 + 2} 115 L92 115 L92 162 L${80 + shoulderW / 2 + 6} 162 Z`}
            fill={c.coat === 'trench' ? '#D6B88D' : c.coat === 'denim_jacket' ? '#1E40AF' : '#64748B'}
          />
        </g>
      )}

      {/* Bag strap */}
      {c.bag === 'crossbody' && (
        <line x1="60" y1="112" x2="102" y2="154" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
      )}
      {c.bag === 'camera_bag' && (
        <line x1="98" y1="112" x2="58" y2="154" stroke="#78350F" strokeWidth="4" strokeLinecap="round" />
      )}

      {/* Neck */}
      <rect x="73" y="96" width="14" height="18" rx="6" fill={c.skinTone} />

      {/* Ears */}
      <circle cx={80 - jawRx} cy="78" r="5" fill={c.skinTone} />
      <circle cx={80 + jawRx} cy="78" r="5" fill={c.skinTone} />

      {/* Earrings */}
      {c.earrings === 'stud' && (
        <g fill="#E2E8F0">
          <circle cx={80 - jawRx} cy="82" r="2" />
          <circle cx={80 + jawRx} cy="82" r="2" />
        </g>
      )}
      {c.earrings === 'hoop' && (
        <g fill="none" stroke="#FBBF24" strokeWidth="1.6">
          <circle cx={80 - jawRx} cy="84" r="3.5" />
          <circle cx={80 + jawRx} cy="84" r="3.5" />
        </g>
      )}

      {/* Head / Face */}
      <path
        d={`M${80 - jawRx} 68 C${80 - jawRx} 42, ${80 + jawRx} 42, ${80 + jawRx} 68 C${80 + jawRx} 90, 96 104, 80 104 C64 104, ${80 - jawRx} 90, ${80 - jawRx} 68 Z`}
        fill={c.skinTone}
      />

      {/* Anime Blush */}
      <ellipse cx="62" cy="84" rx="5" ry="2.5" fill="#FB7185" fillOpacity="0.35" />
      <ellipse cx="98" cy="84" rx="5" ry="2.5" fill="#FB7185" fillOpacity="0.35" />

      {/* Eyes */}
      {c.eyes === 'sparkle' && (
        <g>
          <ellipse cx="67" cy="75" rx="5.5" ry="6.5" fill="#1E293B" />
          <ellipse cx="93" cy="75" rx="5.5" ry="6.5" fill="#1E293B" />
          <circle cx="65.5" cy="73" r="2" fill="#FFFFFF" />
          <circle cx="91.5" cy="73" r="2" fill="#FFFFFF" />
          <circle cx="68.5" cy="77.5" r="1" fill="#FFFFFF" />
          <circle cx="94.5" cy="77.5" r="1" fill="#FFFFFF" />
        </g>
      )}
      {c.eyes === 'calm' && (
        <g>
          <path d="M61 74 Q67 71 73 74" stroke="#0F172A" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M87 74 Q93 71 99 74" stroke="#0F172A" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <circle cx="67" cy="76" r="3.5" fill="#1E293B" />
          <circle cx="93" cy="76" r="3.5" fill="#1E293B" />
          <circle cx="66" cy="75" r="1.2" fill="#FFFFFF" />
          <circle cx="92" cy="75" r="1.2" fill="#FFFFFF" />
        </g>
      )}
      {c.eyes === 'cat' && (
        <g>
          <ellipse cx="67" cy="75" rx="5.5" ry="5.5" fill="#312E81" />
          <ellipse cx="93" cy="75" rx="5.5" ry="5.5" fill="#312E81" />
          <path d="M60 72 L64 73" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
          <path d="M100 72 L96 73" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
          <circle cx="65.5" cy="73.5" r="1.8" fill="#FFFFFF" />
          <circle cx="91.5" cy="73.5" r="1.8" fill="#FFFFFF" />
        </g>
      )}
      {c.eyes === 'gentle' && (
        <g>
          <ellipse cx="67" cy="76" rx="5" ry="5.5" fill="#334155" />
          <ellipse cx="93" cy="76" rx="5" ry="5.5" fill="#334155" />
          <circle cx="66" cy="74.5" r="1.8" fill="#FFFFFF" />
          <circle cx="92" cy="74.5" r="1.8" fill="#FFFFFF" />
        </g>
      )}

      {/* Eyebrows */}
      <path
        d={c.eyebrows === 'arch' ? 'M61 65 Q67 62 73 66' : 'M61 66 Q67 64 73 66'}
        stroke={c.hairColor}
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d={c.eyebrows === 'arch' ? 'M87 66 Q93 62 99 65' : 'M87 66 Q93 64 99 66'}
        stroke={c.hairColor}
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />

      {/* Nose & Mouth */}
      <path d="M80 81 L79 84" stroke="#D99B82" strokeWidth="1.4" strokeLinecap="round" />
      {c.mouth === 'smile' && (
        <path d="M74 90 Q80 95 86 90" stroke="#9F1239" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}
      {c.mouth === 'grin' && (
        <path d="M73 89 Q80 97 87 89 Z" fill="#FFFFFF" stroke="#9F1239" strokeWidth="1.6" />
      )}
      {c.mouth === 'cat_mouth' && (
        <path
          d="M73 90 Q76.5 94 80 90 Q83.5 94 87 90"
          stroke="#9F1239"
          strokeWidth="1.8"
          fill="none"
          strokeLinecap="round"
        />
      )}
      {c.mouth === 'cool' && (
        <path d="M75 91 Q81 92 85 89" stroke="#7F1D1D" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      )}

      {/* Front Hair */}
      <path
        d="M46 65 C46 34, 114 34, 114 65 C106 54, 96 50, 80 50 C64 50, 54 54, 46 65 Z"
        fill={c.hairColor}
      />
      {c.frontHair === 'bangs' && (
        <path d="M52 54 L56 69 L65 56 L72 70 L80 55 L88 70 L96 56 L104 69 L108 54 Z" fill={c.hairColor} />
      )}
      {c.frontHair === 'side_part' && (
        <path d="M48 56 C62 64 82 62 108 52 C96 42 62 42 48 56 Z" fill={c.hairColor} />
      )}
      {c.frontHair === 'airy' && (
        <path d="M54 54 L60 66 L68 55 L80 68 L92 55 L100 66 L106 54 Z" fill={c.hairColor} fillOpacity="0.92" />
      )}
      {c.frontHair === 'spiky' && (
        <path d="M46 56 L58 42 L68 52 L80 38 L92 52 L104 42 L114 56 L98 62 L80 54 L62 62 Z" fill={c.hairColor} />
      )}
      {c.frontHair === 'curtain' && (
        <g fill={c.hairColor}>
          <path d="M50 52 C48 72 56 84 66 72 C62 62 62 54 74 48 Z" />
          <path d="M110 52 C112 72 104 84 94 72 C98 62 98 54 86 48 Z" />
        </g>
      )}

      {/* Glasses */}
      {c.glasses === 'round' && (
        <g fill="none" stroke="#334155" strokeWidth="2">
          <circle cx="67" cy="75" r="8" />
          <circle cx="93" cy="75" r="8" />
          <line x1="75" y1="75" x2="85" y2="75" />
        </g>
      )}
      {c.glasses === 'square' && (
        <g fill="none" stroke="#1E293B" strokeWidth="2">
          <rect x="58" y="69" width="18" height="12" rx="2" />
          <rect x="84" y="69" width="18" height="12" rx="2" />
          <line x1="76" y1="74" x2="84" y2="74" />
        </g>
      )}
      {c.glasses === 'sunglasses' && (
        <g>
          <rect x="57" y="69" width="19" height="12" rx="3" fill="#0F172A" fillOpacity="0.88" />
          <rect x="84" y="69" width="19" height="12" rx="3" fill="#0F172A" fillOpacity="0.88" />
          <line x1="76" y1="74" x2="84" y2="74" stroke="#0F172A" strokeWidth="2.5" />
        </g>
      )}

      {/* Hat */}
      {c.hat === 'beret' && (
        <path d="M44 48 C48 28, 114 26, 118 46 C100 50, 62 50, 44 48 Z" fill="#BE185D" />
      )}
      {c.hat === 'cap' && (
        <g>
          <path d="M47 50 C50 28, 110 28, 113 50 Z" fill="#1D4ED8" />
          <path d="M46 50 L124 52 C110 56, 64 56, 46 50 Z" fill="#1E40AF" />
        </g>
      )}
      {c.hat === 'beanie' && (
        <g>
          <path d="M48 52 C50 26, 110 26, 112 52 Z" fill="#D97706" />
          <rect x="46" y="45" width="68" height="10" rx="4" fill="#B45309" />
        </g>
      )}

      {/* Accessories */}
      {c.accessory === 'headphones' && (
        <g>
          <path d="M44 76 C44 36, 116 36, 116 76" fill="none" stroke="#334155" strokeWidth="4" />
          <rect x="40" y="68" width="8" height="18" rx="4" fill="#0F172A" />
          <rect x="112" y="68" width="8" height="18" rx="4" fill="#0F172A" />
        </g>
      )}
      {c.accessory === 'camera' && (
        <g>
          <line x1="68" y1="106" x2="80" y2="132" stroke="#475569" strokeWidth="2" />
          <line x1="92" y1="106" x2="80" y2="132" stroke="#475569" strokeWidth="2" />
          <rect x="69" y="130" width="22" height="14" rx="3" fill="#1E293B" />
          <circle cx="80" cy="137" r="4.5" fill="#94A3B8" stroke="#F8FAFC" strokeWidth="1.2" />
        </g>
      )}
      {c.accessory === 'scarf' && (
        <g>
          <rect x="64" y="102" width="32" height="12" rx="5" fill="#E11D48" />
          <rect x="82" y="110" width="11" height="22" rx="3" fill="#BE123C" />
        </g>
      )}
    </svg>
  );
};

export function exportSvgToPng(svgEl: SVGSVGElement | null, filename = 'citymate-avatar.png'): void {
  if (!svgEl) return;
  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(svgEl);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const a = document.createElement('a');
      a.download = filename;
      a.href = canvas.toDataURL('image/png');
      a.click();
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}
