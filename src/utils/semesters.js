export function mapSemesterOptions(payload) {
  const rows = Array.isArray(payload) ? payload : payload?.items || [];
  const seen = new Set();
  return rows.flatMap((row) => {
    const id = String(row.semesterCode || row.code || row.id || '').trim();
    if (!id || seen.has(id)) return [];
    seen.add(id);
    return [{ ...row, id, label: row.label || row.name || id }];
  });
}

export function selectAvailableSemester(options, selected, active) {
  return (
    [selected, active, options[0]?.id].find((id) => options.some((item) => item.id === id)) || ''
  );
}

export function canonicalSemesterCode(code) {
  const value = String(code || '')
    .trim()
    .toUpperCase();
  const short = /^(SP|SU|FA)(\d{4}|\d{2})$/.exec(value);
  return short
    ? `${{ SP: 'SPRING', SU: 'SUMMER', FA: 'FALL' }[short[1]]}${short[2].length === 2 ? '20' : ''}${short[2]}`
    : value;
}

export function academicTermFor(code) {
  const match = /^(SPRING|SUMMER|FALL)(\d{4})$/.exec(canonicalSemesterCode(code));
  return match
    ? {
        year: Number(match[2]),
        term: { SPRING: 'SP', SUMMER: 'SU', FALL: 'FA' }[match[1].toUpperCase()],
      }
    : null;
}
