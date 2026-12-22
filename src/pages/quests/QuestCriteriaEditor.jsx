import { useEffect, useState } from 'react';
import api from '../../services/api.js';
import { loadCampusActivities } from '../../services/campus-activities.js';
import { Field } from '../../components/ui/index.js';
import { canonicalSemesterCode } from '../../utils/semesters.js';

const pillars = [
  ['Academic', 'Học thuật'],
  ['Research', 'Nghiên cứu'],
  ['Community', 'Cộng đồng'],
  ['CultureSports', 'Văn hóa & thể thao'],
  ['Entrepreneurship', 'Khởi nghiệp'],
  ['Global', 'Hội nhập'],
];

export default function QuestCriteriaEditor({ season, value, onChange, locked }) {
  const [options, setOptions] = useState({ policies: [], activities: [] });
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    Promise.all([
      api.get(`/api/v1/semesters/${encodeURIComponent(season)}/approved-experience-policies`),
      loadCampusActivities(api),
    ])
      .then(([policies, activities]) => {
        if (active)
          setOptions({
            policies: policies.items,
            activities: activities.filter((row) => canonicalSemesterCode(row.semesterId) === canonicalSemesterCode(season)),
          });
      })
      .catch((issue) => {
        if (active) setError(issue.message);
      });
    return () => {
      active = false;
    };
  }, [season]);
  const criteria = value || {
    targetPillar: 'Academic',
    eligibleActivityIds: [],
    policyVersion: '',
    minimumVerifiedContributions: 1,
    minimumAllocatedPoints: 0,
    ruleVersion: 'LOW_AXIS_QUEST_V1',
  };
  const change = (key, next) => onChange({ ...criteria, [key]: next });
  const selected = criteria.eligibleActivityIds;
  const activityOptions = [...options.activities, ...selected.filter((id) => !options.activities.some((row) => row.id === id))
    .map((id) => ({ id, title: `Hoạt động đã lưu (#${id})` }))];
  return (
    <fieldset disabled={locked} className="quests-criteria">
      <legend>Tiêu chí hoàn thành đã xác minh</legend>
      {locked && <p>Đã có sinh viên tham gia; tiêu chí và hạn hoàn thành được khóa.</p>}
      {error && <p role="alert">{error}</p>}
      <Field label="Trụ cột dùng để tính điểm" hint="Hệ thống dùng trụ cột này để đối chiếu điểm từ các đóng góp đã xác minh.">
        <select
          value={criteria.targetPillar}
          onChange={(e) => change('targetPillar', e.target.value)}
        >
          {pillars.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Chính sách học kỳ đã duyệt">
        <select
          value={criteria.policyVersion}
          onChange={(e) => change('policyVersion', e.target.value)}
        >
          <option value="">Chọn chính sách đã duyệt</option>
          {options.policies.map((row) => (
            <option key={row.policyVersion} value={row.policyVersion}>
              {row.semesterId} · {row.policyVersion}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="quests-criteria-activities">
        <legend>Hoạt động cấp trường đủ điều kiện</legend>
        <span className="quests-selection-count" aria-live="polite">Đã chọn {selected.length} hoạt động</span>
        <div className="quests-activity-options">
          {activityOptions.map(({ id, title }) => (
            <label key={id}>
              <input type="checkbox" checked={selected.includes(id)} onChange={(event) => change('eligibleActivityIds',
                event.target.checked ? [...selected, id] : selected.filter((value) => value !== id))} />
              <span>{title}</span>
            </label>
          ))}
          {!activityOptions.length && <p>Chưa có hoạt động cấp trường trong học kỳ này.</p>}
        </div>
      </fieldset>
      <Field label="Số đóng góp tối thiểu">
        <input
          type="number"
          min="1"
          max="100"
          value={criteria.minimumVerifiedContributions}
          onChange={(e) => change('minimumVerifiedContributions', Number(e.target.value))}
        />
      </Field>
      <Field label="Điểm phân bổ tối thiểu">
        <input
          type="number"
          min="0"
          step="0.01"
          value={criteria.minimumAllocatedPoints}
          onChange={(e) => change('minimumAllocatedPoints', Number(e.target.value))}
        />
      </Field>
      <p>
        Cần chính sách đã duyệt và ít nhất một hoạt động phù hợp để công bố. Điểm được tính từ đóng
        góp nguồn, không cộng thêm lần nữa.
      </p>
    </fieldset>
  );
}
