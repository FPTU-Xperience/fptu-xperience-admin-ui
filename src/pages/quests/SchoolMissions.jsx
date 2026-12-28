import { useEffect, useId, useState } from 'react';
import { CalendarCheck, ChevronDown, Clock3, Gift, Plus, Search, Trophy } from 'lucide-react';
import { Badge, Button, Empty, Field, Modal } from '../../components/ui/index.js';
import api, { workflowRequest } from '../../services/api.js';
import CampusGiftPreview from '../campus-rewards/CampusGiftPreview.jsx';
import './SchoolMissions.css';

const endpoint = '/api/achievement-missions';
const ruleText = { ATTENDANCE: 'Tham gia hoạt động', TENURE: 'Thâm niên thành viên' };

function ActivityPicker({ semester, selected, onChange }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [options, setOptions] = useState(null);
  useEffect(() => {
    let active = true;
    api.get(endpoint + '/options', { semester, kind: 'activities', search: filter, page }).then(
      (data) => { if (active) setOptions(data); },
      () => { if (active) setOptions({ error: true }); },
    );
    return () => { active = false; };
  }, [semester, filter, page, revision]);

  function update(activity) {
    const exists = selected.some((item) => item.id === activity.id);
    if (exists) onChange(selected.filter((item) => item.id !== activity.id));
    else if (selected.length < 50) onChange([...selected, activity]);
  }

  return (
    <fieldset className="school-mission-picker">
      <legend>Hoạt động tính vào nhiệm vụ</legend>
      <div className="school-mission-actions">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={120}
          aria-label="Tìm hoạt động" placeholder="Tìm theo tên hoạt động"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (search.trim() !== filter || page !== 1) { setOptions(null); setPage(1); setFilter(search.trim()); }
            }
          }} />
        <Button type="button" icon={Search} onClick={() => {
          if (search.trim() !== filter || page !== 1) { setOptions(null); setPage(1); setFilter(search.trim()); }
        }}>Tìm</Button>
      </div>
      <p>{selected.length} / 50 hoạt động đã chọn</p>
      {selected.length > 0 && <ul className="school-mission-selection">{selected.map((item) => <li key={item.id}>
        <button type="button" onClick={() => update(item)} aria-label={'Bỏ chọn ' + item.title}>{item.title} <span aria-hidden="true">×</span></button>
      </li>)}</ul>}
      {!options ? <p role="status">Đang tải hoạt động…</p> : options.error ? <p role="alert">Chưa tải được hoạt động.{' '}
        <Button type="button" onClick={() => { setOptions(null); setRevision((n) => n + 1); }}>Thử lại</Button></p> :
        !options.items.length ? <p>Không có hoạt động cấp trường phù hợp trong học kỳ này.</p> :
        <div className="school-mission-options">{options.items.map((item) => {
          const checked = selected.some((activity) => activity.id === item.id);
          return <label key={item.id}><input type="checkbox" checked={checked} disabled={!checked && selected.length >= 50}
            onChange={() => update(item)} />{item.title}</label>;
        })}</div>}
      {(page > 1 || options?.hasMore) && <nav className="school-mission-actions" aria-label="Trang hoạt động">
        <Button type="button" disabled={page === 1} onClick={() => { setOptions(null); setPage(page - 1); }}>Trang trước</Button>
        <span>Trang {page}</span>
        <Button type="button" disabled={!options?.hasMore} onClick={() => { setOptions(null); setPage(page + 1); }}>Trang sau</Button>
      </nav>}
    </fieldset>
  );
}

function SchoolMissionForm({ semester, onClose, onCreated }) {
  const [kind, setKind] = useState('ATTENDANCE');
  const [selected, setSelected] = useState([]);
  const [data, setData] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = useId();
  const description = useId();
  const kindId = useId();
  const target = useId();
  const club = useId();
  const reward = useId();

  useEffect(() => {
    let active = true;
    api.get(endpoint + '/options', { semester }).then(
      (value) => { if (active) setData(value); },
      () => { if (active) setData({ error: true }); },
    );
    return () => { active = false; };
  }, [semester, revision]);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const count = Number(values.get('target'));
    if (kind === 'ATTENDANCE' && selected.length < count) {
      setError('Chọn số hoạt động ít nhất bằng mục tiêu.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await workflowRequest(endpoint, 'POST', {
        clubId: 0, semester, title: values.get('title').trim(), description: values.get('description').trim(),
        kind, target: count, rewardId: values.get('rewardId'),
        tenureClubId: kind === 'TENURE' ? Number(values.get('tenureClubId')) : null,
        activityIds: kind === 'ATTENDANCE' ? selected.map((item) => item.id).sort((a, b) => a - b) : [],
      });
      onCreated();
    } catch (err) {
      setError(err.message || 'Chưa công bố được nhiệm vụ.');
      setBusy(false);
    }
  }

  return <Modal title="Tạo nhiệm vụ cấp trường" onClose={(event) => {
    if (busy) event?.preventDefault();
    else onClose();
  }} wide>
    <div className="school-mission-modal-body">
      {!data ? <p role="status">Đang tải tùy chọn…</p> : data.error ? <p role="alert">Chưa tải được tùy chọn.{' '}
        <Button onClick={() => { setData(null); setRevision((n) => n + 1); }}>Thử lại</Button></p> :
        !data.rewards.length ? <p>Hãy công bố một phần quà cấp trường trước khi tạo nhiệm vụ.</p> :
        <form className="school-mission-form" onSubmit={save}>
          <Field label="Tên nhiệm vụ" required><input id={title} name="title" required maxLength={100} /></Field>
          <Field label="Mô tả"><textarea id={description} name="description" rows={3} maxLength={1000} /></Field>
          <div className="school-mission-fields">
            <Field label="Loại nhiệm vụ" required>
              <select id={kindId} value={kind} onChange={(e) => { setKind(e.target.value); setError(''); }}>
                {Object.entries(ruleText).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
            <Field label={kind === 'TENURE' ? 'Số tháng làm thành viên' : 'Số hoạt động cần tham gia'} required>
              <input id={target} name="target" key={kind} type="number" min={1} max={kind === 'TENURE' ? 120 : 50} required />
            </Field>
          </div>
          {kind === 'TENURE' ? <Field label="CLB được tính thâm niên" hint="Tính từ ngày CLB duyệt thành viên." required>
            <select id={club} name="tenureClubId" required defaultValue="">
              <option value="" disabled>Chọn CLB</option>
              {data.clubs.map((item) => <option key={item.clubId} value={item.clubId}>{item.clubName}</option>)}
            </select>
          </Field> : <ActivityPicker semester={semester} selected={selected} onChange={setSelected} />}
          <Field label="Mẫu quà cấp trường" hint="Mỗi sinh viên đạt mốc được tự động nhận quà một lần." required>
            <select id={reward} name="rewardId" required defaultValue="">
              <option value="" disabled>Chọn phần quà</option>
              {data.rewards.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </Field>
          {error && <p role="alert">{error}</p>}
          <div className="school-mission-actions school-mission-footer">
            <Button type="button" disabled={busy} onClick={onClose}>Hủy</Button>
            <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Đang công bố…' : 'Công bố nhiệm vụ'}</Button>
          </div>
        </form>}
    </div>
  </Modal>;
}

function SchoolMissionCard({ item, busy, onToggle }) {
  const tenure = item.kind === 'TENURE';
  const Icon = tenure ? Clock3 : CalendarCheck;
  const activities = item.activities ?? [];

  return (
    <article className="mission-admin-card">
      <div className="mission-admin-meta">
        <span><Icon size={16} aria-hidden="true" />{ruleText[item.kind]}</span>
        <Badge tone={item.published ? 'green' : 'neutral'}>{item.published ? 'Đang mở' : 'Tạm dừng'}</Badge>
      </div>
      <div className="mission-admin-copy">
        <h3>{item.title}</h3>
        {item.description && <p>{item.description}</p>}
        {item.tenureClubName && <p>CLB áp dụng · {item.tenureClubName}</p>}
      </div>
      <dl className="mission-admin-stats">
        <div><dt>Mục tiêu</dt><dd>{item.target} {tenure ? 'tháng' : 'hoạt động'}</dd></div>
        <div><dt>Đã nhận quà</dt><dd>{item.granted}</dd></div>
      </dl>
      <section className="mission-admin-reward" aria-label="Phần thưởng nhiệm vụ">
        <span><Gift size={16} aria-hidden="true" />{item.reward.label}</span>
        <CampusGiftPreview reward={item.reward} />
      </section>
      {activities.length > 0 && <details className="mission-admin-activities">
        <summary><CalendarCheck size={16} aria-hidden="true" /> Hoạt động được tính <span>{activities.length}</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <ul tabIndex={activities.length > 4 ? 0 : undefined} aria-label="Các hoạt động được tính vào nhiệm vụ">
          {activities.map((activity) => <li key={activity.id} title={activity.title}>{activity.title}</li>)}
        </ul>
      </details>}
      <footer className="mission-admin-actions">
        <Button disabled={busy} onClick={() => onToggle(item)}>{item.published ? 'Tạm dừng' : 'Mở lại'}</Button>
      </footer>
    </article>
  );
}

export default function SchoolMissions({ semester }) {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!semester) return undefined;
    let active = true;
    api.get(endpoint, { semester, manage: true, page }).then(
      (value) => { if (active) setData(value); },
      (err) => { if (active) setData({ error: err.message || 'Chưa tải được danh sách nhiệm vụ.' }); },
    );
    return () => { active = false; };
  }, [semester, page, revision]);

  const reload = () => { setData(null); setRevision((n) => n + 1); };

  async function toggle(item) {
    setBusy(true);
    setError('');
    try {
      await workflowRequest(endpoint + '/' + item.id + '/state', 'PATCH', { version: item.version, published: !item.published });
      reload();
    } catch (err) {
      setError(err.message || 'Chưa cập nhật được nhiệm vụ.');
    } finally { setBusy(false); }
  }

  return <section className="school-missions" aria-labelledby="school-missions-title">
    <header>
      <h2 id="school-missions-title"><Trophy size={21} aria-hidden="true" /> Nhiệm vụ tự động cấp trường</h2>
      <Button variant="primary" icon={Plus} disabled={!semester} onClick={() => setEditing(true)}>Tạo nhiệm vụ tự động</Button>
    </header>
    {error && <p role="alert">{error} <Button onClick={() => { setError(''); reload(); }}>Tải lại</Button></p>}
    {!semester ? <p>Chọn học kỳ để quản lý nhiệm vụ.</p> : !data ? <p role="status">Đang tải nhiệm vụ…</p> :
      data.error ? <p role="alert">{data.error} <Button onClick={reload}>Thử lại</Button></p> :
      !data.items.length ? <Empty title="Chưa có nhiệm vụ tự động" /> :
      <div className="mission-admin-grid">{data.items.map((item) => (
        <SchoolMissionCard key={item.id} item={item} busy={busy} onToggle={toggle} />
      ))}</div>}
    {(page > 1 || data?.hasMore) && <nav className="school-mission-actions school-mission-pagination" aria-label="Trang nhiệm vụ">
      <Button disabled={page === 1} onClick={() => { setData(null); setPage(page - 1); }}>Trang trước</Button>
      <span>Trang {page}</span>
      <Button disabled={!data?.hasMore} onClick={() => { setData(null); setPage(page + 1); }}>Trang sau</Button>
    </nav>}
    {editing && <SchoolMissionForm semester={semester} onClose={() => setEditing(false)}
      onCreated={() => { setEditing(false); setPage(1); reload(); }} />}
  </section>;
}
