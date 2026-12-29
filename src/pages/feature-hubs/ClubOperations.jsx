import { useState } from 'react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import { Button, Empty, Field, Panel } from '../../components/ui/index.js';
import { WorkflowBody } from '../../components/workflow/workflow-primitives/WorkflowPrimitives.jsx';
import { OperationState } from '../../components/operations/operation-state/OperationState.jsx';
import ClubContinuityPanel from '../club-detail/ClubContinuityPanel.jsx';
import { clubDirectoryParams } from '../../utils/club-scope.js';

export default function ClubOperations({ rolloverWorkspace = false }) {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [clubId, setClubId] = useState('');
  const clubs = useOperationQuery(async () => {
    const result = await api.clubs.list(clubDirectoryParams(user, { page, pageSize: 20 }));
    if (!Array.isArray(result) && !Array.isArray(result?.items))
      throw new Error('Danh sách CLB không hợp lệ.');
    return result;
  }, `${user.id}:operations-clubs:${page}`);
  const profile = useOperationQuery(
    () => (clubId ? api.clubs.getById(clubId) : null),
    `${user.id}:operations-club:${clubId}`,
  );
  const rows = Array.isArray(clubs.data) ? clubs.data : clubs.data?.items || [];
  const total = clubs.data?.totalItems ?? clubs.data?.total;
  return (
    <Panel
      title="Chuyển kỳ & kế nhiệm CLB"
      description={rolloverWorkspace
        ? 'Xem trước thay đổi về thành viên và lãnh đạo trước khi áp dụng cho từng CLB.'
        : undefined}
    >
      <WorkflowBody>
        <OperationState {...clubs} onRetry={clubs.retry}>
          {rolloverWorkspace && !rows.length && page === 1 ? (
            <Empty title="Chưa có câu lạc bộ" description="Không có CLB nào trong phạm vi bạn quản lý." />
          ) : (
            <div className={rolloverWorkspace ? 'semester-rollover-club-picker' : undefined}>
              <Field label="Câu lạc bộ">
                <select value={clubId} onChange={(e) => setClubId(e.target.value)}>
                  <option value="">Chọn câu lạc bộ</option>
                  {rows.map((club) => (
                    <option key={club.id} value={club.id}>{club.name}</option>
                  ))}
                </select>
              </Field>
              {!Array.isArray(clubs.data) && (
                <nav className="workflow-actions" aria-label="Trang danh sách CLB">
                  <Button disabled={page === 1} onClick={() => {
                    setClubId('');
                    setPage(page - 1);
                  }}>Trước</Button>
                  <span>Trang {page}</span>
                  <Button disabled={total != null ? page * 20 >= total : rows.length < 20} onClick={() => {
                    setClubId('');
                    setPage(page + 1);
                  }}>Sau</Button>
                </nav>
              )}
            </div>
          )}
        </OperationState>
        {rolloverWorkspace && !clubId && rows.length > 0 && (
          <p className="semester-rollover-club-note">Chọn một CLB để xem phương án và lịch sử chuyển kỳ.</p>
        )}
        {clubId && (
          <div className={rolloverWorkspace ? 'semester-rollover-club-detail' : undefined}>
            <OperationState {...profile} onRetry={profile.retry}>
              {profile.data && (
                <ClubContinuityPanel
                  key={clubId}
                  clubId={clubId}
                  club={profile.data}
                  onChanged={profile.retry}
                  embedded={rolloverWorkspace}
                />
              )}
            </OperationState>
          </div>
        )}
      </WorkflowBody>
    </Panel>
  );
}
