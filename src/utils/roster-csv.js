export const ROSTER_CSV_HEADERS = ['email', 'studentCode', 'campusCode', 'status'];

export function escapeCsvCell(value) {
  const text = value == null ? '' : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildRosterTemplateCsv(campusCode = 'HAN') {
  const normalizedCampus = String(campusCode || '').trim().toUpperCase();
  const exampleCampus = normalizedCampus && normalizedCampus !== 'GLOBAL' ? normalizedCampus : 'HAN';
  return [
    ROSTER_CSV_HEADERS.join(','),
    ['se180001@fpt.edu.vn', 'SE180001', exampleCampus, 'ACTIVE'].map(escapeCsvCell).join(','),
    '',
  ].join('\r\n');
}

export function buildRosterExportCsv(rows = [], fallbackCampus = '') {
  const normalizedFallback = String(fallbackCampus || '').trim().toUpperCase();
  const lines = [ROSTER_CSV_HEADERS.join(',')];
  for (const row of rows || []) {
    const campus = String(row?.campusCode || normalizedFallback || '').trim().toUpperCase();
    lines.push(
      [row?.email ?? '', row?.studentCode ?? '', campus, row?.active ? 'ACTIVE' : 'INACTIVE']
        .map(escapeCsvCell)
        .join(','),
    );
  }
  lines.push('');
  return lines.join('\r\n');
}
