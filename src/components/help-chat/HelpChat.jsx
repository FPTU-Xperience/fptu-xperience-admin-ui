import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, CircleHelp, Send, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import './HelpChat.css';

export function HelpChatLauncher({ onClick }) {
    return <button className="help-chat-launcher" type="button" onClick={onClick}>
        <CircleHelp size={17} aria-hidden="true" /> Hướng dẫn
    </button>;
}

export default function HelpChat({ close, ask, resolveTarget }) {
    const titleId = useId();
    const dialog = useRef(null);
    const transcript = useRef(null);
    const operation = useRef(null);
    const navigate = useNavigate();
    const [message, setMessage] = useState('');
    const [history, setHistory] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const element = dialog.current;
        const previousFocus = document.activeElement;
        element.showModal();
        return () => {
            operation.current?.abort();
            operation.current = null;
            element.close();
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
        };
    }, []);

    useEffect(() => {
        if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
    }, [history, busy]);

    async function perform(work) {
        if (operation.current) return;
        const controller = new AbortController();
        operation.current = controller;
        setError('');
        setBusy(true);
        try {
            await work(controller.signal);
        } catch (failure) {
            if (controller.signal.aborted) return;
            const unavailable = failure?.status === 429
                ? 'Bạn đã gửi nhiều câu hỏi. Vui lòng thử lại sau một phút.'
                : 'Chưa thể mở hướng dẫn này. Vui lòng thử lại.';
            setError(unavailable);
        } finally {
            if (operation.current === controller) {
                operation.current = null;
                setBusy(false);
            }
        }
    }

    function submit(question, label) {
        return perform(async (signal) => {
            setHistory((previous) => [...previous, { question: label }]);
            const reply = await ask(question, signal);
            if (!signal.aborted) setHistory((previous) => [...previous, { reply }]);
        });
    }

    function choose(button) {
        if (button.topicId) {
            void submit({ topicId: button.topicId, clubId: button.clubId }, button.label);
        } else if (button.targetKey) {
            void perform(async (signal) => {
                const target = await resolveTarget(button);
                if (signal.aborted) return;
                if (!target) {
                    setError('Chưa xác định được màn hình này. Hãy chọn lại câu hỏi hoặc CLB.');
                    return;
                }
                close();
                navigate(target);
            });
        }
    }

    return <dialog ref={dialog} className="help-chat" aria-labelledby={titleId} onCancel={(event) => {
        event.preventDefault();
        close();
    }}>
        <div className="help-chat-content">
            <header className="help-chat-heading">
                <h2 id={titleId}>Hướng dẫn ClubHub</h2>
                <button type="button" title="Đóng" aria-label="Đóng hướng dẫn" onClick={close}>
                    <X size={19} aria-hidden="true" />
                </button>
            </header>
            <div className="help-chat-transcript" ref={transcript} role="log" aria-label="Cuộc trò chuyện" aria-live="polite">
                <p className="help-chat-reply">Bạn muốn tìm chức năng nào hoặc cần hướng dẫn bước nào?</p>
                {history.map(({ question, reply }, index) => question
                    ? <p key={index} className="help-chat-question">{question}</p>
                    : <div key={index} className="help-chat-reply">
                        <p>{reply.text}</p>
                        {reply.buttons?.length > 0 && <div className="help-chat-actions">
                            {reply.buttons.map((button) => <button type="button" disabled={busy} onClick={() => choose(button)}
                                key={JSON.stringify([button.topicId, button.targetKey, button.clubId])}>
                                {button.label}
                                {button.targetKey && <ArrowRight size={15} aria-hidden="true" />}
                            </button>)}
                        </div>}
                    </div>)}
                {busy && <p className="help-chat-pending">Đang tìm hướng dẫn…</p>}
            </div>
            {error && <p className="help-chat-error" role="alert">{error}</p>}
            <form className="help-chat-form" onSubmit={(event) => {
                event.preventDefault();
                const value = message.trim();
                if (!value || busy) return;
                setMessage('');
                void submit({ message: value }, value);
            }}>
                <input aria-label="Câu hỏi hướng dẫn" autoFocus value={message} maxLength={500}
                    onChange={(event) => setMessage(event.target.value)} placeholder="Nhập câu hỏi…" />
                <button type="submit" disabled={busy || !message.trim()} aria-label="Gửi câu hỏi">
                    <Send size={18} aria-hidden="true" />
                </button>
            </form>
        </div>
    </dialog>;
}
