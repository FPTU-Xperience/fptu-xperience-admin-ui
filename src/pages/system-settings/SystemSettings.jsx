import { vietnamDateTime } from '../../utils/format.js';
import { validSettings } from '../../utils/settings.js';
import './SystemSettings.css';
import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CalendarDays,
  Database,
  KeyRound,
  Save,
  ScrollText,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import api from '../../services/api.js';
import { useAction } from '../../hooks/useAction.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge, Button, Field, PageHeader, Panel, StatCard } from '../../components/ui/index.js';

function Toggle({ label, description, checked, onChange }) {
  return (
    <div className="system-settings-content">
      <div>
        <strong className="system-settings-value">{label}</strong>
        <p className="system-settings-description">{description}</p>
      </div>
      <button
        type="button"
        className={`system-settings-button ${checked ? 'system-settings-button-state-active' : 'system-settings-button-state-inactive'}`}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
      >
        <span
          className={`system-settings-text ${checked ? 'system-settings-text-state-active' : 'system-settings-text-state-inactive'}`}
        />
      </button>
    </div>
  );
}

// Default settings
const DEFAULT_SETTINGS = {
  googleDomain: 'fpt.edu.vn',
  timetableUrl: '',
  inAppNotifications: true,
  emailNotifications: true,
  digest: 'weekly',
  rateLimit: 100,
  retention: 365,
};

export function SystemSettings({ type, integrationSection = 'all', healthSection = 'all' }) {
  const run = useAction();
  const { isAdmin } = useAuth();
  const [form, setForm] = useState(DEFAULT_SETTINGS);
  const [capture, setCapture] = useState(null);
  const [savedCapture, setSavedCapture] = useState(null);
  const saveLock = useRef(false);
  const [saving, setSaving] = useState(false);

  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const current = result?.type === type && result.attempt === attempt ? result : null;
  const loading = !current;
  const loadError = current?.failed;
  const loaded = !loadError && current;
  const stats = loaded?.stats;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        if (type === 'health') {
          const stats = await api.admin.health.stats();
          if (!active) return;
          if (!stats || !['accounts', 'clubs', 'audit'].some((key) => Number.isFinite(stats[key])))
            throw new Error('Thiếu số liệu vận hành.');
          setResult({ type, attempt, stats, at: new Date().toISOString() });
          return;
        }
        const s = await api.admin.settings.get();
        if (!active) return;
        if (!validSettings(s)) throw new Error('Thiếu cấu hình.');
        setCapture(s.discoveryCapture ?? null);
        setSavedCapture(s.discoveryCapture ?? null);
        setForm(Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((key) => [key, s[key] ?? ''])));
        setResult({ type, attempt });
      } catch {
        if (active) setResult({ type, attempt, failed: true });
      }
    }
    load();
    return () => { active = false; };
  }, [type, attempt]);

  async function submit(e) {
    e.preventDefault();
    if (saveLock.current || !loaded || type === 'health') return;
    saveLock.current = true;
    setSaving(true);
    try {
      await run(async () => {
        const body = { ...form };
        if (isAdmin && type === 'settings' && capture && capture !== savedCapture) {
          const { version, clickEnabled, viewEnabled, viewSeconds, visiblePercent } = capture;
          body.discoveryCapture = { clickEnabled, viewEnabled, expectedVersion: version, viewSeconds: Number(viewSeconds),
            visiblePercent: Number(visiblePercent) };
        }
        const result = await api.admin.settings.update(body);
        if (result?.discoveryCapture) {
          setCapture(result.discoveryCapture);
          setSavedCapture(result.discoveryCapture);
        }
      }, 'Đã lưu cấu hình nền tảng.');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  const titles = {
    settings: ['Cấu hình nền tảng', 'Thiết lập thông báo và các tham số vận hành của hệ thống.'],
    integrations: [
      'Tích hợp hệ thống',
      'Chuẩn bị kết nối định danh trường học và thời khóa biểu sinh viên.',
    ],
    health: ['Tình trạng hệ thống', 'Theo dõi dữ liệu và trạng thái tích hợp các dịch vụ.'],
  };

  return (
    <>
      <PageHeader
        eyebrow="QUẢN TRỊ HỆ THỐNG"
        title={titles[type][0]}
        description={titles[type][1]}
      />

      {loadError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 p-4">
          {type === 'health' ? 'Không tải được số liệu vận hành.' : 'Không tải được cấu hình đầy đủ. Chức năng lưu tạm khóa.'}
          <Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>
        </div>
      )}
      {loading && <p role="status" className="p-4">Đang tải {type === 'health' ? 'số liệu vận hành' : 'cấu hình'}…</p>}
      {type === 'health' && loaded && healthSection !== 'connections' && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p>Tải số liệu lúc {vietnamDateTime(loaded.at)} (giờ Việt Nam)</p>
          <Button onClick={() => setAttempt((n) => n + 1)}>Tải lại số liệu</Button>
          <p className="w-full">Số tài khoản và CLB có thể là số liệu thay thế khi nguồn thống kê chưa sẵn sàng.</p>
        </div>
      )}
      {type === 'health' ? (
        <>
          {/* Stats Grid */}
          {loaded && healthSection !== 'connections' && (
            <div className="system-settings-content-2">
              <StatCard
                label="Tài khoản trong hệ thống"
                value={Number.isFinite(stats.accounts) ? stats.accounts : 'Chưa có số liệu'}
                icon={Users}
                note="Tài khoản đã đăng ký"
                tone="blue"
              />
              <StatCard
                label="Câu lạc bộ"
                value={Number.isFinite(stats.clubs) ? stats.clubs : 'Chưa có số liệu'}
                icon={Database}
                note="Câu lạc bộ đang hoạt động"
                tone="green"
              />
              <StatCard
                label="Sự kiện nhật ký"
                value={Number.isFinite(stats.audit) ? stats.audit : 'Chưa có số liệu'}
                icon={ScrollText}
                note="Các thay đổi đã ghi nhận"
              />
            </div>
          )}

          {/* Service List */}
          {healthSection !== 'overview' && (
            <Panel
              title="Trạng thái dịch vụ"
              description="Danh mục tích hợp. Chưa có kết quả kiểm tra trực tiếp hoặc thời điểm kiểm tra dịch vụ."
            >
              <div className="system-settings-content-3">
                {[
                  [Server, 'API Gateway', 'Cổng kết nối các microservice', '/api/health'],
                  [
                    KeyRound,
                    'Định danh trường học',
                    'Google / hệ thống SSO của trường',
                    '/api/auth/health',
                  ],
                  [
                    CalendarDays,
                    'Đồng bộ thời khóa biểu',
                    'Lọc hoạt động theo lịch học thực tế',
                    null,
                  ],
                  [
                    Activity,
                    'Tác vụ tính Xperience Point & chuyển học kỳ',
                    'Lịch chạy tác vụ và kết quả xử lý',
                    '/api/kpis/health',
                  ],
                  [
                    ShieldCheck,
                    'Kiểm tra toàn vẹn sổ cái',
                    'Kiểm chứng dữ liệu đóng góp',
                    '/api/reports/health',
                  ],
                ].map(([Icon, title, desc, healthEndpoint]) => (
                  <div key={title} className="system-settings-content-4">
                    <span className="system-settings-text-2">
                      <Icon size={22} />
                    </span>
                    <div className="system-settings-content-5">
                      <strong className="system-settings-value">{title}</strong>
                      <small className="system-settings-caption">{desc}</small>
                    </div>
                    <Badge tone="neutral">
                      {healthEndpoint ? 'Chưa kiểm tra' : 'Chưa xác minh tích hợp'}
                    </Badge>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </>
      ) : (
        loaded && <form onSubmit={submit}>
          {type === 'integrations' ? (
            /* Integrations Grid */
            <div className="system-settings-content-6">
              {/* Identity Panel */}
              {integrationSection !== 'timetable' && (
                <Panel
                  title="Định danh sinh viên"
                  description="Đăng nhập qua tài khoản thuộc hệ thống của trường."
                >
                  <div className="system-settings-content-7">
                    <div className="system-settings-content-8">
                      <span className="system-settings-text-3">
                        <KeyRound size={28} />
                      </span>
                      <Badge>Cấu hình định danh</Badge>
                    </div>
                    <Field
                      label="Tên miền email được phép"
                      hint="Chỉ nhập tên miền, ví dụ: fpt.edu.vn"
                    >
                      <input
                        placeholder="fpt.edu.vn"
                        pattern="[A-Za-z0-9.-]+\.[A-Za-z]{2,}"
                        maxLength={253}
                        value={form.googleDomain}
                        onChange={(e) => setForm({ ...form, googleDomain: e.target.value })}
                      />
                    </Field>
                    <p className="system-settings-description-2">
                      Định danh qua Google Workspace for Education. Sinh viên đăng nhập bằng email
                      trường.
                    </p>
                  </div>
                </Panel>
              )}

              {/* Timetable Panel */}
              {integrationSection !== 'identity' && (
                <Panel
                  title="Thời khóa biểu"
                  description="Hỗ trợ gợi ý câu lạc bộ và hoạt động phù hợp lịch học."
                >
                  <div className="system-settings-content-7">
                    <div className="system-settings-content-8">
                      <span className="system-settings-text-4">
                        <CalendarDays size={28} />
                      </span>
                      <Badge>Chưa kết nối</Badge>
                    </div>
                    <Field
                      label="Địa chỉ API thời khóa biểu"
                      hint="Địa chỉ dịch vụ thời khóa biểu."
                    >
                      <input
                        type="url"
                        placeholder="https://…"
                        value={form.timetableUrl}
                        onChange={(e) => setForm({ ...form, timetableUrl: e.target.value })}
                      />
                    </Field>
                    <p className="system-settings-description-2">
                      Cần quyền truy cập từ nhà trường để kích hoạt đồng bộ.
                    </p>
                  </div>
                </Panel>
              )}
            </div>
          ) : (
            /* Settings Grid */
            <div className="system-settings-content-6">
              {/* Notifications Panel */}
              <Panel title="Thông báo" description="Chọn các kênh và tần suất cập nhật.">
                <div className="system-settings-content-9">
                  <Toggle
                    label="Thông báo trong ứng dụng"
                    description="Cập nhật trạng thái hồ sơ, nhiệm vụ và Xperience Point"
                    checked={form.inAppNotifications}
                    onChange={(v) => setForm({ ...form, inAppNotifications: v })}
                  />
                  <Toggle
                    label="Thông báo qua email"
                    description="Nhắc hạn và gửi các cập nhật cần thiết"
                    checked={form.emailNotifications}
                    onChange={(v) => setForm({ ...form, emailNotifications: v })}
                  />
                  <div className="system-settings-content-10">
                    <Field label="Tần suất tổng hợp">
                      <select
                        value={form.digest}
                        onChange={(e) => setForm({ ...form, digest: e.target.value })}
                      >
                        <option value="daily">Hằng ngày</option>
                        <option value="weekly">Hằng tuần</option>
                        <option value="off">Không gửi tổng hợp</option>
                      </select>
                    </Field>
                  </div>
                </div>
              </Panel>

              {/* Parameters Panel */}
              <Panel title="Tham số vận hành" description="Các giới hạn dự kiến cho nền tảng.">
                <div className="system-settings-content-11">
                  <Field label="Số yêu cầu tối đa / phút / tài khoản">
                    <input
                      required
                      type="number"
                      min={10}
                      max={10000}
                      value={form.rateLimit}
                      onChange={(e) => setForm({ ...form, rateLimit: e.target.value })}
                    />
                  </Field>
                  <Field
                    label="Số ngày lưu nhật ký vận hành"
                    hint="Không áp dụng cho sổ cái Xperience Point và hồ sơ đóng góp vĩnh viễn."
                  >
                    <input
                      required
                      type="number"
                      min={30}
                      max={3650}
                      value={form.retention}
                      onChange={(e) => setForm({ ...form, retention: e.target.value })}
                    />
                  </Field>
                  <div className="system-settings-content-12">
                    Các thông số hiện chỉ dùng để xem thử, chưa có hiệu lực.
                  </div>
                </div>
              </Panel>
              {isAdmin && capture && (
                <Panel title="Ghi nhận tương tác" description="Áp dụng cho lượt mở và xem thẻ CLB, hoạt động trên ClubHub.">
                  <div className="system-settings-content-11">
                    <Toggle label="Ghi nhận lượt click" description="Khi sinh viên mở CLB hoặc hoạt động."
                      checked={capture.clickEnabled} onChange={(clickEnabled) => setCapture({ ...capture, clickEnabled })} />
                    <Toggle label="Ghi nhận lượt xem" description="Khi sinh viên dừng cuộn và vẫn thấy mục đó."
                      checked={capture.viewEnabled} onChange={(viewEnabled) => setCapture({ ...capture, viewEnabled })} />
                    <Field label="Thời gian tối thiểu (giây)">
                      <input type="number" required min={1} max={30} value={capture.viewSeconds}
                        onChange={(e) => setCapture({ ...capture, viewSeconds: e.target.value })} />
                    </Field>
                    <Field label="Phần mục cần hiển thị (%)">
                      <input type="number" required min={10} max={100} value={capture.visiblePercent}
                        onChange={(e) => setCapture({ ...capture, visiblePercent: e.target.value })} />
                    </Field>
                  </div>
                </Panel>
              )}
            </div>
          )}

          {/* Footer */}
          <div className="system-settings-content-13">
            <span className="system-settings-text-5">Thay đổi được ghi vào nhật ký quản trị.</span>
            <Button type="submit" variant="primary" icon={Save} disabled={saving}>
              {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
