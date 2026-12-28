import './Skeleton.css';

export function SkeletonLine({ width = '100%', height = 14, className = '' }) {
  return (
    <span
      className={`skeleton-block ${className}`}
      style={{ width, height: `${height}px` }}
      aria-hidden="true"
    />
  );
}

export function SkeletonStatGrid({ count = 4 }) {
  return (
    <div className="skeleton-stat-grid" role="status" aria-label="Đang tải thống kê">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="skeleton-stat-card">
          <SkeletonLine width="55%" height={13} />
          <SkeletonLine width="38%" height={28} />
          <SkeletonLine width="72%" height={12} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 6, columns = 5, label = 'Đang tải dữ liệu…' }) {
  return (
    <div className="skeleton-table" role="status" aria-label={label}>
      <div className="skeleton-table-header">
        {Array.from({ length: columns }, (_, index) => (
          <SkeletonLine key={index} width={index === 0 ? '65%' : '50%'} height={12} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <div key={rowIndex} className="skeleton-table-row">
          {Array.from({ length: columns }, (_, colIndex) => (
            <SkeletonLine
              key={colIndex}
              width={colIndex === 0 ? '82%' : colIndex === columns - 1 ? '60%' : '72%'}
              height={14}
            />
          ))}
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}
