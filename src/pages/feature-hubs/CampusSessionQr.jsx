import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/index.js';

export default function CampusSessionQr({ api, activityId, sessionId }) {
    const [open, setOpen] = useState(false);
    const [result, setResult] = useState(null);
    const [attempt, retry] = useState(0);
    useEffect(() => {
        if (!open) return;
        let active = true;
        let timer;
        const load = async () => {
            setResult(null);
            try {
                const value = await api.request(`/api/activities/${activityId}/sessions/${sessionId}/attendance-challenge`);
                const expires = Date.parse(value.expiresAt);
                const ttl = expires - Date.parse(value.serverTime);
                if (value.sessionId !== sessionId || typeof value.challenge !== 'string' || !value.challenge
                    || !Number.isFinite(ttl) || ttl <= 0 || ttl > 30000) {
                    throw new Error('Máy chủ chưa cấp mã QR hợp lệ cho phiên này.');
                }
                const deadline = Date.now() + ttl;
                const payload = JSON.stringify({
                    type: 'clubhub-attendance', version: 1, activityId: Number(activityId), sessionId,
                    challenge: value.challenge, expiresAt: value.expiresAt,
                });
                const { default: qr } = await import('qrcode');
                const url = await qr.toDataURL(payload, { width: 360, margin: 4, errorCorrectionLevel: 'M' });
                if (!active) return;
                const remaining = deadline - Date.now();
                if (remaining > 0) setResult({ url });
                timer = setTimeout(load, Math.max(0, remaining) + 100);
            } catch (issue) {
                if (active) setResult({ error: issue.message });
            }
        };
        load();
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [api, activityId, sessionId, open, attempt]);
    return (
        <div className="campus-session-qr">
            <Button type="button" onClick={() => { setResult(null); setOpen((value) => !value); }}>
                {open ? 'Đóng mã QR' : 'Hiện mã QR điểm danh'}
            </Button>
            {open && !result && <p role="status">Đang lấy mã QR điểm danh…</p>}
            {open && result?.error && (
                <div>
                    <p role="alert">{result.error}</p>
                    <Button type="button" onClick={() => retry((value) => value + 1)}>Lấy lại mã</Button>
                </div>
            )}
            {open && result?.url && (
                <figure>
                    <img src={result.url} width="360" height="360" alt={`Mã QR điểm danh phiên ${sessionId}`} />
                    <figcaption>Mã tự làm mới mỗi 30 giây khi phiên mở điểm danh.</figcaption>
                </figure>
            )}
        </div>
    );
}
