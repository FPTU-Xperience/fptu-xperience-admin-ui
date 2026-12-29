import { useEffect, useRef, useState } from 'react';
import { Button, Field } from '../../components/ui/index.js';
import CampusSessionQr from './CampusSessionQr.jsx';
import './CampusActivityOperations.css';

const utc = (value) => new Date(`${value}:00+07:00`).toISOString();
const date = (value) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const times = [['start', 'Bắt đầu phiên'], ['end', 'Kết thúc phiên'], ['opens', 'Mở điểm danh'], ['closes', 'Đóng điểm danh']];
const dutyIssues = {
    HOST_REQUIRED: 'Hoạt động cần ít nhất một người chủ trì. Hãy phân công thêm người chủ trì trước khi gỡ hoặc đổi vai trò.',
    DUTY_ALREADY_ASSIGNED: 'Sinh viên này đã được phân công vai trò đó.',
    STAFF_CAPACITY_REACHED: 'Đã đủ số lượng nhân sự hỗ trợ được phép phân công.',
    DUTY_ALREADY_DECIDED: 'Phân công đã thay đổi hoặc đã xác nhận hoàn thành. Hãy kiểm tra danh sách mới nhất.',
};

function DutyForm({ duty, busy, onSave, onCancel }) {
    return <form onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        onSave({ userId: Number(fields.get('student')), role: fields.get('role'), responsibility: fields.get('task'),
            ...(duty ? { expectedVersion: duty.version } : {}) }, form);
    }}>
        <Field label="ID sinh viên"><input name="student" defaultValue={duty?.userId} type="number" min={1} required /></Field>
        <Field label="Vai trò"><select name="role" defaultValue={duty?.role || 'HOST'}>
            <option value="HOST">Người chủ trì (Host)</option><option value="STAFF">Nhân sự hỗ trợ (Staff)</option>
        </select></Field>
        <Field label="Công việc"><input name="task" defaultValue={duty?.responsibility} maxLength={500} required /></Field>
        <div className="campus-duty-actions">
            <Button type="submit" disabled={busy}>{duty ? 'Lưu phân công' : 'Thêm phân công'}</Button>
            {onCancel && <Button variant="secondary" type="button" onClick={onCancel}>Hủy sửa</Button>}
        </div>
    </form>;
}

export default function CampusActivityOperations({ api, activityId, encode = JSON.stringify, optional = false }) {
    const path = `/api/activities/campus/${activityId}`;
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0);
    const [mode, setMode] = useState('manual');
    const [editing, setEditing] = useState(null);
    const [removing, setRemoving] = useState(null);
    const request = useRef(null);
    const lock = useRef(false);
    useEffect(() => {
        let active = true;
        api.request(`${path}/operations`).then((value) => { if (active) setData(value); })
            .catch((issue) => { if (active && (!optional || issue.status !== 404)) setError(issue.message); });
        return () => { active = false; };
    }, [api, path, optional, revision]);
    const save = async (route, body, form, method = 'POST') => {
        if (lock.current) return;
        const fingerprint = JSON.stringify([method, route, body]);
        if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
        lock.current = true;
        setBusy(true);
        setError('');
        try {
            await api.request(route, { method, body: encode(body), headers: { 'Idempotency-Key': request.current.key } });
            request.current = null;
            form?.reset();
            setEditing(null);
            setRemoving(null);
            setRevision((value) => value + 1);
        } catch (issue) {
            setError(issue.code === 'ATTENDANCE_CLOSED'
                ? 'Chỉ có thể ghi nhận có mặt trong khung giờ điểm danh của phiên.'
                : dutyIssues[issue.code] || issue.message);
            if (issue.status === 409) setRevision((value) => value + 1);
        } finally {
            lock.current = false;
            setBusy(false);
        }
    };
    if (!data && !error) return null;
    const canConfigureQr = data?.publicationStatus === 'PUBLISHED' && data.canConfigureQr;
    return (
        <section className="activity-lifecycle-section campus-operations">
            {error && <p role="alert">{error}</p>}
            {data && (
                <section className="activity-lifecycle-section">
                    <h4>Phân công nhân sự</h4>
                    {!data.duties?.length && <p>Chưa có phân công.</p>}
                    {(data.duties || []).map((duty) => (
                        <div key={duty.id}>
                            <p><strong>{duty.displayName}</strong> · {duty.role === 'HOST' ? 'Chủ trì' : 'Hỗ trợ'}</p>
                            <p>{duty.responsibility}</p>
                            {duty.confirmedAtUtc ? <p>Đã xác nhận hoàn thành</p> : <div className="campus-duty-actions">
                                {data.canManageDuties && <>
                                    <Button variant="secondary" type="button" disabled={busy} onClick={() => { setEditing(duty.id); setRemoving(null); }}>Sửa phân công</Button>
                                    <Button variant="secondary" type="button" disabled={busy} onClick={() => { setRemoving(duty.id); setEditing(null); }}>Gỡ phân công</Button>
                                </>}
                                <Button variant="secondary" type="button" disabled={busy}
                                    onClick={() => save(`${path}/duties/${duty.id}/confirm`, { expectedVersion: duty.version })}>Xác nhận hoàn thành</Button>
                            </div>}
                            {data.canManageDuties && editing === duty.id && <DutyForm key={duty.version} duty={duty} busy={busy}
                                onSave={(body) => save(`${path}/duties/${duty.id}`, body, null, 'PATCH')}
                                onCancel={() => setEditing(null)} />}
                            {data.canManageDuties && removing === duty.id && <div className="campus-duty-remove">
                                <p>Gỡ phân công này của {duty.displayName}?</p>
                                <div className="campus-duty-actions">
                                    <Button type="button" disabled={busy}
                                        onClick={() => save(`${path}/duties/${duty.id}/remove`, { expectedVersion: duty.version })}>Xác nhận gỡ</Button>
                                    <Button variant="secondary" type="button" onClick={() => setRemoving(null)}>Giữ phân công</Button>
                                </div>
                            </div>}
                        </div>
                    ))}
                    {data.canManageDuties && <DutyForm busy={busy} onSave={(body, form) => save(`${path}/duties`, body, form)} />}
                </section>
            )}
            {data && <h4>Phiên hoạt động và điểm danh</h4>}
            {data?.attendanceRequired === false && <p>Cuộc thi này không yêu cầu điểm danh.</p>}
            {data?.attendanceRequired !== false && data?.sessions.map((session) => (
                <div key={session.id}>
                    <p>{date(session.startTimeUtc)} – {date(session.endTimeUtc)} · {session.location}</p>
                    <p>{data.verified.filter((item) => item.sessionId === session.id).length} người đã xác minh</p>
                    {session.qrConfigured ? (
                        <>
                            <p>{session.mode === 'ONSITE' ? 'QR trực tiếp · yêu cầu GPS' : 'QR trực tuyến'}</p>
                            {session.status === 'SCHEDULED' && ['PUBLISHED', 'CLOSED'].includes(data.publicationStatus) &&
                                <CampusSessionQr key={`${activityId}:${session.id}`} activityId={activityId} session={session} />}
                        </>
                    ) : <p>Phiên điểm danh thủ công</p>}
                    {data.publicationStatus === 'PUBLISHED' && session.status === 'SCHEDULED' && (
                        <form onSubmit={(event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            save(`${path}/sessions/${session.id}/attendance`, { userId: Number(new FormData(form).get('user')) }, form);
                        }}>
                            <Field label="Sinh viên đã đăng ký"><select name="user" required>
                                <option value="">Chọn sinh viên</option>
                                {data.participants.filter((student) => !data.verified.some((item) => item.sessionId === session.id && item.userId === student.userId))
                                    .map((student) => <option value={student.userId} key={student.userId}>{student.fullName}</option>)}
                            </select></Field>
                            <Button type="submit" disabled={busy}>Xác minh có mặt</Button>
                        </form>
                    )}
                </div>
            ))}
            {data?.attendanceRequired !== false && data?.status === 'Scheduled' && ['DRAFT', 'PUBLISHED'].includes(data.publicationStatus) && (
                <form onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const fields = new FormData(form);
                    const opensAt = utc(fields.get('opens'));
                    const closesAt = utc(fields.get('closes'));
                    const attendancePolicy = canConfigureQr && mode !== 'manual' ? {
                        mode, opensAt, closesAt, qrRotationSeconds: 300, manualConfirmationEnabled: true,
                        geofence: mode === 'ONSITE' ? {
                            latitude: Number(fields.get('latitude')),
                            longitude: Number(fields.get('longitude')),
                            radiusMeters: Number(fields.get('radius')),
                        } : null,
                    } : null;
                    save(`${path}/sessions`, {
                        expectedVersion: data.version, location: fields.get('location'),
                        startTimeUtc: utc(fields.get('start')), endTimeUtc: utc(fields.get('end')),
                        opensAt, closesAt, ...(attendancePolicy ? { attendancePolicy } : {}),
                    }, form);
                }}>
                    <Field label="Địa điểm"><input name="location" required maxLength={200} /></Field>
                    {canConfigureQr ? (
                        <Field label="Hình thức điểm danh">
                            <select value={mode} onChange={(event) => setMode(event.target.value)}>
                                <option value="manual">Thủ công</option>
                                <option value="ONSITE">Tự điểm danh trực tiếp (cần GPS)</option>
                                <option value="ONLINE">Tự điểm danh trực tuyến (không cần GPS)</option>
                            </select>
                        </Field>
                    ) : <p>Công bố hoạt động với chính sách XP đã duyệt để bật điểm danh QR.</p>}
                    {canConfigureQr && mode === 'ONSITE' && (
                        <>
                            <Field label="Vĩ độ"><input name="latitude" type="number" min="-90" max="90" step="any" required /></Field>
                            <Field label="Kinh độ"><input name="longitude" type="number" min="-180" max="180" step="any" required /></Field>
                            <Field label="Bán kính GPS (mét)"><input name="radius" type="number" min="1" step="any" required /></Field>
                        </>
                    )}
                    {times.map(([name, label]) => <Field key={name} label={label + " (giờ Việt Nam)"}><input name={name} type="datetime-local" required /></Field>)}
                    <Button type="submit" disabled={busy}>Thêm phiên</Button>
                </form>
            )}
        </section>
    );
}
