export async function loadCampusActivities(api) {
  const rows = [];
  for (let page = 1; page <= 1000; page++) {
    const value = await api.request(`/api/activities/campus?page=${page}&pageSize=100`);
    if (page === 1 && Array.isArray(value)) return value;
    if (!Array.isArray(value?.items) || value.page !== page || !Number.isInteger(value.totalPages))
      throw new Error('Danh sách hoạt động cấp trường không hợp lệ.');
    rows.push(...value.items);
    if (page >= value.totalPages) return rows;
  }
  throw new Error('Danh sách hoạt động vượt giới hạn.');
}
