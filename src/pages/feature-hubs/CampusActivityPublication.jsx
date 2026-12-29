import { useState } from 'react';
import { CalendarClock, Send } from 'lucide-react';
import { Button, Field } from '../../components/ui/index.js';
import { campusLocalTime, campusRegistrationWindow, campusUtc } from './campus-activity-schedule.js';

export function RegistrationWindowFields({ activity, required, describedBy }) {
  return (
    <>
      <Field label="Mở đăng ký">
        <input name="opens" type="datetime-local" required={required}
          aria-describedby={describedBy} defaultValue={campusLocalTime(activity?.registrationOpensAt)} />
      </Field>
      <Field label="Đóng đăng ký">
        <input name="closes" type="datetime-local" required={required}
          aria-describedby={describedBy} defaultValue={campusLocalTime(activity?.registrationClosesAt)} />
      </Field>
    </>
  );
}

export default function CampusActivityPublication({
  activity, busy, canEditDraft, requiresFundingApproval, save, onSaved, onWindowSaved,
}) {
  const [publishAt, setPublishAt] = useState(campusLocalTime(activity.publishAtUtc));
  const [error, setError] = useState('');
  const path = `/api/activities/campus/${activity.id}`;

  function publish(event) {
    event.preventDefault();
    const savingWindow = event.nativeEvent.submitter?.value === 'save-window';
    if (savingWindow ? !canEditDraft : requiresFundingApproval) return;
    setError('');
    try {
      const fields = new FormData(event.currentTarget);
      const registrationWindow = campusRegistrationWindow(fields, activity.startTimeUtc, !savingWindow);
      if (savingWindow) {
        const { title, description, location, semesterId, startTimeUtc, endTimeUtc, capacity, version, rawBudget } = activity;
        save(path, 'PUT', { title, description, location, semesterId, startTimeUtc, endTimeUtc,
          capacity, rawBudget, expectedVersion: version, registrationWindow }, (saved) => {
          const sameInstant = (expected, actual) => expected === null ? actual == null : Date.parse(expected) === Date.parse(actual);
          if (!sameInstant(registrationWindow.opensAt, saved.registrationOpensAt)
            || !sameInstant(registrationWindow.closesAt, saved.registrationClosesAt)) {
            throw new Error('Máy chủ chưa xác nhận khung đăng ký đã lưu.');
          }
          onWindowSaved(saved);
        }, setError);
        return;
      }
      const { opensAt, closesAt } = registrationWindow;
      const publishAtUtc = publishAt ? campusUtc(publishAt) : null;
      const now = new Date().toISOString();
      if (publishAtUtc && publishAtUtc <= now) throw new Error('Chọn thời điểm công khai trong tương lai.');
      if (opensAt < (publishAtUtc || now)) throw new Error('Mở đăng ký phải từ thời điểm công khai trở đi.');
      save(`${path}/publish`, 'POST', {
        expectedVersion: activity.version, registrationOpensAt: opensAt, registrationClosesAt: closesAt, publishAtUtc,
      }, onSaved, setError);
    } catch (issue) {
      setError(issue.message);
    }
  }

  return (
    <>
      <form className="activity-publication-form" aria-label="Đăng ký và công khai" onSubmit={publish}>
        <header className="activity-publication-heading">
          <CalendarClock size={20} aria-hidden="true" />
          <div><h4>Đăng ký và công khai</h4><span id="campus-publication-timezone">Giờ Việt Nam (UTC+7)</span></div>
        </header>
        <Field className="activity-publication-time" label="Hẹn công khai (tùy chọn)" hint="Để trống để công khai ngay.">
          <input name="publishAt" type="datetime-local" value={publishAt}
            onChange={(event) => setPublishAt(event.target.value)} />
        </Field>
        <RegistrationWindowFields activity={activity} required={!canEditDraft} describedBy="campus-publication-timezone" />
        <footer className="activity-publication-footer">
          {error && <p role="alert">{error}</p>}
          {requiresFundingApproval && <p role="status">Duyệt và giữ quỹ điểm thô trước khi công khai hoạt động.</p>}
          {canEditDraft && <Button type="submit" value="save-window" disabled={busy}>Lưu khung đăng ký</Button>}
          <Button type="submit" value="publish" variant="primary" icon={publishAt ? CalendarClock : Send} disabled={busy || requiresFundingApproval}>
            {publishAt ? 'Lưu lịch công khai' : 'Công khai ngay'}
          </Button>
        </footer>
      </form>
      {activity.publishAtUtc && (
        <Button type="button" disabled={busy} onClick={() =>
          save(`${path}/cancel-publication`, 'POST', { expectedVersion: activity.version }, onSaved, setError)}>
          Hủy lịch công khai
        </Button>
      )}
    </>
  );
}
