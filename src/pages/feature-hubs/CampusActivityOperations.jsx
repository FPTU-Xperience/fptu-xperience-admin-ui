import { useEffect, useRef, useState } from 'react';
import { Button, Field } from '../../components/ui/index.js';
import CampusSessionQr from './CampusSessionQr.jsx';
import './CampusActivityOperations.css';

const utc = (value) => new Date(`${value}:00+07:00`).toISOString();
const date = (value) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const times = [['start', 'Bắt đầu phiên'], ['end', 'Kết thúc phiên'], ['opens', 'Mở điểm danh'], ['closes', 'Đóng điểm danh']];

export default function CampusActivityOperations({ api, activityId, encode = JSON.stringify, optional = false }) {
    const path = `/api/activities/campus/${activityId}`;
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0);
    const [mode, setMode] = useState('manual');
    const request = useRef(null);
    const lock = useRef(false);
    useEffect(() => {
        let active = true;
        api.request(`${path}/operations`).then((value) => { if (active) setData(value); })
            .catch((issue) => { if (active && (!optional || issue.status !== 404)) setError(issue.message); });
        return () => { active = false; };
    }, [api, path, optional, revision]);
    const save = async (route, body, form) => {
        if (lock.current) return;
        const fingerprint = JSON.stringify([route, body]);
        if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
        lock.current = true;
        setBusy(true);
        setError('');
        try {
            await api.request(route, { method: 'POST', body: encode(body), headers: { 'Idempotency-Key': request.current.key } });
            form?.reset();
            setRevision((value) => value + 1);
        } catch (issue) {
            setError(issue.code === 'ATTENDANCE_CLOSED'
                ? 'Chỉ có thể ghi nhận có mặt trong khung giờ điểm danh của phiên.'
                : issue.message);
            if (issue.status === 409) setRevision((value) => value + 1);
        } finally {
            lock.current = false;
            setBusy(false);
        }
    };
    if (!data && !error) return null;
    return (
        <section className="activity-lifecycle-section campus-operations">
            <h4>Phiên hoạt động và điểm danh</h4>
            {error && <p role="alert">{error}</p>}
            {data && (
                <section className="activity-lifecycle-section">
                    <h4>Phân công Staff và Host</h4>
                    {(data.duties || []).map((duty) => (
                        <div key={duty.id}>
                            <p>{duty.displayName} · {duty.role} · {duty.responsibility}</p>
                            {duty.confirmedAtUtc ? <p>Đã xác nhận hoàn thành</p> : <Button type="button" disabled={busy}
                                onClick={() => save(`${path}/duties/${duty.id}/confirm`, { expectedVersion: duty.version })}>
                                Xác nhận hoàn thành
                            </Button>}
                        </div>
                    ))}
                    {data.status === 'Scheduled' && (
                        <form onSubmit={(event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const fields = new FormData(form);
                            save(`${path}/duties`, {
                                userId: Number(fields.get('student')), role: fields.get('role'), responsibility: fields.get('task'),
                            }, form);
                        }}>
                            <Field label="ID sinh viên"><input name="student" type="number" min={1} required /></Field>
                            <Field label="Vai trò"><select name="role"><option value="STAFF">Staff</option><option value="HOST">Host</option></select></Field>
                            <Field label="Nhiệm vụ"><input name="task" maxLength={500} required /></Field>
                            <Button type="submit" disabled={busy}>Phân công</Button>
                        </form>
                    )}
                </section>
            )}
            {data?.sessions.map((session) => (
                <div key={session.id}>
                    <p>{date(session.startTimeUtc)} – {date(session.endTimeUtc)} · {session.location}</p>
                    <p>{data.verified.filter((item) => item.sessionId === session.id).length} người đã xác minh</p>
                    {session.qrConfigured ? (
                        <>
                            <p>{session.mode === 'ONSITE' ? 'QR trực tiếp · yêu cầu GPS' : 'QR trực tuyến'}</p>
                            {session.status === 'SCHEDULED' && ['PUBLISHED', 'CLOSED'].includes(data.publicationStatus) &&
                                <CampusSessionQr key={`${activityId}:${session.id}`} api={api} activityId={activityId} sessionId={session.id} />}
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
            {data?.status === 'Scheduled' && data.publicationStatus === 'DRAFT' && (
                <p>Công khai hoạt động trước khi thêm phiên điểm danh.</p>
            )}
            {data?.status === 'Scheduled' && data.publicationStatus === 'PUBLISHED' && (
                <form onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const fields = new FormData(form);
                    const opensAt = utc(fields.get('opens'));
                    const closesAt = utc(fields.get('closes'));
                    const attendancePolicy = data.canConfigureQr && mode !== 'manual' ? {
                        mode, opensAt, closesAt, qrRotationSeconds: 30, manualConfirmationEnabled: true,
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
                    {data.canConfigureQr ? (
                        <Field label="Hình thức điểm danh">
                            <select value={mode} onChange={(event) => setMode(event.target.value)}>
                                <option value="manual">Thủ công</option>
                                <option value="ONSITE">QR trực tiếp (GPS)</option>
                                <option value="ONLINE">QR trực tuyến</option>
                            </select>
                        </Field>
                    ) : <p>Công bố hoạt động với chính sách XP đã duyệt để bật điểm danh QR.</p>}
                    {data.canConfigureQr && mode === 'ONSITE' && (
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
