import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, MessageCircle, Send, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import './HelpChat.css';

const storageKey = 'fptux:help-chat:v2';
const emptyConversation = { open: false, context: null, history: [] };
const sentences = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('vi', { granularity: 'sentence' })
    : null;

function replyParagraphs(text) {
    const content = text.trim();
    const paragraphs = content.split(/\r?\n\s*\r?\n/);
    if (content.length <= 200 || content.includes('\n') || !sentences) return paragraphs;

    // Give older replies without paragraph breaks room to breathe at sentence boundaries.
    const groups = [];
    let current = '';
    for (const { segment } of sentences.segment(content)) {
        const sentence = segment.trim();
        if (current && current.length + sentence.length + 1 > 200) {
            groups.push(current);
            current = '';
        }
        current = current ? `${current} ${sentence}` : sentence;
    }
    groups.push(current);
    return groups;
}

function loadConversation(scope) {
    if (!scope) return emptyConversation;
    try {
        const cached = JSON.parse(sessionStorage.getItem(storageKey));
        return cached?.scope === scope && Array.isArray(cached.history) ? cached : emptyConversation;
    } catch {
        return emptyConversation;
    }
}

export default function HelpChat({ ask, resolveTarget, conversationScope }) {
    const titleId = useId();
    const panelId = useId();
    const launcher = useRef(null);
    const input = useRef(null);
    const transcript = useRef(null);
    const operation = useRef(null);
    const navigate = useNavigate();
    const [saved] = useState(() => loadConversation(conversationScope));
    const [open, setOpen] = useState(saved.open === true);
    const [context, setContext] = useState(saved.context);
    const [message, setMessage] = useState('');
    const [history, setHistory] = useState(saved.history);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!conversationScope) return;
        try {
            sessionStorage.setItem(storageKey, JSON.stringify({ scope: conversationScope, open, context, history: history.slice(-24) }));
        } catch {
            // Chat can still run in memory when browser storage is unavailable.
        }
    }, [conversationScope, open, context, history]);

    useEffect(() => () => {
        operation.current?.abort();
        operation.current = null;
    }, []);

    function close() {
        setOpen(false);
        launcher.current?.focus();
    }

    useEffect(() => {
        if (open) input.current?.focus();
    }, [open]);

    useEffect(() => {
        if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
    }, [history, busy, open]);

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
            const recentQuestions = history.filter(({ question }) => question).slice(-4)
                .map(({ question }) => question.slice(0, 300));
            const reply = await ask({ ...question, context, recentQuestions }, signal);
            if (signal.aborted || !reply) return;
            if (reply.context !== undefined) setContext(reply.context);
            setHistory((previous) => [...previous, { reply }]);
        });
    }

    function choose(button) {
        if (!button.targetKey) {
            void submit({ topicId: button.topicId, clubId: button.clubId, askReportType: button.askReportType }, button.label);
            return;
        }
        void perform(async (signal) => {
            let navigation = button;
            if (button.topicId && button.clubId) {
                const reply = await ask({
                    topicId: button.topicId,
                    clubId: button.clubId,
                    context: {
                        topicId: button.topicId,
                        clubId: button.clubId,
                        semesterId: button.semesterId,
                        previousSemester: button.previousSemester,
                    },
                }, signal);
                if (signal.aborted || !reply) return;
                navigation = ['answer', 'blocked'].includes(reply.status) &&
                    reply.buttons?.find((item) => item.targetKey === button.targetKey && item.clubId === button.clubId);
                if (!navigation) {
                    setHistory((previous) => [...previous, { reply }]);
                    return;
                }
            }
            const target = await resolveTarget({
                ...navigation,
                semesterId: button.previousSemester ? button.semesterId : button.semesterId ?? navigation.semesterId,
                previousSemester: button.previousSemester ?? navigation.previousSemester,
            });
            if (signal.aborted) return;
            if (!target) {
                setError('Chưa xác định được màn hình này. Hãy chọn lại câu hỏi hoặc CLB.');
                return;
            }
            navigate(target);
        });
    }

    return <>
        <button ref={launcher} className="help-chat-launcher" type="button" aria-controls={panelId}
            title="Hỏi trợ lý" aria-label="Hỏi trợ lý"
            aria-expanded={open} onClick={() => open ? close() : setOpen(true)}>
            <MessageCircle size={19} aria-hidden="true" /> <span>Hỏi trợ lý</span>
        </button>
        <section hidden={!open} id={panelId} className="help-chat" aria-labelledby={titleId} onKeyDown={(event) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                close();
            }
        }}>
            <div className="help-chat-content">
                <header className="help-chat-heading">
                    <h2 id={titleId}>Trợ lý ClubHub</h2>
                    <button type="button" title="Đóng" aria-label="Đóng trợ lý" onClick={close}>
                        <X size={19} aria-hidden="true" />
                    </button>
                </header>
                <div className="help-chat-transcript" ref={transcript} role="log" aria-label="Cuộc trò chuyện" aria-live="polite">
                    <p className="help-chat-reply">Bạn muốn tìm chức năng nào hoặc cần hướng dẫn bước nào?</p>
                    {history.map(({ question, reply }, index) => question
                        ? <p key={index} className="help-chat-question">{question}</p>
                        : <div key={index} className="help-chat-reply">
                            {replyParagraphs(reply.text).map((paragraph, paragraphIndex) =>
                                <p key={paragraphIndex}>{paragraph}</p>)}
                            {reply.steps?.length > 0 && <ol className="help-chat-steps">
                                {reply.steps.map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}
                            </ol>}
                            {reply.buttons?.length > 0 && <div className="help-chat-actions">
                                {reply.buttons.map((button) => <button type="button" disabled={busy} onClick={() => choose(button)}
                                    key={JSON.stringify([button.topicId, button.targetKey, button.clubId, button.semesterId])}>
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
                    <input ref={input} aria-label="Câu hỏi hướng dẫn" value={message} maxLength={500}
                        onChange={(event) => setMessage(event.target.value)} placeholder="Nhập câu hỏi…" />
                    <button type="submit" disabled={busy || !message.trim()} aria-label="Gửi câu hỏi">
                        <Send size={18} aria-hidden="true" />
                    </button>
                </form>
            </div>
        </section>
    </>;
}
