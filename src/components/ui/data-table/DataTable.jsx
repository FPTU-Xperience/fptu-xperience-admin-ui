import './DataTable.css';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { nextSortState, sortRows } from '../../../utils/table-sort.js';
import { SkeletonTable } from '../skeleton/Skeleton.jsx';

export function DataTable({
  columns,
  rows = [],
  rowKey = (row) => row.id,
  ariaLabel,
  tableClassName = '',
  sort = null,
  onSortChange,
  density = 'comfortable',
  onDensityChange,
  pageSize,
  pageSizeOptions,
  onPageSizeChange,
  selectable = false,
  selectedKeys = [],
  onSelectionChange,
  batchActions,
  loading = false,
  skeletonRows = 6,
  empty = null,
  rowProps,
  toolbarExtra,
}) {
  const orderedRows = sort?.key ? sortRows(rows, sort, columns) : rows;
  const selectedSet = new Set(selectedKeys);
  const allVisibleKeys = orderedRows.map((row, index) => rowKey(row, index));
  const allChecked =
    selectable &&
    allVisibleKeys.length > 0 &&
    allVisibleKeys.every((key) => selectedSet.has(key));

  const toggleAll = () => {
    if (!onSelectionChange) return;
    if (allChecked) {
      onSelectionChange(selectedKeys.filter((key) => !allVisibleKeys.includes(key)));
    } else {
      const merged = new Set([...selectedKeys, ...allVisibleKeys]);
      onSelectionChange([...merged]);
    }
  };

  const toggleRow = (key) => {
    if (!onSelectionChange) return;
    if (selectedSet.has(key)) {
      onSelectionChange(selectedKeys.filter((item) => item !== key));
    } else {
      onSelectionChange([...selectedKeys, key]);
    }
  };

  const showControls = Boolean(onDensityChange || (pageSizeOptions && onPageSizeChange) || toolbarExtra);

  return (
    <div className={`data-table-root data-table-${density}`}>
      {showControls && (
        <div className="data-table-controls">
          <div className="data-table-controls-left">{toolbarExtra}</div>
          <div className="data-table-controls-right">
            {onDensityChange && (
              <div className="data-table-density" role="group" aria-label="Mật độ bảng">
                <button
                  type="button"
                  aria-pressed={density === 'comfortable'}
                  onClick={() => onDensityChange('comfortable')}
                >
                  Thoải mái
                </button>
                <button
                  type="button"
                  aria-pressed={density === 'compact'}
                  onClick={() => onDensityChange('compact')}
                >
                  Gọn
                </button>
              </div>
            )}
            {pageSizeOptions && onPageSizeChange && (
              <label className="data-table-pagesize">
                <span>Số dòng</span>
                <select
                  aria-label="Số dòng mỗi trang"
                  value={pageSize}
                  onChange={(event) => onPageSizeChange(Number(event.target.value))}
                >
                  {pageSizeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      )}

      {selectable && selectedKeys.length > 0 && (
        <div className="data-table-batch-bar" role="region" aria-label="Thao tác hàng loạt">
          <span>
            Đã chọn <strong>{selectedKeys.length}</strong> mục
          </span>
          <div className="data-table-batch-actions">{batchActions}</div>
        </div>
      )}

      {loading ? (
        <SkeletonTable rows={skeletonRows} columns={columns.length + (selectable ? 1 : 0)} />
      ) : orderedRows.length === 0 ? (
        empty
      ) : (
        <div className="data-table-scroll">
          <table className={`data-table ${tableClassName}`} role="table" aria-label={ariaLabel}>
            <thead role="rowgroup">
              <tr role="row">
                {selectable && (
                  <th scope="col" role="columnheader" className="data-table-check-col">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả dòng trong trang"
                      checked={allChecked}
                      onChange={toggleAll}
                    />
                  </th>
                )}
                {columns.map((col) => {
                  const isSorted = sort?.key === col.key;
                  const ariaSort = col.sortable
                    ? isSorted
                      ? sort.direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                    : undefined;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      role="columnheader"
                      aria-sort={ariaSort}
                      style={col.width ? { width: col.width } : undefined}
                      className={col.headerClassName}
                    >
                      {col.sortable && onSortChange ? (
                        <button
                          type="button"
                          className="data-table-sort-btn"
                          onClick={() => onSortChange(nextSortState(sort, col.key))}
                        >
                          <span>{col.label}</span>
                          {isSorted ? (
                            sort.direction === 'asc' ? (
                              <ArrowUp size={14} aria-hidden="true" />
                            ) : (
                              <ArrowDown size={14} aria-hidden="true" />
                            )
                          ) : (
                            <ArrowUpDown size={14} aria-hidden="true" className="data-table-sort-idle" />
                          )}
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {orderedRows.map((row, index) => {
                const key = rowKey(row, index);
                const extraRowProps = rowProps ? rowProps(row, index) : {};
                return (
                  <tr key={key} role="row" {...extraRowProps}>
                    {selectable && (
                      <td role="cell" className="data-table-check-col">
                        <input
                          type="checkbox"
                          aria-label={`Chọn dòng ${index + 1}`}
                          checked={selectedSet.has(key)}
                          onChange={() => toggleRow(key)}
                        />
                      </td>
                    )}
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        role="cell"
                        className={col.cellClassName}
                        data-label={col.mobileLabel || (typeof col.label === 'string' ? col.label : undefined)}
                      >
                        {col.render(row, index)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
