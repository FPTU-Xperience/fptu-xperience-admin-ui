export const TIERS = ['T1', 'T2', 'T3', 'T4', 'T5'];
export const ROLES = ['Participant', 'Contributor', 'Product', 'Organizer', 'Leader'];
export const SCALES = ['Club', 'Campus', 'FptEducation', 'National', 'International'];
export const RESULTS = ['None', 'Finalist', 'Prize', 'RealWorldOutput'];
export const PILLARS = [
  'Academic',
  'Research',
  'Global',
  'CultureSports',
  'Community',
  'Entrepreneurship',
  'RealWorldWork',
];

export const TIER_BASE = { T1: 10, T2: 25, T3: 60, T4: 150, T5: 400 };
export const ROLE_MULTIPLIER = {
  Participant: 1.0,
  Contributor: 1.6,
  Product: 2.2,
  Organizer: 3.0,
  Leader: 4.0,
};
export const SCALE_MULTIPLIER = {
  Club: 1.0,
  Campus: 1.3,
  FptEducation: 1.6,
  National: 2.2,
  International: 3.0,
};
export const RESULT_BONUS = {
  None: 0.0,
  Finalist: 0.3,
  Prize: 0.6,
  RealWorldOutput: 1.0,
};

export const TIER_LABELS = {
  T1: 'Mức 1 · Cơ bản (10 đ)',
  T2: 'Mức 2 · Khá (25 đ)',
  T3: 'Mức 3 · Tiêu chuẩn (60 đ)',
  T4: 'Mức 4 · Chuyên sâu (150 đ)',
  T5: 'Mức 5 · Xuất sắc (400 đ)',
};

export const ROLE_LABELS = {
  Participant: 'Tham gia (1.0×)',
  Contributor: 'Đóng góp chuyên môn (1.6×)',
  Product: 'Tạo sản phẩm (2.2×)',
  Organizer: 'Ban tổ chức (3.0×)',
  Leader: 'Trưởng nhóm / Chủ trì (4.0×)',
};

export const SCALE_LABELS = {
  Club: 'Cấp Câu lạc bộ (1.0×)',
  Campus: 'Cấp Cơ sở FPTU (1.3×)',
  FptEducation: 'Hệ thống FPT Education (1.6×)',
  National: 'Cấp Quốc gia (2.2×)',
  International: 'Cấp Quốc tế (3.0×)',
};

export const RESULT_LABELS = {
  None: 'Không có giải thưởng (+0%)',
  Finalist: 'Vào chung kết (+30%)',
  Prize: 'Đạt giải thưởng (+60%)',
  RealWorldOutput: 'Sản phẩm / đầu ra thực tế (+100%)',
};

export const PILLAR_META = [
  { code: 'Academic', label: 'Học thuật', color: '#255387' },
  { code: 'Research', label: 'Nghiên cứu', color: '#613d8c' },
  { code: 'Global', label: 'Hội nhập quốc tế', color: '#9c3678' },
  { code: 'CultureSports', label: 'Văn hóa & thể thao', color: '#a9430d' },
  { code: 'Community', label: 'Cộng đồng', color: '#1f5f40' },
  { code: 'Entrepreneurship', label: 'Khởi nghiệp', color: '#7a581c' },
  { code: 'RealWorldWork', label: 'Kinh nghiệm làm việc thực tế', color: '#374e69' },
  { code: 'ACAD', label: 'Học thuật', color: '#255387' },
  { code: 'PROF', label: 'Kỹ năng nghề nghiệp', color: '#613d8c' },
  { code: 'COMM', label: 'Cộng đồng', color: '#1f5f40' },
  { code: 'PHYS', label: 'Thể chất', color: '#a9430d' },
  { code: 'GLOB', label: 'Công dân toàn cầu', color: '#9c3678' },
  { code: 'ETHI', label: 'Đạo đức & Kỹ năng sống', color: '#7a581c' },
];

export function pillarLabel(code) {
  return PILLAR_META.find((item) => item.code === code)?.label || code || '—';
}

export function pillarColor(code) {
  return PILLAR_META.find((item) => item.code === code)?.color || '#52647c';
}

export function equalizePercents(count) {
  if (!Number.isInteger(count) || count <= 0) return [];
  const base = Math.floor(100 / count);
  const remainder = 100 - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
}

export function weightsToPercents(pillarWeights) {
  if (!Array.isArray(pillarWeights) || pillarWeights.length === 0) {
    return PILLARS.map((pillar, index) => ({
      pillar,
      percent: equalizePercents(PILLARS.length)[index],
    }));
  }
  const scaled = pillarWeights.map((item) => {
    const raw = Math.max(0, Number(item.weight) || 0) * 100;
    const floored = Math.floor(raw);
    return {
      pillar: item.pillar,
      floored,
      fraction: raw - floored,
    };
  });
  const totalFloored = scaled.reduce((sum, item) => sum + item.floored, 0);
  const remaining = Math.max(0, 100 - totalFloored);
  const order = scaled
    .map((item, index) => ({ index, fraction: item.fraction }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  const bonus = new Set(order.slice(0, remaining).map((item) => item.index));
  return scaled.map((item, index) => ({
    pillar: item.pillar,
    percent: item.floored + (bonus.has(index) ? 1 : 0),
  }));
}

export function percentsToWeights(pillarPercents) {
  if (!Array.isArray(pillarPercents) || pillarPercents.length === 0) return [];
  const units = pillarPercents.map((item) => {
    const pct = Number(item.percent) || 0;
    return Math.round(pct * 100); // 100% -> 10000 units (= 1.0000)
  });
  const totalUnits = units.reduce((sum, value) => sum + value, 0);
  if (totalUnits > 0 && totalUnits !== 10000 && Math.abs(totalUnits - 10000) <= 5) {
    const lastPositive = units.findLastIndex((value) => value > 0);
    if (lastPositive >= 0) {
      units[lastPositive] += 10000 - totalUnits;
    }
  }
  return pillarPercents.map((item, index) => ({
    pillar: item.pillar,
    weight: Number((units[index] / 10000).toFixed(4)),
  }));
}

export function balanceRemainingPercent(pillarPercents, targetIndex) {
  if (!Array.isArray(pillarPercents) || pillarPercents.length === 0) return [];
  const otherSum = pillarPercents.reduce(
    (sum, item, index) => (index === targetIndex ? sum : sum + Math.max(0, Number(item.percent) || 0)),
    0,
  );
  const remaining = Math.max(0, Math.min(100, Math.round(100 - otherSum)));
  return pillarPercents.map((item, index) =>
    index === targetIndex ? { ...item, percent: remaining } : item,
  );
}

export function calculateRawPoints(attrs) {
  if (!attrs) return 0;
  const B = TIER_BASE[attrs.tier] || 0;
  const R = ROLE_MULTIPLIER[attrs.role] || 1.0;
  const Q = SCALE_MULTIPLIER[attrs.scale] || 1.0;
  const K = RESULT_BONUS[attrs.result] || 0.0;
  const cappedRQ = Math.min(R * Q, 8.0);
  return Math.round(B * cappedRQ * (1.0 + K) * 10000) / 10000;
}
