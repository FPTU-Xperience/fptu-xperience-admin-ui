import { Link } from 'react-router-dom';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import api from '../../services/api.js';
import { Button, Panel } from '../../components/ui/index.js';
import { WorkflowBody, WorkflowTable } from '../../components/workflow/workflow-primitives/WorkflowPrimitives.jsx';

export default function ClubKpi() {
  const { user } = useAuth();
  const { season } = useWorkspace();
  const result = useOperationQuery(async () => {
    if (!season) return null;
    const [leaderboard, rules] = await Promise.all([api.kpis.leaderboard({ period: season }), api.kpis.rules()]);
    const clubIds = new Set();
    for (let page = 1; ; page++) {
      const directory = await api.clubs.list(clubDirectoryParams(user, { page, pageSize: 100 }));
      const items = Array.isArray(directory) ? directory : directory.items;
      for (const club of items) clubIds.add(Number(club.id ?? club.clubId));
      if (Array.isArray(directory) || !items.length || page * 100 >= (directory.total ?? directory.totalItems ?? 0)) break;
    }
    return { clubs: leaderboard.clubs.filter((club) => clubIds.has(club.clubId)), rules };
  }, `${user?.id}:${user?.campusCode}:${season}:club-kpi`);
  return (
    <Panel title="KPI câu lạc bộ" description="Điểm vận hành tổng hợp từ báo cáo của học kỳ đang xem.">
      <WorkflowBody>
        {!season && <p>Chọn học kỳ để xem KPI.</p>}
        {season && result.loading && <p role="status">Đang tải bảng KPI…</p>}
        {result.error && <><p role="alert">{result.error.message}</p><Button onClick={result.retry}>Thử lại</Button></>}
        {result.data?.clubs.length === 0 && <p>Chưa có dữ liệu KPI trong phạm vi này.</p>}
        {!!result.data?.clubs.length && (
          <WorkflowTable label="KPI câu lạc bộ" columns={['Câu lạc bộ', 'Điểm', 'Báo cáo duyệt', 'Hoạt động', 'Người tham gia', 'Từ chối', 'Quá hạn']}>
            {result.data.clubs.map((club) => (
              <tr key={club.clubId}>
                <td><Link to={`/ctsv/clubs/${club.clubId}`}>{club.clubName}</Link></td>
                <td>{club.points.toLocaleString('vi-VN')}</td><td>{club.approvedReports}</td>
                <td>{club.activities}</td><td>{club.participants}</td><td>{club.rejectedReports}</td><td>{club.overdueReports}</td>
              </tr>
            ))}
          </WorkflowTable>
        )}
        {!!result.data?.rules.length && <details><summary>Quy tắc tính điểm</summary><ul>{result.data.rules.map((rule) => <li key={rule.code}>{rule.name} · {rule.points > 0 ? '+' : ''}{rule.points}</li>)}</ul></details>}
      </WorkflowBody>
    </Panel>
  );
}
