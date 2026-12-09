import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, LoaderCircle, RotateCcw, ShieldCheck } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { session } from '../services/api.js';
import Brand from '../components/common/brand/Brand.jsx';
import './LogoutPage.css';

const LOGIN_PATH = '/login';
const REDIRECT_DELAY = 10_000;

export default function LogoutPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const denied = new URLSearchParams(location.search).get('reason') === 'forbidden';
    const [status, setStatus] = useState('loading');
    const [attempt, setAttempt] = useState(0);
    const [secondsLeft, setSecondsLeft] = useState(REDIRECT_DELAY / 1000);
    const request = useRef(null);

    useEffect(() => {
        let active = true;
        setStatus('loading');
        request.current ||= session.logout();
        request.current.then((result) => {
            if (active) setStatus(result?.confirmed ? 'done' : 'error');
        });
        return () => { active = false; };
    }, [attempt]);

    useEffect(() => {
        if (status !== 'done') return undefined;

        const deadline = Date.now() + REDIRECT_DELAY;
        const countdown = window.setInterval(() => {
            setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
        }, 1000);
        const redirect = window.setTimeout(() => {
            navigate(LOGIN_PATH, { replace: true });
        }, REDIRECT_DELAY);

        return () => {
            window.clearInterval(countdown);
            window.clearTimeout(redirect);
        };
    }, [navigate, status]);

    const Icon = status === 'done' ? ShieldCheck : status === 'error' ? AlertCircle : LoaderCircle;
    const title = denied ? 'Không có quyền truy cập' : {
        loading: 'Đang đăng xuất',
        done: 'Đã đăng xuất',
        error: 'Cần thử lại đăng xuất',
    }[status];
    const message = {
        loading: 'Đang kết thúc phiên đăng nhập trên máy chủ.',
        error: 'Phiên trên thiết bị đã được xóa. Hãy thử lại để xác nhận đăng xuất trên máy chủ.',
    }[status];

    return (
        <main className="logout-page">
            <section className="logout-card" aria-labelledby="logout-title">
                <Brand />
                <div className="logout-body">
                    <div className="logout-heading">
                        <div className={`logout-icon logout-icon--${status}`}>
                            <Icon size={28} aria-hidden="true" />
                        </div>
                        <h1 id="logout-title">{title}</h1>
                    </div>
                    {denied && <p>Không gian Admin dành cho Công tác sinh viên và quản trị viên hệ thống.</p>}
                    {message && <p role={status === 'error' ? 'alert' : 'status'}>{message}</p>}
                </div>
                {status === 'done' && (
                    <div className="logout-actions">
                        <Link className="logout-action" to={LOGIN_PATH} replace>
                            Đăng nhập ngay <ArrowRight size={18} aria-hidden="true" />
                        </Link>
                        <p role="timer">Tự chuyển đến trang đăng nhập sau <strong>{secondsLeft} giây</strong>.</p>
                        <progress aria-hidden="true" max={REDIRECT_DELAY / 1000} value={secondsLeft} />
                    </div>
                )}
                {status === 'error' && (
                    <div className="logout-actions">
                        <button className="logout-action" type="button" onClick={() => {
                            request.current = null;
                            setAttempt((value) => value + 1);
                        }}>
                            <RotateCcw size={18} aria-hidden="true" /> Thử lại đăng xuất
                        </button>
                    </div>
                )}
            </section>
        </main>
    );
}
