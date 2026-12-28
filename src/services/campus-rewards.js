import api from './api.js';

export async function loadRewardPages(path, params) {
  const rows = [];
  for (let page = 1; page <= 1000; page++) {
    const value = await api.get(path, { ...params, page, pageSize: 100 });
    if (Array.isArray(value)) return value;
    if (!Array.isArray(value?.items) || !Number.isInteger(value.totalPages))
      throw new Error('Danh sách phần thưởng chưa có phân trang hợp lệ.');
    rows.push(...value.items);
    if (page >= value.totalPages) return rows;
    if (value.page !== page) throw new Error('Danh sách phần thưởng chưa có phân trang hợp lệ.');
  }
  throw new Error('Danh sách phần thưởng vượt giới hạn tải.');
}
