import { featureTabs } from '../../routes/navigation.js';
import './WorkInbox.css';
import { useListQuery } from '../../hooks/useListQuery.js';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight, ChartNoAxesCombined, CircleCheck, Clock3, FileCheck2, FileText,
  Inbox, RefreshCw, Search, TriangleAlert, UsersRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { loadWorkInbox } from '../../workflows/work-inbox.js';
import { normalize, number, statusLabel } from '../../utils/format.js';
import { reportWorkflows } from '../../services/report-workflows.js';
import api from '../../services/api.js';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import FeatureWorkspace, {
  useFeatureView,
} from '../../components/workflow/feature-workspace/FeatureWorkspace.jsx';
import { Button, Field, Panel, Pagination } from '../../components/ui/index.js';

const tabIcons = { actionable: Inbox, waiting: Clock3, completed: CircleCheck, overview: ChartNoAxesCombined };
const tabs = featureTabs.work.map((tab) => ({ ...tab, icon: tabIcons[tab.id] }));
const pageSize = 20;
const vietnamOffset = 7 * 60 * 60 * 1000;
const oneDay = 24 * 60 * 60 * 1000;
const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;
const dateOptions = {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
};
const deadlineDate = new Intl.DateTimeFormat('vi-VN', dateOptions);
const deadlineDateTime = new Intl.DateTimeFormat('vi-VN', {
  ...dateOptions,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const columns = ['Hồ sơ', 'Người phụ trách', 'Trạng thái', 'Hạn hồ sơ', 'Thao tác'];

function deadlineInfo(value, now) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  const dateOnly = dateOnlyPattern.test(value);
  const expires = dateOnly ? timestamp + oneDay - vietnamOffset : timestamp;
  return {
    value,
    text: (dateOnly ? deadlineDate : deadlineDateTime).format(timestamp),
    hasPassed: now >= expires,
  };
}

function statusTone(row) {
  if (normalize(row.status) === 'rejected') return 'rejected';
  return row.bucket;
}

function WorkInboxTable({ items, label, returnTo }) {
  return (
    <table className="work-inbox-table" role="table" aria-label={label}>
      <thead role="rowgroup">
        <tr role="row">
          {columns.map((column) => (
            <th key={column} scope="col" role="columnheader">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {items.map((row) => (
          <tr key={row.id} role="row">
            <td role="cell" className="work-inbox-record">
              <div className="work-inbox-identity">
                <span className="work-inbox-symbol" data-source={row.sourceId}>
                  {row.sourceId === 'reports' ? <FileText size={18} aria-hidden="true" />
                    : row.sourceId === 'declarations' ? <FileCheck2 size={18} aria-hidden="true" />
                    : <UsersRound size={18} aria-hidden="true" />}
                </span>
                <div>
                  <strong>{row.title}</strong>
                  <small>{row.kind}</small>
                </div>
              </div>
            </td>
            <td role="cell" className="work-inbox-owner">
              <span className="work-inbox-mobile-label">Người phụ trách</span>
              {row.owner}
            </td>
            <td role="cell">
              <span className="work-inbox-mobile-label">Trạng thái</span>
              <span className="work-inbox-status" data-tone={statusTone(row)}>
                {statusLabel(row.status)}
              </span>
            </td>
            <td role="cell">
              <span className="work-inbox-mobile-label">Hạn hồ sơ</span>
              {row.due ? (
                <div
                  className="work-inbox-deadline"
                  data-past={row.due.hasPassed && row.bucket !== 'completed'}
                >
                  <time dateTime={row.due.value}>{row.due.text}</time>
                  {row.due.hasPassed && row.bucket !== 'completed' && (
                    <small>
                      <TriangleAlert size={12} aria-hidden="true" /> Hạn đã qua
                    </small>
                  )}
                </div>
              ) : (
                <span className="work-inbox-muted">Chưa có hạn</span>
              )}
            </td>
            <td role="cell" className="work-inbox-open">
              <Link
                className="work-inbox-record-link"
                to={row.path}
                state={{ returnTo }}
                aria-label={`${row.recordId != null ? 'Mở hồ sơ' : 'Mở danh sách'} ${row.title}`}
              >
                {row.recordId != null ? 'Mở hồ sơ' : 'Mở danh sách'}
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function WorkInbox({ overview }) {
  const active = useFeatureView(tabs),
    { user } = useAuth(),
    { season, semesterStatus } = useWorkspace();
  const { query, setQuery, kind, setKind, urgent, setUrgent, page, setPage, update } = useListQuery(
    {
      query: '',
      kind: 'all',
      urgent: false,
      page: 1,
    },
  );
  const location = useLocation();
  const ready = active !== 'overview' && !['idle', 'loading'].includes(semesterStatus);
  const live = useOperationQuery(
    () =>
      ready ? loadWorkInbox(api, reportWorkflows, { bucket: active, semester: season }) : null,
    JSON.stringify([user?.id, season, active, ready]),
  );
  const sources = live.data ?? [];
  const loading = !ready || live.loading;
  const issues = sources.filter((source) => source.error);
  const limited = sources.filter((source) => source.limited);
  const kinds = sources.map((source) => source.label);
  const now = Date.now();
  const search = normalize(query);
  const selectedKind = kinds.includes(kind) ? kind : 'all';
  const filtered = Boolean(query || selectedKind !== 'all' || urgent);
  const label = tabs.find((tab) => tab.id === active)?.label;
  const apiRows = sources.flatMap((source) =>
    source.rows.map((row) => ({
      ...row,
      sourceId: source.id,
      kind: source.label,
      due: deadlineInfo(row.deadline, now),
    })),
  );
  const matching = apiRows.filter(
    (r) =>
      (selectedKind === 'all' || r.kind === selectedKind) &&
      (!search || normalize(`${r.title} ${r.owner}`).includes(search)),
  );
  const pastDue = matching.filter((row) => row.due?.hasPassed);
  const items = urgent ? pastDue : matching;
  const safePage = Math.min(page, Math.max(1, Math.ceil(items.length / pageSize)));
  const unavailable = live.error || (sources.length > 0 && issues.length === sources.length);
  return (
    <FeatureWorkspace
      title="Việc cần xử lý"
      description="Theo dõi hồ sơ, thời hạn và phản hồi của sinh viên, câu lạc bộ."
      tabs={tabs}
      active={active}
      headerAction={active !== 'overview' && (
        <Button icon={RefreshCw} busy={loading} onClick={live.retry}>Tải lại</Button>
      )}
    >
      {active === 'overview' ? (
        overview
      ) : (
        <div className="work-inbox">
          <Panel>
            <div className="work-inbox-toolbar">
              <div className="work-inbox-filters">
                <Field label="Tìm hồ sơ / người phụ trách">
                  <span className="work-inbox-search">
                    <Search size={16} aria-hidden="true" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value, { replace: true })}
                      placeholder="Hoạt động, CLB, sinh viên…"
                    />
                  </span>
                </Field>
                <Field label="Loại công việc">
                  <select
                    value={selectedKind}
                    onChange={(e) => setKind(e.target.value)}
                    disabled={loading}
                  >
                    <option value="all">Tất cả loại</option>
                    {kinds.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="work-inbox-filter-actions">
                <label className="work-inbox-urgent" data-urgent={active !== 'completed' && pastDue.length > 0}>
                  <input
                    name="urgentOnly"
                    aria-label="Chỉ hồ sơ có hạn đã qua"
                    type="checkbox"
                    checked={urgent}
                    onChange={(e) => setUrgent(e.target.checked)}
                  />
                  {active === 'completed' ? 'Hạn đã qua' : 'Quá hạn'}
                  {!loading && !unavailable && <strong>{number(pastDue.length)}</strong>}
                </label>
                {filtered && (
                  <Button
                    onClick={() => update({ query: '', kind: 'all', urgent: false, page: 1 })}
                  >
                    Xóa bộ lọc
                  </Button>
                )}
                {!loading && !unavailable && (
                  <span className="work-inbox-count" role="status">
                    {number(items.length)} hồ sơ {filtered ? 'phù hợp' : 'trong danh sách'}
                    {issues.length > 0 && ' · Chỉ tính các nguồn đã tải'}
                  </span>
                )}
              </div>
              {live.error && (
                <p className="work-inbox-alert" role="alert">
                  Không tải được công việc. {live.error.message}
                </p>
              )}
              {issues.map((source) => (
                <div key={source.id} className="work-inbox-alert" role="alert">
                  <TriangleAlert size={16} aria-hidden="true" />
                  <p>
                    <strong>{source.label}</strong>
                    <br />
                    {source.error}
                  </p>
                  <Link to={source.path}>Mở danh sách nguồn</Link>
                </div>
              ))}
              {issues.length > 0 && <Button onClick={live.retry} disabled={loading}>Thử tải lại các nguồn</Button>}
              {limited.length > 0 && (
                <details className="work-inbox-sources">
                  <summary>Xem đầy đủ ở danh sách nguồn</summary>
                  <ul>
                    {limited.map((source) => (
                      <li key={source.id}>
                        <Link to={source.path}>{source.label}</Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            {loading ? (
              <p className="work-inbox-state" role="status">
                Đang tải công việc…
              </p>
            ) : items.length > 0 ? (
              <>
                <WorkInboxTable
                  items={items.slice((safePage - 1) * pageSize, safePage * pageSize)}
                  label={label}
                  returnTo={location.pathname + location.search}
                />
                {items.length > pageSize && (
                  <Pagination
                    page={safePage}
                    total={items.length}
                    pageSize={pageSize}
                    onChange={setPage}
                  />
                )}
              </>
            ) : (
              !unavailable && (
                <div className="work-inbox-state">
                  <Inbox size={24} aria-hidden="true" />
                  <p>
                    {filtered
                      ? 'Không có hồ sơ phù hợp với bộ lọc.'
                      : issues.length > 0
                        ? 'Các nguồn đã tải chưa có hồ sơ.'
                        : 'Chưa có hồ sơ trong mục này.'}
                  </p>
                </div>
              )
            )}
          </Panel>
        </div>
      )}
    </FeatureWorkspace>
  );
}
