import { useId } from 'react';
import { Tags } from 'lucide-react';
import { Field } from '../../components/ui/index.js';

const experiences = [
  ['Academic', 'Học tập'], ['Research', 'Nghiên cứu'], ['Global', 'Quốc tế'],
  ['CultureSports', 'Thể thao & văn hóa'], ['Community', 'Cộng đồng'],
  ['Entrepreneurship', 'Khởi nghiệp'], ['RealWorldWork', 'Thực chiến dự án (+1)'],
];
const categories = [
  ['', 'Hoạt động khác'], ['workshop', 'Workshop'], ['competition', 'Cuộc thi'], ['talk', 'Hội thảo'],
  ['volunteering', 'Tình nguyện'], ['networking', 'Giao lưu'], ['performance', 'Biểu diễn'], ['sports', 'Thể thao'],
];

export function campusActivityTagSelection(fields) {
  const custom = String(fields.get('discoveryCustom') || '').split(',')
    .map((value) => value.normalize().trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (custom.length > 10 || custom.some((value) => !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .&+#/_-]{0,39}$/u.test(value))
    || new Set(custom.map((value) => value.toUpperCase())).size !== custom.length) {
    throw new Error('Nhập tối đa 10 thẻ khác nhau, mỗi thẻ 1–40 ký tự. Phân cách bằng dấu phẩy.');
  }
  return {
    experience: fields.getAll('discoveryExperience'),
    activityCategory: fields.get('discoveryCategory') || null,
    custom,
  };
}

export default function CampusActivityTags({ selection }) {
  const experienceLabel = useId();

  return (
    <fieldset className="campus-draft-tags">
      <legend><Tags size={17} aria-hidden="true" /> Thẻ khám phá</legend>
      <div className="campus-draft-pair">
        <Field label="Thể loại hoạt động">
          <select name="discoveryCategory" defaultValue={selection?.activityCategory === 'other' ? '' : selection?.activityCategory ?? ''}>
            {categories.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </Field>
        <Field label="Thẻ tự thêm" hint="Phân cách bằng dấu phẩy.">
          <input name="discoveryCustom" maxLength={420} defaultValue={selection?.custom?.join(', ')} />
        </Field>
      </div>
      <div className="campus-draft-experience" role="group" aria-labelledby={experienceLabel}>
        <p id={experienceLabel}>Nhóm trải nghiệm</p>
        <div className="campus-draft-chips">
          {experiences.map(([code, label]) => (
            <label key={code}>
              <input
                type="checkbox"
                name="discoveryExperience"
                value={code}
                defaultChecked={selection?.experience?.includes(code)}
              />
              {label}
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
