import { CalendarDays, MapPin, TriangleAlert, Users, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { number, seasonLabel, statusLabel } from '../../utils/format.js';
import './ActivityApplicationSummary.css';

const localDateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const rawPointFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 });

const verificationLabels = {
  ATTENDANCE: 'Điểm danh',
  WORK_REVIEW: 'Nghiệm thu phần việc',
};

function ScheduleTime({ value }) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? <time dateTime={value}>{localDateTime.format(timestamp)}</time>
    : 'Chưa có lịch';
}

export default function ActivityApplicationSummary({ detail, clubName, scheduleExpired, children }) {
  const actions = detail.actions ?? [];
  const staffing = detail.staffing ?? [];

  return (
    <>
      <header className="activity-review-header">
        <div>
          <p>{clubName}</p>
          <h3 id="activity-review-title">{detail.title || 'Hồ sơ hoạt động'}</h3>
        </div>
        <span className="activity-review-status" data-status={detail.status}>
          {statusLabel(detail.status)}
        </span>
      </header>

      {scheduleExpired && (
        <div className="activity-review-alert" role="alert">
          <TriangleAlert size={19} aria-hidden="true" />
          <div>
            <strong>Lịch bắt đầu đã qua</strong>
            <p>Yêu cầu CLB cập nhật lịch rồi gửi duyệt lại.</p>
          </div>
        </div>
      )}

      <div className="activity-review-grid">
        <div className="activity-review-content">
          <section>
            <h4>Thông tin hoạt động</h4>
            <dl className="activity-review-overview">
              <div>
                <dt>Mô tả</dt>
                <dd>{detail.description?.trim() || 'Chưa có mô tả'}</dd>
              </div>
              <div>
                <dt>Mục tiêu</dt>
                <dd>{detail.objective?.trim() || 'Chưa có mục tiêu'}</dd>
              </div>
              {detail.activityTypeLabel && (
                <div>
                  <dt>Loại hoạt động / Trụ cột XP</dt>
                  <dd>{detail.activityTypeLabel}</dd>
                </div>
              )}
            </dl>
          </section>

          <section>
            <h4>Hạng mục thực hiện</h4>
            {actions.length ? (
              <ul className="activity-review-task-list">
                {actions.map((action) => (
                  <li key={action.clientId}>
                    <strong>{action.name}</strong>
                    <span>{number(action.expectedPeople)} người</span>
                    <span className="activity-review-verification">
                      {verificationLabels[action.verificationMethod] || action.verificationMethod}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Chưa có hạng mục.</p>
            )}
          </section>
        </div>

        <div className="activity-review-facts">
          <section>
            <h4><CalendarDays size={17} aria-hidden="true" /> Lịch hoạt động</h4>
            <dl>
              {detail.period && <div><dt>Học kỳ</dt><dd>{seasonLabel(detail.period)}</dd></div>}
              <div><dt>Bắt đầu</dt><dd><ScheduleTime value={detail.startTimeUtc} /></dd></div>
              <div><dt>Kết thúc</dt><dd><ScheduleTime value={detail.endTimeUtc} /></dd></div>
            </dl>
            <div className="activity-review-venue">
              <MapPin size={16} aria-hidden="true" />
              <dl>
                <dt>{detail.venueIds?.length ? 'Phòng đề xuất' : 'Địa điểm'}</dt>
                <dd>{detail.location || 'Chưa có địa điểm'}</dd>
              </dl>
            </div>
          </section>

          <section>
            <h4><Users size={17} aria-hidden="true" /> Phân công nội bộ</h4>
            {staffing.length ? (
              <ul className="activity-review-staff-list">
                {staffing.map((row) => (
                  <li key={row.userId}>
                    <span>{row.assignmentKind === 'HOST' ? 'Host' : 'Staff'}</span>
                    <div>
                      <strong>{row.displayName || `#${row.userId}`}</strong>
                      <p>{actions.find((action) => action.clientId === row.actionClientId)?.name}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Chưa có phân công.</p>
            )}
          </section>

          <section>
            <h4><Wallet size={17} aria-hidden="true" /> Dự toán điểm thô</h4>
            {detail.rawBudget != null && (
              <div className="activity-review-budget">
                <strong>{rawPointFormat.format(detail.rawBudget)}</strong>
                <Link to="/ctsv/clubs?view=bonus">Kiểm tra quỹ điểm CLB</Link>
              </div>
            )}
            <p>
              {detail.scoringStatus === 'DEFERRED_BY_PRODUCT_OWNER'
                ? 'Tạm hoãn tính điểm. Duyệt kế hoạch sẽ chưa cấp XP.'
                : 'Xem chính sách nguồn trước khi xử lý điểm.'}
            </p>
          </section>
        </div>
        {children}
      </div>
    </>
  );
}
