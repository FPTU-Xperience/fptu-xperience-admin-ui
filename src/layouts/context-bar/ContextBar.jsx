import './ContextBar.css';
import { CalendarDays } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useFeatureView } from '../../components/workflow/feature-workspace/FeatureWorkspace.jsx';
import { featureTabs } from '../../routes/navigation.js';

export default function ContextBar({ admin, season, onSeasonChange }) {
  const { state, semesterStatus, retrySemesters } = useWorkspace();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const monitoringView = useFeatureView(featureTabs.monitoring);
  const schoolActivities = pathname === '/ctsv/activities' && params.get('view') === 'school';
  const pendingSchoolSeason = useRef(null);
  useEffect(() => {
    if (!schoolActivities) {
      pendingSchoolSeason.current = null;
      return;
    }
    if (params.has('activity') || !pendingSchoolSeason.current) return;
    const nextSeason = pendingSchoolSeason.current;
    pendingSchoolSeason.current = null;
    // Routes remount on a semester change. Wait until the linked activity has left the URL.
    onSeasonChange(nextSeason);
  }, [schoolActivities, params, onSeasonChange]);
  const changeSeason = (value) => {
    const engagement = pathname === '/ctsv/monitoring' && monitoringView === 'engagement';
    if (engagement && params.has('season')) {
      const next = new URLSearchParams(params);
      next.set('season', value);
      // Engagement applies the linked semester after the URL changes.
      setParams(next, { replace: true });
      return;
    }
    if (schoolActivities && params.has('activity')) {
      pendingSchoolSeason.current = value;
      const next = new URLSearchParams(params);
      next.delete('activity');
      setParams(next, { replace: true });
      return;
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
