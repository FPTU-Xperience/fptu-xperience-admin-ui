import { seasonLabel, vietnamDateTime } from '../../utils/format.js';
import './ExperiencePolicyPanel.css';
import { useEffect, useRef, useState } from 'react';
import api, { workflowRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { isAdmin } from '../../utils/access.js';
import { Button, Field, Panel } from '../ui/index.js';

const approvalLabel = (status) => ({ APPROVED: 'Đã phê duyệt', DRAFT: 'Bản nháp', PENDING: 'Chờ duyệt', REJECTED: 'Đã từ chối' })[status] || status;
const environmentLabel = (value) => ({ PROJECT: 'Dự án', PRODUCTION: 'Chính thức', DEVELOPMENT: 'Phát triển', STAGING: 'Kiểm thử', TEST: 'Kiểm thử' })[value?.toUpperCase()] || value;
const policyScope = (value) => ({ PERIOD: 'Theo học kỳ', GLOBAL: 'Toàn hệ thống', CAMPUS: 'Cơ sở', CLUB: 'Câu lạc bộ' })[value] || value;

export default function ExperiencePolicyPanel({ benchmarkId, onChanged, historyOnly = false }) {
  const { user } = useAuth();
  const [policy, setPolicy] = useState(null),
    [attempt, retry] = useState(0),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [basis, setBasis] = useState(''),
    [agreed, setAgreed] = useState(false),
    [scope, setScope] = useState('PERIOD'),
    [effectiveAt, setEffectiveAt] = useState('');
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    setPolicy(null);
    setError('');
    setAgreed(false);
    if (!benchmarkId) return undefined;
    api.get(`/api/v1/student-affairs/benchmarks/${benchmarkId}/policy`).then(
      (data) => {
        if (active) setPolicy(data);
      },
      (issue) => {
        if (active) setError(issue.message);
      },
    );
    return () => {
      active = false;
    };
  }, [benchmarkId, attempt]);
  const run = async (operation) => {
    if (lock.current || !policy || !isAdmin(user)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const body =
        operation === 'draft'
          ? { expectedVersion: policy.version, reason: basis }
          : {
              expectedVersion: policy.version,
              approvalBasis: basis,
              parametersP01ThroughP06Agreed: agreed,
              environment: 'PROJECT',
              scope,
              cancellationRule: 'REVERSE_SOURCE_INVALIDATION',
              indexFormulaVersion: 'ERI_MEAN_PIELOU_LINEAR_W_V2',
              ...(effectiveAt
                ? { effectiveAt: new Date(`${effectiveAt}:00+07:00`).toISOString() }
                : {}),
            };
      await workflowRequest(
        `/api/v1/student-affairs/benchmarks/${benchmarkId}/${operation}`,
        'POST',
        body,
      );
      retry((value) => value + 1);
      setBasis('');
      onChanged?.();
    } catch (issue) {
      setError(issue.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (!benchmarkId) return null;
  return (
    <Panel
      title={historyOnly ? 'Lịch sử chính sách' : 'Phiên bản chính sách trải nghiệm'}
      description={historyOnly ? 'Các phiên bản đã phê duyệt của học kỳ đang xem.' : 'Đối chiếu học kỳ, môi trường, phạm vi và thời điểm áp dụng của từng phiên bản.'}
    >
      <div className="experience-policy-panel-content">
        {error && <p role="alert">{error}</p>}
        {!policy && !error && <p role="status">Đang tải chính sách…</p>}
        <Button disabled={busy} onClick={() => retry((value) => value + 1)}>
          Tải lại
        </Button>
        {policy && (
          <>
            <p>Trạng thái phê duyệt · {approvalLabel(policy.approvalStatus)}</p>
            {policy.versions?.length === 0 && <p>Chưa có phiên bản đã phê duyệt.</p>}
            {policy.versions?.map((version) => (
              <article className="experience-policy-panel-card" key={version.policyVersion}>
                <strong>{seasonLabel(version.semesterId) || 'Chưa rõ học kỳ'} · {policyScope(version.scope) || 'Chưa rõ phạm vi'}</strong>
                {version.effectiveAt && <p>Áp dụng từ {vietnamDateTime(version.effectiveAt)} (giờ Việt Nam)</p>}
                {version.approvedAt && <p>Phê duyệt lúc {vietnamDateTime(version.approvedAt)} (giờ Việt Nam)</p>}
                {version.environment && <p>Môi trường · {environmentLabel(version.environment)}</p>}
                <p>{version.approvalBasis}</p>
                <p>{version.indexFormulaVersion === 'ERI_MEAN_PIELOU_LINEAR_W_V2' ? 'Hệ số +1: W tuyến tính có trần' : 'Hệ số +1: công thức M của phiên bản cũ'}</p>
                <details>
                  <summary className="ui-link cursor-pointer">{Number.isInteger(version.policyVersion) ? `Phiên bản ${version.policyVersion}` : 'Chi tiết phiên bản'}</summary>
                  <p className="break-all">Mã phiên bản · {version.policyVersion}</p>
                  <p>Môi trường · {version.environment}</p>
                  <p>Phạm vi · {version.scope}</p>
                  <p>Thời điểm gốc · {version.effectiveAt}</p>
                </details>
              </article>
            ))}
            {isAdmin(user) && !historyOnly && (
              <fieldset disabled={busy} className="experience-policy-panel-fieldset">
                <Field label="Cơ sở phê duyệt / lý do mở bản nháp">
                  <textarea
                    required
                    maxLength={1000}
                    value={basis}
                    onChange={(event) => setBasis(event.target.value)}
                  />
                </Field>
                <Field label="Phạm vi">
                  <select value={scope} onChange={(event) => setScope(event.target.value)}>
                    <option value="PERIOD">Theo học kỳ</option>
                    <option value="CUMULATIVE">Tích lũy</option>
                  </select>
                </Field>
                <p>Phiên bản mới dùng W = 1 + 0,30 × min(max(0, S7) / T7, 1). T7 là ngưỡng +1; chỉ sáu trục được đưa vào D và J. Các snapshot cũ giữ công thức đã duyệt.</p>
                <Field label="Có hiệu lực từ (giờ Việt Nam, để trống dùng thời điểm phê duyệt)">
                  <input
                    type="datetime-local"
                    value={effectiveAt}
                    onChange={(event) => setEffectiveAt(event.target.value)}
                  />
                </Field>
                <label>
                  <input
                    id="policy-approve-agreed"
                    name="agreed"
                    type="checkbox"
                    checked={agreed}
                    onChange={(event) => setAgreed(event.target.checked)}
                  />
                  Tôi xác nhận các tham số P01–P06 đã được thống nhất theo cơ sở nêu trên.
                </label>
                {policy.approvalStatus === 'APPROVED' ? (
                  <Button disabled={!basis.trim()} onClick={() => run('draft')}>
                    Mở bản nháp mới
                  </Button>
                ) : (
                  <Button disabled={!agreed || !basis.trim()} onClick={() => run('approval')}>
                    Phê duyệt snapshot chính sách
                  </Button>
                )}
              </fieldset>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
