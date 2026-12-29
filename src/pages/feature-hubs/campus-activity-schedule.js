export const campusUtc = (value) => new Date(`${value}:00+07:00`).toISOString();

export const campusLocalTime = (value) =>
  value ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16) : '';

export function campusRegistrationWindow(fields, startTimeUtc, required = false) {
  const opens = fields.get('opens');
  const closes = fields.get('closes');
  if (!opens && !closes && !required) return { opensAt: null, closesAt: null };
  if (!opens || !closes) throw new Error('Điền cả thời điểm mở và đóng đăng ký.');

  const opensAt = campusUtc(opens);
  const closesAt = campusUtc(closes);
  if (opensAt >= closesAt) throw new Error('Đóng đăng ký phải sau khi mở đăng ký.');
  if (Date.parse(closesAt) > Date.parse(startTimeUtc)) throw new Error('Đóng đăng ký phải trước hoặc đúng lúc hoạt động bắt đầu.');
  return { opensAt, closesAt };
}
