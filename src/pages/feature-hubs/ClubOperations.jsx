import { useState } from 'react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import { Button, Field, Panel } from '../../components/ui/index.js';
import { WorkflowBody } from '../../components/workflow/workflow-primitives/WorkflowPrimitives.jsx';
import { OperationState } from '../../components/operations/operation-state/OperationState.jsx';
import ClubContinuityPanel from '../club-detail/ClubContinuityPanel.jsx';
import RawFundingPanel from './RawFundingPanel.jsx';
import { clubDirectoryParams } from '../../utils/club-scope.js';

export default function ClubOperations({ mode }) {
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
    <Panel title={mode === 'funding' ? 'Quỹ điểm thô CLB' : 'Chuyển kỳ & kế nhiệm CLB'}>
      <WorkflowBody>
        <OperationState {...clubs} onRetry={clubs.retry}>
          <Field label="Câu lạc bộ">
            <select value={clubId} onChange={(e) => setClubId(e.target.value)}>
              <option value="">Chọn câu lạc bộ</option>
              {rows.map((club) => (
                <option key={club.id} value={club.id}>
                  {club.name}
                </option>
              ))}
            </select>
          </Field>
          {!Array.isArray(clubs.data) && (
            <nav className="workflow-actions" aria-label="Trang danh sách CLB">
              <Button
                disabled={page === 1}
                onClick={() => {
                  setClubId('');
                  setPage(page - 1);
                }}
              >
                Trước
              </Button>
              <span>Trang {page}</span>
              <Button
                disabled={total != null ? page * 20 >= total : rows.length < 20}
                onClick={() => {
                  setClubId('');
                  setPage(page + 1);
                }}
              >
                Sau
              </Button>
            </nav>
          )}
        </OperationState>
        {clubId && (
          <OperationState {...profile} onRetry={profile.retry}>
            {profile.data &&
              (mode === 'funding' ? (
                <RawFundingPanel key={clubId} clubId={clubId} />
              ) : (
                <ClubContinuityPanel
                  key={clubId}
                  clubId={clubId}
                  club={profile.data}
                  onChanged={profile.retry}
                />
              ))}
          </OperationState>
        )}
      </WorkflowBody>
    </Panel>
  );
}
