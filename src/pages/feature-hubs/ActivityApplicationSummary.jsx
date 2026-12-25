import { CalendarDays, MapPin, TriangleAlert, Users, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { number, seasonLabel, statusLabel } from '../../utils/format.js';
import { activityDescription } from '../../utils/activity-description.js';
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

const effortLabels = {
  T1: 'T1 · Tối đa 2 giờ (10 điểm nền)',
  T2: 'T2 · Nửa ngày (25 điểm nền)',
  T3: 'T3 · 8–30 giờ (60 điểm nền)',
  T4: 'T4 · 30–100 giờ (150 điểm nền)',
  T5: 'T5 · Dự án cả kỳ (400 điểm nền)',
};
const roleLabels = {
  Participant: 'Người tham gia', Contributor: 'Người đóng góp', Product: 'Tạo sản phẩm', Organizer: 'Ban tổ chức', Leader: 'Chủ trì',
};
const pillarLabels = {
  Academic: 'Học tập', Research: 'Nghiên cứu', Global: 'Quốc tế', CultureSports: 'Thể thao & văn hóa', Community: 'Cộng đồng', Entrepreneurship: 'Khởi nghiệp',
};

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
          <div className="activity-review-title-line">
            <h3 id="activity-review-title">{detail.title || 'Hồ sơ hoạt động'}</h3>
            <span className="activity-reference">
              {detail.activityId ? `Hoạt động #${detail.activityId}` : `Hồ sơ #${detail.id}`}
            </span>
          </div>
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
                <dd>{activityDescription(detail.description) || 'Chưa có mô tả'}</dd>
              </div>
              <div>
                <dt>Mục tiêu</dt>
                <dd>
                  {detail.objectiveDetails?.length ? (
                    <ul>{detail.objectiveDetails.map(({ title, description }, index) => (
                      <li key={index}><strong>{title}</strong>{description && <div>{description}</div>}</li>
                    ))}</ul>
                  ) : detail.objectives?.length ? (
                    <ul>{detail.objectives.map((objective, index) => <li key={index}>{objective}</li>)}</ul>
                  ) : detail.objective?.trim() || 'Chưa có mục tiêu'}
                </dd>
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
                    {action.contributionRole && <span>{roleLabels[action.contributionRole] || action.contributionRole}</span>}
                    <span>{number(action.expectedPeople)} người</span>
                    {action.expectedOccurrencesPerPerson != null && <span>{number(action.expectedOccurrencesPerPerson)} lượt/người</span>}
                    {action.maxAwardsPerPerson != null && <span>Tối đa {number(action.maxAwardsPerPerson)} lượt/người</span>}
                    {action.maxAwardCount != null && <span>Tối đa {number(action.maxAwardCount)} lượt tổng cộng</span>}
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
            {detail.rawBudget != null ? (
              <>
                <div className="activity-review-budget">
                  <strong>{rawPointFormat.format(detail.rawBudget)} điểm thô</strong>
                  <Link to="/ctsv/clubs?view=bonus">Kiểm tra quỹ điểm CLB</Link>
                </div>
                <p>Quỹ trên được giữ khi duyệt kế hoạch.</p>
                {detail.fundingAttributes && (
                  <dl>
                    <div><dt>Mức công sức</dt><dd>{effortLabels[detail.fundingAttributes.tier] || detail.fundingAttributes.tier}</dd></div>
                    {detail.fundingAttributes.pillarWeights?.length > 0 && (
                      <div><dt>Trụ cột</dt><dd>{detail.fundingAttributes.pillarWeights.map(({ pillar, weight }) => `${pillarLabels[pillar] || pillar} (${rawPointFormat.format(weight * 100)}%)`).join(', ')}</dd></div>
                    )}
                  </dl>
                )}
                <p>Điểm thực tế được quyết toán sau khi tổng kết và kết quả đóng góp được duyệt.</p>
              </>
            ) : <p>Hồ sơ không đề xuất quỹ điểm.</p>}
            {detail.withoutXp ? (
              <p>Hoạt động không giữ quỹ hay cấp XP.</p>
            ) : (
              <p>
                {detail.scoringStatus === 'DEFERRED_BY_PRODUCT_OWNER'
                  ? 'Tạm hoãn tính điểm. Duyệt kế hoạch sẽ chưa cấp XP.'
                  : 'Xem chính sách nguồn trước khi xử lý điểm.'}
              </p>
            )}
          </section>
        </div>
        {children}
      </div>
    </>
  );
}
