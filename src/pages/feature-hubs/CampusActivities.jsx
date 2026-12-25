import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ClipboardList, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, Send } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import { canonicalSemesterCode } from '../../utils/semesters.js';
import { seasonLabel } from '../../utils/format.js';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import api from '../../services/api.js';
import { loadCampusActivities } from '../../services/campus-activities.js';
import { Button, Field } from '../../components/ui/index.js';
import CertificateDefinitions from './CertificateDefinitions.jsx';
import CampusActivityOperations from './CampusActivityOperations.jsx';
import CampusActivityResources from './CampusActivityResources.jsx';
import ActivityFinalRoles from './ActivityFinalRoles.jsx';
import ActivityClosingReportReview from './ActivityClosingReportReview.jsx';
import ActivityPostponement from './ActivityPostponement.jsx';
import RawFundingPanel from './RawFundingPanel.jsx';
import ActivityXpSetup from './ActivityXpSetup.jsx';
import ClosingDutyXpReview from './ClosingDutyXpReview.jsx';
import CampusActivityTags, { campusActivityTagSelection } from './CampusActivityTags.jsx';
import ActivityContestPanel from '../../components/activity-contest/ActivityContestPanel.jsx';
import './CampusActivityDraft.css';

const base = '/api/activities/campus';
const utc = (value) => new Date(`${value}:00+07:00`).toISOString();
const local = (value) =>
  value ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16) : '';
const offerLabels = { PENDING: 'Đang chờ', ACCEPTED: 'Đã chấp nhận', REJECTED: 'Đã từ chối' };

export default function CampusActivities() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { season, setSeason } = useWorkspace();
  const linkedActivity = Number(searchParams.get('activity')) || null;
  const appliedLink = useRef(null);
  const fundingPanel = useRef(null);
  const opensFunding = searchParams.get('funding') === '1';
  const linkedReservation = searchParams.get('reservation');
  const clubQuery = useOperationQuery(
    () => api.clubs.list(clubDirectoryParams(user, { page: 1, pageSize: 100 })),
    `${user?.id}:${user?.campusCode}:campus-handover-clubs`,
  );
  const clubs = Array.isArray(clubQuery.data) ? clubQuery.data : clubQuery.data?.items || [];
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(() => Number(searchParams.get('activity')) || null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [draftError, setDraftError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [fundingRevision, setFundingRevision] = useState(0);
  const [publicationDraft, setPublicationDraft] = useState(null);
  const lock = useRef(false);
  const pending = useRef(null);
  const row = rows.find((item) => item.id === selected);
  const publishAt = publicationDraft?.version === row?.version ? publicationDraft?.value : local(row?.publishAtUtc);
  const reportPath =
    row && !row.clubId && !row.fundingReservationId && row.status === 'Completed'
      ? `${base}/${row.id}/report`
      : null;

  useEffect(() => {
    if (!opensFunding || !fundingPanel.current) return;
    fundingPanel.current.open = true;
    if (!linkedReservation) fundingPanel.current.querySelector('summary')?.focus();
  }, [opensFunding, linkedReservation]);

  useEffect(() => {
    let active = true;
    loadCampusActivities(api)
      .then((data) => {
        if (!Array.isArray(data)) throw new Error('Danh sách hoạt động cấp trường không hợp lệ.');
        const linked = data.find((item) => item.id === linkedActivity);
        if (active && linked && appliedLink.current !== linkedActivity) {
          appliedLink.current = linkedActivity;
          setSelected(linked.id);
          const linkedSeason = canonicalSemesterCode(linked.semesterId);
          if (linkedSeason && linkedSeason !== canonicalSemesterCode(season)) setSeason(linkedSeason);
        }
        if (active)
          setRows(
            data.filter(
              (item) => canonicalSemesterCode(item.semesterId) === canonicalSemesterCode(season),
            ),
          );
      })
      .catch((issue) => {
        if (active) setError(issue.message);
      });
    return () => {
      active = false;
    };
  }, [revision, season, linkedActivity, setSeason]);

  useEffect(() => {
    let active = true;
    setReport(null);
    if (reportPath)
      api
        .request(reportPath)
        .then((data) => {
          if (active) setReport(data.report);
        })
        .catch((issue) => {
          if (active) setError(issue.message);
        });
    return () => {
      active = false;
    };
  }, [reportPath]);

  const save = async (path, method, body, apply, onError = setError) => {
    if (lock.current) return;
    const fingerprint = JSON.stringify([path, method, body]);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await api.request(path, {
        method,
        body,
        headers: { 'Idempotency-Key': pending.current.key },
      });
      apply(saved);
    } catch (issue) {
      onError(issue.message);
      if (issue.status === 409) setRevision((value) => value + 1);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const updateRow = (saved) => {
    setRows((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
    setSelected(saved.id);
  };
  const draft =
    row && !row.clubId && row.publicationStatus === 'DRAFT' && row.handover?.status !== 'PENDING';
  const requiresFundingApproval = draft && row.rawBudget > 0 && !row.fundingReservationId;
  const canEditDraft = !row || (draft && !row.publishAtUtc && !row.fundingReservationId);
  const readTagSelection = (fields, onError = setError) => {
    try {
      return campusActivityTagSelection(fields);
    } catch (issue) {
      onError(issue.message);
      return null;
    }
  };

  return (
    <section className="activity-lifecycle-section campus-activity-workspace">
      <h3>Hoạt động do CTSV tạo</h3>
      {error && <p role="alert">{error}</p>}
      {clubQuery.error && (
        <p role="alert">Không tải được CLB nhận bàn giao: {clubQuery.error.message}</p>
      )}
      <div className="campus-activity-tools">
        <Field label="Hoạt động">
          <select
            value={selected ?? ''}
            disabled={busy}
            onChange={(event) => {
              setSelected(Number(event.target.value) || null);
              setDraftError('');
            }}
          >
            <option value="">Tạo hoạt động mới</option>
            {rows.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </Field>
        <Button
          type="button"
          icon={RefreshCw}
          disabled={busy}
          onClick={() => setRevision((value) => value + 1)}
        >
          Tải lại
        </Button>
      </div>
      <details id="campus-raw-funding" ref={fundingPanel}>
        <summary>Quỹ điểm chung của cơ sở</summary>
        <RawFundingPanel clubId={0} campus={opensFunding ? searchParams.get('campus') || undefined : undefined} followFundingLink={opensFunding} onChanged={() => setFundingRevision((value) => value + 1)} />
      </details>
      {canEditDraft && (
        <form
          className="campus-activity-draft"
          aria-labelledby="campus-activity-draft-title"
          key={row ? `${row.id}:${row.version}` : 'new'}
          onSubmit={(event) => {
            event.preventDefault();
            setDraftError('');
            const f = new FormData(event.currentTarget);
            const start = f.get('start');
            const end = f.get('end');
            if (!(end > start)) {
              setDraftError('Thời gian kết thúc phải sau thời gian bắt đầu.');
              return;
            }
            const tagSelection = readTagSelection(f, setDraftError);
            if (!tagSelection) return;
            save(
              row ? `${base}/${row.id}` : base,
              row ? 'PUT' : 'POST',
              {
                title: f.get('title'),
                description: f.get('description'),
                location: f.get('location'),
                semesterId: row?.semesterId || season,
                startTimeUtc: utc(start),
                endTimeUtc: utc(end),
                capacity: f.get('capacity') ? Number(f.get('capacity')) : null,
                expectedVersion: row?.version,
                rawBudget: f.get('rawBudget') ? Number(f.get('rawBudget')) : null,
                tagSelection,
              },
              updateRow,
              setDraftError,
            );
          }}
        >
          <header className="campus-draft-header">
            <h4 id="campus-activity-draft-title">
              {row ? 'Chỉnh sửa bản nháp' : 'Tạo hoạt động cấp trường'}
            </h4>
            <span>Trường có dấu * là bắt buộc</span>
          </header>
          <div className="campus-draft-grid">
            <section className="campus-draft-section">
              <h5><ClipboardList size={17} aria-hidden="true" /> Thông tin hoạt động</h5>
              <Field label="Tên hoạt động">
                <input name="title" required maxLength={200} defaultValue={row?.title} />
              </Field>
              <Field label="Mô tả">
                <textarea
                  name="description"
                  required
                  rows={4}
                  maxLength={2000}
                  defaultValue={row?.description}
                />
              </Field>
              <Field label="Địa điểm">
                <input name="location" required maxLength={200} defaultValue={row?.location} />
              </Field>
            </section>
            <section className="campus-draft-section campus-draft-schedule">
              <h5><CalendarDays size={17} aria-hidden="true" /> Lịch và quy mô</h5>
              <Field label="Học kỳ">
                <input readOnly value={seasonLabel(row?.semesterId || season)} />
              </Field>
              <div>
                <p className="campus-draft-timezone" id="campus-draft-timezone">Giờ Việt Nam (UTC+7)</p>
                <div className="campus-draft-pair">
                  <Field label="Bắt đầu">
                    <input
                      name="start"
                      type="datetime-local"
                      aria-describedby="campus-draft-timezone"
                      required
                      defaultValue={local(row?.startTimeUtc)}
                    />
                  </Field>
                  <Field label="Kết thúc">
                    <input
                      name="end"
                      type="datetime-local"
                      aria-describedby="campus-draft-timezone"
                      required
                      defaultValue={local(row?.endTimeUtc)}
                    />
                  </Field>
                </div>
              </div>
              <div className="campus-draft-pair">
                <Field label="Số chỗ" hint="Để trống nếu không giới hạn.">
                  <input
                    name="capacity"
                    type="number"
                    min={1}
                    max={100000}
                    defaultValue={row?.capacity ?? ''}
                  />
                </Field>
                <Field label="Dự toán điểm thô (XP)" hint="Để trống nếu không đề xuất quỹ. Có dự toán thì cần giữ quỹ trước khi công khai.">
                  <input
                    name="rawBudget"
                    type="number"
                    min="0.0001"
                    step="0.0001"
                    max="1000000000"
                    defaultValue={row?.rawBudget ?? ''}
                  />
                </Field>
              </div>
            </section>
          </div>
          <CampusActivityTags selection={row?.tagSelection} />
          <footer className="campus-draft-actions">
            {draftError && <p className="campus-draft-error" role="alert">{draftError}</p>}
            <Button type="submit" variant="primary" busy={busy}>
              {row ? 'Lưu bản nháp' : 'Tạo bản nháp'}
            </Button>
          </footer>
        </form>
      )}
      {row && !row.clubId && !canEditDraft && (
        <form
          className="campus-activity-draft"
          key={`tags-${row.id}:${row.version}`}
          onSubmit={(event) => {
            event.preventDefault();
            const tagSelection = readTagSelection(new FormData(event.currentTarget));
            if (!tagSelection) return;
            save(
              `/api/activities/${row.id}/discovery-tags`,
              'PUT',
              { tagSelection, expectedVersion: row.version },
              (saved) => updateRow({ ...row, ...saved }),
            );
          }}
        >
          <CampusActivityTags selection={row.tagSelection} />
          <footer className="campus-draft-actions">
            <Button type="submit" variant="primary" busy={busy}>
              Lưu thẻ
            </Button>
          </footer>
        </form>
      )}
      {row?.handover && (
        <p>
          Bàn giao cho {row.handover.clubName} · {offerLabels[row.handover.status]}
        </p>
      )}
      {row && (
        <CertificateDefinitions
          key={row.id}
          api={api}
          activityId={row.id}
          organization
          encode={(value) => value}
        />
      )}
      {row && (
        <ActivityXpSetup
          key={`xp-${row.id}`}
          activity={row}
          activityId={row.id}
          semester={row.semesterId}
          onSaved={updateRow}
        />
      )}
      {row && (
        <ActivityContestPanel
          key={`contest-${row.id}`}
          api={api}
          activityId={row.id}
          clubId={row.clubId}
        />
      )}
      {row && !row.clubId && (
        <CampusActivityResources key={`resources-${row.id}`} api={api} activityId={row.id} />
      )}
      {row && !row.clubId && (
        <CampusActivityOperations
          key={`operations-${row.id}-${row.version}`}
          api={api}
          activityId={row.id}
          encode={(value) => value}
        />
      )}
      {row && (row.clubId > 0 || row.fundingReservationId) && (
        <ActivityClosingReportReview
          key={`club-report-${row.id}`}
          activityId={row.id}
          clubId={row.clubId}
          semesterId={row.semesterId}
          funded={Boolean(row.fundingReservationId)}
          fundingRevision={fundingRevision}
        />
      )}
      {row && (
        <ActivityPostponement
          key={`postpone-${row.id}-${row.version}`}
          api={api}
          activityId={row.id}
          onChanged={(saved) => updateRow({ ...row, ...saved })}
        />
      )}
      {reportPath && (
        <ActivityFinalRoles
          key={`roles-${row.id}-${report?.version || 'pending'}`}
          api={api}
          activityId={row.id}
        />
      )}
      {row?.fundingReservationId && !row.clubId && (
        <ActivityFinalRoles key={`funded-roles-${row.id}`} api={api} activityId={row.id} />
      )}
      {requiresFundingApproval && (
        <Button
          type="button"
          disabled={busy || !row.policyVersion}
          onClick={() =>
            save(
              `${base}/${row.id}/funding-approval`,
              'POST',
              { expectedVersion: row.version },
              updateRow,
            )
          }
        >
          Duyệt mở và giữ quỹ điểm thô
        </Button>
      )}
      {draft && (
        <>
          {(!row.handover || row.handover.status === 'REJECTED') && !row.publishAtUtc && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const clubId = Number(new FormData(event.currentTarget).get('club'));
                save(
                  `${base}/${row.id}/handover`,
                  'POST',
                  { clubId, expectedVersion: row.version },
                  updateRow,
                );
              }}
            >
              <Field label="CLB chủ trì">
                <select name="club" required>
                  <option value="">Chọn CLB</option>
                  {clubs.map((club) => (
                    <option key={club.id} value={club.id}>
                      {club.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Button type="submit" disabled={busy}>
                Gửi đề nghị bàn giao
              </Button>
            </form>
          )}
          <form
            key={`publish-${row.version}`}
            className="activity-publication-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (requiresFundingApproval) return;
              const f = new FormData(event.currentTarget);
              save(
                `${base}/${row.id}/publish`,
                'POST',
                {
                  expectedVersion: row.version,
                  registrationOpensAt: utc(f.get('opens')),
                  registrationClosesAt: utc(f.get('closes')),
                  publishAtUtc: f.get('publishAt') ? utc(f.get('publishAt')) : null,
                },
                updateRow,
              );
            }}
          >
            <header className="activity-publication-heading">
              <CalendarClock size={20} aria-hidden="true" />
              <div><h4>Công khai hoạt động</h4><span>Giờ Việt Nam (UTC+7)</span></div>
            </header>
            <Field className="activity-publication-time" label="Hẹn công khai (tùy chọn)" hint="Để trống để công khai ngay.">
              <input
                name="publishAt"
                type="datetime-local"
                value={publishAt ?? ''}
                onChange={(event) => setPublicationDraft({ version: row.version, value: event.target.value })}
              />
            </Field>
            <Field label="Mở đăng ký">
              <input
                name="opens"
                type="datetime-local"
                required
                defaultValue={local(row.registrationOpensAt)}
              />
            </Field>
            <Field label="Đóng đăng ký">
              <input
                name="closes"
                type="datetime-local"
                required
                defaultValue={local(row.registrationClosesAt)}
              />
            </Field>
            <footer className="activity-publication-footer">
              {requiresFundingApproval && <p role="status">Duyệt và giữ quỹ điểm thô trước khi công khai hoạt động.</p>}
              <Button type="submit" variant="primary" icon={publishAt ? CalendarClock : Send} disabled={busy || requiresFundingApproval}>
                {publishAt ? 'Lưu lịch công khai' : 'Công khai ngay'}
              </Button>
            </footer>
          </form>
          {row.publishAtUtc && (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                save(
                  `${base}/${row.id}/cancel-publication`,
                  'POST',
                  { expectedVersion: row.version },
                  updateRow,
                )
              }
            >
              Hủy lịch công khai
            </Button>
          )}
        </>
      )}
      {reportPath && (
        <section className="activity-lifecycle-section">
          <h4>Báo cáo kết thúc</h4>
          {report ? (
            <p>
              {report.summary} · {report.status === 'FINALIZED' ? 'Đã chốt' : 'Bản nháp'}
            </p>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                save(
                  reportPath,
                  'POST',
                  { summary: new FormData(event.currentTarget).get('summary') },
                  setReport,
                );
              }}
            >
              <Field label="Tổng kết">
                <textarea name="summary" maxLength={4000} required />
              </Field>
              <Button type="submit" disabled={busy}>
                Tạo báo cáo kết thúc
              </Button>
            </form>
          )}
          {report?.status === 'DRAFT' && (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                save(
                  `${reportPath}/finalize`,
                  'POST',
                  { expectedVersion: report.version },
                  setReport,
                )
              }
            >
              Chốt báo cáo kết thúc
            </Button>
          )}
          {report?.status === 'FINALIZED' && <ClosingDutyXpReview activityId={row.id} />}
        </section>
      )}
    </section>
  );
}
