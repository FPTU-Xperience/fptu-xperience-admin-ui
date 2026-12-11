import { ChevronRight } from 'lucide-react';
import { Button } from '../../components/ui/index.js';
import { statusLabel } from '../../utils/format.js';

export default function ActivityPlanList({ rows, clubs, selectedId, openingId, busy, onOpen }) {
  const clubNames = new Map(clubs.map((club) => [String(club.id), club.name]));

  return (
    <table className="activity-plan-table" aria-label="Danh sách kế hoạch hoạt động CLB">
      <thead>
        <tr>
          <th scope="col">Kế hoạch hoạt động</th>
          <th scope="col">Câu lạc bộ</th>
          <th scope="col">Trạng thái</th>
          <th scope="col">Thao tác</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const title = row.title || `Hồ sơ #${row.id}`;
          const reference = row.activityId ? `Hoạt động #${row.activityId}` : `Hồ sơ #${row.id}`;
          const clubName = clubNames.get(String(row.clubId)) || `CLB #${row.clubId}`;
          const opening = openingId === row.id;
          return (
            <tr key={row.id} data-selected={selectedId === row.id}>
              <th scope="row" className="activity-plan-record">
                <span>{title}</span>
                {title !== reference && <small>{reference}</small>}
              </th>
              <td className="activity-plan-club">{clubName}</td>
              <td className="activity-plan-status">
                <span className="activity-review-status" data-status={row.status}>
                  {row.status === 'SUBMITTED' ? 'Chờ CTSV duyệt' : statusLabel(row.status)}
                </span>
              </td>
              <td className="activity-plan-action">
                <Button
                  type="button"
                  disabled={busy}
                  busy={opening}
                  aria-label={`Xem hồ sơ · ${title} · ${reference}`}
                  onClick={(event) => onOpen(row.id, event.currentTarget)}
                >
                  <span>{opening ? 'Đang mở…' : 'Xem hồ sơ'}</span>
                  {!opening && <ChevronRight size={15} aria-hidden="true" />}
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
