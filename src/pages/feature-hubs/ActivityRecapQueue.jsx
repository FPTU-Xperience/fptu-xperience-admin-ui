import { useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { Badge, Button, Modal, Panel } from '../../components/ui/index.js';
import {
  OperationState,
  PageNavigation,
} from '../../components/operations/operation-state/OperationState.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import api from '../../services/api.js';
import ActivityClosingReportReview from './ActivityClosingReportReview.jsx';
import './ActivityRecapQueue.css';

const PAGE_SIZE = 5;
const statuses = {
  SUBMITTED: { label: 'Chờ duyệt', tone: 'orange' },
  RETURNED: { label: 'Cần chỉnh sửa', tone: 'red' },
  APPROVED: { label: 'Đã duyệt', tone: 'green' },
  FINALIZED: { label: 'Đã duyệt', tone: 'green' },
};
const submissionDate = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export default function ActivityRecapQueue() {
  const { user } = useAuth();
  const { season } = useWorkspace();
  if (!user?.id || !season) return null;
  return <RecapsForSemester key={`${user.id}:${season}`} season={season} />;
}

function RecapsForSemester({ season }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const params = new URLSearchParams({ semesterId: season, page, pageSize: PAGE_SIZE });
  const result = useOperationQuery(
    () => api.request(`/api/activities/closing-reports?${params}`),
    params.toString(),
  );
  const data = result.data;

  return (
    <Panel
      className="activity-recap-panel"
      title="Báo cáo kết thúc hoạt động"
      description="Báo cáo kết thúc đã nộp. Hồ sơ chờ duyệt được xếp đầu."
      action={
        <Button icon={RefreshCw} onClick={result.retry} disabled={result.loading}>
          Tải lại
        </Button>
      }
    >
      <OperationState loading={result.loading} error={result.error} onRetry={result.retry}>
        {data?.items?.length ? (
          <ul className="activity-recap-list">
            {data.items.map((item) => {
              const status = statuses[item.status];
              return (
                <li key={item.activityId} className="activity-recap-row">
                  <div>
                    <h3>{item.title}</h3>
                    <p>
                      {item.clubName} · Hoạt động #{item.activityId}
                    </p>
                  </div>
                  <div className="activity-recap-meta">
                    <Badge dot tone={status?.tone}>
                      {status?.label ?? item.status}
                    </Badge>
                    <time dateTime={item.submittedAtUtc}>
                      Nộp {submissionDate.format(new Date(item.submittedAtUtc))}
                    </time>
                  </div>
                  <Button
                    icon={ArrowRight}
                    aria-label={`Mở báo cáo · ${item.title} · Hoạt động #${item.activityId}`}
                    onClick={() => setSelected(item)}
                  >
                    Mở báo cáo
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="activity-recap-empty">Chưa có báo cáo kết thúc nào được nộp trong học kỳ này.</p>
        )}
        {data?.totalPages > 1 && (
          <PageNavigation
            page={data.page}
            totalPages={data.totalPages}
            total={data.totalItems}
            onChange={setPage}
          />
        )}
      </OperationState>
      {selected && (
        <Modal
          title={selected.title}
          description={`${selected.clubName} · Hoạt động #${selected.activityId}`}
          onClose={() => setSelected(null)}
          wide
        >
          <div className="activity-recap-review">
            <ActivityClosingReportReview
              activityId={selected.activityId}
              clubId={selected.clubId}
              semesterId={season}
              onReviewed={result.retry}
            />
          </div>
        </Modal>
      )}
    </Panel>
  );
}
