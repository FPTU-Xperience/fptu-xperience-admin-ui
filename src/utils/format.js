import { canonicalSemesterCode } from './semesters.js';
export { ROLE_LABELS as ROLES } from './roles.js';
export const MAJORS = [
  'Kỹ thuật phần mềm',
  'Trí tuệ nhân tạo',
  'Quản trị kinh doanh',
  'Thiết kế đồ họa',
  'Ngôn ngữ Anh',
];
export const SEASONS = ['FALL2026', 'SUMMER2026'];
export const seasonLabel = (value) => {
  const match = /^(SPRING|SUMMER|FALL)(\d{4})$/.exec(canonicalSemesterCode(value));
  return match ? match[1][0] + match[1].slice(1).toLowerCase() + ' ' + match[2] : value;
};
export const number = (value) => new Intl.NumberFormat('vi-VN').format(value);
export const date = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' }).format(d);
};
export const vietnamDateTime = (value) => {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
};
export const normalize = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
export const initials = (name) =>
  name
    .split(' ')
    .slice(-2)
    .map((part) => part[0])
    .join('');

const WORKFLOW_STATUS_LABELS = {
  submitted: 'Chờ duyệt',
  under_review: 'Đang xét duyệt',
  'under review': 'Đang xét duyệt',
  pending: 'Chờ xử lý',
  approved: 'Đã duyệt',
  accepted: 'Đã chấp nhận',
  rejected: 'Đã từ chối',
  needsrevision: 'Cần bổ sung',
  needs_revision: 'Cần bổ sung',
  revisionrequested: 'Cần bổ sung',
  revision_requested: 'Cần bổ sung',
  need_clarification: 'Cần bổ sung',
  revision: 'Cần bổ sung',
  awaiting_finance: 'Chờ tài chính',
  'awaiting finance': 'Chờ tài chính',
  budgetapproved: 'Đã duyệt ngân sách',
  settlementsubmitted: 'Đã nộp quyết toán',
  completed: 'Đã hoàn thành',
  draft: 'Bản nháp',
  active: 'Đang hiệu lực',
  locked: 'Đã khóa',
  cancelled: 'Đã hủy',
};

export const statusLabel = (value) => {
  const key = String(value ?? '').trim().toLowerCase();
  return WORKFLOW_STATUS_LABELS[key] || value || '—';
};
