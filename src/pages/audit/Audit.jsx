import './Audit.css';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import api from '../../services/api.js';
import { date } from '../../utils/format.js';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import { auditFeedPage } from '../../utils/audit-feed.js';
import { Empty, PageHeader, Pagination, Panel, SearchBox } from '../../components/ui/index.js';

export function Audit() {
  // Filter state
  const { query, setQuery, area, setArea, page, setPage } = useListQuery({ query: '', area: 'all', page: 1 });

  const { data, loading, error, retry } = useOperationQuery(
    async () =>
      auditFeedPage(
        await api.get('/api/v1/admin/audit-events', { page, pageSize: 8, search: query, area }),
      ),
    `audit:${page}:${area}:${query}`,
  );
  const auditLogs = data?.items || [];
  usePageBound(page, Math.ceil((data?.total || 0) / 8), !loading && !error, setPage);

  return (
    <>
      <PageHeader
        eyebrow="THEO DÕI VÀ ĐỐI SOÁT"
        title="Nhật ký hoạt động"
        description="Tra cứu người thực hiện, thời điểm và nội dung mỗi thay đổi trong hệ thống."
      />

      <Panel>
        {/* Toolbar */}
        <div className="audit-content">
          <SearchBox
            value={query}
            onChange={(q) => {
              setQuery(q);
              setPage(1);
            }}
            placeholder="Tìm hoạt động, người thực hiện…"
            maxLength={256}
            className="audit-search-box"
          />
          <select
            className="audit-select"
            aria-label="Lọc khu vực nhật ký"
            value={area}
            onChange={(e) => {
              setArea(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">Tất cả khu vực</option>
            <option value="admin">Quản trị hệ thống</option>
            <option value="affairs">Công tác sinh viên</option>
            <option value="system">Khởi tạo dữ liệu</option>
          </select>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="audit-content-2">
            <span className="audit-text">⚠️</span>
            {error.message}
            <button className="audit-button" onClick={retry}>
              Thử lại
            </button>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="audit-content-3">
            <div className="audit-content-4" />
            Đang tải nhật ký...
          </div>
        ) : auditLogs.length ? (
          <div className="audit-content-5">
            <table className="audit-table">
              <thead>
                <tr>
                  <th className="audit-column">THỜI GIAN</th>
                  <th className="audit-column">NGƯỜI THỰC HIỆN</th>
                  <th className="audit-column">HOẠT ĐỘNG</th>
                  <th className="audit-column">NỘI DUNG THAY ĐỔI</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="audit-cell">
                      <span className="audit-text-2">{date(a.at)}</span>
                      <span className="audit-text-3">
                        {a.at ? new Date(a.at).toLocaleTimeString('vi-VN') : '—'}
                      </span>
                    </td>
                    <td className="audit-cell-2">{a.actor}</td>
                    <td className="audit-cell">
                      <strong className="audit-value">{a.action}</strong>
                      <span className="audit-text-3">
                        {a.area === 'admin'
                          ? 'Quản trị hệ thống'
                          : a.area === 'affairs'
                            ? 'Công tác sinh viên'
                            : a.area || 'Hệ thống'}
                      </span>
                    </td>
                    <td className="audit-cell-3">{a.detail || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Chưa có hoạt động phù hợp"
            description="Nhật ký sẽ được ghi khi có thay đổi trong hệ thống."
          />
        )}

        {!loading && !error && (
          <Pagination page={page} total={data?.total || 0} onChange={setPage} />
        )}
      </Panel>
    </>
  );
}
