export function createImplementedContracts(api) {
  const page = (value) => {
    if (
      !Array.isArray(value?.items) ||
      !Number.isInteger(value.page) ||
      !Number.isInteger(value.totalItems) ||
      !Number.isInteger(value.totalPages)
    )
      throw new Error('Máy chủ chưa trả danh sách có phân trang hợp lệ.');
    return value;
  };
  const semester = (identifier) => `/api/v1/semesters/${encodeURIComponent(identifier)}`;
  const getRoster = async (id, params) => {
    const value = page(await api.get(`${semester(id)}/student-roster`, params));
    if (typeof value.version !== 'string') throw new Error('Máy chủ chưa trả version roster.');
    return value;
  };
  const exportRosterRows = async (id, campusCode) => {
    const loadPage = (pageNumber) => getRoster(id, { campusCode, page: pageNumber, pageSize: 100 });
    const first = await loadPage(1);
    const rows = [];
    const userIds = new Set();
    const snapshotChanged = () => new Error('Danh sách sinh viên đã thay đổi trong lúc xuất. Vui lòng thử lại.');

    for (let pageNumber = 1; pageNumber <= Math.max(1, first.totalPages); pageNumber += 1) {
      const current = pageNumber === 1 ? first : await loadPage(pageNumber);
      if (current.campusCode !== campusCode || current.semesterId !== id) {
        throw new Error('Roster không khớp campus/học kỳ đang chọn.');
      }
      if (current.page !== pageNumber || current.version !== first.version ||
          current.totalPages !== first.totalPages || current.totalItems !== first.totalItems) {
        throw snapshotChanged();
      }
      for (const row of current.items) {
        if (userIds.has(row.userId)) throw snapshotChanged();
        userIds.add(row.userId);
        rows.push(row);
      }
    }
    if (rows.length !== first.totalItems) throw snapshotChanged();
    return rows;
  };
  const mutation = (path, body, params, key = crypto.randomUUID()) =>
    api.request(path, {
      method: 'POST',
      body,
      params,
      headers: { 'Idempotency-Key': key },
    });
  return {
    roster: {
      get: getRoster,
      exportRows: exportRosterRows,
      addStudent: (id, student, campusCode, key) =>
        mutation(`${semester(id)}/student-roster`, student, { campusCode }, key),
      setInitialPassword: (id, userId, initialPassword, campusCode, key) =>
        mutation(`${semester(id)}/student-roster/${encodeURIComponent(userId)}/initial-password`,
          { initialPassword }, { campusCode }, key),
      preview: (id, file, version, campusCode) => {
        if (!/\.csv$/i.test(file.name) || file.size > 5 * 1024 * 1024)
          throw new Error('Chọn CSV UTF-8 tối đa 5 MB.');
        const body = new FormData();
        body.set('file', file);
        body.set('mode', 'replace');
        body.set('expectedRosterVersion', version);
        return api.upload(`${semester(id)}/roster-imports/preview`, body, { campusCode });
      },
      previewRows: (id, rows, version, campusCode) => {
        if (!Array.isArray(rows) || rows.length === 0 || rows.length > 10000)
          throw new Error('Danh sách cần có từ 1 đến 10.000 dòng sinh viên.');
        return api.post(
          `${semester(id)}/roster-imports/preview`,
          {
            schemaVersion: 1,
            mode: 'replace',
            expectedRosterVersion: version,
            rows,
          },
          { campusCode },
        );
      },
      commit: (id, preview, campusCode, key) =>
        mutation(
          `${semester(id)}/roster-imports/${encodeURIComponent(preview.importId)}/commit`,
          { expectedRosterVersion: preview.baseVersion },
          { campusCode },
          key,
        ),
    },
    applications: {
      list: async (params) => page(await api.get('/api/activity-applications', params)),
      reviewQueue: async (params) => page(await api.get('/api/activity-applications/review-queue', params)),
      get: (id) => api.get(`/api/activity-applications/${encodeURIComponent(id)}`),
      byActivity: (id) => api.get(`/api/activity-applications/by-activity/${encodeURIComponent(id)}`),
      history: (id) => api.get(`/api/activity-applications/${encodeURIComponent(id)}/history`),
      review: (application, decision, reason, key) =>
        mutation(
          `/api/activity-applications/${application.id}/review`,
          { expectedVersion: application.version, decision, reason: reason.trim() || null },
          undefined,
          key,
        ),
    },
  };
}
