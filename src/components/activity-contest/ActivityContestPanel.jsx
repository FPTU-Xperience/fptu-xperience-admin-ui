import ActivityContest, { useActivityContest } from './ActivityContest.jsx';

export default function ActivityContestPanel({ api, activityId, clubId, campusActivity }) {
  const contest = useActivityContest(api, activityId);
  return <ActivityContest api={api} activityId={activityId} clubId={clubId} campusActivity={campusActivity} contest={contest} settings />;
}
