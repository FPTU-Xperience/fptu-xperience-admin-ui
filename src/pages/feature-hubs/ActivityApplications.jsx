import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, ChevronDown, Info, RefreshCw } from 'lucide-react';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import api from '../../services/api.js';
import { createImplementedContracts } from '../../services/implemented-contracts.js';
import { statusLabel } from '../../utils/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import { activityReviewError } from '../../utils/activity-review-error.js';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Empty, Field, Panel } from '../../components/ui/index.js';
import { PageNavigation } from '../../components/operations/operation-state/OperationState.jsx';
import ActivityApplicationSummary from './ActivityApplicationSummary.jsx';
import ActivityRescheduleReview from './ActivityRescheduleReview.jsx';
import ActivityPostponement from './ActivityPostponement.jsx';
import ActivityClosingReportReview, { ActivityClosingPolicy } from './ActivityClosingReportReview.jsx';
import CampusActivities from './CampusActivities.jsx';
import ActivityXpSetup from './ActivityXpSetup.jsx';
import ActivityContestPanel from '../../components/activity-contest/ActivityContestPanel.jsx';
import './ActivityLifecycle.css';

const contracts = createImplementedContracts(api);
export default function ActivityApplications() {
  const { user } = useAuth();
  const { season } = useWorkspace();
  const [search] = useSearchParams();
  const linkedId = Number(search.get('activity'));
  const activityId = Number.isSafeInteger(linkedId) && linkedId > 0 ? linkedId : null;
  const [clubs, setClubs] = useState([]);
  const [clubsError, setClubsError] = useState('');
  const { clubId, setClubId, page, setPage } = useListQuery(
    { clubId: '', page: 1 },
    'applications_',
  );
  const [status, setStatus] = useState('SUBMITTED');
  const [list, setList] = useState(null),
    [linkedActivity, setLinkedActivity] = useState(null),
    [detail, setDetail] = useState(null),
    [history, setHistory] = useState([]);
  const [revision, setRevision] = useState(0),
    [reason, setReason] = useState('');
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const reviewCard = useRef(null);
  usePageBound(page, list?.totalPages, Boolean(list), setPage);
  const ticket = useRef(0),
    lock = useRef(false),
    pending = useRef(null);
  useEffect(() => {
    let active = true;
    setClubs([]);
    setClubsError('');
    api.clubs
      .list(clubDirectoryParams(user))
      .then((value) => {
        if (active) setClubs(Array.isArray(value) ? value : value.items || []);
      })
      .catch((issue) => {
        if (active) setClubsError(issue.message);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);
  useEffect(() => {
    const current = ++ticket.current;
    setList(null);
    setLinkedActivity(null);
    setDetail(null);
    setOpeningId(null);
    setHistory([]);
    setError('');
    setReason('');
    pending.current = null;
    if (activityId) {
      (async () => {
        const { activity, application, applicationId } = await contracts.applications.byActivity(activityId);
        if (Number(activity?.id) !== activityId || Number(activity.clubId) <= 0)
          throw new Error('Không tìm thấy hoạt động CLB trong phạm vi quản lý.');
        if (current !== ticket.current) return;
        setLinkedActivity({ ...activity, hasApplication: Boolean(application) });
        if (!application) return;
        if (Number(application?.activityId) !== activityId)
          throw new Error('Hồ sơ kế hoạch không khớp với hoạt động đang mở.');
        setDetail(application);
        const audit = await contracts.applications.history(applicationId);
        if (current === ticket.current) setHistory(Array.isArray(audit) ? audit : audit.items || []);
      })().catch((issue) => {
        if (current === ticket.current) setError(activityReviewError(issue));
      });
      return () => { ticket.current++; };
    }
    const request = clubId
      ? contracts.applications.list({ clubId, semesterId: season, ...(status && { status }), page, pageSize: 20 })
      : contracts.applications.reviewQueue({ semesterId: season, page, pageSize: 20 });
    request
      .then((value) => {
        if (current === ticket.current) setList(value);
      })
      .catch((issue) => {
        if (current === ticket.current) setError(issue.message);
      });
    return () => {
      ticket.current++;
    };
  }, [activityId, clubId, season, status, page, revision, user?.id]);
  useEffect(() => {
    if (activityId || !detail) return;
    reviewCard.current?.focus({ preventScroll: true });
    reviewCard.current?.scrollIntoView({ block: 'start' });
  }, [activityId, detail]);
  const open = async (id) => {
    const current = ++ticket.current;
    setError('');
    setDetail(null);
    setOpeningId(id);
    setHistory([]);
    setReason('');
    pending.current = null;
    try {
      const [value, audit] = await Promise.all([
        contracts.applications.get(id),
        contracts.applications.history(id),
      ]);
      if (current === ticket.current) {
        setDetail(value);
        setHistory(Array.isArray(audit) ? audit : audit.items || []);
      }
    } catch (issue) {
      if (current === ticket.current) setError(issue.message);
    } finally {
      if (current === ticket.current) setOpeningId(null);
    }
  };
  const review = async (decision) => {
    if (lock.current || !detail?.capabilities?.canReview) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const current = ticket.current;
    const fingerprint = JSON.stringify([detail.id, detail.version, decision, reason.trim()]);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    try {
      await contracts.applications.review(detail, decision, reason, pending.current.key);
      if (current === ticket.current) setRevision((x) => x + 1);
    } catch (issue) {
      if (current === ticket.current) {
        setError(activityReviewError(issue));
        if (issue.status === 409) setDetail(null);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const detailClubName = detail
    ? linkedActivity?.clubName ||
      clubs.find((club) => String(club.id) === String(detail.clubId))?.name ||
      `CLB #${detail.clubId}`
    : '';
  const startHasPassed = Boolean(detail?.startTimeUtc && Date.parse(detail.startTimeUtc) <= Date.now());

  return (
    <Panel
      title="Kế hoạch hoạt động CLB"
      className="activity-review-panel"
      action={
        <Button type="button" icon={RefreshCw} disabled={busy} onClick={() => setRevision((x) => x + 1)}>
          Tải lại hồ sơ
        </Button>
      }
    >
      <div className="activity-lifecycle activity-review-workspace">
        {activityId ? (
          <>
            <Link to="/ctsv/activities?view=club">Về danh sách hoạt động CLB</Link>
            {linkedActivity && Number(linkedActivity.id) === activityId && (
              <section className="activity-lifecycle-section">
                <h3>{linkedActivity.title}</h3>
                <p>{linkedActivity.clubName} · {statusLabel(linkedActivity.status)} · {linkedActivity.semesterId}</p>
                {!linkedActivity.hasApplication && <p>Hoạt động này không có hồ sơ kế hoạch liên kết.</p>}
                {!linkedActivity.hasApplication && <>
                  <ActivityContestPanel key={activityId} api={api} activityId={activityId} clubId={linkedActivity.clubId} />
                  <ActivityClosingReportReview key={`closing-${activityId}`} activityId={activityId} clubId={linkedActivity.clubId} />
                </>}
              </section>
            )}
            {!linkedActivity && !error && <p role="status">Đang mở hoạt động…</p>}
          </>
        ) : (
          <section className="activity-review-queue" aria-labelledby="activity-review-queue-title">
            <div className="activity-review-filters">
              <Field label="Câu lạc bộ">
                <select
                  value={clubId}
                  disabled={busy}
                  onChange={(event) => {
                    setClubId(event.target.value);
                    setStatus('SUBMITTED');
                    setPage(1);
                  }}
                >
                  <option value="">Tất cả CLB trong phạm vi quản lý</option>
                  {clubs.map((club) => (
                    <option key={club.id} value={club.id}>{club.name}</option>
                  ))}
                </select>
              </Field>
              {clubId && (
                <Field label="Trạng thái kế hoạch">
                  <select
                    value={status}
                    disabled={busy}
                    onChange={(event) => {
                      setStatus(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="SUBMITTED">Chờ CTSV duyệt</option>
                    <option value="APPROVED">Đã duyệt</option>
                    <option value="">Tất cả trạng thái</option>
                  </select>
                </Field>
              )}
            </div>
            {clubsError && <p role="alert">Không tải được bộ lọc CLB. {clubsError}</p>}
            {clubId && <ActivityClosingPolicy key={clubId} clubId={clubId} />}
            <div className="activity-review-queue-heading">
              <h3 id="activity-review-queue-title">
                {!clubId || status === 'SUBMITTED' ? 'Hồ sơ chờ duyệt' : 'Danh sách hồ sơ'}
              </h3>
              <p><Info size={15} aria-hidden="true" /> Hoạt động ở trạng thái chưa công bố sau khi duyệt.</p>
            </div>
            {error && <p role="alert">{error}</p>}
            {!list && !error && <p className="activity-review-queue-message" role="status">Đang tải hồ sơ…</p>}
            {list?.items.length > 0 && (
              <ul className="activity-review-queue-list" aria-label="Danh sách kế hoạch">
                {list.items.map((row) => {
                  const title = row.title || `Hồ sơ ${row.id}`;
                  const clubName = clubs.find((club) => String(club.id) === String(row.clubId))?.name || `CLB #${row.clubId}`;
                  const selected = detail?.id === row.id;
                  const rowStatus = row.status === 'SUBMITTED' ? 'Chờ CTSV duyệt' : statusLabel(row.status);
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        className="activity-review-queue-row"
                        aria-label={`Mở hồ sơ ${title} — ${clubName} — ${rowStatus}`}
                        aria-current={selected || undefined}
                        aria-busy={openingId === row.id || undefined}
                        disabled={busy || openingId === row.id}
                        onClick={() => open(row.id)}
                      >
                        <span className="activity-review-queue-icon"><CalendarDays size={19} aria-hidden="true" /></span>
                        <span className="activity-review-queue-name">
                          <strong>{title}</strong>
                          <small>{clubName}</small>
                        </span>
                        <span className="activity-review-status" data-status={row.status}>
                          {rowStatus}
                        </span>
                        <span className="activity-review-queue-action">
                          {openingId === row.id ? 'Đang mở…' : selected ? 'Đang xem' : 'Mở hồ sơ'}
                          <ArrowRight size={16} aria-hidden="true" />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {list?.items.length === 0 && (
              <Empty title={!clubId || status === 'SUBMITTED' ? 'Không có kế hoạch chờ duyệt' : 'Không có kế hoạch phù hợp'} />
            )}
            {list && (
              <PageNavigation
                page={page}
                totalPages={Math.max(1, list.totalPages)}
                total={list.totalItems}
                onChange={setPage}
              />
            )}
          </section>
        )}
        {activityId && error && <p role="alert">{error}</p>}
        {detail && (
          <section
            ref={reviewCard}
            tabIndex={-1}
            className="activity-lifecycle-section activity-review-card"
            aria-labelledby="activity-review-title"
          >
            <ActivityApplicationSummary
              detail={detail}
              clubName={detailClubName}
              scheduleExpired={startHasPassed && detail.status === 'SUBMITTED'}
            >
              {detail.capabilities?.canReview && (
                <section className="activity-review-decision" aria-labelledby="activity-review-decision-title">
                  <h4 id="activity-review-decision-title">Quyết định xét duyệt</h4>
                  <Field label="Lý do quyết định" hint="Bắt buộc khi yêu cầu bổ sung hoặc từ chối.">
                    <textarea
                      value={reason}
                      rows={2}
                      maxLength={2000}
                      disabled={busy}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </Field>
                  <div className="activity-lifecycle-actions">
                    <Button
                      variant="primary"
                      disabled={busy || startHasPassed}
                      onClick={() => review('APPROVED')}
                    >
                      Duyệt kế hoạch
                    </Button>
                    <Button
                      disabled={busy || !reason.trim()}
                      onClick={() => review('REVISION_REQUESTED')}
                    >
                      Yêu cầu bổ sung
                    </Button>
                    <Button disabled={busy || !reason.trim()} onClick={() => review('REJECTED')}>
                      Từ chối
                    </Button>
                  </div>
                </section>
              )}
            </ActivityApplicationSummary>
            <details className="activity-review-history" key={detail.id}>
              <summary>
                <span>Lịch sử hồ sơ</span>
                <ChevronDown size={16} aria-hidden="true" />
              </summary>
              {history.length ? (
                <ul>
                  {history.map((row, index) => (
                    <li key={row.id || index}>
                      <strong>{statusLabel(row.status)}</strong>
                      <span>Phiên bản {row.version}</span>
                      {row.reason && <p>{row.reason}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Chưa có lịch sử hồ sơ.</p>
              )}
            </details>
            {detail.activityId && <ActivityRescheduleReview key={detail.activityId} activityId={detail.activityId} />}
            {detail.activityId && <ActivityContestPanel key={`contest-${detail.activityId}`} api={api} activityId={detail.activityId} clubId={detail.clubId} />}
            {detail.activityId && <ActivityPostponement key={`postpone-${detail.activityId}`} api={api} activityId={detail.activityId} />}
            {detail.activityId && <ActivityClosingReportReview key={`report-${detail.activityId}`} activityId={detail.activityId} clubId={detail.clubId} funded={detail.rawBudget > 0} />}
            {detail.activityId && <ActivityXpSetup key={`xp-${detail.activityId}`} activityId={detail.activityId} semester={detail.period} />}
          </section>
        )}
      </div>
    </Panel>
  );
}
