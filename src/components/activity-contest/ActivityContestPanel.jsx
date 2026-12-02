import ActivityContest, { useActivityContest } from './ActivityContest.jsx';

export default function ActivityContestPanel({ api, activityId, clubId }) {
  const contest = useActivityContest(api, activityId);
  return <ActivityContest api={api} activityId={activityId} clubId={clubId} contest={contest} settings />;
}
