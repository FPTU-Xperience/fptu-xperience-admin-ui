import './ExperiencePolicyPanel.css';
import api from '../../services/api.js';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import { Button, Panel } from '../ui/index.js';

export default function ExperiencePolicyPanel({ benchmarkId }) {
  const { data: policy, error, loading, retry } = useOperationQuery(
    () => (benchmarkId ? api.get(`/api/v1/student-affairs/benchmarks/${benchmarkId}/policy`) : null),
    benchmarkId,
  );
  if (!benchmarkId) return null;
  return (
    <Panel title="Lịch sử chính sách">
      <div className="experience-policy-panel-content">
        {error && <p role="alert">{error.message}</p>}
        {loading && <p role="status">Đang tải chính sách…</p>}
        <Button disabled={loading} onClick={retry}>
          Tải lại
        </Button>
        {policy && (
          <>
            <p>Trạng thái: {policy.approvalStatus}</p>
            {policy.versions?.map((version) => (
              <article className="experience-policy-panel-card" key={version.policyVersion}>
                <p>
                  {version.environment} · {version.scope} · {version.semesterId} ·{' '}
                  {version.effectiveAt}
                </p>
                <p>{version.approvalBasis}</p>
                <p>
                  {version.indexFormulaVersion === 'ERI_MEAN_PIELOU_LINEAR_W_V2'
                    ? 'Hệ số +1: W tuyến tính có trần'
                    : 'Hệ số +1: công thức M của snapshot cũ'}
                </p>
                <small>Phiên bản {version.policyVersion}</small>
              </article>
            ))}
          </>
        )}
      </div>
    </Panel>
  );
}
