import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CalendarClock, CalendarDays, Check, ChevronDown, ClipboardList, Coins,
  FileCheck2, MapPin, RefreshCw, UsersRound,
} from 'lucide-react';
import { AlertBanner, Badge, Button, Empty, Panel } from '../../components/ui/index.js';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import api from '../../services/api.js';
import RawFundingPanel from '../feature-hubs/RawFundingPanel.jsx';
import './SemesterTransitionPanel.css';

const localDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });
const phases = {
  PLANNED: { label: 'Sắp đến đợt chuẩn bị', tone: 'neutral' },
  PREPARATION: { label: 'Đang chuẩn bị', tone: 'orange' },
  START_PENDING: { label: 'Đang kích hoạt', tone: 'blue' },
};
const requirements = [
  { label: 'Danh sách sinh viên', key: 'rosterReady', icon: UsersRound, path: '/ctsv/semesters?view=students' },
  { label: 'Chính sách điểm', key: 'policyReady', icon: FileCheck2, path: '/ctsv/policies' },
  { label: 'Quỹ điểm campus', key: 'fundingReady', icon: Coins },
  { label: 'Hạn nộp báo cáo', key: 'deadlineReady', icon: ClipboardList, path: '/ctsv/semesters?view=deadlines' },
];

function TransitionState({ children }) {
  return (
    <Panel title="Chuyển kỳ học" className="semester-transition">
      <div className="semester-transition-body">{children}</div>
    </Panel>
  );
}

function TransitionDates({ preparationStarts, starts }) {
  return (
    <dl className="semester-transition-dates" aria-label="Mốc chuyển kỳ (giờ Việt Nam)">
      {[
        ['Mở đợt chuẩn bị', preparationStarts, CalendarClock],
        ['Bắt đầu tự động', starts, CalendarDays],
      ].map(([label, date, Icon]) => (
        <div key={label}>
          <dt><span className="semester-transition-icon" aria-hidden="true"><Icon size={19} /></span>{label}</dt>
          <dd><time dateTime={date.toISOString()}>{localDate.format(date)}</time></dd>
        </div>
      ))}
    </dl>
  );
}

export default function SemesterTransitionPanel({ campusWorkspace = false }) {
  const transition = useOperationQuery(() => api.request('/api/v1/semesters/transition'), 'semester-transition');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const reviewLock = useRef(false);
  const semester = transition.data;
  if (transition.error?.status === 403) return null;
  if (transition.loading) return campusWorkspace ? (
    <TransitionState><p role="status">Đang tải trạng thái chuyển kỳ…</p></TransitionState>
  ) : null;
  if (transition.error) return (
    <TransitionState>
      <AlertBanner title="Không tải được trạng thái chuyển kỳ" onRetry={transition.retry}>
        Thử tải lại để xem lịch và các mục cần chuẩn bị.
      </AlertBanner>
    </TransitionState>
  );
  if (!semester) return campusWorkspace ? (
    <TransitionState>
      <Empty title="Chưa có học kỳ sắp tới" description="Vào tab Học kỳ để kiểm tra lịch học kỳ tiếp theo." />
    </TransitionState>
  ) : null;
  const preparationStarts = new Date(semester.preparationStarts ?? NaN);
  const starts = new Date(semester.starts ?? NaN);
  if (!semester.id || !Number.isFinite(preparationStarts.getTime()) || !Number.isFinite(starts.getTime())) return (
    <TransitionState>
      <AlertBanner title="Không đọc được lịch chuyển kỳ" onRetry={transition.retry}>
        Máy chủ chưa trả về mốc chuẩn bị và bắt đầu hợp lệ.
      </AlertBanner>
    </TransitionState>
  );
  const phase = phases[semester.phase] ?? { label: 'Chưa rõ trạng thái', tone: 'neutral' };
  const readyCount = requirements.filter(({ key }) => semester[key]).length;
  const isPreparing = semester.phase === 'PREPARATION';
  const canReview = isPreparing && !semester.reviewed && readyCount === requirements.length;
  const review = async () => {
    if (!canReview || reviewLock.current) return;
    reviewLock.current = true;
    setSubmitting(true);
    setError('');
    try {
      await api.request(`/api/v1/semesters/transition/${encodeURIComponent(semester.id)}/review`, { method: 'POST' });
      transition.retry();
    } catch (issue) {
      setError(issue.message || 'Chưa thể xác nhận dữ liệu chuyển kỳ.');
    } finally {
      reviewLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Panel
      className="semester-transition"
      title={`Chuyển sang ${semester.label || semester.semesterCode || 'học kỳ mới'}`}
      description="Theo dõi lịch chuyển kỳ và rà soát dữ liệu trước khi học kỳ tự động bắt đầu."
      action={<Badge tone={phase.tone} dot>{phase.label}</Badge>}
    >
      <div className="semester-transition-body">
        <div className="semester-transition-schedule">
          <TransitionDates preparationStarts={preparationStarts} starts={starts} />
          <div className="semester-transition-schedule-tools">
            {semester.campus && <p className="semester-transition-campus"><MapPin size={15} aria-hidden="true" /> Campus {semester.campus}</p>}
            <Button type="button" icon={RefreshCw} onClick={() => { setError(''); transition.retry(); }} disabled={submitting}>Tải lại trạng thái</Button>
          </div>
        </div>

        {semester.phase === 'PLANNED' ? (
          <AlertBanner variant="info">Bạn có thể rà soát và xác nhận dữ liệu khi đợt chuẩn bị mở.</AlertBanner>
        ) : (
          <>
            {semester.phase === 'START_PENDING' && (
              <AlertBanner variant="info">Hệ thống đang hoàn tất dữ liệu để kích hoạt học kỳ.</AlertBanner>
            )}
            <section className="semester-transition-checklist" aria-label="Dữ liệu cần rà soát">
              <div className="semester-transition-checklist-heading">
                <h3>Dữ liệu cần rà soát</h3>
                <span><strong>{readyCount}/{requirements.length}</strong> mục có dữ liệu</span>
              </div>
              <p>Cập nhật dữ liệu trước ngày bắt đầu. Hệ thống sẽ dùng cấu hình kỳ trước cho các mục còn thiếu.</p>
              <ul className="semester-transition-requirements">
                {requirements.map(({ label, key, path, icon: Icon }) => {
                  const ready = Boolean(semester[key]);
                  return (
                    <li key={key}>
                      <span className="semester-transition-icon" aria-hidden="true"><Icon size={18} /></span>
                      <div className="semester-transition-requirement-info">
                        {campusWorkspace && path ? (
                          <Link to={path}>{label}<ArrowRight size={15} aria-hidden="true" /></Link>
                        ) : <strong>{label}</strong>}
                        <Badge tone={ready ? 'green' : 'orange'} dot>{ready ? 'Đã có dữ liệu' : 'Cần cập nhật'}</Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
            {isPreparing && (
              <details className="semester-transition-funding">
                <summary><Coins size={18} aria-hidden="true" /> Chuẩn bị quỹ điểm cho học kỳ <ChevronDown size={17} aria-hidden="true" /></summary>
                <div className="semester-transition-funding-body">
                  <RawFundingPanel clubId={0} campus={semester.campus} semesterId={semester.semesterCode} onChanged={transition.retry} />
                </div>
              </details>
            )}
            {error && <AlertBanner>{error}</AlertBanner>}
            {semester.reviewed ? (
              <AlertBanner variant="success">Đã xác nhận dữ liệu chuyển kỳ.</AlertBanner>
            ) : isPreparing && (
              <div className="semester-transition-actions">
                <p>{canReview ? 'Đủ dữ liệu để xác nhận. Việc xác nhận không kích hoạt học kỳ.' : 'Cần đủ cả bốn mục để xác nhận.'}</p>
                <Button type="button" variant="primary" icon={Check} onClick={review} busy={submitting} disabled={!canReview}>
                  Xác nhận dữ liệu đã rà soát
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
