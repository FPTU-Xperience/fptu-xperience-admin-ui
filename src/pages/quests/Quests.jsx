import { questLabel } from './quest-contract.js';
import './Quests.css';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCallback, useEffect, useState } from 'react';
import QuestCriteriaEditor from './QuestCriteriaEditor.jsx';
import { questPayload, mapQuest } from './quest-contract.js';
import {
  Check,
  Clock3,
  Leaf,
  Pause,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Target,
  UsersRound,
} from 'lucide-react';
import api from '../../services/api.js';
import { date, seasonLabel } from '../../utils/format.js';
import { useAction } from '../../hooks/useAction.js';
import { Badge, Button, Empty, Field, Modal, PageHeader, Tabs } from '../../components/ui/index.js';

export function Quests() {
  const run = useAction();
  const { season } = useWorkspace();
  const { user } = useAuth();

  // Data state
  const [quests, setQuests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // UI state
  const [tab, setTab] = useState('all');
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

  // Filter by season and tab
  const filtered = quests.filter(
    (q) => (!season || q.season === season) && (tab === 'all' || q.status === tab),
  );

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
        eyebrow="MỞ THÊM CƠ HỘI TRẢI NGHIỆM"
        title="Nhiệm vụ & chiến dịch"
        description="Tạo động lực để sinh viên chủ động khám phá, đóng góp và kết nối."
      >
        <Button variant="primary" icon={Plus} disabled={!season} onClick={() => setEdit({})}>
          Tạo nhiệm vụ
        </Button>
      </PageHeader>

      {/* Quest Hero Banner */}
      <div className="quests-content">
        <div>
          <div className="quests-content-2">TỪ MỘT NHIỆM VỤ NHỎ</div>
          <h2 className="quests-heading">Đến những thay đổi có ý nghĩa.</h2>
          <p className="quests-description">
            Nhiệm vụ toàn trường giúp sinh viên tìm thấy một lý do để bắt đầu.
          </p>
        </div>
        <Target size={85} strokeWidth={1} className="quests-target" />
      </div>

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
        <Tabs
          active={tab}
          onChange={setTab}
          items={[
            { id: 'all', label: 'Tất cả', count: loading || error ? undefined : quests.length },
            {
              id: 'published',
              label: 'Đã công bố',
              count: loading || error ? undefined : quests.filter((q) => q.status === 'published').length,
            },
            { id: 'draft', label: 'Bản nháp' },
            { id: 'paused', label: 'Tạm dừng' },
          ]}
        />
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="quests-content-5">
          <div className="quests-content-6" />
          Đang tải nhiệm vụ...
        </div>
      ) : error ? null : filtered.length ? (
        /* Quest Grid */
        <div className="quests-content-7">
          {filtered.map((q) => {
            const Icon = q.icon === 'leaf' ? Leaf : Sparkles;
            const artColors = {
              sparkles: { bg: 'quests-bg', text: 'quests-text-2' },
              leaf: { bg: 'quests-bg-2', text: 'quests-text-3' },
            };
            const art = artColors[q.icon] || artColors.sparkles;
            const pct = Math.min((q.joined / Math.max(1, q.target)) * 100, 100);

            return (
              <article key={q.id} className="quests-card">
                {/* Quest Art */}
                <div className={`quests-content-8 ${art.bg} ${art.text} quests-content-9`}>
                  {/* Decorative circles */}
                  <div className="quests-content-10">
                    <div className="quests-content-11" />
                    <div className="quests-content-12" />
                  </div>
                  <Icon size={54} strokeWidth={1.3} />
                  <Badge
                    tone={q.status === 'published' ? 'green' : 'neutral'}
                    className="quests-badge"
                  >
                    {q.status === 'published'
                      ? 'Đã công bố'
                      : q.status === 'draft'
                        ? 'Bản nháp'
                        : 'Tạm dừng'}
                  </Badge>
                  <span className="quests-text-4">
                    <Sparkles size={14} />
                    Điểm từ đóng góp đã xác minh
                  </span>
                </div>

                {/* Quest Content */}
                <div className="quests-content-13">
                  <div className="quests-content-14">
                    {questLabel(q.category)} · {questLabel(q.kind)}
                  </div>
                  <h2 className="quests-heading-2">{q.name}</h2>
                  <p className="quests-description-2">{q.description || 'Chưa có mô tả'}</p>

                  <div className="quests-content-15">
                    <UsersRound size={15} />
                    {questLabel(q.scope)}
                  </div>
                  <div className="quests-content-16">
                    <Clock3 size={15} />
                    {q.deadline ? `Đến ${date(q.deadline)}` : 'Không có hạn'}
                  </div>

                  {/* Progress */}
                  <div className="quests-content-17">
                    <span>
                      {q.joined} / {q.target} lượt đăng ký
                    </span>
                    <b className="quests-b">{Math.round(pct)}%</b>
                  </div>
                  <div className="quests-content-18">
                    <i className="quests-indicator" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="quests-description-3">{q.completed} lượt hoàn thành đã xác thực</p>

                  {/* Actions */}
                  <div className="quests-content-19">
                    <Button icon={Pencil} onClick={() => setEdit(q)} className="quests-button-2">
                      Chỉnh sửa
                    </Button>
                    <Button
                      icon={q.status === 'published' ? Pause : Send}
                      variant={q.status === 'published' ? 'secondary' : 'primary'}
                      onClick={() => changeStatus(q)}
                      className="quests-button-2"
                    >
                      {q.status === 'published' ? 'Tạm dừng' : 'Công bố'}
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title="Chưa có nhiệm vụ trong nhóm này"
          description="Tạo nhiệm vụ đầu tiên cho học kỳ đang xem."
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
      title={quest.id ? 'Chỉnh sửa nhiệm vụ' : 'Tạo nhiệm vụ toàn trường'}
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
                {[...new Set([form.category, 'Khám phá', 'Công nghệ', 'Nghệ thuật', 'Thể thao', 'Tình nguyện'])].map((t) => (
                  <option key={t} value={t}>{questLabel(t)}</option>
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
          <Field label="Hạn hoàn thành *" hint={form.deadline ? 'Ngày đã chọn (ngày/tháng/năm) · ' + form.deadline.slice(0, 10).split('-').reverse().join('/') : 'Chọn ngày trên lịch. Định dạng ô ngày theo trình duyệt.'}>
            <input lang="vi-VN" required type="date" disabled={quest.joined > 0} {...bind('deadline')} />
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
