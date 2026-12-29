import { useEffect, useRef, useState } from 'react';
import { contestAvailabilityMessage } from './contest-availability.js';
import './ActivityContest.css';

const labels = {
  ROUND_RESULT: 'Kết quả vòng thi',
  QUIZ_RESULT: 'Kết quả quiz',
  PRODUCT_REVIEW: 'Chấm sản phẩm',
  PENALTY: 'Điểm phạt',
};
const empty = {
  enabled: false,
  requiresAttendance: false,
  submissionUrl: '',
  attendancePoints: 0,
  verifiedActionPoints: 0,
  maxJudgePoints: 1000,
  prizes: [],
};
const number = (value) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(value);

export function useActivityContest(api, activityId, identity = '') {
  const [result, setResult] = useState({ data: null, error: '' });
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setResult({ data: null, error: '' });
    if (!activityId) return;
    api
      .request(`/api/activities/${activityId}/contest`)
      .then((data) => {
        if (
          typeof data?.enabled !== 'boolean' ||
          typeof data?.version !== 'string' ||
          (data.enabled && (!Array.isArray(data.standings) || !Array.isArray(data.prizes)))
        )
          throw new Error('Dữ liệu cuộc thi chưa đầy đủ.');
        if (active) setResult({ data, error: '' });
      })
      .catch((error) => {
        if (active) setResult({ data: null, error: error.message });
      });
    return () => {
      active = false;
    };
  }, [api, activityId, identity, attempt]);
  return { ...result, retry: () => retry((value) => value + 1) };
}

export default function ActivityContest({ api, activityId, clubId, campusActivity, contest, settings = false }) {
  const { data, error, retry } = contest;
  const [form, setForm] = useState(empty);
  const [catalog, setCatalog] = useState([]);
  const [catalogError, setCatalogError] = useState('');
  const [issue, setIssue] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('');
  const scoreCode = useRef(null);
  const lock = useRef(false),
    pending = useRef(null);
  useEffect(() => {
    if (data) setForm({ ...empty, ...data, prizes: data.prizes || [] });
  }, [data]);
  useEffect(() => {
    if (!selected) return;
    scoreCode.current?.focus();
    scoreCode.current?.closest('form')?.scrollIntoView({ block: 'center' });
  }, [selected]);
  useEffect(() => {
    let active = true;
    setCatalog([]);
    setCatalogError('');
    if (settings && data?.canManage && clubId)
      api
        .request(`/api/clubs/${clubId}/rewards?pageSize=100`)
        .then((value) => {
          if (!Array.isArray(value?.items)) throw new Error('Danh mục quà không hợp lệ.');
          if (active) setCatalog(value.items.filter((row) => row.status === 'PUBLISHED'));
        })
        .catch((error) => {
          if (active) setCatalogError(error.message);
        });
    return () => {
      active = false;
    };
  }, [api, clubId, settings, data?.canManage]);
  const save = async (method, suffix, body) => {
    if (lock.current) return;
    const text = JSON.stringify(body),
      fingerprint = `${method}:${suffix}:${text}`;
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    setIssue('');
    setNotice('');
    try {
      const saved = await api.request(`/api/activities/${activityId}/contest${suffix}`, {
        method,
        body,
        headers: { 'Idempotency-Key': pending.current.key },
      });
      if (Number(saved?.activityId) !== Number(activityId) || !saved.version)
        throw new Error('Chưa xác nhận được thay đổi của cuộc thi.');
      pending.current = null;
      setNotice(
        suffix
          ? 'Đã lưu kết quả có minh chứng. Cập nhật cùng loại và mã action sẽ thay thế điểm cũ, giữ lịch sử.'
          : 'Đã lưu cài đặt cuộc thi.',
      );
      retry();
    } catch (error) {
      setIssue(error.message);
      if (error.status === 409) retry();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (error)
    return (
      <section className="activity-contest">
        <p role="alert">Không tải được cuộc thi. {error}</p>
        <button type="button" onClick={retry}>
          Thử lại
        </button>
      </section>
    );
  if (!data) return settings ? <p role="status">Đang tải cuộc thi…</p> : null;
  if (!data.enabled && !settings) return null;
  const attendanceRequired = data.canSetContestType ? form.requiresAttendance : data.requiresAttendance !== false;
  const availabilityMessage = settings ? contestAvailabilityMessage(data, campusActivity) : '';
  return (
    <section
      className="activity-contest"
      aria-label={settings ? 'Cài đặt cuộc thi' : 'Bảng xếp hạng cuộc thi'}
    >
      <header>
        <div>
          <h2>{settings ? 'Cuộc thi' : 'Bảng xếp hạng'}</h2>
          <p>Điểm thi riêng cho hoạt động, không cộng vào XP hoặc trừ số dư ví.</p>
        </div>
        <button type="button" disabled={busy} onClick={retry}>
          Tải lại
        </button>
      </header>
      {(issue || catalogError) && <p role="alert">{issue || catalogError}</p>}
      {notice && <p role="status">{notice}</p>}
      {availabilityMessage && <p role="status">{availabilityMessage}</p>}
      {settings && data.canManage && (data.enabled || data.canSetContestType) && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save('PUT', '', {
              expectedVersion: data.version,
              enabled: form.enabled,
              attendancePoints: attendanceRequired ? Number(form.attendancePoints) : 0,
              verifiedActionPoints: Number(form.verifiedActionPoints),
              maxJudgePoints: Number(form.maxJudgePoints),
              prizes: form.prizes.map((p) => ({
                fromRank: Number(p.fromRank),
                toRank: Number(p.toRank),
                rewardId: p.rewardId,
              })),
              ...(data.canSetContestType ? {
                requiresAttendance: Boolean(form.requiresAttendance), submissionUrl: form.submissionUrl || '',
              } : {}),
            });
          }}
        >
          <fieldset disabled={busy || !data.canConfigure}>
            <legend>Thể lệ và quà tự động</legend>
            {data.canSetContestType && <label className="activity-contest-toggle">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              />{' '}
              Bật cuộc thi
            </label>}
            {form.enabled && (
              <>
                <p>Bảng xếp hạng hiển thị sau khi lưu. Thể lệ khóa khi đến giờ bắt đầu.</p>
                {data.canSetContestType && <div className="activity-contest-grid">
                  <label className="activity-contest-toggle">
                    <input type="checkbox" checked={Boolean(form.requiresAttendance)}
                      onChange={(event) => setForm({ ...form, requiresAttendance: event.target.checked })} />
                    Yêu cầu điểm danh
                  </label>
                  <label>Đường dẫn nộp bài (tùy chọn)
                    <input type="url" value={form.submissionUrl || ''} maxLength={1000}
                      onChange={(event) => setForm({ ...form, submissionUrl: event.target.value })} />
                  </label>
                </div>}
                <div className="activity-contest-grid">
                  {[
                    ['maxJudgePoints', 'Điểm tối đa mỗi action chấm thi'],
                    ...(attendanceRequired ? [['attendancePoints', 'Điểm thi mỗi phiên điểm danh (có thể để 0)']] : []),
                    ['verifiedActionPoints', 'Điểm mỗi action hoàn thành đã xác minh'],
                  ].map(([key, title]) => (
                    <label key={key}>
                      {title}
                      <input
                        type="number"
                        min={key === 'maxJudgePoints' ? 1 : 0}
                        max={key === 'maxJudgePoints' ? 100000 : 10000}
                        step="0.0001"
                        required
                        value={form[key]}
                        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <p>
                  Nên dùng kết quả vòng thi, quiz hoặc chấm sản phẩm làm điểm chính. Điểm
                  danh/action đã xác minh là điểm cộng tùy chọn; điểm phạt phải kèm lý do.
                </p>
                {Number(clubId) > 0 ? (
                  <>
                    <h3>Quà theo thứ hạng</h3>
                    {!catalog.length && (
                      <p>
                        Chưa có quà CLB đã công bố để chọn. Tạo và công bố quà trong mục Quà tặng
                        trước.
                      </p>
                    )}
                    {form.prizes.map((prize, index) => (
                      <div className="activity-contest-prize" key={index}>
                        <label>
                          Từ hạng
                          <input
                            type="number"
                            min="1"
                            max="100000"
                            required
                            value={prize.fromRank}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                prizes: form.prizes.map((p, i) =>
                                  i === index ? { ...p, fromRank: e.target.value } : p,
                                ),
                              })
                            }
                          />
                        </label>
                        <label>
                          Đến hạng
                          <input
                            type="number"
                            min={prize.fromRank || 1}
                            max="100000"
                            required
                            value={prize.toRank}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                prizes: form.prizes.map((p, i) =>
                                  i === index ? { ...p, toRank: e.target.value } : p,
                                ),
                              })
                            }
                          />
                        </label>
                        <label>
                          Quà trao tự động
                          <select
                            required
                            value={prize.rewardId}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                prizes: form.prizes.map((p, i) =>
                                  i === index ? { ...p, rewardId: e.target.value } : p,
                                ),
                              })
                            }
                          >
                            <option value="">Chọn quà</option>
                            {catalog.map((gift) => (
                              <option key={gift.id} value={gift.id}>
                                {gift.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setForm({ ...form, prizes: form.prizes.filter((_, i) => i !== index) })
                          }
                        >
                          Bỏ dải hạng
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={form.prizes.length >= 20 || !catalog.length}
                      onClick={() =>
                        setForm({
                          ...form,
                          prizes: [...form.prizes, { fromRank: '', toRank: '', rewardId: '' }],
                        })
                      }
                    >
                      Thêm quà theo hạng
                    </button>
                    <p>
                      Đồng điểm cùng hạng (1, 1, 3); mọi người cùng hạng nhận quà tương ứng. Quà
                      được cấp miễn phí sau khi hoạt động kết thúc và kết quả đã chốt.
                    </p>
                  </>
                ) : (
                  <section className="activity-contest-campus-rewards">
                    <h3>Quà cấp trường theo thứ hạng</h3>
                    <p>
                      Tạo phần thưởng cấp trường với điều kiện đạt thứ hạng tại hoạt động này. Hệ
                      thống trao vào kho vật phẩm sau khi chốt kết quả cuộc thi.
                    </p>
                    <a href="#/ctsv/activities?view=rewards">Quản lý phần thưởng cấp trường →</a>
                  </section>
                )}
              </>
            )}
            <button type="submit" disabled={!form.enabled && !data.enabled}>Lưu cuộc thi</button>
          </fieldset>
          {!data.canConfigure && (
            <p>Chỉ chỉnh được thể lệ trước giờ bắt đầu và trước khi chốt kết quả cuộc thi.</p>
          )}
        </form>
      )}
      {data.enabled && (
        <>
          <p role="status">
            {data.awardedAt
              ? 'Đã trao quà theo kết quả cuối cùng.'
              : data.finalizedAt
                ? 'Đã chốt kết quả · đang đồng bộ quà tự động.'
                : 'Kết quả tạm thời · tự chốt sau giờ kết thúc.'}
          </p>
          {data.pendingVerifications > 0 && (
            <p>Còn {data.pendingVerifications} action chờ xác minh trước khi chốt.</p>
          )}
          {!!data.prizes.length && (
            <ul className="activity-contest-prizes">
              {data.prizes.map((prize, i) => (
                <li key={i}>
                  Hạng {prize.fromRank}
                  {prize.toRank !== prize.fromRank ? `–${prize.toRank}` : ''}:{' '}
                  {prize.label ||
                    catalog.find((x) => x.id === prize.rewardId)?.label ||
                    'Quà đã cấu hình'}
                </li>
              ))}
            </ul>
          )}
          <div className="activity-contest-scroll">
            <table>
              <thead>
                <tr>
                  <th>Hạng</th>
                  <th>Người tham gia</th>
                  <th>Điểm thi</th>
                  {settings && data.canScore && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {data.standings.map((row) => (
                  <tr key={row.userId}>
                    <td>{row.rank || '—'}</td>
                    <td>{row.displayName}</td>
                    <td>{row.rank ? number(row.score) : 'Chưa có kết quả'}</td>
                    {settings && data.canScore && (
                      <td>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (selected === String(row.userId)) {
                              scoreCode.current?.focus();
                              scoreCode.current?.closest('form')?.scrollIntoView({ block: 'center' });
                            } else setSelected(String(row.userId));
                          }}
                        >
                          Chấm điểm
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {!data.standings.length && (
                  <tr>
                    <td colSpan={settings && data.canScore ? 4 : 3}>
                      Chưa có người đăng ký tham gia.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {settings && data.canScore && selected && (
            <form
              className="activity-contest-score"
              key={selected}
              onSubmit={(event) => {
                event.preventDefault();
                const fields = new FormData(event.currentTarget);
                save('POST', '/scores', {
                  expectedVersion: data.version,
                  userId: Number(selected),
                  actionKey: fields.get('actionKey'),
                  kind: fields.get('kind'),
                  score: Number(fields.get('score')),
                  reason: fields.get('reason'),
                  evidence: fields.get('evidence'),
                });
              }}
            >
              <fieldset disabled={busy}>
                <legend>
                  Chấm cho {data.standings.find((x) => String(x.userId) === selected)?.displayName}
                </legend>
                <p className="activity-contest-score-note">Dùng lại loại kết quả và mã lượt chấm để sửa điểm đã ghi. Lịch sử chỉnh sửa được lưu.</p>
                <div className="activity-contest-grid">
                  <label>
                    Loại kết quả
                    <select name="kind">
                      {Object.entries(labels).map(([key, title]) => (
                        <option key={key} value={key}>
                          {title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Mã lượt chấm
                    <input
                      ref={scoreCode}
                      name="actionKey"
                      maxLength="100"
                      required
                      placeholder="Ví dụ: vong-1 hoặc san-pham"
                    />
                  </label>
                  <label>
                    Điểm
                    <input
                      name="score"
                      type="number"
                      step="0.0001"
                      min={-data.maxJudgePoints}
                      max={data.maxJudgePoints}
                      required
                    />
                  </label>
                  <label className="activity-contest-score-evidence">
                    Minh chứng / kết quả nguồn
                    <input name="evidence" minLength="3" maxLength="1000" required />
                  </label>
                </div>
                <label>
                  Lý do / nhận xét
                  <textarea name="reason" minLength="5" maxLength="1000" required />
                </label>
                <footer>
                  <button type="submit">Xác nhận điểm thi</button>
                  <p>Nhập số âm khi chấm điểm phạt.</p>
                </footer>
              </fieldset>
            </form>
          )}
          {settings && data.scoreHistory?.length > 0 && (
            <details>
              <summary>Lịch sử chấm và sửa điểm</summary>
              <ul>
                {data.scoreHistory.map((row) => (
                  <li key={row.id}>
                    {labels[row.kind]} · {row.actionKey} · người tham gia #{row.userId} ·{' '}
                    {number(row.score)} · {row.reason} · {row.evidence}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
