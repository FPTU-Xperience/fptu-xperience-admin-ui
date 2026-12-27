import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import api from '../../services/api.js';
import { createImplementedContracts } from '../../services/implemented-contracts.js';
import { statusLabel, vietnamDateTime } from '../../utils/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import { activityReviewError } from '../../utils/activity-review-error.js';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, Button, Field, Modal, Panel } from '../../components/ui/index.js';
import { PageNavigation } from '../../components/operations/operation-state/OperationState.jsx';
import ActivityApplicationSummary from './ActivityApplicationSummary.jsx';
import ActivityRescheduleReview from './ActivityRescheduleReview.jsx';
import ActivityPostponement from './ActivityPostponement.jsx';
import ActivityClosingReportReview, { ActivityClosingPolicy } from './ActivityClosingReportReview.jsx';
import CampusActivities from './CampusActivities.jsx';
import ActivityXpSetup from './ActivityXpSetup.jsx';
import ActivityContestPanel from '../../components/activity-contest/ActivityContestPanel.jsx';
import RawFundingPanel from './RawFundingPanel.jsx';
import { ApplicationBooking } from './ActivityBookingDesk.jsx';
import './ActivityLifecycle.css';

const contracts = createImplementedContracts(api);
const fundingApprovalErrors = new Set(['RAW_FUNDING_NOT_GRANTED', 'RAW_BUDGET_EXCEEDED']);

const loadPlans = (clubId, season, status, page) => clubId
  ? contracts.applications.list({ clubId, semesterId: season, ...(status && { status }), page, pageSize: 20 })
  : contracts.applications.reviewQueue({ semesterId: season, page, pageSize: 20 });

export default function ActivityApplications() {
  const { user } = useAuth();
  const { season } = useWorkspace();
  const [search] = useSearchParams();
  const linkedId = Number(search.get('activity'));
  const activityId = Number.isSafeInteger(linkedId) && linkedId > 0 ? linkedId : null;
  const [clubs, setClubs] = useState([]);
  const [clubAttempt, setClubAttempt] = useState(0);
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
  const [reviewIssue, setReviewIssue] = useState(null);
  const [fundingOpen, setFundingOpen] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
  const [opening, setOpening] = useState(null);
  const detailPanel = useRef(null);
  const focusDetail = useRef(false);
  useEffect(() => {
    if (!detail || !focusDetail.current) return;
    focusDetail.current = false;
    detailPanel.current?.focus({ preventScroll: true });
    detailPanel.current?.scrollIntoView({ block: 'start' });
  }, [detail]);
  usePageBound(page, list?.totalPages, Boolean(list) && !detail, setPage);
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
  }, [user?.id, clubAttempt]);
  useEffect(() => {
    const current = ++ticket.current;
    setOpening(null);
    setList(null);
    setLinkedActivity(null);
    setDetail(null);
    setHistory([]);
    setError('');
    setReason('');
    setReviewIssue(null);
    setFundingOpen(false);
    setConfirmReject(false);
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
    loadPlans(clubId, season, status, page)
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
  const open = async (id) => {
    const current = ++ticket.current;
    setOpening(id);
    setError('');
    setDetail(null);
    setHistory([]);
    setReason('');
    setReviewIssue(null);
    setFundingOpen(false);
    setConfirmReject(false);
    pending.current = null;
    try {
      const [value, audit] = await Promise.all([
        contracts.applications.get(id),
        contracts.applications.history(id),
      ]);
      if (current === ticket.current) {
        if (String(value?.id) !== String(id)) throw new Error('Hồ sơ không khớp với lựa chọn. Vui lòng tải lại.');
        focusDetail.current = true;
        setDetail(value);
        setHistory(Array.isArray(audit) ? audit : audit.items || []);
      }
    } catch (issue) {
      if (current === ticket.current) setError(issue.message);
    } finally {
      if (current === ticket.current) setOpening(null);
    }
  };
  const review = async (decision) => {
    if (lock.current || !detail?.capabilities?.canReview) return;
    if (decision !== 'APPROVED' && !reason.trim()) return;
    lock.current = true;
    setBusy(true);
    setReviewIssue(null);
    setConfirmReject(false);
    const current = ticket.current;
    const fingerprint = JSON.stringify([detail.id, detail.version, decision, reason.trim()]);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const saved = await contracts.applications.review(detail, decision, reason, pending.current.key);
      if (Number(saved?.id) !== Number(detail.id) || saved.status !== decision || !Number.isInteger(saved.version))
        throw new Error('Chưa xác nhận được quyết định. Tải lại hồ sơ để kiểm tra.');
      if (current !== ticket.current) return;
      setDetail(saved);
      setReason('');
      setFundingOpen(false);
      pending.current = null;
      const [freshHistory, freshList] = await Promise.allSettled([
        contracts.applications.history(detail.id),
        activityId ? Promise.resolve(null) : loadPlans(clubId, season, status, page),
      ]);
      if (current !== ticket.current) return;
      if (freshHistory.status === 'fulfilled') {
        const audit = freshHistory.value;
        setHistory(Array.isArray(audit) ? audit : audit.items || []);
      }
      if (freshList.status === 'fulfilled' && freshList.value) setList(freshList.value);
    } catch (issue) {
      if (current === ticket.current) {
        setReviewIssue({ code: issue.code, message: activityReviewError(issue) });
        setFundingOpen(false);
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
  const fundingBlocked = fundingApprovalErrors.has(reviewIssue?.code);

  return (
    <Panel title="Kế hoạch hoạt động CLB">
      <div className="activity-lifecycle activity-review-workspace">
        {activityId ? (
          <>
            <Link className="ui-link" to="/ctsv/activities?view=club">Về danh sách hoạt động CLB</Link>
            {linkedActivity && Number(linkedActivity.id) === activityId && (
              <section className="activity-lifecycle-section">
                <div className="activity-review-title-line">
                  <h3>{linkedActivity.title}</h3>
                  <span className="activity-reference">Hoạt động #{linkedActivity.id}</span>
                </div>
                <p>{linkedActivity.clubName} · {statusLabel(linkedActivity.status)} · {linkedActivity.semesterId}</p>
                {!linkedActivity.hasApplication && <p>Hoạt động này không có hồ sơ kế hoạch liên kết.</p>}
                {!linkedActivity.hasApplication && <>
                  <ActivityContestPanel key={activityId} api={api} activityId={activityId} clubId={linkedActivity.clubId} />
                  <ActivityClosingReportReview key={`closing-${activityId}`} activityId={activityId} clubId={linkedActivity.clubId} semesterId={linkedActivity.semesterId} />
                </>}
              </section>
            )}
            {!linkedActivity && !error && <p role="status">Đang mở hoạt động…</p>}
          </>
        ) : <>
        <Field label="Câu lạc bộ">
          <select
            value={clubId}
            disabled={busy}
            onChange={(e) => {
              setClubId(e.target.value);
              setStatus('SUBMITTED');
              setPage(1);
            }}
          >
            <option value="">Tất cả CLB trong phạm vi quản lý</option>
            {clubs.map((club) => (
              <option key={club.id} value={club.id}>
                {club.name}
              </option>
            ))}
          </select>
        </Field>
        {clubId && (
          <Field label="Trạng thái kế hoạch">
            <select value={status} disabled={busy} onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}>
              <option value="SUBMITTED">Chờ CTSV duyệt</option>
              <option value="APPROVED">Đã duyệt</option>
              <option value="REVISION_REQUESTED">Cần bổ sung</option>
              <option value="REJECTED">Đã từ chối</option>
              <option value="">Tất cả trạng thái</option>
            </select>
          </Field>
        )}
        {clubsError && <p role="alert">Không tải được bộ lọc CLB. {clubsError}{' '}
          <Button disabled={busy} onClick={() => setClubAttempt((n) => n + 1)}>Thử lại bộ lọc</Button>
        </p>}
        {clubId && <ActivityClosingPolicy key={clubId} clubId={clubId} />}
        <p>Duyệt kế hoạch sẽ tạo hoạt động ở trạng thái chưa công bố.</p>
        {error && <p role="alert">{error} {!list && <Button onClick={() => setRevision((n) => n + 1)}>Thử lại</Button>}</p>}
        {!list && !error && <p role="status">Đang tải hồ sơ…</p>}
        {list && (
          <>
            <ul className="plan-queue" aria-label="Danh sách hồ sơ kế hoạch">
              {list.items.map((row) => {
                const selected = String(opening ?? detail?.id) === String(row.id);
                const club = clubs.find((item) => String(item.id) === String(row.clubId));
                const title = row.title || `Hồ sơ ${row.id}`;
                return (
                  <li key={row.id} aria-current={selected ? 'true' : undefined}>
                    <div>
                      <h3>{title}</h3>
                      <p>{club?.name || row.clubName || `CLB #${row.clubId}`}</p>
                      {row.startTimeUtc && <p>Bắt đầu {vietnamDateTime(row.startTimeUtc)}</p>}
                    </div>
                    <Badge tone={row.status === 'SUBMITTED' ? 'orange' : 'neutral'}>
                      {row.status === 'SUBMITTED' ? 'Chờ CTSV duyệt' : statusLabel(row.status)}
                    </Badge>
                    <Button disabled={busy || opening === row.id} variant={selected ? 'primary' : 'secondary'}
                      aria-label={`${selected ? 'Đang xem' : 'Xem hồ sơ'} · ${title}`}
                      onClick={() => selected ? detailPanel.current?.focus() : open(row.id)}>
                      {opening === row.id ? 'Đang mở…' : selected ? 'Đang xem' : 'Xem hồ sơ'}
                    </Button>
                  </li>
                );
              })}
            </ul>
            {!list.items.length && <p>{!clubId || status === 'SUBMITTED' ? 'Không có kế hoạch chờ duyệt.' : 'Không có kế hoạch phù hợp.'}</p>}
            <PageNavigation
              page={page}
              totalPages={Math.max(1, list.totalPages)}
              total={list.totalItems}
              onChange={setPage}
            />
          </>
        )}
        </>}
        {activityId && error && <p role="alert">{error}</p>}
        {opening != null && <p role="status">Đang tải chi tiết hồ sơ…</p>}
        {detail && (
          <section ref={detailPanel} tabIndex={-1} className="activity-lifecycle-section activity-review-card" aria-labelledby="activity-review-title">
            <ActivityApplicationSummary
              detail={detail}
              clubName={detailClubName}
              scheduleExpired={startHasPassed && detail.status === 'SUBMITTED'}
            >
              {detail.capabilities?.canReview && (
                <section className="activity-review-decision" aria-labelledby="activity-review-decision-title">
                  <h4 id="activity-review-decision-title">Quyết định xét duyệt</h4>
                  {reviewIssue && <div className="activity-review-blocker" role="alert">
                    <p>{reviewIssue.message}</p>
                    {fundingBlocked && <p>Hồ sơ vẫn chờ duyệt. Kiểm tra quỹ chung của cơ sở cho học kỳ {detail.period} rồi duyệt lại.</p>}
                  </div>}
                  {fundingBlocked && detail.period && (
                    <Button aria-expanded={fundingOpen} onClick={() => setFundingOpen(open => !open)}>
                      {fundingOpen ? 'Thu gọn thông tin quỹ' : 'Xem quỹ điểm chung'}
                    </Button>
                  )}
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
                      {fundingBlocked ? 'Thử duyệt lại' : 'Duyệt kế hoạch'}
                    </Button>
                    <Button
                      disabled={busy || !reason.trim()}
                      onClick={() => review('REVISION_REQUESTED')}
                    >
                      Yêu cầu bổ sung
                    </Button>
                    <Button variant="danger-soft" disabled={busy || !reason.trim()} onClick={() => setConfirmReject(true)}>
                      Từ chối
                    </Button>
                  </div>
                </section>
              )}
            </ActivityApplicationSummary>
            {detail.isContest && detail.contestRequiresAttendance != null && (
              <p><strong>Cuộc thi</strong> · {detail.contestRequiresAttendance ? 'Yêu cầu điểm danh' : 'Nộp bài trực tuyến'}</p>
            )}
            {fundingOpen && fundingBlocked && detail.period && (
              <RawFundingPanel key={`${detail.clubId}:${detail.period}`} clubId={detail.clubId} semesterId={detail.period} />
            )}
            {detail.venueIds?.length > 0 || detail.booking?.request ? (
              <ApplicationBooking key={`${detail.id}:${detail.version}:${detail.booking?.request?.version}`} booking={detail.booking} location={detail.location} />
            ) : null}
            {confirmReject && <Modal title="Từ chối và đóng hồ sơ?" onClose={() => setConfirmReject(false)}>
              <p>CLB sẽ không thể chỉnh sửa hoặc gửi lại hồ sơ này sau khi bị từ chối.</p>
              <div className="activity-lifecycle-actions">
                <Button autoFocus onClick={() => setConfirmReject(false)}>Quay lại</Button>
                <Button onClick={() => review('REVISION_REQUESTED')}>Yêu cầu bổ sung</Button>
                <Button variant="danger" onClick={() => review('REJECTED')}>Xác nhận từ chối</Button>
              </div>
            </Modal>}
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
            {detail.activityId && <ActivityClosingReportReview key={`report-${detail.activityId}`} activityId={detail.activityId} clubId={detail.clubId} semesterId={detail.period} funded={detail.rawBudget > 0} />}
            {detail.activityId && <ActivityXpSetup key={`xp-${detail.activityId}`} activityId={detail.activityId} semester={detail.period} />}
          </section>
        )}
        <Button disabled={busy} onClick={() => detail && !activityId ? open(detail.id) : setRevision((x) => x + 1)}>
          Tải lại hồ sơ
        </Button>
      </div>
    </Panel>
  );
}
