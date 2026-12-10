import { useEffect, useRef, useState } from 'react';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import api from '../../services/api.js';
import { createImplementedContracts } from '../../services/implemented-contracts.js';
import { statusLabel } from '../../utils/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import { activityReviewError } from '../../utils/activity-review-error.js';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Field, Panel } from '../../components/ui/index.js';
import { PageNavigation } from '../../components/operations/operation-state/OperationState.jsx';
import ActivityRescheduleReview from './ActivityRescheduleReview.jsx';
import ActivityPostponement from './ActivityPostponement.jsx';
import ActivityClosingReportReview, { ActivityClosingPolicy } from './ActivityClosingReportReview.jsx';
import CampusActivities from './CampusActivities.jsx';
import ActivityXpSetup from './ActivityXpSetup.jsx';
import ActivityContestPanel from '../../components/activity-contest/ActivityContestPanel.jsx';
import './ActivityLifecycle.css';

const contracts = createImplementedContracts(api);
const effortLabels = {
  T1: 'T1 · Tối đa 2 giờ (10 điểm nền)',
  T2: 'T2 · Nửa ngày (25 điểm nền)',
  T3: 'T3 · 8–30 giờ (60 điểm nền)',
  T4: 'T4 · 30–100 giờ (150 điểm nền)',
  T5: 'T5 · Dự án cả kỳ (400 điểm nền)',
};
const roleLabels = { Participant: 'Người tham gia', Contributor: 'Người đóng góp', Product: 'Tạo sản phẩm', Organizer: 'Ban tổ chức', Leader: 'Chủ trì' };
const pillarLabels = { Academic: 'Học tập', Research: 'Nghiên cứu', Global: 'Quốc tế', CultureSports: 'Thể thao & văn hóa', Community: 'Cộng đồng', Entrepreneurship: 'Khởi nghiệp' };
const formatRaw = value => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(value);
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
  const open = async (id) => {
    const current = ++ticket.current;
    setError('');
    setDetail(null);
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
  return (
    <Panel title="Kế hoạch hoạt động CLB">
      <div className="activity-lifecycle">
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
              <option value="">Tất cả trạng thái</option>
            </select>
          </Field>
        )}
        {clubsError && <p role="alert">Không tải được bộ lọc CLB. {clubsError}</p>}
        {clubId && <ActivityClosingPolicy key={clubId} clubId={clubId} />}
        <p>Duyệt kế hoạch sẽ tạo hoạt động ở trạng thái chưa công bố.</p>
        {error && <p role="alert">{error}</p>}
        {!list && !error && <p role="status">Đang tải hồ sơ…</p>}
        {list && (
          <>
            <ul>
              {list.items.map((row) => (
                <li key={row.id}>
                  <Button disabled={busy} onClick={() => open(row.id)}>
                    {row.title || `Hồ sơ ${row.id}`} · {clubs.find((club) => String(club.id) === String(row.clubId))?.name || `CLB #${row.clubId}`} · {row.status === 'SUBMITTED' ? 'Chờ CTSV duyệt' : statusLabel(row.status)}
                  </Button>
                </li>
              ))}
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
        {detail && (
          <section className="activity-lifecycle-section">
            <h3>
              {detail.title} · {statusLabel(detail.status)}
            </h3>
            <p>{detail.description}</p>
            <p>Mục tiêu: {detail.objective}</p>
            {detail.staffing?.length > 0 && (
              <ul aria-label="Phân công nội bộ">
                {detail.staffing.map((row) => (
                  <li key={row.userId}>
                    {row.assignmentKind === 'HOST' ? 'Host' : 'Staff'} · {row.displayName || `#${row.userId}`} · {detail.actions.find((action) => action.clientId === row.actionClientId)?.name}
                  </li>
                ))}
              </ul>
            )}
            <p>
              {detail.period} · {detail.startTimeUtc} — {detail.endTimeUtc}
            </p>
            {detail.startTimeUtc && Date.parse(detail.startTimeUtc) <= Date.now() && detail.status === 'SUBMITTED' && <p role="alert">Lịch bắt đầu đã qua. Yêu cầu CLB cập nhật lịch rồi gửi duyệt lại.</p>}
            {detail.rawBudget != null ? (
              <div>
                <h4>Quỹ điểm đề xuất</h4>
                <p><strong>{formatRaw(detail.rawBudget)} điểm thô</strong> sẽ được giữ quỹ nếu duyệt kế hoạch. <Link to="/ctsv/clubs?view=bonus">Kiểm tra quỹ điểm CLB</Link></p>
                {detail.fundingAttributes && <>
                  <p>Mức công sức: {effortLabels[detail.fundingAttributes.tier] || detail.fundingAttributes.tier}</p>
                  <p>Trụ cột: {detail.fundingAttributes.pillarWeights?.map(({ pillar, weight }) => `${pillarLabels[pillar] || pillar} (${formatRaw(weight * 100)}%)`).join(', ')}</p>
                </>}
                <p>Điểm thực tế được quyết toán sau khi tổng kết và kết quả đóng góp được duyệt.</p>
              </div>
            ) : <p>Hồ sơ không đề xuất quỹ điểm.</p>}
            <p><strong>{detail.venueIds?.length ? 'Phòng đề xuất' : 'Địa điểm'}</strong> · {detail.location}</p>
            {detail.activityTypeLabel && <p><strong>Loại hoạt động · Trụ cột XP</strong> · {detail.activityTypeLabel}</p>}
            <ul>
              {detail.actions.map((action) => (
                <li key={action.clientId}>
                  {action.name} · {roleLabels[action.contributionRole] || action.contributionRole} · {action.expectedPeople} người · {action.expectedOccurrencesPerPerson} lượt/người · {action.verificationMethod === 'ATTENDANCE' ? 'Điểm danh' : 'Nghiệm thu phần việc'}
                </li>
              ))}
            </ul>
            <p>
              {detail.scoringStatus === 'DEFERRED_BY_PRODUCT_OWNER'
                ? 'Chưa tính điểm; không cấp XP khi duyệt.'
                : 'Xem chính sách nguồn trước khi xử lý điểm.'}
            </p>
            {detail.capabilities?.canReview && (
              <>
                <Field label="Lý do quyết định">
                  <textarea
                    value={reason}
                    maxLength={2000}
                    disabled={busy}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Field>
                <div className="activity-lifecycle-actions">
                  <Button variant="primary" disabled={busy || (detail.startTimeUtc && Date.parse(detail.startTimeUtc) <= Date.now())} onClick={() => review('APPROVED')}>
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
              </>
            )}
            <h4>Lịch sử hồ sơ</h4>
            <ul>
              {history.map((row, index) => (
                <li key={row.id || index}>
                  {row.status} · phiên bản {row.version} · {row.reason || ''}
                </li>
              ))}
            </ul>
            {detail.activityId && <ActivityRescheduleReview key={detail.activityId} activityId={detail.activityId} />}
            {detail.activityId && <ActivityContestPanel key={`contest-${detail.activityId}`} api={api} activityId={detail.activityId} clubId={detail.clubId} />}
            {detail.activityId && <ActivityPostponement key={`postpone-${detail.activityId}`} api={api} activityId={detail.activityId} />}
            {detail.activityId && <ActivityClosingReportReview key={`report-${detail.activityId}`} activityId={detail.activityId} clubId={detail.clubId} funded={detail.rawBudget > 0} />}
            {detail.activityId && <ActivityXpSetup key={`xp-${detail.activityId}`} activityId={detail.activityId} semester={detail.period} />}
          </section>
        )}
        <Button disabled={busy} onClick={() => setRevision((x) => x + 1)}>
          Tải lại hồ sơ
        </Button>
      </div>
    </Panel>
  );
}
