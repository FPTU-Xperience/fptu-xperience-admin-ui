// An SSE message invalidates the inbox. The next GET applies current permissions and recovers missed changes.
export function watchNotificationInbox(connect, refresh) {
    const stopped = new AbortController();
    let retryTimer;
    let delay = 1000;
    let lastFallback = 0;

    async function listen() {
        const connection = new AbortController();
        const abort = () => connection.abort();
        stopped.signal.addEventListener('abort', abort, { once: true });
        let idleTimer;
        const resetIdle = () => {
            clearTimeout(idleTimer);
            idleTimer = setTimeout(abort, 45000);
        };
        try {
            resetIdle();
            const response = await connect(connection.signal);
            if (stopped.signal.aborted) return;
            if ([401, 403].includes(response.status)) {
                refresh();
                return;
            }
            if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
                await response.body?.cancel();
                throw new Error('Notification stream unavailable');
            }
            delay = 1000;
            const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
            let remaining = '';
            try {
                while (!stopped.signal.aborted) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    resetIdle();
                    const frames = (remaining + value).split(/\r?\n\r?\n/);
                    remaining = frames.pop();
                    if (frames.some((frame) => /^event: inbox\r?$/m.test(frame))) refresh();
                }
            } finally {
                reader.releaseLock();
            }
        } catch {
            if (stopped.signal.aborted) return;
            // A mixed-version rollout or a temporarily unavailable stream can still serve the inbox.
            if (Date.now() - lastFallback >= 30000) {
                lastFallback = Date.now();
                refresh();
            }
        } finally {
            clearTimeout(idleTimer);
            stopped.signal.removeEventListener('abort', abort);
            connection.abort();
        }
        if (!stopped.signal.aborted) {
            retryTimer = setTimeout(listen, delay + Math.random() * 500);
            delay = Math.min(delay * 2, 30000);
        }
    }

    void listen();
    return () => {
        stopped.abort();
        clearTimeout(retryTimer);
    };
}
