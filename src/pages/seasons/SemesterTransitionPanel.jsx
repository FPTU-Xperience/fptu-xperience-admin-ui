import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Panel } from '../../components/ui/index.js';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import api from '../../services/api.js';
import RawFundingPanel from '../feature-hubs/RawFundingPanel.jsx';

const localDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });

export default function SemesterTransitionPanel({ campusWorkspace = false }) {
  const transition = useOperationQuery(() => api.request('/api/v1/semesters/transition'), 'semester-transition');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const semester = transition.data;
  if (transition.loading || (transition.error?.status === 403)) return null;
  if (transition.error) return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
      <p role="alert">Chưa tải được trạng thái chuyển kỳ.</p>
      <Button onClick={transition.retry}>Thử lại</Button>
      </div>
    </Panel>
  );
  if (!semester) return null;
  const preparationStarts = new Date(semester.preparationStarts);
  const starts = new Date(semester.starts);
  if (!semester.id || !Number.isFinite(preparationStarts.getTime()) || !Number.isFinite(starts.getTime())) return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
      <p role="alert">Máy chủ chưa trả về lịch chuyển kỳ hợp lệ.</p>
      <Button onClick={transition.retry}>Thử lại</Button>
      </div>
    </Panel>
  );

  const items = [
    ['Danh sách sinh viên', semester.rosterReady, '/ctsv/semesters?view=students'],
    ['Chính sách điểm', semester.policyReady, '/ctsv/policies'],
    ['Quỹ tổng campus', semester.fundingReady],
    ['Hạn nộp báo cáo', semester.deadlineReady, '/ctsv/semesters?view=deadlines'],
  ];
  const review = async () => {
    setSubmitting(true);
    setError('');
    try {
      await api.request(`/api/v1/semesters/transition/${encodeURIComponent(semester.id)}/review`, { method: 'POST' });
      transition.retry();
    } catch (issue) {
      setError(issue.message || 'Chưa thể xác nhận dữ liệu chuyển kỳ.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Panel>
      <h2>Chuyển sang {semester.label || semester.semesterCode}</h2>
      <p>Chuẩn bị từ {localDate.format(preparationStarts)}. Tự bắt đầu ngày {localDate.format(starts)}.</p>
      {semester.phase === 'START_PENDING' && <p role="status">Đang hoàn tất dữ liệu để kích hoạt học kỳ.</p>}
      {semester.phase !== 'PLANNED' && (
        <>
          <p>Cập nhật và xác nhận dữ liệu trước ngày bắt đầu. Hệ thống sẽ kế thừa cấu hình từ kỳ trước cho mục còn thiếu.</p>
          <ul>
            {items.map(([label, ready, path]) => (
              <li key={label}>{campusWorkspace && path ? <Link to={path}>{label}</Link> : label} · {ready ? 'Đã có dữ liệu' : 'Cần cập nhật'}</li>
            ))}
          </ul>
          {semester.reviewed ? <p role="status">Đã xác nhận dữ liệu chuyển kỳ.</p> : semester.phase === 'PREPARATION' && (
            <Button onClick={review} disabled={submitting || !items.every(([, ready]) => ready)}>Xác nhận dữ liệu đã rà soát</Button>
          )}
          {error && <p role="alert">{error}</p>}
          {semester.phase === 'PREPARATION' && (
            <details>
              <summary>Chuẩn bị quỹ điểm cho học kỳ</summary>
              <RawFundingPanel clubId={0} campus={semester.campus} semesterId={semester.semesterCode} onChanged={transition.retry} />
            </details>
          )}
        </>
      )}
    </Panel>
  );
}
