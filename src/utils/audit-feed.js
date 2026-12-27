import { ROLE_LABELS, normalizeSystemRole } from './roles.js';

const actionLabels = {
  CREATE_SEMESTER: 'Tạo học kỳ', UPDATE_SEMESTER: 'Cập nhật học kỳ',
  SYSTEM_INITIALIZE: 'Khởi tạo hệ thống', CONFIG_PLATFORM_SETTINGS: 'Thiết lập nền tảng',
  UPDATE_PLATFORM_SETTINGS: 'Cập nhật cấu hình nền tảng',
  UPDATE_SEMESTER_BENCHMARK: 'Cập nhật thang điểm học kỳ',
  BENCHMARK_CONFIG_CREATED: 'Tạo cấu hình thang điểm',
  BENCHMARK_CONFIG_UPDATED: 'Cập nhật thang điểm',
  BENCHMARK_CONFIG_LOCKED: 'Khóa thang điểm',
  XP_ANOMALY_RESOLVED: 'Xử lý bất thường về điểm',
  VERIFICATION_ASSIGNED: 'Phân công xác minh',
  VERIFICATION_ASSIGNMENT_UPDATED: 'Cập nhật phân công xác minh',
};

export function auditSummary(event) {
  const roles = (Array.isArray(event.actorRoles) ? event.actorRoles : [])
    .map((role) => ROLE_LABELS[normalizeSystemRole(role)] || role).join(', ');
  const outcome = String(event.outcome || '').toUpperCase();
  return {
    title: Object.hasOwn(actionLabels, event.action) ? actionLabels[event.action] : 'Sự kiện khác',
    actor: event.actorEmail || roles || (event.actor && event.actor !== event.actorSubjectId ? event.actor : 'Xem định danh trong chi tiết'),
    roles: event.actorEmail ? roles : '',
    outcome: ({ SUCCESS: 'Thành công', SUCCEEDED: 'Thành công', FAILURE: 'Thất bại', FAILED: 'Thất bại', DENIED: 'Bị từ chối' })[outcome] || event.outcome,
  };
}

export function auditFeedPage(response) {
  if (!Array.isArray(response?.items) || !Number.isInteger(response.pagination?.totalItems))
    throw new Error('Danh sách nhật ký không hợp lệ.');
  return {
    total: response.pagination.totalItems,
    items: response.items.map((event) => ({
      id: String(event.id),
      event,
      summary: auditSummary(event),
      at: event.timestampUtc || event.timestamp || null,
      actor: event.actorEmail || event.actor || event.actorSubjectId || 'Không xác định',
      action: event.action || '',
      detail:
        event.detail ||
        Object.entries(event.metadata || {})
          .map(
            ([key, value]) =>
              `${key}: ${typeof value === 'object' && value !== null ? JSON.stringify(value) : (value ?? '—')}`,
          )
          .join(' · '),
      area: event.area || 'system',
    })),
  };
}
