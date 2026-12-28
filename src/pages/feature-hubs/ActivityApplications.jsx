import { useEffect, useRef, useState } from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import api from '../../services/api.js';
import { createImplementedContracts } from '../../services/implemented-contracts.js';
import { rawPointFormat, statusLabel, vietnamDateTime } from '../../utils/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import { activityReviewError } from '../../utils/activity-review-error.js';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertBanner,
  Badge,
  Button,
  DataTable,
  Empty,
  Field,
  Modal,
  Panel,
  SideDrawer,
  SkeletonLine,
  Tabs,
} from '../../components/ui/index.js';
import { PageNavigation } from '../../components/operations/operation-state/OperationState.jsx';
import ActivityApplicationSummary from './ActivityApplicationSummary.jsx';
import ActivityRescheduleReview from './ActivityRescheduleReview.jsx';
import ActivityPostponement from './ActivityPostponement.jsx';
import ActivityClosingReportReview, { ActivityClosingPolicy } from './ActivityClosingReportReview.jsx';
import ActivityXpSetup from './ActivityXpSetup.jsx';
import ActivityContestPanel from '../../components/activity-contest/ActivityContestPanel.jsx';
import RawFundingPanel from './RawFundingPanel.jsx';
import { ApplicationBooking } from './ActivityBookingDesk.jsx';
import './ActivityLifecycle.css';

const contracts = createImplementedContracts(api);
const fundingApprovalErrors = new Set(['RAW_FUNDING_NOT_GRANTED', 'RAW_BUDGET_EXCEEDED']);

const STATUS_TONES = {
  SUBMITTED: 'orange',
  APPROVED: 'green',
  REVISION_REQUESTED: 'blue',
  REJECTED: 'red',
};

const loadPlans = (clubId, season, status, page, pageSize) =>
  clubId
    ? contracts.applications.list({
        clubId,
        semesterId: season,
        ...(status && { status }),
        page,
        pageSize,
      })
    : contracts.applications.reviewQueue({ semesterId: season, page, pageSize });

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
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState(null);
  const [density, setDensity] = useState('comfortable');
  const [list, setList] = useState(null),
    [linkedActivity, setLinkedActivity] = useState(null),
    [drawerRow, setDrawerRow] = useState(null),
    [drawerLoading, setDrawerLoading] = useState(false),
    [drawerError, setDrawerError] = useState(''),
    [drawerTab, setDrawerTab] = useState('review'),
    [detail, setDetail] = useState(null),
    [history, setHistory] = useState([]);
  const [revision, setRevision] = useState(0),
    [reason, setReason] = useState(''),
    [reasonError, setReasonError] = useState('');
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [reviewIssue, setReviewIssue] = useState(null);
  const [fundingOpen, setFundingOpen] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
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
  }, [user?.id]);

  useEffect(() => {
    const current = ++ticket.current;
    setList(null);
    setLinkedActivity(null);
    setDrawerRow(null);
    setDrawerLoading(false);
    setDrawerError('');
    setDetail(null);
    setHistory([]);
    setError('');
    setReason('');
    setReasonError('');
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
      return () => {
        ticket.current++;
      };
    }
    loadPlans(clubId, season, status, page, pageSize)
      .then((value) => {
        if (current === ticket.current) setList(value);
      })
      .catch((issue) => {
        if (current === ticket.current) setError(issue.message);
      });
    return () => {
      ticket.current++;
    };
  }, [activityId, clubId, season, status, page, pageSize, revision, user?.id]);

  const clubNameFor = (targetClubId) =>
    clubs.find((club) => String(club.id) === String(targetClubId))?.name || `CLB #${targetClubId}`;

  const open = async (rowOrId) => {
    const id = typeof rowOrId === 'object' ? rowOrId.id : rowOrId;
    const summaryRow =
      typeof rowOrId === 'object'
        ? rowOrId
        : list?.items?.find((item) => Number(item.id) === Number(id)) || { id };
    const current = ++ticket.current;
    setError('');
    setDrawerRow(summaryRow);
    setDrawerLoading(true);
    setDrawerError('');
    setDrawerTab('review');
    setDetail(null);
    setHistory([]);
    setReason('');
    setReasonError('');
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
        setDetail(value);
        setHistory(Array.isArray(audit) ? audit : audit.items || []);
      }
    } catch (issue) {
      if (current === ticket.current) {
        if (activityId) setError(issue.message);
        else setDrawerError(issue.message || 'Không tải được chi tiết kế hoạch.');
      }
    } finally {
      if (current === ticket.current) setDrawerLoading(false);
    }
  };

  const review = async (decision) => {
    if (lock.current || !detail?.capabilities?.canReview) return;
    if (decision !== 'APPROVED' && !reason.trim()) {
      setReasonError('Vui lòng nhập lý do quyết định trước khi gửi.');
      return;
    }
    setReasonError('');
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
        activityId ? Promise.resolve(null) : loadPlans(clubId, season, status, page, pageSize),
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
    ? linkedActivity?.clubName || clubNameFor(detail.clubId)
    : drawerRow
      ? clubNameFor(drawerRow.clubId)
      : '';
  const startHasPassed = Boolean(detail?.startTimeUtc && Date.parse(detail.startTimeUtc) <= Date.now());
  const fundingBlocked = fundingApprovalErrors.has(reviewIssue?.code);

  const listItems = list?.items || [];
  const activeDrawerId = detail?.id ?? drawerRow?.id;
  const drawerIndex = activeDrawerId != null
    ? listItems.findIndex((item) => Number(item.id) === Number(activeDrawerId))
    : -1;

  const columns = [
    {
      key: 'title',
      label: 'Hoạt động',
      sortable: true,
      sortValue: (row) => row.title || `Hồ sơ ${row.id}`,
      render: (row) => (
        <div className="activity-table-title">
          <strong>{row.title || `Hồ sơ ${row.id}`}</strong>
          <small>#{row.id}</small>
        </div>
      ),
    },
    {
      key: 'club',
      label: 'Câu lạc bộ',
      sortable: true,
      sortValue: (row) => clubNameFor(row.clubId),
      render: (row) => clubNameFor(row.clubId),
    },
    {
      key: 'startTimeUtc',
      label: 'Thời gian dự kiến',
      sortable: true,
      sortValue: (row) => (row.startTimeUtc ? Date.parse(row.startTimeUtc) : null),
      render: (row) => {
        if (row.startTimeUtc === null) return 'Chưa ấn định';
        return row.startTimeUtc ? vietnamDateTime(row.startTimeUtc) : '—';
      },
    },
    {
      key: 'rawBudget',
      label: 'Kinh phí dự kiến',
      sortable: true,
      sortValue: (row) => (row.rawBudget === null ? 0 : row.rawBudget ?? null),
      render: (row) => {
        if (row.rawBudget === null || row.rawBudget === 0) return 'Không xin quỹ';
        return Number.isFinite(row.rawBudget) ? `${rawPointFormat.format(row.rawBudget)} điểm thô` : '—';
      },
    },
    {
      key: 'status',
      label: 'Trạng thái',
      sortable: true,
      sortValue: (row) => statusLabel(row.status),
      render: (row) => (
        <Badge tone={STATUS_TONES[row.status] || 'neutral'}>
          {row.status === 'SUBMITTED' ? 'Chờ CTSV duyệt' : statusLabel(row.status)}
        </Badge>
      ),
    },
    {
      key: 'action',
      label: 'Thao tác',
      sortable: false,
      render: (row) => (
        <Button
          variant={row.status === 'SUBMITTED' ? 'primary' : 'secondary'}
          disabled={busy}
          onClick={() => open(row)}
        >
          {row.status === 'SUBMITTED' ? 'Xem xét' : 'Chi tiết'}
        </Button>
      ),
    },
  ];

  const decisionBlock = detail?.capabilities?.canReview && (
    <section className="activity-review-decision" aria-labelledby="activity-review-decision-title">
      <h4 id="activity-review-decision-title">Quyết định xét duyệt</h4>
      {reviewIssue && (
        <AlertBanner variant="error">
          <p>{reviewIssue.message}</p>
          {fundingBlocked && (
            <p>Hồ sơ vẫn chờ duyệt. Kiểm tra quỹ chung của cơ sở cho học kỳ {detail.period} rồi duyệt lại.</p>
          )}
        </AlertBanner>
      )}
      {fundingBlocked && detail.period && (
        <Button aria-expanded={fundingOpen} onClick={() => setFundingOpen((prev) => !prev)}>
          {fundingOpen ? 'Thu gọn thông tin quỹ' : 'Xem quỹ điểm chung'}
        </Button>
      )}
      <Field
        label="Lý do quyết định"
        hint="Bắt buộc khi yêu cầu bổ sung hoặc từ chối."
        error={reasonError}
        charCount={{ current: reason.trim().length, max: 2000 }}
      >
        <textarea
          value={reason}
          rows={2}
          maxLength={2000}
          disabled={busy}
          onChange={(e) => {
            setReason(e.target.value);
            if (reasonError && e.target.value.trim()) setReasonError('');
          }}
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
        <Button disabled={busy || !reason.trim()} onClick={() => review('REVISION_REQUESTED')}>
          Yêu cầu bổ sung
        </Button>
        <Button
          variant="danger-soft"
          disabled={busy || !reason.trim()}
          onClick={() => setConfirmReject(true)}
        >
          Từ chối
        </Button>
      </div>
    </section>
  );

  const drawerTabItems = detail
    ? [
        { id: 'review', label: 'Hồ sơ & Duyệt' },
        { id: 'logistics', label: 'Địa điểm & Cuộc thi' },
        ...(detail.activityId ? [{ id: 'closing', label: 'Tổng kết & XP' }] : []),
        { id: 'history', label: 'Lịch sử', count: history.length },
      ]
    : [];

  return (
    <Panel
      title="Kế hoạch hoạt động CLB"
      action={
        !activityId && (
          <Button icon={RefreshCw} disabled={busy} onClick={() => setRevision((x) => x + 1)}>
            Tải lại
          </Button>
        )
      }
    >
      <div className="activity-lifecycle activity-review-workspace">
        {activityId ? (
          <>
            <Link to="/ctsv/activities?view=club">Về danh sách hoạt động CLB</Link>
            {linkedActivity && Number(linkedActivity.id) === activityId && (
              <section className="activity-lifecycle-section">
                <div className="activity-review-title-line">
                  <h3>{linkedActivity.title}</h3>
                  <span className="activity-reference">Hoạt động #{linkedActivity.id}</span>
                </div>
                <p>
                  {linkedActivity.clubName} · {statusLabel(linkedActivity.status)} ·{' '}
                  {linkedActivity.semesterId}
                </p>
                {!linkedActivity.hasApplication && <p>Hoạt động này không có hồ sơ kế hoạch liên kết.</p>}
                {!linkedActivity.hasApplication && (
                  <>
                    <ActivityContestPanel
                      key={activityId}
                      api={api}
                      activityId={activityId}
                      clubId={linkedActivity.clubId}
                    />
                    <ActivityClosingReportReview
                      key={`closing-${activityId}`}
                      activityId={activityId}
                      clubId={linkedActivity.clubId}
                      semesterId={linkedActivity.semesterId}
                    />
                  </>
                )}
              </section>
            )}
            {!linkedActivity && !error && <p role="status">Đang mở hoạt động…</p>}
            {error && (
              <AlertBanner variant="error" onRetry={() => setRevision((x) => x + 1)}>
                {error}
              </AlertBanner>
            )}
            {detail && (
              <section className="activity-lifecycle-section activity-review-card" aria-labelledby="activity-review-title">
                <ActivityApplicationSummary
                  detail={detail}
                  clubName={detailClubName}
                  scheduleExpired={startHasPassed && detail.status === 'SUBMITTED'}
                >
                  {decisionBlock}
                </ActivityApplicationSummary>
                {detail.isContest && detail.contestRequiresAttendance != null && (
                  <p>
                    <strong>Cuộc thi</strong> ·{' '}
                    {detail.contestRequiresAttendance ? 'Yêu cầu điểm danh' : 'Nộp bài trực tuyến'}
                  </p>
                )}
                {fundingOpen && fundingBlocked && detail.period && (
                  <RawFundingPanel
                    key={`${detail.clubId}:${detail.period}`}
                    clubId={detail.clubId}
                    semesterId={detail.period}
                  />
                )}
                {(detail.venueIds?.length > 0 || detail.booking?.request) && (
                  <ApplicationBooking
                    key={`${detail.id}:${detail.version}:${detail.booking?.request?.version}`}
                    booking={detail.booking}
                    location={detail.location}
                  />
                )}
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
                {detail.activityId && (
                  <ActivityRescheduleReview key={detail.activityId} activityId={detail.activityId} />
                )}
                {detail.activityId && (
                  <ActivityContestPanel
                    key={`contest-${detail.activityId}`}
                    api={api}
                    activityId={detail.activityId}
                    clubId={detail.clubId}
                  />
                )}
                {detail.activityId && (
                  <ActivityPostponement
                    key={`postpone-${detail.activityId}`}
                    api={api}
                    activityId={detail.activityId}
                  />
                )}
                {detail.activityId && (
                  <ActivityClosingReportReview
                    key={`report-${detail.activityId}`}
                    activityId={detail.activityId}
                    clubId={detail.clubId}
                    semesterId={detail.period}
                    funded={detail.rawBudget > 0}
                  />
                )}
                {detail.activityId && (
                  <ActivityXpSetup
                    key={`xp-${detail.activityId}`}
                    activityId={detail.activityId}
                    semester={detail.period}
                  />
                )}
              </section>
            )}
          </>
        ) : (
          <>
            <div className="activity-applications-toolbar">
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
                    <option value="REVISION_REQUESTED">Cần bổ sung</option>
                    <option value="REJECTED">Đã từ chối</option>
                    <option value="">Tất cả trạng thái</option>
                  </select>
                </Field>
              )}
            </div>
            {clubsError && (
              <AlertBanner variant="warning">
                Không tải được bộ lọc CLB. {clubsError}
              </AlertBanner>
            )}
            {clubId && <ActivityClosingPolicy key={clubId} clubId={clubId} />}
            <p className="activity-applications-note">
              Duyệt kế hoạch sẽ tạo hoạt động ở trạng thái chưa công bố.
            </p>
            {error && (
              <AlertBanner variant="error" onRetry={() => setRevision((x) => x + 1)}>
                {error}
              </AlertBanner>
            )}
            <DataTable
              columns={columns}
              rows={listItems}
              ariaLabel="Danh sách kế hoạch hoạt động CLB"
              tableClassName="activity-applications-table"
              sort={sort}
              onSortChange={setSort}
              density={density}
              onDensityChange={setDensity}
              pageSize={pageSize}
              pageSizeOptions={[20, 50]}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
              loading={!list && !error}
              skeletonRows={5}
              empty={
                <Empty
                  title="Không có kế hoạch"
                  description={
                    !clubId || status === 'SUBMITTED'
                      ? 'Không có kế hoạch chờ duyệt.'
                      : 'Không có kế hoạch phù hợp.'
                  }
                />
              }
            />
            {list && (
              <PageNavigation
                page={page}
                totalPages={Math.max(1, list.totalPages)}
                total={list.totalItems}
                onChange={setPage}
              />
            )}
          </>
        )}

        {!activityId && (drawerRow || detail) && (
          <SideDrawer
            size="lg"
            title={detail?.title || drawerRow?.title || `Hồ sơ #${activeDrawerId}`}
            subtitle={detailClubName ? `${detailClubName} · ${detail?.period || season}` : undefined}
            badges={
              (detail?.status || drawerRow?.status) && (
                <Badge tone={STATUS_TONES[detail?.status || drawerRow?.status] || 'neutral'}>
                  {(detail?.status || drawerRow?.status) === 'SUBMITTED'
                    ? 'Chờ CTSV duyệt'
                    : statusLabel(detail?.status || drawerRow?.status)}
                </Badge>
              )
            }
            positionLabel={drawerIndex >= 0 ? `${drawerIndex + 1} / ${listItems.length}` : undefined}
            prevAction={
              drawerIndex >= 0
                ? {
                    disabled: busy || drawerIndex <= 0,
                    onClick: () => open(listItems[drawerIndex - 1]),
                  }
                : undefined
            }
            nextAction={
              drawerIndex >= 0
                ? {
                    disabled: busy || drawerIndex >= listItems.length - 1,
                    onClick: () => open(listItems[drawerIndex + 1]),
                  }
                : undefined
            }
            onClose={() => {
              if (busy) return;
              setDrawerRow(null);
              setDetail(null);
              setConfirmReject(false);
            }}
            footer={
              <>
                <Button
                  type="button"
                  disabled={busy || drawerLoading}
                  onClick={() => open(activeDrawerId)}
                >
                  Tải lại hồ sơ
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setDrawerRow(null);
                    setDetail(null);
                    setConfirmReject(false);
                  }}
                >
                  Đóng
                </Button>
              </>
            }
          >
            {drawerLoading ? (
              <div className="activity-drawer-skeleton" role="status" aria-label="Đang tải chi tiết hồ sơ">
                <SkeletonLine width="65%" height={20} />
                <SkeletonLine width="90%" height={14} />
                <SkeletonLine width="100%" height={120} />
                <SkeletonLine width="85%" height={90} />
              </div>
            ) : drawerError ? (
              <AlertBanner variant="error" onRetry={() => open(activeDrawerId)}>
                {drawerError}
              </AlertBanner>
            ) : detail ? (
              <div className="activity-drawer-content">
                <Tabs items={drawerTabItems} active={drawerTab} onChange={setDrawerTab} />

                {drawerTab === 'review' && (
                  <div className="activity-drawer-panel">
                    <ActivityApplicationSummary
                      detail={detail}
                      clubName={detailClubName}
                      scheduleExpired={startHasPassed && detail.status === 'SUBMITTED'}
                    >
                      {decisionBlock}
                    </ActivityApplicationSummary>
                    {fundingOpen && fundingBlocked && detail.period && (
                      <RawFundingPanel
                        key={`${detail.clubId}:${detail.period}`}
                        clubId={detail.clubId}
                        semesterId={detail.period}
                      />
                    )}
                  </div>
                )}

                {drawerTab === 'logistics' && (
                  <div className="activity-drawer-panel">
                    {detail.isContest && detail.contestRequiresAttendance != null && (
                      <p className="activity-drawer-meta-note">
                        <strong>Cuộc thi</strong> ·{' '}
                        {detail.contestRequiresAttendance ? 'Yêu cầu điểm danh' : 'Nộp bài trực tuyến'}
                      </p>
                    )}
                    {detail.venueIds?.length > 0 || detail.booking?.request ? (
                      <ApplicationBooking
                        key={`${detail.id}:${detail.version}:${detail.booking?.request?.version}`}
                        booking={detail.booking}
                        location={detail.location}
                      />
                    ) : (
                      !detail.activityId && <Empty title="Chưa có thông tin địa điểm" description="Kế hoạch này không đăng ký đặt phòng/thiết bị." />
                    )}
                    {detail.activityId && (
                      <ActivityContestPanel
                        key={`contest-${detail.activityId}`}
                        api={api}
                        activityId={detail.activityId}
                        clubId={detail.clubId}
                      />
                    )}
                  </div>
                )}

                {drawerTab === 'closing' && detail.activityId && (
                  <div className="activity-drawer-panel">
                    <ActivityRescheduleReview key={detail.activityId} activityId={detail.activityId} />
                    <ActivityPostponement
                      key={`postpone-${detail.activityId}`}
                      api={api}
                      activityId={detail.activityId}
                    />
                    <ActivityClosingReportReview
                      key={`report-${detail.activityId}`}
                      activityId={detail.activityId}
                      clubId={detail.clubId}
                      semesterId={detail.period}
                      funded={detail.rawBudget > 0}
                    />
                    <ActivityXpSetup
                      key={`xp-${detail.activityId}`}
                      activityId={detail.activityId}
                      semester={detail.period}
                    />
                  </div>
                )}

                {drawerTab === 'history' && (
                  <div className="activity-drawer-panel">
                    {history.length ? (
                      <ul className="activity-drawer-history-list">
                        {history.map((row, index) => (
                          <li key={row.id || index}>
                            <div className="activity-drawer-history-head">
                              <strong>{statusLabel(row.status)}</strong>
                              <span>Phiên bản {row.version}</span>
                            </div>
                            {row.reason && <p>{row.reason}</p>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <Empty title="Chưa có lịch sử hồ sơ" description="Hồ sơ chưa ghi nhận thay đổi trạng thái trước đó." />
                    )}
                  </div>
                )}
              </div>
            ) : null}
          </SideDrawer>
        )}

        {confirmReject && (
          <Modal title="Từ chối và đóng hồ sơ?" onClose={() => setConfirmReject(false)}>
            <p>CLB sẽ không thể chỉnh sửa hoặc gửi lại hồ sơ này sau khi bị từ chối.</p>
            <div className="activity-lifecycle-actions">
              <Button autoFocus onClick={() => setConfirmReject(false)}>
                Quay lại
              </Button>
              <Button onClick={() => review('REVISION_REQUESTED')}>Yêu cầu bổ sung</Button>
              <Button variant="danger" onClick={() => review('REJECTED')}>
                Xác nhận từ chối
              </Button>
            </div>
          </Modal>
        )}
      </div>
    </Panel>
  );
}
