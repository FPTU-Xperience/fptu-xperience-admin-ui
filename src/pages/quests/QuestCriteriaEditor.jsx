import { useEffect, useState } from 'react';
import api from '../../services/api.js';
import { loadCampusActivities } from '../../services/campus-activities.js';
import { Field } from '../../components/ui/index.js';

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
            activities: activities.filter((row) => row.semesterId === season),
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
  return (
    <fieldset disabled={locked} className="quests-criteria">
      <legend>Tiêu chí hoàn thành đã xác minh</legend>
      {locked && <p>Đã có sinh viên tham gia; tiêu chí và hạn hoàn thành được khóa.</p>}
      {error && <p role="alert">{error}</p>}
      <Field label="Trụ cột">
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
      <Field label="Hoạt động cấp trường đủ điều kiện" className="quests-criteria-activities">
        <select
          multiple
          value={criteria.eligibleActivityIds.map(String)}
          onChange={(e) =>
            change(
              'eligibleActivityIds',
              [...e.target.selectedOptions].map((option) => Number(option.value)),
            )
          }
        >
          {options.activities.map((row) => (
            <option key={row.id} value={row.id}>
              #{row.id} · {row.title}
            </option>
          ))}
          {criteria.eligibleActivityIds
            .filter((id) => !options.activities.some((row) => row.id === id))
            .map((id) => (
              <option key={id} value={id}>
                Hoạt động #{id}
              </option>
            ))}
        </select>
      </Field>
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
