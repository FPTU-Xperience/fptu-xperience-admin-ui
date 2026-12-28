import { normalize } from './format.js';

export function compareValues(a, b) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return 0;
    if (Number.isNaN(a)) return 1;
    if (Number.isNaN(b)) return -1;
    return a - b;
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() - b.getTime();
  }
  return normalize(a).localeCompare(normalize(b), 'vi');
}

function isEmptySortValue(value) {
  return value == null || value === '' || (typeof value === 'number' && Number.isNaN(value));
}

export function sortRows(rows, sort, columns) {
  if (!Array.isArray(rows) || !sort?.key) return rows || [];
  const column = columns?.find((item) => item.key === sort.key);
  if (!column) return rows;
  const factor = sort.direction === 'desc' ? -1 : 1;
  const getter =
    typeof column.sortValue === 'function'
      ? column.sortValue
      : (row) => row?.[column.key];
  return rows
    .map((row, index) => ({ row, index, value: getter(row) }))
    .sort((left, right) => {
      const leftEmpty = isEmptySortValue(left.value);
      const rightEmpty = isEmptySortValue(right.value);
      if (leftEmpty && rightEmpty) return left.index - right.index;
      if (leftEmpty) return 1;
      if (rightEmpty) return -1;
      const result = compareValues(left.value, right.value);
      return result !== 0 ? result * factor : left.index - right.index;
    })
    .map((entry) => entry.row);
}

export function nextSortState(current, key) {
  if (current?.key !== key) return { key, direction: 'asc' };
  if (current.direction === 'asc') return { key, direction: 'desc' };
  return null;
}
