import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api.js';
import { Button, Field } from '../../components/ui/index.js';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import { canonicalSemesterCode } from '../../utils/semesters.js';
import ClosingDutyXpReview from './ClosingDutyXpReview.jsx';
import ClosingReportText from './ClosingReportText.jsx';
import './ActivityLifecycle.css';

const date = (value) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const xp = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 });
const roles = { PARTICIPANT: 'Người tham gia', STAFF: 'Staff', HOST: 'Host' };

function useClosingRequest(path) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  const lock = useRef(false);

  useEffect(() => {
    let active = true;
    api.request(path).then((value) => {
      if (active) setData(value);
    }).catch((issue) => {
      if (active) setError(issue.message);
    });
    return () => { active = false; };
  }, [path]);

  const save = async (route, method, body, apply, onSaved) => {
    if (lock.current) return;
    const fingerprint = JSON.stringify([route, body]);
    if (request.current?.fingerprint !== fingerprint)
      request.current = { fingerprint, key: crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await api.request(route, { method, body, headers: { 'Idempotency-Key': request.current.key } });
      setData((previous) => apply(previous, saved));
      onSaved?.();
    } catch (issue) {
      setError(issue.message);
      if (issue.status === 409) {
        try { setData(await api.request(path)); } catch { /* Keep the write error visible. */ }
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { data, busy, error, save };
}

export function ActivityClosingPolicy({ clubId }) {
  const path = `/api/activities/closing-policy/${clubId}`;
  const { data, busy, error, save } = useClosingRequest(path);
  return (
    <section className="activity-lifecycle-section">
      <h4>Hạn nộp báo cáo kết thúc</h4>
      {error && <p role="alert">{error}</p>}
      {data && (
        <form key={data.version} onSubmit={(event) => {
          event.preventDefault();
          const reportDays = Number(new FormData(event.currentTarget).get('days'));
          save(path, 'PUT', { reportDays, expectedVersion: data.version }, (_, saved) => saved);
        }}>
          <p>Campus {data.campusCode}. Bắt đầu tính từ 00:00 ngày sau khi hoạt động hoàn thành.</p>
          <Field label="Số ngày nộp báo cáo">
            <input name="days" type="number" min={1} max={365} step={1} required defaultValue={data.reportDays} disabled={busy} />
          </Field>
          <Button type="submit" disabled={busy}>Lưu hạn nộp</Button>
        </form>
      )}
    </section>
  );
}

function ClosingFundingStatus({ reservationId, semesterId, fundingRevision }) {
  const { data, loading, error, retry } = useOperationQuery(
    () => reservationId ? api.request(`/api/v1/raw-funding/reservations/${encodeURIComponent(reservationId)}`) : null,
    `${reservationId ?? ''}:${fundingRevision}`,
  );
  const awaitingXp = data?.status === 'RESERVED' && data.closingApproved
    && (data.pendingCandidateMessages > 0 || data.autoSettlementPending);
  useEffect(() => {
    if (!awaitingXp) return;
    const timer = window.setTimeout(retry, 8000);
    return () => window.clearTimeout(timer);
  }, [awaitingXp, retry]);
  const message = data?.status === 'SETTLED' ? 'Đã quyết toán và ghi điểm được duyệt.'
    : data?.status === 'REFUNDED' ? 'Khoản giữ quỹ đã được hoàn.'
    : data?.pendingCandidateMessages > 0 ? `Đang đồng bộ ${data.pendingCandidateMessages} kết quả trước khi quyết toán.`
    : data?.autoSettlementPending ? 'Đang ghi XP vào ví sinh viên.'
    : data?.status === 'RESERVED' && data.closingApproved ? 'CTSV cần kiểm tra và quyết toán trong quỹ điểm chung.'
    : 'Xem hồ sơ quỹ để xác nhận tình trạng quyết toán.';
  const fundingQuery = new URLSearchParams({ view: 'school', funding: '1' });
  if (semesterId) fundingQuery.set('semester', canonicalSemesterCode(semesterId));
  if (reservationId) fundingQuery.set('reservation', reservationId);
  if (data?.campusCode) fundingQuery.set('campus', data.campusCode);
  return (
    <section className="activity-lifecycle-section closing-funding-status" aria-label="Quyết toán XP">
      <h4>Quyết toán XP</h4>
      {reservationId && loading ? <p role="status">Đang tải tình trạng quyết toán…</p>
        : error ? <><p role="alert">Chưa tải được tình trạng quyết toán.</p><Button onClick={retry}>Thử lại</Button></>
        : <p role="status">{message}</p>}
      <Link to={`/ctsv/activities?${fundingQuery}`}>Mở quỹ điểm chung</Link>
    </section>
  );
}

export default function ActivityClosingReportReview({ activityId, clubId, semesterId, funded = false, fundingRevision = 0, onReviewed }) {
  const path = `/api/activities/${activityId}/closing-report`;
  const { data, busy, error, save } = useClosingRequest(path);
  const report = data?.report;
  const requiresSettlement = data?.fundingReservationId === undefined ? funded : Boolean(data.fundingReservationId);
  return (
    <section className="activity-lifecycle-section">
      <h4>Báo cáo kết thúc</h4>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Đang tải báo cáo kết thúc…</p>}
      {data && !data.available && <p>Báo cáo mở sau khi hoạt động hoàn thành.</p>}
      {data?.available && (
        <>
          <p>Hạn nộp {date(data.deadlineUtc)}{data.isOverdue ? ' · Đã qua hạn' : ''}</p>
          <p>{data.totals.registrations} đăng ký · {data.totals.verifiedParticipants} người đã xác minh điểm danh · {data.totals.verifiedCompletions} lượt hoàn thành nhiệm vụ</p>
          {!report && <p>CLB chưa nộp báo cáo.</p>}
          {report?.status === 'SUBMITTED' && data.xpProposal && (
            <p className="closing-xp-proposal" data-shortfall={data.xpProposal.shortfall > 0}>
              XP kiến nghị <strong>{xp.format(data.xpProposal.proposed)}</strong> · Dự toán đã duyệt {xp.format(data.xpProposal.budget)}
              {data.xpProposal.shortfall > 0 && <> · <strong>Vượt {xp.format(data.xpProposal.shortfall)} XP.</strong> Chọn cách xử lý ở bước quyết toán.</>}
            </p>
          )}
          <ConfirmedRoles key={report?.version || 'pending'} activityId={activityId} />
          {report?.status === 'APPROVED' && (
            requiresSettlement
              ? <ClosingFundingStatus reservationId={data.fundingReservationId} semesterId={semesterId} fundingRevision={fundingRevision} />
              : <ClosingDutyXpReview activityId={activityId} />
          )}
          {data.canSubmit && <form key={`submit-${report?.version || 'new'}`} onSubmit={event => {
            event.preventDefault(); const fields = new FormData(event.currentTarget);
            save(path, 'POST', { summary: String(fields.get('summary')).trim(), improvements: String(fields.get('improvements') || '').trim(), expectedVersion: report?.version ?? null,
              achievedObjectiveIndexes: fields.getAll('achievedObjective').map(Number) },
              (previous, saved) => ({ ...previous, report: saved, canSubmit: false, canApprove: false, canReturn: false }));
          }}>
            <Field label="Tổng kết"><textarea name="summary" required maxLength={4000} defaultValue={report?.summary || ''} disabled={busy} /></Field>
            <Field label="Đề xuất cải thiện"><textarea name="improvements" maxLength={4000} defaultValue={report?.improvements || ''} disabled={busy} /></Field>
            {data.objectives?.length > 0 && <fieldset className="activity-objective-results" disabled={busy}>
              <legend>Kết quả mục tiêu</legend>
              {data.objectives.map((objective, index) => <label key={index}>
                <input type="checkbox" value={index} name="achievedObjective" defaultChecked={report?.objectives?.[index]?.achieved ?? false} /> {objective}
              </label>)}
            </fieldset>}
            <Button type="submit" disabled={busy}>{report ? 'Gửi lại báo cáo' : 'Nộp báo cáo'}</Button>
          </form>}
          {report && (
            <>
              <p><strong>{report.status === 'APPROVED' ? 'Đã duyệt' : report.status === 'RETURNED' ? 'Đã yêu cầu chỉnh sửa' : data.isOverdue ? 'Nộp quá hạn, không thể duyệt' : 'Chờ duyệt'}</strong> · Nộp {date(report.submittedAtUtc)}</p>
              <p><strong>Tổng kết</strong></p>
              <ClosingReportText value={report.summary} />
              {report.improvements && <>
                <p><strong>Đề xuất cải thiện</strong></p>
                <ClosingReportText value={report.improvements} />
              </>}
              {report.objectives?.length > 0 && <ul className="activity-objective-results">
                {report.objectives.map((objective, index) => <li key={index} data-result={objective.achieved ? 'achieved' : 'missed'}>
                  <span>{objective.text}</span><strong>{objective.achieved ? 'Đã đạt' : 'Chưa đạt'}</strong>
                </li>)}
              </ul>}
              {report.reviewNote && <p>Ghi chú: {report.reviewNote}</p>}
            </>
          )}
          {(data.canApprove || data.canReturn) && (
            <form key={report.version} onSubmit={(event) => {
              event.preventDefault();
              const note = String(new FormData(event.currentTarget).get('note') || '').trim();
              const decision = event.nativeEvent.submitter?.value;
              if (decision === 'return' && note.length < 5) {
                event.currentTarget.elements.note.setCustomValidity('Nhập lý do chỉnh sửa từ 5 ký tự.');
                event.currentTarget.elements.note.reportValidity();
                return;
              }
              if (decision !== 'return' && !data.canApprove) return;
              save(`${path}/${decision === 'return' ? 'return' : 'approve'}`, 'POST', { expectedVersion: report.version, note },
                (previous, saved) => ({ ...previous, report: saved, canApprove: false, canReturn: false }), onReviewed);
            }}>
              <Field label="Ghi chú duyệt hoặc lý do chỉnh sửa"><textarea name="note" maxLength={2000} disabled={busy} onInput={(event) => event.currentTarget.setCustomValidity('')} /></Field>
              {data.canApprove && <Button type="submit" value="approve" disabled={busy}>Duyệt báo cáo kết thúc</Button>}
              {data.canReturn && <Button type="submit" value="return" variant="secondary" disabled={busy}>Yêu cầu chỉnh sửa</Button>}
            </form>
          )}
        </>
      )}
    </section>
  );
}

function ConfirmedRoles({ activityId }) {
  const [page, setPage] = useState(1);
  const { data, error } = useClosingRequest(`/api/activities/${activityId}/final-roles?page=${page}`);
  return (
    <div>
      <h5>Vai trò đã xác nhận</h5>
      {error && <p role="alert">{error}</p>}
      {data?.locked && <p>Kết quả đã khóa.</p>}
      {data?.available && !data.items.length && <p>Chưa có vai trò đã xác nhận.</p>}
      {data?.items.length > 0 && (
        <ul>{data.items.map((item) => <li key={item.userId}>{item.displayName} · {roles[item.role]}</li>)}</ul>
      )}
      {page > 1 && <Button onClick={() => setPage(page - 1)}>Trang trước</Button>}
      {data?.hasMore && <Button onClick={() => setPage(page + 1)}>Trang sau</Button>}
    </div>
  );
}
