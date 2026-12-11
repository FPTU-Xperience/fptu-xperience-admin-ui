import assert from 'node:assert/strict';
import fs from 'node:fs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.ADMIN_BASE_URL || 'https://fptux-admin-ui.pages.dev';
const pageUrl = new URL(base);
pageUrl.hash = '/ctsv/clubs/1?view=leadership';
const nomination = '11111111-1111-4111-8111-111111111111';
const results = 'TestResults/governance-online';
const retryableStatus = new Set([429, 500, 502, 503, 504]);
const retryableNetworkError = /^net::ERR_(?:CONNECTION_RESET|CONNECTION_CLOSED|NETWORK_CHANGED|HTTP2_PROTOCOL_ERROR|TIMED_OUT)$/;
const browser = await chromium.launch();

let current;
try {
    fs.mkdirSync(results, { recursive: true });
    for (const width of [1440, 390]) {
        const page = await browser.newPage({
            viewport: { width, height: 1000 },
            serviceWorkers: 'block',
        });
        page.setDefaultTimeout(25000);
        const errors = [];
        const responses = [];
        const assetFailures = [];
        current = { page, width, responses, errors };

        function isReleaseRequest(request) {
            return new URL(request.url()).origin === pageUrl.origin
                && ['document', 'script', 'stylesheet'].includes(request.resourceType());
        }
        page.on('response', (response) => {
            const path = new URL(response.url()).pathname;
            const entry = { method: response.request().method(), path, status: response.status() };
            if (isReleaseRequest(response.request()) || path.startsWith('/api/')) responses.push(entry);
            if (isReleaseRequest(response.request()) && retryableStatus.has(entry.status))
                assetFailures.push(entry);
        });
        page.on('requestfailed', (request) => {
            const failure = request.failure()?.errorText;
            if (failure === 'net::ERR_ABORTED') return;
            const entry = { method: request.method(), path: new URL(request.url()).pathname, failure };
            responses.push(entry);
            if (isReleaseRequest(request) && retryableNetworkError.test(failure)) assetFailures.push(entry);
        });
        page.on('pageerror', (e) => {
            errors.push(e.message);
            console.error(e.message);
        });
        let status = 'PENDING',
            writes = 0,
            version = nomination;
        await page.route('**/*', async (route) => {
            const req = route.request(),
                path = new URL(req.url()).pathname;
            if (!path.startsWith('/api/')) return route.continue();
            const ok = (value) =>
                route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(value),
                });
            if (!path.includes('/governance/')) {
                if (req.method() !== 'GET') throw new Error('Unexpected production mutation blocked '+path);
                if (path === '/api/users/me') return ok({id:200,fullName:'Isolated CTSV',email:'reviewer@example.invalid',roles:['STUDENT_AFFAIR'],isActive:true,campusCode:'HAN'});
                if (path === '/api/clubs/1') return ok({id:1,code:'TEST',name:'Isolated Club',category:'TECHNOLOGY',isActive:true,campusCode:'HAN',managers:[],members:[]});
                // Notification subscriptions are outside this fixture. Stop streaming after one response.
                if (path === '/api/notifications/inbox/stream') return route.fulfill({ status: 403 });
                const semester={semesterCode:'FALL2026',label:'Fall 2026',start:'2026-08-15',end:'2026-12-31',isActive:true};
                if(path==='/api/v1/semesters')return ok([semester]);if(path==='/api/v1/semesters/active')return ok(semester);
                return ok({items:[],total:0,page:1,totalPages:0});
            }
            if (req.method() === 'POST') {
                writes++;
                const body = req.postDataJSON();
                assert.equal(body.expectedVersion, version);
                assert.ok(req.headers()['idempotency-key']);
                if (path.endsWith('/approve')) {
                    assert.equal(
                        body.effectiveFromUtc,
                        '2026-11-05T01:00:00.000Z',
                    );
                    assert.equal(
                        body.effectiveUntilUtc,
                        '2027-01-05T01:00:00.000Z',
                    );
                    status = 'APPROVED';
                } else {
                    assert.ok(path.endsWith('/revoke'));
                    status = 'REVOKED';
                }
                version = '22222222-2222-4222-8222-222222222222';
                return ok({ clubId: 1, id: nomination, status, version });
            }
            return ok({
                clubId: 1,
                items: [
                    {
                        id: nomination,
                        version,
                        memberName: 'Phó chủ nhiệm QA',
                        userId: 104,
                        proposedBy: 100,
                        status,
                    },
                ],
                page: 1,
                pageSize: 20,
                totalItems: 1,
                totalPages: 1,
                capabilities: { canReview: true },
            });
        });
        await page.addInitScript(()=>localStorage.setItem('fptux:session:v1',JSON.stringify({id:'isolated-vice-review',accessToken:'intercepted-not-a-real-token'})));
        const approve = page.getByRole('button', { name: 'Duyệt bổ nhiệm', exact: true });
        async function openNomination(url) {
            const response = await page.goto(url.href, {
                waitUntil: 'domcontentloaded',
                timeout: 60000,
            });
            assert.ok(response?.ok(), 'Admin page navigation returned HTTP ' + response?.status());
            await page.getByRole('heading', { name: 'Bổ nhiệm Phó chủ nhiệm', exact: true }).waitFor();
            await page.getByText('Phó chủ nhiệm QA', { exact: true }).waitFor();
            await approve.waitFor();
        }
        try {
            await openNomination(pageUrl);
        } catch (error) {
            // Retry startup only when Cloudflare document or asset delivery failed transiently.
            if (!assetFailures.length) throw error;
            console.warn('Retrying Admin page load at ' + width + 'px:', JSON.stringify(assetFailures));
            errors.length = 0;
            const retryUrl = new URL(pageUrl);
            retryUrl.searchParams.set('governanceRetry', '1');
            await openNomination(retryUrl);
        }
        await approve.click();
        await page
            .getByLabel('Hiệu lực từ (giờ Việt Nam)', { exact: true })
            .fill('2026-11-05T08:00');
        await page
            .getByLabel('Hiệu lực đến (giờ Việt Nam)', { exact: true })
            .fill('2027-01-05T08:00');
        await page
            .getByLabel('Lý do', { exact: true })
            .fill('Duyệt theo quyết định CTSV');
        await page
            .getByRole('button', { name: 'Xác nhận quyết định', exact: true })
            .click();
        await page
            .getByRole('button', { name: 'Thu hồi bổ nhiệm', exact: true })
            .click();
        await page
            .getByLabel('Lý do', { exact: true })
            .fill('Thu hồi quyết định');
        await page
            .getByRole('button', { name: 'Xác nhận quyết định', exact: true })
            .click();
        await page.getByText(/Đã thu hồi/).waitFor();
        assert.equal(writes, 2);
        assert.deepEqual(errors, []);
        assert.equal(
            await page.evaluate(
                () => document.documentElement.scrollWidth > innerWidth + 1,
            ),
            false,
        );
        await page.screenshot({
            path: results + '/vice-review-' + width + '.png',
            fullPage: true,
        });
        await page.close();
        console.log(
            `CTSV vice review ${width}: explicit Vietnam interval, approve and revoke passed`,
        );
    }
} catch (error) {
    if (current) {
        const { page, width, responses, errors } = current;
        const diagnostic = {
            width,
            page: page.url(),
            error: error.message,
            errors,
            responses,
            visibleText: await page.locator('body').innerText({ timeout: 2000 }).catch(() => ''),
        };
        fs.writeFileSync(results + '/failure-' + width + '.json', JSON.stringify(diagnostic, null, 2));
        await page.screenshot({ path: results + '/failure-' + width + '.png', timeout: 5000 }).catch(() => {});
        console.error('CTSV governance smoke failed:', JSON.stringify(diagnostic));
    }
    throw error;
} finally {
    await browser.close();
}
