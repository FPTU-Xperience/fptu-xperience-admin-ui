// Codes and base points follow ExperienceScoringCalculator.
export const EFFORT_TIERS = [
  ['T1', 'Tối đa 2 giờ', 10],
  ['T2', 'Khoảng nửa ngày', 25],
  ['T3', '8–30 giờ', 60],
  ['T4', '30–100 giờ', 150],
  ['T5', 'Dự án cả học kỳ', 400],
];

export const EFFORT_POINTS = Object.fromEntries(EFFORT_TIERS.map(([id, , points]) => [id, points]));

export function effortTierLabel(tier, withPoints = false) {
  const level = EFFORT_TIERS.find(([id]) => id === tier);
  if (!level) return 'Chưa xác định mức đóng góp';
  const [, label, points] = level;
  return withPoints ? `${label} · ${points} điểm nền` : label;
}
