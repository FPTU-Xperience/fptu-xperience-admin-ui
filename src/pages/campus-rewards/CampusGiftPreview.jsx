import { Gift } from 'lucide-react';
import './CampusGiftPreview.css';

export default function CampusGiftPreview({ reward }) {
  const grants = reward.grants ?? [];
  const palette = grants.find((item) => item.kind === 'COLOR')?.definition;
  const artwork = grants.find((item) => item.kind === 'SHAPE' || item.kind === 'FRAME')?.definition?.assetUrl;
  const colors = palette && [palette.background, palette.secondary, palette.accent, palette.ink];

  return (
    <div className="campus-gift-preview" role="img" aria-label={`Xem trước phần thưởng ${reward.label}`}>
      <div className="campus-gift-artwork" style={{ background: palette?.background, color: palette?.ink }}>
        {palette && <span className="campus-gift-wordmark" aria-hidden="true">
          Make your time <em>mean something.</em>
        </span>}
        {artwork ? <img src={artwork} alt="" loading="lazy" /> : palette ? (
          <span className="campus-gift-mark" aria-hidden="true">
            <i style={{ background: palette.secondary }} /><i style={{ background: palette.accent }} />
          </span>
        ) : <Gift size={28} aria-hidden="true" />}
      </div>
      {colors && <div className="campus-gift-swatches" aria-hidden="true">
        {colors.map((color, index) => <i key={index} style={{ background: color }} />)}
      </div>}
    </div>
  );
}
