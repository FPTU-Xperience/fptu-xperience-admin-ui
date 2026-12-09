import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/index.js';

const clubHubOrigin = import.meta.env.VITE_CLUBHUB_APP_URL || 'https://fptux-clubhub-ui.pages.dev';

export default function CampusSessionQr({ activityId, session }) {
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 5000);
        return () => clearInterval(timer);
    }, []);
    const open = now >= Math.max(Date.parse(session.startTimeUtc), Date.parse(session.opensAt)) &&
        now < Math.min(Date.parse(session.endTimeUtc), Date.parse(session.closesAt));
    const url = new URL(`/checkin/${encodeURIComponent(activityId)}`, clubHubOrigin);
    url.searchParams.set('sessionId', session.id);
    return (
        <Button type="button" disabled={!open} onClick={() => window.open(url.href, '_blank', 'noopener,noreferrer')}>
            Quét mã cá nhân trên ClubHub
        </Button>
    );
}
