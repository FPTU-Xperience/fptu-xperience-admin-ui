import { canonicalSemesterCode } from './semesters.js';

export function semesterBenchmarks(response, semester) {
  const rows = Array.isArray(response) ? response : response?.items;
  if (!Array.isArray(rows)) throw new Error('Danh sách chính sách không hợp lệ.');
  const code = canonicalSemesterCode(semester);
  return rows.filter((row) => canonicalSemesterCode(row.semesterCode) === code);
}
