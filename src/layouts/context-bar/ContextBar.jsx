import './ContextBar.css';
import { CalendarDays } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';

export default function ContextBar({ admin, season, onSeasonChange }) {
  const { state, semesterStatus, retrySemesters } = useWorkspace();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const changeSeason = (value) => {
    const activity = pathname === '/ctsv/activities' && params.get('view') === 'school';
    const engagement = pathname === '/ctsv/monitoring' && (!params.get('view') || params.get('view') === 'engagement');
    if (engagement && params.has('season')) {
      const next = new URLSearchParams(params);
      next.set('season', value);
      // Engagement applies the linked semester after the URL changes.
      setParams(next, { replace: true });
      return;
    }
    if (activity && params.has('activity')) {
      const next = new URLSearchParams(params);
      next.delete('activity');
      setParams(next, { replace: true });
    }
    onSeasonChange(value);
  };
  if (admin) return null;
  return (
    <div className="context-bar-content">
      {semesterStatus === 'error' ? (
        <div role="status" className="context-bar-content-2">
          Không thể tải học kỳ.
          <button type="button" className="context-bar-button" onClick={retrySemesters}>
            Thử lại
          </button>
        </div>
      ) : (
        <label className="context-bar-field" htmlFor="context-bar-season">
          <CalendarDays size={15} className="context-bar-calendar-days" aria-hidden="true" />
          <select
            id="context-bar-season"
            name="season"
            aria-label="Học kỳ đang xem"
            value={season}
            onChange={(event) => changeSeason(event.target.value)}
            disabled={semesterStatus !== 'ready'}
            className="context-bar-select"
          >
            {!state.seasons.length && (
              <option value="">
                {semesterStatus === 'loading' ? 'Đang tải học kỳ…' : 'Chưa có học kỳ'}
              </option>
            )}
            {state.seasons.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
