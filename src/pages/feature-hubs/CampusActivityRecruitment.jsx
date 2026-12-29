import { useEffect, useRef, useState } from 'react';
import { Button, Field } from '../../components/ui/index.js';
import './CampusActivityRecruitment.css';

const roleLabels = { HOST: 'Chủ trì', STAFF: 'Hỗ trợ' };
const postLabels = { DRAFT: 'Bản nháp', OPEN: 'Đang nhận ứng tuyển', CLOSED: 'Đã đóng tuyển' };
const applicationLabels = { PENDING: 'Chờ xét', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối' };
const empty = { title: '', description: '', positions: [] };

export default function CampusActivityRecruitment({ api, activityId, publicationStatus, onAssigned }) {
    const path = `/api/activities/campus/${activityId}/recruitment`;
    const [data, setData] = useState(null);
    const [draft, setDraft] = useState(empty);
    const [issue, setIssue] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const receipt = useRef(null);
    const lock = useRef(false);
    useEffect(() => {
        const controller = new AbortController();
        api.request(path, { signal: controller.signal }).then((response) => {
            if (controller.signal.aborted) return;
            setData(response);
            setDraft((current) => current.version === response.version ? current : {
                version: response.version, title: response.title || '', description: response.description || '', positions: response.positions,
            });
        }).catch((error) => { if (!controller.signal.aborted) setIssue(error.message); });
        return () => controller.abort();
    }, [api, path, publicationStatus, attempt]);

    const update = async (suffix, method, body, success, assign = false) => {
        if (lock.current) return;
        lock.current = true;
        const fingerprint = JSON.stringify([suffix, method, body]);
        if (receipt.current?.fingerprint !== fingerprint) receipt.current = { fingerprint, key: crypto.randomUUID() };
        setIssue('');
        setNotice('');
        setBusy(true);
        try {
            await api.request(path + suffix, { method, body, headers: { 'Idempotency-Key': receipt.current.key } });
            receipt.current = null;
            setNotice(success);
            setAttempt((value) => value + 1);
            if (assign) onAssigned();
        } catch (error) {
            setIssue(error.code === 'HOST_REQUIRED' ? 'Hãy phân công hoặc duyệt một người chủ trì trước khi duyệt nhân sự hỗ trợ.' : error.message);
            if (error.status === 409) setAttempt((value) => value + 1);
        } finally {
            lock.current = false;
            setBusy(false);
        }
    };
    const editPosition = (id, values) => setDraft({ ...draft, positions: draft.positions.map((item) => item.id === id ? { ...item, ...values } : item) });
    return <section className="campus-recruitment" aria-label="Tuyển nhân sự hoạt động">
        {issue && <p className="campus-recruitment-issue" role="alert">{issue}</p>}
        {notice && <p role="status">{notice}</p>}
        {!data && (issue ? <Button variant="secondary" type="button" onClick={() => { setIssue(''); setAttempt((value) => value + 1); }}>Thử lại</Button>
            : <p role="status">Đang tải đợt tuyển…</p>)}
        {data && <>
            <div className="campus-recruitment-heading"><h3>Bài đăng tuyển nhân sự</h3><span>{postLabels[data.status]}</span></div>
            <form onSubmit={(event) => {
                event.preventDefault();
                const status = event.nativeEvent.submitter?.value || data.status;
                update('', 'PUT', { ...draft, expectedVersion: data.version, status }, status === 'OPEN'
                    ? 'Đã lưu. Sinh viên có thể ứng tuyển trên ClubHub.' : status === 'CLOSED' ? 'Đã lưu đợt tuyển ở trạng thái đóng.' : 'Đã lưu bản nháp.');
            }}>
                <fieldset disabled={!data.canManage || busy}>
                    <Field label="Tiêu đề bài đăng"><input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} required maxLength={200} /></Field>
                    <Field label="Giới thiệu"><textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} required maxLength={2000} rows={3} /></Field>
                    {draft.positions.map((position, index) => <fieldset key={position.id} className="campus-position">
                        <legend>Vị trí {index + 1}</legend>
                        <div className="campus-position-fields">
                            <Field label="Tên vị trí"><input value={position.title} onChange={(event) => editPosition(position.id, { title: event.target.value })} required maxLength={100} /></Field>
                            <Field label="Vai trò"><select value={position.role} disabled={data.applications.some((item) => item.positionId === position.id)} onChange={(event) => editPosition(position.id, { role: event.target.value })}>
                                {Object.entries(roleLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                            </select></Field>
                            <Field label="Số chỗ"><input type="number" min={Math.max(1, position.filled || 0)} max={500} value={position.capacity} onChange={(event) => editPosition(position.id, { capacity: event.target.value === '' ? '' : Number(event.target.value) })} required /></Field>
                        </div>
                        <Field label="Công việc"><input value={position.responsibility} onChange={(event) => editPosition(position.id, { responsibility: event.target.value })} required maxLength={500} /></Field>
                        {!data.applications.some((item) => item.positionId === position.id) && <Button variant="secondary" type="button"
                            onClick={() => setDraft({ ...draft, positions: draft.positions.filter((item) => item.id !== position.id) })}>Bỏ vị trí</Button>}
                    </fieldset>)}
                    {data.canManage && <div className="campus-recruitment-actions">
                        <Button variant="secondary" type="button" disabled={draft.positions.length >= 20}
                            onClick={() => setDraft({ ...draft, positions: [...draft.positions, { id: crypto.randomUUID(), title: '', role: 'STAFF', responsibility: '', capacity: 1 }] })}>Thêm vị trí</Button>
                        <Button variant={data.canOpen && data.status !== 'OPEN' ? 'secondary' : 'primary'} type="submit" disabled={!draft.positions.length} value={data.status}>
                            {data.status === 'DRAFT' ? 'Lưu bản nháp' : 'Lưu thay đổi'}
                        </Button>
                        {data.canOpen && data.status !== 'OPEN' && <Button type="submit" disabled={!draft.positions.length} value="OPEN">{data.status === 'CLOSED' ? 'Mở lại đợt tuyển' : 'Đăng tuyển'}</Button>}
                        {data.status === 'OPEN' && <Button variant="secondary" type="submit" value="CLOSED">Đóng đợt tuyển</Button>}
                    </div>}
                </fieldset>
            </form>
            {data.canManage && !data.canOpen && <p>Công khai hoạt động để sinh viên có thể ứng tuyển.</p>}
            <div className="campus-recruitment-heading"><h3>Đơn ứng tuyển</h3><span>{data.applications.length}</span></div>
            {!data.applications.length && <p>Chưa có đơn ứng tuyển.</p>}
            {data.applications.map((item) => <article key={item.id} className="campus-application">
                <div className="campus-recruitment-heading"><strong>{item.displayName}</strong><span>{applicationLabels[item.status]}</span></div>
                <p>{data.positions.find((position) => position.id === item.positionId)?.title}</p>
                {item.decisionNote && <p>{item.decisionNote}</p>}
                {data.canManage && item.status === 'PENDING' && <form onSubmit={(event) => {
                    event.preventDefault();
                    const approve = event.nativeEvent.submitter?.value === 'approve';
                    update(`/applications/${item.id}/review`, 'POST', { expectedVersion: item.version, approve, note: new FormData(event.currentTarget).get('note') },
                        approve ? 'Đã duyệt và thêm sinh viên vào danh sách phân công.' : 'Đã từ chối đơn ứng tuyển.', approve);
                }}>
                    <fieldset disabled={busy}>
                        <Field label="Ghi chú cho sinh viên (tùy chọn)"><input name="note" maxLength={500} /></Field>
                        <div className="campus-recruitment-actions"><Button type="submit" value="approve">Duyệt và phân công</Button>
                            <Button variant="secondary" type="submit" value="reject">Từ chối</Button></div>
                    </fieldset>
                </form>}
            </article>)}
        </>}
    </section>;
}
