export function auditFeedPage(response) {
  if (!Array.isArray(response?.items) || !Number.isInteger(response.pagination?.totalItems))
    throw new Error('Danh sách nhật ký không hợp lệ.');
  return {
    total: response.pagination.totalItems,
    items: response.items.map((event) => ({
      id: String(event.id),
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
