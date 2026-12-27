import { normalize, seasonLabel } from '../../utils/format.js';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, CircleAlert, ClipboardList, History, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, Button, Modal } from '../../components/ui/index.js';
import api from '../../services/api.js';
import { fundingActivityStatus, fundingSource, readFundingActivity } from './raw-funding-activities.js';
import './RawFundingPanel.css';

const amount = (value) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(value ?? 0);
const states = { RESERVED: 'Đã giữ quỹ', SETTLED: 'Đã quyết toán', REFUNDED: 'Đã hoàn quỹ' };
const tones = { RESERVED: 'orange', SETTLED: 'green', REFUNDED: 'blue' };
const reservedDate = (value) =>
  new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

function reservationName(row, metadata) {
  const { activityId, applicationId } = fundingSource(row);
  const id = activityId ?? metadata?.activity?.id;
  return {
    reference: id ? `Hoạt động #${id}` : applicationId ? `Hồ sơ kế hoạch #${applicationId}` : '',
    title: metadata?.activity?.title || metadata?.plan?.title?.trim() || '',
  };
}

function ActivityStatus({ row, metadata }) {
  const [label, tone] = fundingActivityStatus(row, metadata);
  return <Badge tone={tone} dot>{label}</Badge>;
}

function FundingStatus({ status }) {
  return (
    <Badge tone={tones[status]} dot>
      {states[status] ?? status}
    </Badge>
  );
}
const roles = {
  Participant: 'Người tham gia',
  Contributor: 'Người đóng góp',
  Product: 'Tạo sản phẩm',
  Organizer: 'Ban tổ chức',
  Leader: 'Chủ trì',
};
const scales = {
  Club: 'Nội bộ CLB',
  Campus: 'Cơ sở',
  FptEducation: 'FPT Education',
  National: 'Quốc gia',
  International: 'Quốc tế',
};
const kinds = {
  GRANT: 'Cấp quỹ',
  POOL_TRANSFER_IN: 'Mở quỹ tổng campus',
  POOL_TRANSFER_OUT: 'Chuyển về quỹ tổng campus',
  RESERVE: 'Giữ quỹ',
  AWARD: 'Ghi điểm',
  SETTLE: 'Quyết toán',
  REFUND: 'Hoàn quỹ',
  REVERSAL: 'Đảo điểm',
  BUDGET_INCREASE: 'Bổ sung phân bổ',
};

const capacitySegments = [
  ['spent', 'XP đã phát'],
  ['reserved', 'XP đã duyệt · Chờ phát'],
  ['available', 'XP còn khả dụng'],
];

export default function RawFundingPanel({ clubId, campus, semesterId, followFundingLink = false, onChanged }) {
  const blockId = useId();
  const centralPool = Number(clubId) === 0;
  const [search, setSearch] = useSearchParams();
  const { state, season, setSeason: setSemester } = useWorkspace();
  const linkedSemester = followFundingLink ? search.get('semester') : null;
  const linkedId = followFundingLink ? search.get('reservation') : null;
  const linkedReservation = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(linkedId ?? '')
    ? linkedId.toLowerCase()
    : null;
  const semester = semesterId ?? (linkedSemester || season);
  const semesters = state.seasons;
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [activityMetadata, setActivityMetadata] = useState({});
  const [detail, setDetail] = useState(null);
  const [reservation, setReservation] = useState(null);
  const selected = centralPool ? linkedReservation ?? reservation?.id : null;
  const [decisions, setDecisions] = useState({});
  const [shortfallResolution, setShortfallResolution] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [writeError, setWriteError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const lock = useRef(false);
  const pending = useRef(null);
  const scope = JSON.stringify([clubId, campus, semester, page, selected]);
  const visibleError = writeError?.scope === scope ? writeError.message : error;
  const closeReservation = (event) => {
    if (busy) {
      event?.preventDefault();
      return;
    }
    if (linkedReservation) {
      const next = new URLSearchParams(search);
      next.delete('reservation');
      setSearch(next, { replace: true });
    }
    setReservation(null);
    setDetail(null);
    setDetailError('');
  };
  const reloadFunding = () => {
    setRevision((value) => value + 1);
    onChanged?.();
  };
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setData(null);
    setActivityMetadata({});
    setError('');
    if (semester)
      api
        .request(
          `/api/v1/raw-funding/${clubId}?${new URLSearchParams({ semesterId: semester, page, ...(campus ? { campus } : {}) })}`,
          { signal },
        )
        .then(async (value) => {
          if (
            value?.unit !== 'RAW_POINTS' ||
            !Array.isArray(value.entries) ||
            !Array.isArray(value.reservations)
          )
            throw new Error('Phản hồi quỹ điểm không hợp lệ.');
          if (signal.aborted) return;
          setData(value);
          const rows = value.reservations;
          // Limit concurrent reads to the current page and fill rows as their sources respond.
          for (let offset = 0; offset < rows.length && !signal.aborted; offset += 5) {
            await Promise.all(rows.slice(offset, offset + 5).map(async (row) => {
              const metadata = await readFundingActivity(api, row, clubId, signal);
              if (!signal.aborted) setActivityMetadata((current) => ({ ...current, [row.id]: metadata }));
            }));
          }
        })
        .catch((e) => {
          if (!signal.aborted) setError(e.message);
        });
    return () => controller.abort();
  }, [clubId, campus, semester, page, revision]);
  useEffect(() => {
    let active = true;
    setDetail(null);
    setDetailError('');
    setDecisions({});
    setShortfallResolution('');
    setReason('');
    if (selected)
      api
        .request(`/api/v1/raw-funding/reservations/${encodeURIComponent(selected)}`)
        .then((value) => {
          if (!Array.isArray(value?.candidates) || value.id !== selected)
            throw new Error('Hồ sơ quyết toán không hợp lệ.');
          if (active) setDetail(value);
        })
        .catch((e) => {
          if (active) setDetailError(e.message);
        });
    return () => {
      active = false;
    };
  }, [selected, revision]);
  const mutate = async (path, body) => {
    if (lock.current) return;
    const fingerprint = JSON.stringify([path, body]);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    setError('');
    setWriteError(null);
    try {
      await api.request(path, {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': pending.current.key },
      });
      pending.current = null;
      reloadFunding();
    } catch (e) {
      setWriteError({ scope, message: e.message });
      if (e.status === 409) reloadFunding();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const candidates =
    detail?.candidates.filter((x) => ['SUBMITTED', 'REVISION_REQUESTED'].includes(x.status)) ?? [];
  const complete = candidates.every(
    (x) =>
      decisions[x.id]?.decision &&
      (decisions[x.id].decision === 'REJECT' ||
        x.sourceType !== 'CLOSING_DUTY' ||
        decisions[x.id].role),
  );
  const approvedPoints = (row) => {
    if (decisions[row.id]?.decision !== 'APPROVE') return 0;
    const role = row.sourceType === 'CLOSING_DUTY' ? decisions[row.id]?.role : 'Participant';
    return row.awardOptions?.find((option) => option.role === role)?.rawPoints ?? 0;
  };
  const units = (value) => Math.round(value * 10000);
  const estimatedUnits = candidates.reduce((sum, row) => sum + units(approvedPoints(row)), 0);
  const estimate = estimatedUnits / 10000;
  const remainingUnits = detail ? units(detail.budget) - units(detail.spent) : 0;
  const missingUnits = Math.max(0, estimatedUnits - remainingUnits);
  const shortfall = missingUnits / 10000;
  const canTopUp = Boolean(data) && units(data.available) >= missingUnits;
  const scaledPoints = (row) => Number(BigInt(units(approvedPoints(row))) * BigInt(remainingUnits) / BigInt(estimatedUnits));
  const adjustedTotal = shortfall > 0 && shortfallResolution === 'PRORATE'
    ? candidates.reduce((sum, row) => sum + scaledPoints(row), 0)
    : estimate;
  const decide = (id, value) => {
    setDecisions((current) => ({ ...current, [id]: { ...current[id], ...value } }));
    setShortfallResolution('');
  };
  const maxPages =
    data &&
    Math.max(
      1,
      Math.ceil(
        Math.max(data.total, data.reservationTotal ?? data.reservations.length) / data.pageSize,
      ),
    );
  const closingPath = detail?.activityId
    ? `/ctsv/activities?view=${fundingSource(detail).applicationId ? 'club' : 'school'}&activity=${detail.activityId}`
    : null;
  const reasonReady = reason.trim().length >= 5;
  const needsClosing = detail?.status === 'RESERVED' && !detail.closingApproved;
  const waitingForSync = detail?.status === 'RESERVED' && detail.pendingCandidateMessages > 0;
  const blocked =
    needsClosing || waitingForSync || (detail?.status === 'RESERVED' && !detail.canSettle);
  const selectedMetadata = activityMetadata[selected];
  const selectedRow = reservation ?? data?.reservations.find((row) => row.id === selected);
  const selectedName = selected && reservationName(
    { ...selectedRow, activityId: detail?.activityId ?? selectedRow?.activityId },
    selectedMetadata,
  );
  const [filterText, setFilterText] = useState('');
  useEffect(() => setFilterText(''), [semester, campus, page]);
  const visibleReservations = (data?.reservations || []).filter((row) => {
    const { title, reference } = reservationName(row, activityMetadata[row.id]);
    return normalize([title, reference, row.id, row.activityId].join(' ')).includes(normalize(filterText));
  });
  const centralQuery = new URLSearchParams({ view: 'school', funding: '1' });
  if (semester) centralQuery.set('semester', semester);
  if (data?.campus) centralQuery.set('campus', data.campus);
  if (linkedReservation) centralQuery.set('reservation', linkedReservation);
  if (!centralPool) {
    return (
      <section className="raw-funding-panel" aria-label="Quỹ điểm chung của cơ sở">
        <h3>Quỹ điểm chung của cơ sở</h3>
        <p>CTSV giữ điểm từ quỹ chung khi duyệt kế hoạch và quyết toán sau báo cáo.</p>
        {error && <p role="alert">{error}</p>}
        <Link className="ui-link inline-flex items-center gap-2 py-2" to={`/ctsv/activities?${centralQuery}`}>
          Mở quỹ chung của cơ sở <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </section>
    );
  }
  return (
    <section className="raw-funding-panel raw-funding-panel--budget" aria-label="Quỹ điểm thô">
      <header className="raw-funding-heading">
        <h3>
          <Wallet size={20} aria-hidden="true" /> Quỹ điểm chung của cơ sở
        </h3>
        {semesterId ? <span>Học kỳ {semesterId}</span> : <label>
          Học kỳ{' '}
          <select
            value={semester}
            disabled={busy}
            onChange={(e) => {
              setSemester(e.target.value);
              setPage(1);
              closeReservation();
              if (linkedSemester) {
                const next = new URLSearchParams(search);
                next.delete('semester');
                setSearch(next, { replace: true });
              }
            }}
          >
            <option value="">Chọn học kỳ</option>
            {semesters.map((x) => (
              <option key={x.id} value={x.semesterCode}>
                {seasonLabel(x.semesterCode)}
              </option>
            ))}
          </select>
        </label>}
      </header>
      {visibleError && !selected && (
        <div className="raw-funding-alert raw-funding-alert--error" role="alert">
          {visibleError}{' '}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setWriteError(null);
              reloadFunding();
            }}
          >
            Tải lại
          </button>
        </div>
      )}
      {semester && !data && !error && <p role="status">Đang tải quỹ điểm…</p>}
      {data && (
        <>
          <section className="raw-funding-capacity" aria-label="Dung lượng quỹ XP">
            <div className="raw-funding-capacity-heading">
              <span>XP đã phân bổ <strong>{amount(data.spent + data.reserved)}</strong></span>
              <span>Tổng XP được cấp <strong>{amount(data.granted)}</strong></span>
            </div>
            <div className="raw-funding-capacity-bar" aria-hidden="true">
              {data.granted > 0 && capacitySegments.map(([key]) => (
                <span key={key} data-balance={key} style={{ width: `${100 * data[key] / data.granted}%` }} />
              ))}
            </div>
            <dl className="raw-funding-capacity-legend">
              {capacitySegments.map(([key, label]) => (
                <div key={key}>
                  <dt><span className="raw-funding-capacity-dot" data-balance={key} aria-hidden="true" />{label}</dt>
                  <dd>{amount(data[key])} XP</dd>
                </div>
              ))}
            </dl>
          </section>
          {data.capabilities.canGrant && (
            <form
              className="raw-funding-grant"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                mutate('/api/v1/raw-funding/0/grants', {
                  semesterId: semester,
                  campus: data.campus,
                  expectedVersion: data.version,
                  amount: Number(fields.get('amount')),
                  reason: fields.get('reason').trim(),
                });
              }}
            >
              <h4>Cấp thêm quỹ học kỳ</h4>
              <label>
                Điểm thô{' '}
                <input
                  name="amount"
                  type="number"
                  min="0.0001"
                  max="1000000000"
                  step="0.0001"
                  required
                  disabled={busy}
                />
              </label>
              <label>
                Lý do{' '}
                <textarea name="reason" minLength={5} maxLength={1000} required disabled={busy} />
              </label>
              <button disabled={busy}>Cấp quỹ</button>
            </form>
          )}
          <section className="raw-funding-table" aria-label="Phân bổ cho hoạt động">
            <header className="raw-funding-table-header">
              <h4>
                <ClipboardList size={18} aria-hidden="true" /> Phân bổ cho hoạt động
              </h4>
              <span>{data.reservationTotal ?? data.reservations.length} khoản phân bổ</span>
            </header>
            <div className="flex flex-wrap items-end justify-between gap-3 py-3">
              <label>Tìm tên hoặc mã hồ sơ trên trang này
                <input type="search" value={filterText} onChange={(event) => setFilterText(event.target.value)} />
              </label>
              {maxPages > 1 && <label>Trang phân bổ và lịch sử quỹ
                <select value={page} disabled={busy} onChange={(event) => setPage(Number(event.target.value))}>
                  {Array.from({ length: maxPages }, (_, i) => <option key={i} value={i + 1}>{i + 1} / {maxPages}</option>)}
                </select>
              </label>}
            </div>
            {!visibleReservations.length ? (
              <p role="status" className="raw-funding-empty">{filterText ? 'Không tìm thấy phân bổ phù hợp trên trang này.' : 'Chưa có phân bổ trong trang này.'}</p>
            ) : (
              <div className="raw-funding-scroll" tabIndex={0} role="region" aria-label="Phân bổ cho hoạt động">
                <table className="raw-funding-reservations" role="table">
                  <thead role="rowgroup">
                    <tr role="row">
                      <th scope="col">Hoạt động / Hồ sơ</th>
                      <th scope="col" className="raw-funding-number">
                        Dự toán
                      </th>
                      <th scope="col" className="raw-funding-number">
                        Đã dùng
                      </th>
                      <th scope="col">Trạng thái hoạt động</th>
                      <th scope="col" className="raw-funding-row-action">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {visibleReservations.map((x) => {
                      const metadata = activityMetadata[x.id];
                      const { title, reference } = reservationName(x, metadata);
                      const label = title || reference || 'Phân bổ chưa có tên';
                      return (
                        <tr key={x.id} role="row">
                          <th scope="row">
                            <div className="raw-funding-activity-name">
                              <strong>{label}</strong>
                              {title && reference && <span>{reference}</span>}
                            </div>
                            <small>
                              {x.reservedAt && reservedDate(x.reservedAt)}
                            </small>
                          </th>
                          <td className="raw-funding-number">
                            <span className="raw-funding-mobile-label" aria-hidden="true">
                              Dự toán
                            </span>
                            {amount(x.budget)}
                          </td>
                          <td className="raw-funding-number">
                            <span className="raw-funding-mobile-label" aria-hidden="true">
                              Đã dùng
                            </span>
                            {amount(x.spent)}
                          </td>
                          <td>
                            <div className="raw-funding-activity-state">
                              <ActivityStatus row={x} metadata={metadata} />
                              <small>{states[x.status] ?? x.status}</small>
                            </div>
                          </td>
                          <td className="raw-funding-row-action">
                            <Button
                              type="button"
                              disabled={busy}
                              aria-haspopup="dialog"
                              aria-label={`Xem hồ sơ · ${[title, reference].filter(Boolean).join(' · ') || label}`}
                              onClick={() => {
                                setDetail(null);
                                setDetailError('');
                                setReservation(x);
                              }}
                            >
                              Xem hồ sơ <ArrowRight size={15} aria-hidden="true" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {maxPages > 1 && (
              <nav className="raw-funding-pagination" aria-label="Trang phân bổ và lịch sử quỹ">
                <Button
                  type="button"
                  disabled={busy || page === 1}
                  onClick={() => setPage((x) => x - 1)}
                >
                  Trang trước
                </Button>
                <span>
                  Trang {page} / {maxPages}
                </span>
                <Button
                  type="button"
                  disabled={busy || page >= maxPages}
                  onClick={() => setPage((x) => x + 1)}
                >
                  Trang sau
                </Button>
              </nav>
            )}
          </section>
          <section className="raw-funding-table" aria-label="Lịch sử quỹ">
            <header className="raw-funding-table-header">
              <h4>
                <History size={18} aria-hidden="true" /> Lịch sử quỹ
              </h4>
              <span>{data.total} bút toán</span>
            </header>
            {!data.entries.length ? (
              <p className="raw-funding-empty">Chưa có bút toán trong trang này.</p>
            ) : (
              <div className="raw-funding-scroll" tabIndex={0} role="region" aria-label="Lịch sử quỹ">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Thời điểm</th>
                      <th scope="col">Nghiệp vụ</th>
                      <th scope="col" className="raw-funding-number">
                        Khả dụng
                      </th>
                      <th scope="col" className="raw-funding-number">
                        Giữ quỹ
                      </th>
                      <th scope="col" className="raw-funding-number">
                        Ghi điểm
                      </th>
                      <th scope="col">Lý do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.entries.map((x) => (
                      <tr key={x.id}>
                        <td>{new Date(x.recordedAt).toLocaleString('vi-VN')}</td>
                        <td>{kinds[x.kind] ?? x.kind}</td>
                        <td className="raw-funding-number">{amount(x.availableDelta)}</td>
                        <td className="raw-funding-number">{amount(x.reservedDelta)}</td>
                        <td className="raw-funding-number">{amount(x.spentDelta)}</td>
                        <td>{x.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {selected && (
        <Modal
          title={`Quyết toán · ${selectedName.title || selectedName.reference || 'Khoản phân bổ'}`}
          description={[selectedName.title && selectedName.reference, 'Quỹ điểm thô', semester].filter(Boolean).join(' · ')}
          onClose={closeReservation}
          wide
        >
          <div className="raw-funding-dialog-body">
            {(visibleError || detailError) && (
              <div className="raw-funding-alert raw-funding-alert--error" role="alert">
                {visibleError || detailError}
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setWriteError(null);
                    reloadFunding();
                  }}
                >
                  Tải lại
                </Button>
              </div>
            )}
            {!detail && !detailError && <p role="status">Đang tải hồ sơ…</p>}
            {detail && (
              <>
                <dl className="raw-funding-summary">
                  <div>
                    <dt>Dự toán</dt>
                    <dd>
                      {amount(detail.budget)} <small>điểm thô</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Đã ghi điểm</dt>
                    <dd>
                      {amount(detail.spent)} <small>điểm thô</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Trạng thái hoạt động</dt>
                    <dd>
                      <ActivityStatus
                        row={detail}
                        metadata={detail.closingApproved ? { closingApproved: true } : selectedMetadata}
                      />
                    </dd>
                  </div>
                  <div>
                    <dt>Trạng thái quỹ</dt>
                    <dd>
                      <FundingStatus status={detail.status} />
                    </dd>
                  </div>
                </dl>
                {blocked && (
                  <div id={blockId} className="raw-funding-alert" role="status">
                    <CircleAlert size={20} aria-hidden="true" />
                    <div>
                      <strong>Chưa thể quyết toán</strong>
                      {needsClosing && (
                        <p>
                          {detail.activityId
                            ? 'CTSV cần duyệt báo cáo kết thúc của hoạt động trước.'
                            : 'Khoản phân bổ đang chờ gắn với hoạt động.'}
                        </p>
                      )}
                      {waitingForSync && (
                        <p>Còn {detail.pendingCandidateMessages} kết quả đang đồng bộ.</p>
                      )}
                      {!needsClosing && !waitingForSync && (
                        <p>Hồ sơ này chưa đủ điều kiện quyết toán trong tài khoản hiện tại.</p>
                      )}
                      {needsClosing && closingPath && (
                        <Link className="raw-funding-link" to={closingPath}>
                          Mở hồ sơ hoạt động <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </div>
                )}
                {detail.status === 'RESERVED' && (
                  <section className="raw-funding-review" aria-label="Xét kết quả và quyết toán">
                    <header>
                      <h4>Xét kết quả và quyết toán</h4>
                      <p>
                        {candidates.length
                          ? `${candidates.length} kết quả cần xử lý`
                          : 'Chưa có kết quả cần xử lý.'}
                      </p>
                    </header>
                    <div className="raw-funding-candidates">
                      {candidates.map((x) => (
                        <fieldset key={x.id} disabled={busy || !detail.canSettle}>
                          <legend>{x.studentName || `Sinh viên #${x.userId}`}</legend>
                          <p>
                            {x.studentEmail} ·{' '}
                            {x.actionName ||
                              (x.sourceType === 'CLOSING_DUTY'
                                ? 'Đóng góp tổ chức'
                                : 'Tham gia hoạt động')}
                          </p>
                          {x.sourceType !== 'CLOSING_ACTION' && x.sourceAttributes && (
                            <p>
                              {x.sourceAttributes.tier} ·{' '}
                              {scales[x.sourceAttributes.scale] || x.sourceAttributes.scale}
                            </p>
                          )}
                          {x.evidenceRefs?.map((id, index) => (
                            <button
                              type="button"
                              key={id}
                              onClick={() =>
                                api
                                  .downloadBlob(
                                    `/api/contributions/evidence/${encodeURIComponent(id)}/download`,
                                    `minh-chung-${index + 1}`,
                                  )
                                  .catch((issue) => setDetailError(issue.message))
                              }
                            >
                              Tải minh chứng {index + 1}
                            </button>
                          ))}
                          {!x.eligible && (
                            <p>
                              Không thuộc kết quả đủ điều kiện của báo cáo đóng. Chỉ có thể từ chối.
                            </p>
                          )}
                          <label>
                            Kết quả{' '}
                            <select
                              value={decisions[x.id]?.decision ?? ''}
                              onChange={(e) => decide(x.id, { decision: e.target.value })}
                            >
                              <option value="">Chọn kết quả</option>
                              {x.eligible && x.status === 'SUBMITTED' && (
                                <option value="APPROVE">Duyệt</option>
                              )}
                              <option value="REJECT">Từ chối</option>
                            </select>
                          </label>
                          {x.sourceType === 'CLOSING_DUTY' &&
                            decisions[x.id]?.decision === 'APPROVE' && (
                              <label>
                                Vai trò được xác nhận{' '}
                                <select
                                  value={decisions[x.id]?.role ?? ''}
                                  onChange={(e) => decide(x.id, { role: e.target.value })}
                                >
                                  <option value="">Chọn vai trò</option>
                                  {x.awardOptions?.map((option) => (
                                    <option key={option.role} value={option.role}>
                                      {roles[option.role] || option.role} ·{' '}
                                      {amount(option.rawPoints)} điểm thô
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                          {x.sourceType !== 'CLOSING_DUTY' && x.awardOptions?.[0] && (
                            <p>{amount(x.awardOptions[0].rawPoints)} điểm thô nếu được duyệt</p>
                          )}
                        </fieldset>
                      ))}
                    </div>
                    <label className="raw-funding-reason">
                      Lý do xử lý{' '}
                      <textarea
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        minLength={5}
                        maxLength={1000}
                        disabled={busy}
                        placeholder="Nhập tối thiểu 5 ký tự để quyết toán hoặc đối soát"
                      />
                    </label>
                    <div className="raw-funding-decision-footer">
                      <div className="raw-funding-settlement-summary" data-shortfall={shortfall > 0}>
                        <p>XP kiến nghị theo lựa chọn <strong>{amount(estimate)}</strong> · Quỹ còn giữ <strong>{amount(remainingUnits / 10000)}</strong></p>
                        {shortfall > 0 && (
                          <fieldset disabled={busy || !detail.canSettle || !complete}>
                            <legend>Thiếu {amount(shortfall)} XP so với quỹ đã duyệt</legend>
                            <label>
                              <input type="radio" name="shortfallResolution" value="TOP_UP" disabled={!canTopUp}
                                checked={shortfallResolution === 'TOP_UP'} onChange={() => setShortfallResolution('TOP_UP')} />
                              Bù {amount(shortfall)} điểm từ quỹ khả dụng và giữ nguyên XP kiến nghị
                            </label>
                            {!canTopUp && <small>Quỹ khả dụng chưa đủ để bù phần chênh lệch.</small>}
                            <label>
                              <input type="radio" name="shortfallResolution" value="PRORATE"
                                checked={shortfallResolution === 'PRORATE'} onChange={() => setShortfallResolution('PRORATE')} />
                              Giảm theo cùng tỷ lệ và làm tròn xuống từng khoản XP
                            </label>
                            {shortfallResolution === 'PRORATE' && <p>Sẽ ghi <strong>{amount(adjustedTotal)} XP</strong> · Hoàn quỹ {amount(remainingUnits / 10000 - adjustedTotal)} điểm dư.</p>}
                          </fieldset>
                        )}
                        <small>XP chỉ được ghi khi quyết toán thành công.</small>
                      </div>
                      {detail.canSettle && !complete && (
                        <p>Chọn quyết định cho từng kết quả trước khi quyết toán.</p>
                      )}
                      <div className="raw-funding-actions">
                        <Button
                          type="button"
                          disabled={busy || !reasonReady}
                          onClick={() =>
                            mutate(`/api/v1/raw-funding/reservations/${selected}/reconcile`, {
                              expectedVersion: detail.version,
                              reason: reason.trim(),
                            })
                          }
                        >
                          Đối soát nguồn và quỹ
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          disabled={
                            busy || !reasonReady || !detail.canSettle || !complete ||
                            (shortfall > 0 && (!shortfallResolution || (shortfallResolution === 'TOP_UP' && !canTopUp)))
                          }
                          aria-describedby={blocked ? blockId : undefined}
                          onClick={() =>
                            mutate(`/api/v1/raw-funding/reservations/${selected}/settle`, {
                              expectedVersion: detail.version,
                              reason: reason.trim(),
                              ...(shortfall > 0 && { shortfallResolution }),
                              ...(shortfall > 0 && shortfallResolution === 'TOP_UP' && { expectedAccountVersion: data.version }),
                              decisions: candidates.map((x) => ({
                                id: x.id,
                                expectedVersion: x.version,
                                ...decisions[x.id],
                              })),
                            })
                          }
                        >
                          Quyết toán toàn bộ
                        </Button>
                      </div>
                    </div>
                  </section>
                )}
                {detail.status === 'RESERVED' && detail.activityId && data && (
                  <details className="raw-funding-adjustment">
                    <summary>
                      Bổ sung phân bổ <ChevronDown size={17} aria-hidden="true" />
                    </summary>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const fields = new FormData(event.currentTarget);
                        mutate(`/api/v1/raw-funding/reservations/${selected}/increase-budget`, {
                          expectedVersion: detail.version,
                          expectedAccountVersion: data.version,
                          amount: Number(fields.get('amount')),
                          reason: fields.get('reason').trim(),
                        });
                      }}
                    >
                      <p>
                        Quỹ khả dụng <strong>{amount(data.available)} điểm thô</strong>
                      </p>
                      <label>
                        Điểm thô bổ sung{' '}
                        <input
                          name="amount"
                          type="number"
                          min="0.0001"
                          step="0.0001"
                          max={data.available}
                          required
                          disabled={busy}
                        />
                      </label>
                      <label>
                        Lý do điều chỉnh{' '}
                        <textarea
                          name="reason"
                          minLength={5}
                          maxLength={1000}
                          required
                          disabled={busy}
                        />
                      </label>
                      <Button type="submit" disabled={busy || data.available <= 0}>
                        Duyệt bổ sung phân bổ
                      </Button>
                    </form>
                  </details>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}
