import './Audit.css';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import api from '../../services/api.js';
import { vietnamDateTime } from '../../utils/format.js';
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
          <div className="audit-content-2" role="alert">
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
        ) : error ? null : auditLogs.length ? (
          <div className="audit-content-5">
            <table className="audit-table" role="table" aria-label="Nhật ký hoạt động · giờ Việt Nam">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader" className="audit-column">THỜI GIAN</th>
                  <th scope="col" role="columnheader" className="audit-column">NGƯỜI THỰC HIỆN</th>
                  <th scope="col" role="columnheader" className="audit-column">HOẠT ĐỘNG</th>
                  <th scope="col" role="columnheader" className="audit-column">KẾT QUẢ VÀ CHI TIẾT</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {auditLogs.map((a) => (
                  <tr key={a.id} role="row">
                    <td className="audit-cell" role="cell">
                      {a.at ? vietnamDateTime(a.at) : 'Chưa có thời điểm'}
                    </td>
                    <td className="audit-cell-2" role="cell">
                      {a.summary.actor}
                      {a.summary.roles && <span className="audit-text-3">{a.summary.roles}</span>}
                    </td>
                    <td className="audit-cell" role="cell">
                      <strong className="audit-value">{a.summary.title}</strong>
                      {a.summary.title === 'Sự kiện khác' && <code>{a.action}</code>}
                      <span className="audit-text-3">
                        {a.area === 'admin'
                          ? 'Quản trị hệ thống'
                          : a.area === 'affairs'
                            ? 'Công tác sinh viên'
                            : a.area === 'system' ? 'Hệ thống' : a.area || 'Hệ thống'}
                      </span>
                    </td>
                    <td className="audit-cell-3" role="cell">
                      {a.summary.outcome && <p>{a.summary.outcome}</p>}
                      <details>
                        <summary className="ui-link">Chi tiết kiểm toán</summary>
                        <pre>{JSON.stringify(a.event, null, 2)}</pre>
                      </details>
                    </td>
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
