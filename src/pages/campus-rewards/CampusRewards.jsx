import { useEffect, useRef, useState } from 'react';
import { Gift, Plus } from 'lucide-react';
import api from '../../services/api.js';
import { loadCampusActivities } from '../../services/campus-activities.js';
import { canonicalSemesterCode } from '../../utils/semesters.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { Button, Field, Modal } from '../../components/ui/index.js';
import './CampusRewards.css';
const kinds = { COLOR: 'Bảng màu', SHAPE: 'Hình trang trí', FRAME: 'Khung ảnh', BUNDLE: 'Bộ quà' };
const conditions = {
  ACTIVITY_ATTENDANCE: 'Điểm danh hoạt động đã xác minh',
  TAGGED_ATTENDANCE: 'Điểm danh hoạt động mang tag',
  QUEST_COMPLETED: 'Hoàn thành nhiệm vụ',
  CONTEST_RANK: 'Đạt thứ hạng Contest',
};
const states = { DRAFT: 'Bản nháp', PUBLISHED: 'Đang áp dụng', RETIRED: 'Đã ngừng trao' };
const initial = {
  label: '',
  description: '',
  kind: 'COLOR',
  condition: 'ACTIVITY_ATTENDANCE',
  activityId: '',
  questId: '',
  activityTag: '',
  fromRank: 1,
  toRank: 1,
  stock: '',
  palette: { background: '#fff4e8', secondary: '#fed7aa', accent: '#ea580c', ink: '#431407' },
  assetUrl: '',
  grantIds: [],
};
function Preview({ grants = [] }) {
  const color = grants.find((x) => x.kind === 'COLOR')?.definition;
  const shape = grants.find((x) => x.kind === 'SHAPE')?.definition.assetUrl;
  const frame = grants.find((x) => x.kind === 'FRAME')?.definition.assetUrl;
  return (
    <div
      className="campus-gift-preview"
      style={{ background: color?.background, color: color?.ink }}
    >
      {shape ? (
        <img src={shape} alt="Hình trang trí" />
      ) : frame ? (
        <img src={frame} alt="Khung ảnh" />
      ) : (
        <Gift size={42} style={{ color: color?.accent }} />
      )}
      {color && (
        <div className="campus-gift-swatches">
          {Object.values(color).map((value, i) => (
            <i key={i} style={{ background: value }} />
          ))}
        </div>
      )}
    </div>
  );
}
const pageItems = (value) => (Array.isArray(value) ? value : value?.items || []);
async function loadPages(path, params) {
  const rows = [];
  for (let page = 1; page <= 1000; page++) {
    const value = await api.get(path, { ...params, page, pageSize: 100 });
    rows.push(...pageItems(value));
    if (Array.isArray(value) || page >= value.totalPages) return rows;
    if (value.page !== page || !Number.isInteger(value.totalPages))
      throw new Error('Danh sách điều kiện chưa có phân trang hợp lệ.');
  }
  throw new Error('Danh sách điều kiện vượt giới hạn tải.');
}
export default function CampusRewards() {
  const { user } = useAuth();
  const systemAdmin = user?.roles?.includes('ADMIN') || user?.roles?.includes('SYSTEM_ADMIN');
  const { season } = useWorkspace();
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState(null),
    [history, setHistory] = useState(null),
    [busy, setBusy] = useState(false);
  const [bundleRows, setBundleRows] = useState([]);
  const [activities, setActivities] = useState([]),
    [quests, setQuests] = useState([]),
    [sourceError, setSourceError] = useState('');
  const lock = useRef(false);
  useEffect(() => {
    setPage(1);
    setEditor(null);
    setHistory(null);
  }, [season, user?.campusCode]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .get('/api/campus-rewards', {
        manage: true,
        semester: season,
        campusCode: user?.campusCode,
        search,
        page,
        pageSize: 12,
      })
      .then((value) => {
        if (!active) return;
        if (!Array.isArray(value) && !Array.isArray(value?.items))
          throw new Error('Không đọc được danh sách phần thưởng. Vui lòng tải lại.');
        setData(Array.isArray(value) ? { items: value, totalPages: 1 } : value);
      })
      .catch((e) => {
        if (active) {
          setData(null);
          setError(e.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [season, user?.campusCode, search, page, revision]);
  useEffect(() => {
    let active = true;
    setSourceError('');
    Promise.all([
      loadCampusActivities(api),
      loadPages('/api/quests', { semester: season, campusCode: user?.campusCode }),
    ])
      .then(([a, q]) => {
        if (active) {
          setActivities(
            a.filter(
              (x) =>
                !x.clubId && canonicalSemesterCode(x.semesterId) === canonicalSemesterCode(season),
            ),
          );
          setQuests(q);
        }
      })
      .catch((e) => {
        if (active) {
          setActivities([]);
          setQuests([]);
          setSourceError(e.message);
        }
      });
    return () => {
      active = false;
    };
  }, [season, user?.campusCode]);
  useEffect(() => {
    if (editor?.kind !== 'BUNDLE') return;
    let active = true;
    loadPages('/api/campus-rewards', { manage: true, campusCode: user?.campusCode })
      .then((rows) => {
        if (active) setBundleRows(rows);
      })
      .catch((e) => {
        if (active) {
          setBundleRows([]);
          setError(e.message);
        }
      });
    return () => {
      active = false;
    };
  }, [editor?.kind, user?.campusCode, revision]);
  const action = async (task) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
      setRevision((x) => x + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const set = (key, value) => setEditor((x) => ({ ...x, [key]: value }));
  const edit = (row) => {
    setError('');
    setEditor(
      row
        ? {
            ...initial,
            ...row,
            activityId: row.activityId || '',
            questId: row.questId || '',
            activityTag: row.activityTag || '',
            stock: row.stock ?? '',
            palette: row.grants.find((x) => x.kind === 'COLOR')?.definition || initial.palette,
            assetUrl:
              row.grants.find((x) => ['FRAME', 'SHAPE'].includes(x.kind))?.definition.assetUrl ||
              '',
            grantIds: row.grants.map((x) => x.cosmeticId),
          }
        : { ...initial, campusCode: user?.campusCode === 'GLOBAL' ? 'HAN' : user?.campusCode },
    );
  };
  const save = (event) => {
    event.preventDefault();
    action(async () => {
      let assetUrl = editor.assetUrl;
      if (editor.file) {
        const file = editor.file;
        if (
          !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
          !file.size ||
          file.size > 5242880
        )
          throw new Error('Chọn ảnh PNG, JPEG hoặc WebP tối đa 5 MB.');
        const intent = await api.post('/api/media/upload-intents', {
          kind: 'campus-reward',
          ownerId: String(user.id),
          contentType: file.type,
          sizeBytes: file.size,
        });
        const result = await fetch(intent.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        });
        if (!result.ok) throw new Error('Tải ảnh thất bại.');
        assetUrl = intent.publicUrl;
      }
      const body = {
        label: editor.label,
        description: editor.description,
        kind: editor.kind,
        campusCode: editor.campusCode || user.campusCode,
        semesterId: season,
        condition: editor.condition,
        activityId: ['ACTIVITY_ATTENDANCE', 'CONTEST_RANK'].includes(editor.condition) ? Number(editor.activityId) : null,
        ...(editor.condition === 'TAGGED_ATTENDANCE' ? { activityTag: editor.activityTag.trim() } : {}),
        questId: editor.condition === 'QUEST_COMPLETED' ? editor.questId : null,
        fromRank: editor.condition === 'CONTEST_RANK' ? Number(editor.fromRank) : null,
        toRank: editor.condition === 'CONTEST_RANK' ? Number(editor.toRank) : null,
        stock: editor.stock === '' ? null : Number(editor.stock),
        palette: editor.kind === 'COLOR' ? editor.palette : null,
        assetUrl: ['SHAPE', 'FRAME'].includes(editor.kind) ? assetUrl : null,
        grantIds: editor.kind === 'BUNDLE' ? editor.grantIds : null,
        expectedVersion: editor.version || null,
      };
      await api.request(`/api/campus-rewards${editor.id ? `/${editor.id}` : ''}`, {
        method: editor.id ? 'PATCH' : 'POST',
        body,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      });
      setEditor(null);
    });
  };
  const showHistory = (row) =>
    action(async () => {
      const value = await api.get(`/api/campus-rewards/${row.id}/grants`, {
        page: 1,
        pageSize: 20,
      });
      setHistory({ row, ...value });
    });
  const state = (row, status) =>
    action(() =>
      api.post(`/api/campus-rewards/${row.id}/status`, { expectedVersion: row.version, status }),
    );
  const bundleOptions = bundleRows
    .filter((row) => row.campusCode === editor?.campusCode)
    .flatMap((row) => row.grants)
    .filter(
      (x, i, a) =>
        ['COLOR', 'SHAPE'].includes(x.kind) &&
        a.findIndex((v) => v.cosmeticId === x.cosmeticId) === i,
    );
  return (
    <section className="campus-rewards">
      <div className="campus-rewards-toolbar">
        <div>
          <h2>Phần thưởng cấp trường</h2>
          <p>Quà được tự động trao vào kho vật phẩm sau khi hệ thống xác minh điều kiện.</p>
        </div>
        <Button variant="primary" icon={Plus} disabled={!season || busy} onClick={() => edit()}>
          Tạo phần thưởng
        </Button>
      </div>
      <Field label="Tìm phần thưởng">
        <input
          type="search"
          value={search}
          placeholder="Tên hoặc mô tả quà"
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Field>
      {error && (
        <p role="alert" className="campus-rewards-error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Đang tải phần thưởng…</p>
      ) : error ? null : !data?.items.length ? (
        <div className="campus-rewards-empty">
          <Gift size={32} />
          <h3>Chưa có phần thưởng</h3>
          <p>Tạo quà cho học kỳ đang chọn và gắn điều kiện trao tự động.</p>
        </div>
      ) : (
        <div className="campus-rewards-grid">
          {data.items.map((row) => (
            <article className="campus-gift" key={row.id}>
              <Preview grants={row.grants} />
              <div className="campus-gift-body">
                <div className="campus-gift-meta">
                  <span>{kinds[row.kind]}</span>
                  <span>{states[row.status]}</span>
                </div>
                <h3>{row.label}</h3>
                <p>{row.description}</p>
                <div className="campus-gift-condition">
                  <strong>{conditions[row.condition]}</strong>
                  <span>
                    {row.condition === 'TAGGED_ATTENDANCE'
                      ? `#${row.activityTag}`
                      : row.condition === 'CONTEST_RANK'
                        ? `Hạng ${row.fromRank}–${row.toRank} · Hoạt động #${row.activityId}`
                        : row.activityId
                        ? `Hoạt động #${row.activityId}`
                        : quests.find((q) => q.id === row.questId)?.title || 'Nhiệm vụ đã liên kết'}
                  </span>
                </div>
                <div className="campus-gift-stock">
                  <span>
                    Đã trao <strong>{row.granted}</strong>
                  </span>
                  <span>
                    {row.remaining === null
                      ? 'Không giới hạn'
                      : `Còn ${row.remaining} / ${row.stock}`}
                  </span>
                </div>
                <div className="campus-gift-actions">
                  {row.status === 'DRAFT' && (
                    <>
                      <Button disabled={busy} onClick={() => edit(row)}>
                        Chỉnh sửa
                      </Button>
                      <Button
                        variant="primary"
                        disabled={busy}
                        onClick={() => state(row, 'PUBLISHED')}
                      >
                        Áp dụng
                      </Button>
                    </>
                  )}
                  {row.status !== 'RETIRED' && (
                    <Button disabled={busy} onClick={() => state(row, 'RETIRED')}>
                      Ngừng trao
                    </Button>
                  )}
                  <Button disabled={busy} onClick={() => showHistory(row)}>
                    Lịch sử trao
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {data && data.totalPages > 1 && (
        <nav className="campus-rewards-pagination" aria-label="Trang phần thưởng">
          <Button disabled={page <= 1 || loading} onClick={() => setPage((x) => x - 1)}>
            Trước
          </Button>
          <span>
            {page} / {data.totalPages}
          </span>
          <Button
            disabled={page >= data.totalPages || loading}
            onClick={() => setPage((x) => x + 1)}
          >
            Sau
          </Button>
        </nav>
      )}
      {editor && (
        <Modal
          title={editor.id ? 'Chỉnh sửa phần thưởng' : 'Tạo phần thưởng cấp trường'}
          description={`Học kỳ ${season} · ${user?.campusCode}`}
          onClose={() => !busy && setEditor(null)}
          wide
        >
          <form className="campus-reward-form" onSubmit={save}>
            {error && (
              <p role="alert" className="campus-rewards-error">
                {error}
              </p>
            )}
            {systemAdmin && (
              <Field label="Cơ sở phát hành">
                <select
                  value={editor.campusCode}
                  onChange={(e) =>
                    setEditor((x) => ({
                      ...x,
                      campusCode: e.target.value,
                      activityId: '',
                      questId: '',
                      grantIds: [],
                    }))
                  }
                >
                  {Object.entries({
                    HAN: 'Hà Nội',
                    HCM: 'TP. Hồ Chí Minh',
                    DAN: 'Đà Nẵng',
                    CAN: 'Cần Thơ',
                    QNH: 'Quy Nhơn',
                    GLOBAL: 'Toàn trường',
                  }).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div className="campus-reward-form-grid">
              <Field label="Tên phần thưởng">
                <input
                  required
                  maxLength={80}
                  value={editor.label}
                  onChange={(e) => set('label', e.target.value)}
                />
              </Field>
              <Field label="Loại vật phẩm">
                <select
                  value={editor.kind}
                  onChange={(e) =>
                    setEditor((x) => ({ ...x, kind: e.target.value, file: null, grantIds: [] }))
                  }
                >
                  {Object.entries(kinds).map(([v, l]) => (
                    <option value={v} key={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Mô tả">
              <textarea
                rows={3}
                maxLength={2000}
                value={editor.description}
                onChange={(e) => set('description', e.target.value)}
              />
            </Field>
            {editor.kind === 'COLOR' ? (
              <div className="campus-reward-palette">
                {Object.entries({
                  background: 'Nền',
                  secondary: 'Màu phụ',
                  accent: 'Điểm nhấn',
                  ink: 'Chữ',
                }).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <input
                      type="color"
                      value={editor.palette[key]}
                      onChange={(e) => set('palette', { ...editor.palette, [key]: e.target.value })}
                    />
                  </Field>
                ))}
              </div>
            ) : editor.kind === 'BUNDLE' ? (
              <Field
                label="Vật phẩm trong bộ"
                hint="Chọn một bảng màu và một hình trang trí đã tạo tại cơ sở này."
              >
                <div className="campus-reward-bundle">
                  {bundleOptions.map((x) => (
                    <label key={x.cosmeticId}>
                      <input
                        type="checkbox"
                        checked={editor.grantIds.includes(x.cosmeticId)}
                        onChange={(e) =>
                          set(
                            'grantIds',
                            e.target.checked
                              ? [...editor.grantIds, x.cosmeticId]
                              : editor.grantIds.filter((id) => id !== x.cosmeticId),
                          )
                        }
                      />
                      {x.label} · {kinds[x.kind]}
                    </label>
                  ))}
                </div>
              </Field>
            ) : (
              <Field
                label="Ảnh vật phẩm"
                hint="PNG, JPEG hoặc WebP, tối đa 5 MB. Ảnh được kiểm tra trước khi lưu."
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  required={!editor.assetUrl}
                  onChange={(e) => set('file', e.target.files[0])}
                />
                {editor.assetUrl && (
                  <img className="campus-reward-upload" src={editor.assetUrl} alt="Ảnh hiện tại" />
                )}
              </Field>
            )}
            <hr />
            <h3>Điều kiện trao tự động</h3>
            <Field label="Trao khi">
              <select
                value={editor.condition}
                onChange={(e) =>
                  setEditor((x) => ({
                    ...x,
                    condition: e.target.value,
                    activityId: '',
                    questId: '',
                    activityTag: '',
                  }))
                }
              >
                {Object.entries(conditions).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            {sourceError && editor.condition !== 'TAGGED_ATTENDANCE' && <p role="alert">Không tải được điều kiện: {sourceError}</p>}
            {editor.condition === 'TAGGED_ATTENDANCE' ? (
              <Field label="Tag hoạt động" required hint="Dùng tên tag hiển thị trên hoạt động. Áp dụng cho cùng cơ sở và học kỳ.">
                <input required maxLength={41} value={editor.activityTag} placeholder="Ví dụ #thethao"
                  onChange={(e) => set('activityTag', e.target.value)} />
              </Field>
            ) : editor.condition === 'QUEST_COMPLETED' ? (
              <Field label="Nhiệm vụ">
                <select
                  required
                  value={editor.questId}
                  onChange={(e) => set('questId', e.target.value)}
                >
                  <option value="">Chọn nhiệm vụ</option>
                  {quests
                    .filter((q) => q.campusCode === 'GLOBAL' || q.campusCode === editor.campusCode)
                    .map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.title}
                      </option>
                    ))}
                </select>
              </Field>
            ) : (
              <Field label="Hoạt động cấp trường">
                <select
                  required
                  value={editor.activityId}
                  onChange={(e) => set('activityId', e.target.value)}
                >
                  <option value="">Chọn hoạt động</option>
                  {activities
                    .filter(
                      (a) => !a.organizerCampusCode || a.organizerCampusCode === editor.campusCode,
                    )
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} · #{a.id}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            {editor.condition === 'CONTEST_RANK' && (
              <div className="campus-reward-form-grid">
                <Field label="Từ hạng">
                  <input
                    required
                    type="number"
                    min="1"
                    max="100000"
                    value={editor.fromRank}
                    onChange={(e) => set('fromRank', e.target.value)}
                  />
                </Field>
                <Field label="Đến hạng">
                  <input
                    required
                    type="number"
                    min={editor.fromRank}
                    max="100000"
                    value={editor.toRank}
                    onChange={(e) => set('toRank', e.target.value)}
                  />
                </Field>
              </div>
            )}
            <Field
              label="Số lượng quà"
              hint="Để trống nếu không giới hạn. Mỗi sinh viên nhận tối đa một lần."
            >
              <input
                type="number"
                min="1"
                max="100000"
                value={editor.stock}
                onChange={(e) => set('stock', e.target.value)}
                placeholder="Không giới hạn"
              />
            </Field>
            <p className="campus-reward-note">
              {editor.condition === 'CONTEST_RANK'
                ? 'Hoạt động cần bật Contest. Hệ thống xét cả đồng hạng sau khi kết quả được chốt.'
                : editor.condition === 'ACTIVITY_ATTENDANCE' || editor.condition === 'TAGGED_ATTENDANCE'
                  ? 'Quà được trao sau khi điểm danh đã xác minh.'
                  : 'Hệ thống kiểm tra lại bằng chứng hoàn thành nhiệm vụ trước khi trao quà.'}{' '}
              Điều kiện được khóa khi áp dụng.
            </p>
            <div className="campus-gift-actions">
              <Button type="button" disabled={busy} onClick={() => setEditor(null)}>
                Hủy
              </Button>
              <Button type="submit" variant="primary" busy={busy}>
                Lưu bản nháp
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {history && (
        <Modal title={`Lịch sử trao · ${history.row.label}`} onClose={() => setHistory(null)} wide>
          {history.items.length ? (
            <div className="campus-reward-history">
              {history.items.map((x) => (
                <article key={x.id}>
                  <strong>{x.studentName || `Sinh viên #${x.userId}`}</strong>
                  <span>{new Date(x.awardedAt).toLocaleString('vi-VN')}</span>
                  <small>
                    {x.proof.rank
                      ? `Hạng ${x.proof.rank}`
                      : x.proof.verifiedAttendance
                        ? 'Điểm danh đã xác minh'
                        : 'Hoàn thành nhiệm vụ'}
                  </small>
                </article>
              ))}
            </div>
          ) : (
            <p>Chưa có lượt trao quà. Hệ thống tự kiểm tra điều kiện mỗi phút.</p>
          )}
          {history.totalPages > 1 && (
            <div className="campus-gift-actions">
              <Button
                disabled={busy || history.page <= 1}
                onClick={() =>
                  action(async () =>
                    setHistory({
                      ...history,
                      ...(await api.get(`/api/campus-rewards/${history.row.id}/grants`, {
                        page: history.page - 1,
                        pageSize: 20,
                      })),
                    }),
                  )
                }
              >
                Trước
              </Button>
              <span>
                {history.page} / {history.totalPages}
              </span>
              <Button
                disabled={busy || history.page >= history.totalPages}
                onClick={() =>
                  action(async () =>
                    setHistory({
                      ...history,
                      ...(await api.get(`/api/campus-rewards/${history.row.id}/grants`, {
                        page: history.page + 1,
                        pageSize: 20,
                      })),
                    }),
                  )
                }
              >
                Sau
              </Button>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}
