import './Quests.css';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCallback, useEffect, useState } from 'react';
import { useListQuery } from '../../hooks/useListQuery.js';
import QuestCriteriaEditor from './QuestCriteriaEditor.jsx';
import SchoolMissions from './SchoolMissions.jsx';
import { questPayload, mapQuest } from './quest-contract.js';
import {
  Check,
  Clock3,
  Gift,
  Pause,
  Pencil,
  Plus,
  Send,
  UsersRound,
} from 'lucide-react';
import api from '../../services/api.js';
import { loadRewardPages } from '../../services/campus-rewards.js';
import CampusGiftPreview from '../campus-rewards/CampusGiftPreview.jsx';
import { date, normalize, seasonLabel } from '../../utils/format.js';
import { useAction } from '../../hooks/useAction.js';
import { Badge, Button, Empty, Field, Modal, PageHeader, SearchBox, Tabs } from '../../components/ui/index.js';

export function Quests() {
  const run = useAction();
  const { season } = useWorkspace();
  const { user } = useAuth();

  // Data state
  const [quests, setQuests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [questRewards, setQuestRewards] = useState([]);

  // UI state
  const [tab, setTab] = useState('all');
  const { query, setQuery } = useListQuery({ query: '' }, 'quests_');
  const [edit, setEdit] = useState(null);

  // Fetch quests from API (using reports endpoint)
  const fetchQuests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = [];
      if (!season) {
        setQuests([]);
        return;
      }
      for (let page = 1; ; page++) {
        const response = await api.studentAffairs.quests.list({
          semester: season,
          campusCode: user?.campusCode,
          page,
          pageSize: 100,
        });
        if (!Array.isArray(response?.items)) throw new Error('Danh sách nhiệm vụ không hợp lệ.');
        data.push(...response.items);
        if (page >= response.totalPages) break;
      }
      // Filter to quests/campaigns or show all reports
      setQuests(data.map(mapQuest));
    } catch (err) {
      console.error('Failed to fetch quests:', err);
      setError(err.message || 'Không thể tải danh sách nhiệm vụ');
      setQuests([]);
    } finally {
      setLoading(false);
    }
  }, [season, user?.campusCode]);

  useEffect(() => {
    fetchQuests();
  }, [fetchQuests]);

  useEffect(() => {
    if (!season) return undefined;
    let active = true;
    setQuestRewards([]);
    loadRewardPages('/api/campus-rewards', { semester: season, campusCode: user?.campusCode, manage: true }).then(
      (rows) => { if (active) setQuestRewards(rows.filter((row) => row.condition === 'QUEST_COMPLETED' && row.status === 'PUBLISHED')); },
      () => { if (active) setQuestRewards(null); },
    );
    return () => { active = false; };
  }, [season, user?.campusCode]);

  const search = normalize(query);
  const searched = quests.filter(
    (quest) => (!season || quest.season === season)
      && [quest.name, quest.id].some((field) => normalize(field).includes(search)),
  );
  const filtered = searched.filter((quest) => tab === 'all' || quest.status === tab);

  async function changeStatus(quest) {
    const next = quest.status === 'published' ? 'paused' : 'published';
    await run(
      async () => {
        const saved = await api.studentAffairs.quests.updateStatus(quest.id, next);
        setQuests((prev) => prev.map((q) => (q.id === quest.id ? mapQuest(saved) : q)));
      },
      next === 'published' ? 'Đã công bố nhiệm vụ.' : 'Đã tạm dừng nhiệm vụ.',
    );
  }

  return (
    <>
      <PageHeader
        title="Nhiệm vụ & chiến dịch"
        description="Quản lý nhiệm vụ tự động và chiến dịch có đăng ký theo học kỳ."
      />

      <SchoolMissions key={season} semester={season} />

      <header className="quests-campaign-header">
        <h2>Chiến dịch có đăng ký</h2>
        <Button variant="primary" icon={Plus} disabled={!season} onClick={() => setEdit({})}>
          Tạo chiến dịch
        </Button>
      </header>

      {/* Error Banner */}
      {error && (
        <div className="quests-content-3">
          <span className="quests-text">⚠️</span>
          {error}
          <button className="quests-button" onClick={fetchQuests}>
            Thử lại
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="quests-content-4">
        <SearchBox
          value={query}
          onChange={(value) => setQuery(value, { replace: true })}
          label="Tìm nhiệm vụ"
          placeholder="Tìm tên hoặc mã nhiệm vụ…"
        />
        <Tabs
          active={tab}
          onChange={setTab}
          items={[
            { id: 'all', label: 'Tất cả', count: searched.length },
            {
              id: 'published',
              label: 'Đã công bố',
              count: searched.filter((q) => q.status === 'published').length,
            },
            { id: 'draft', label: 'Bản nháp' },
            { id: 'paused', label: 'Tạm dừng' },
          ]}
        />
      </div>
      {questRewards === null && <p className="mission-admin-notice" role="status">Chưa tải được phần thưởng chiến dịch.</p>}

      {/* Loading State */}
      {loading ? (
        <div className="quests-content-5">
          <div className="quests-content-6" />
          Đang tải nhiệm vụ...
        </div>
      ) : filtered.length ? (
        /* Quest Grid */
        <div className="mission-admin-grid">
          {filtered.map((q) => {
            const target = Math.max(1, q.target || 0);
            const joined = q.joined ?? 0;
            const rewards = questRewards?.filter((reward) => reward.questId === q.id) ?? [];

            return (
              <article key={q.id} className="mission-admin-card">
                <div className="mission-admin-meta">
                  <span><Clock3 size={16} aria-hidden="true" />{q.deadline ? `Hạn ${date(q.deadline)}` : 'Không có hạn'}</span>
                  <Badge tone={q.status === 'published' ? 'green' : 'neutral'}>
                    {q.status === 'published'
                      ? 'Đã công bố'
                      : q.status === 'draft'
                        ? 'Bản nháp'
                        : 'Tạm dừng'}
                  </Badge>
                </div>
                <div className="mission-admin-copy">
                  <h3>{q.name}</h3>
                  {q.description && <p>{q.description}</p>}
                  <p className="mission-admin-audience"><UsersRound size={15} aria-hidden="true" />{q.scope || q.category}</p>
                </div>
                <div className="mission-admin-progress">
                  <div><strong>{joined} / {target} lượt đăng ký</strong><span>{q.completed ?? 0} đã hoàn thành</span></div>
                  <progress max={target} value={Math.min(joined, target)} aria-label={`Lượt đăng ký cho ${q.name}`} />
                </div>
                {rewards.map((reward) => <section key={reward.id} className="mission-admin-reward" aria-label="Phần thưởng chiến dịch">
                  <span><Gift size={16} aria-hidden="true" />{reward.label}</span>
                  <CampusGiftPreview reward={reward} />
                </section>)}
                <footer className="mission-admin-actions">
                  <Button icon={Pencil} onClick={() => setEdit(q)}>Chỉnh sửa</Button>
                  <Button icon={q.status === 'published' ? Pause : Send}
                    variant={q.status === 'published' ? 'secondary' : 'primary'} onClick={() => changeStatus(q)}>
                    {q.status === 'published' ? 'Tạm dừng' : 'Công bố'}
                  </Button>
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title={search ? 'Không tìm thấy nhiệm vụ phù hợp' : 'Chưa có nhiệm vụ trong nhóm này'}
          description={search ? 'Thử từ khóa khác hoặc đổi trạng thái.' : 'Tạo nhiệm vụ đầu tiên cho học kỳ đang xem.'}
        />
      )}

      {edit && (
        <QuestForm
          quest={edit}
          season={season}
          onClose={() => setEdit(null)}
          onSave={(saved) => {
            if (edit.id) {
              setQuests((prev) => prev.map((q) => (q.id === saved.id ? saved : q)));
            } else {
              setQuests((prev) => [saved, ...prev]);
            }
            setEdit(null);
          }}
        />
      )}
    </>
  );
}

function QuestForm({ quest, season, onClose, onSave }) {
  const run = useAction();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'Khám phá',
    scope: 'Toàn bộ sinh viên',
    kind: 'Cá nhân',
    reward: 100,
    target: 50,
    deadline: '',
    icon: 'sparkles',
    ...quest,
  });

  const bind = (key) => ({
    name: key,
    value: form[key],
    onChange: (e) => {
      const value = e.target.value;
      setForm((current) => ({ ...current, [key]: value }));
    },
  });

  async function submit(e) {
    e.preventDefault();
    const submitted = { ...form, ...Object.fromEntries(new FormData(e.currentTarget)) };
    await run(async () => {
      setSaving(true);
      try {
        const payload = questPayload(submitted, quest, season);

        let saved;
        if (quest.id) {
          saved = await api.studentAffairs.quests.update(quest.id, payload);
        } else {
          saved = await api.studentAffairs.quests.create(payload);
        }

        const mapped = mapQuest(saved);
        onSave(mapped);
      } finally {
        setSaving(false);
      }
    }, 'Đã lưu nhiệm vụ. Bạn có thể công bố từ danh sách.');
  }

  return (
    <Modal
      wide
      title={quest.id ? 'Chỉnh sửa chiến dịch' : 'Tạo chiến dịch cấp trường'}
      description={`Học kỳ ${seasonLabel(season)} · Lưu bản nháp trước khi công bố.`}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="quests-content-20">
          <Field label="Tên nhiệm vụ *" className="quests-field">
            <input autoFocus required maxLength={100} {...bind('name')} />
          </Field>
          <Field label="Mô tả và điều kiện hoàn thành *" className="quests-field">
            <textarea required rows={3} maxLength={1000} {...bind('description')} />
          </Field>
          <Field label="Loại nhiệm vụ">
            <select {...bind('kind')}>
              {['Cá nhân', 'Theo nhóm', 'Chiến dịch'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Lĩnh vực giới thiệu" hint="Nhãn phân loại nội dung trong danh sách nhiệm vụ.">
            <select {...bind('category')}>
              {['Khám phá', 'Công nghệ', 'Nghệ thuật', 'Thể thao', 'Tình nguyện'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Đối tượng">
            <select {...bind('scope')}>
              <option>Toàn bộ sinh viên</option>
              <option>Sinh viên chưa tham gia CLB</option>
              <option>Tân sinh viên</option>
            </select>
          </Field>
          <p className="quests-editor-note">
            Nhiệm vụ ghi nhận đóng góp đã xác minh, không cộng thêm XP hay tự trao quà vật phẩm.
          </p>
          <Field label="Mục tiêu lượt đăng ký *" hint="Mốc để theo dõi tiến độ. Sinh viên vẫn có thể tham gia sau khi đạt mốc.">
            <input required type="number" min={1} max={10000} step={1} {...bind('target')} />
          </Field>
          <Field label="Hạn hoàn thành *">
            <input required type="date" disabled={quest.joined > 0} {...bind('deadline')} />
          </Field>
        </div>
        <QuestCriteriaEditor
          season={season}
          value={form.criteria}
          onChange={(criteria) => setForm((current) => ({ ...current, criteria }))}
          locked={quest.joined > 0}
        />
        <div className="quests-content-21">
          <Button type="button" onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" icon={Check} disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu nhiệm vụ'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
