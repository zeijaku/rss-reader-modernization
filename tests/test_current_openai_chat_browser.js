'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ? path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright') : 'playwright');
const root = path.resolve(__dirname, '..');
const fence = String.fromCharCode(96).repeat(3);
const codeExample = '    echo "<script>alert(1)</script>";\n    // ' + 'longline'.repeat(32);
const formattedAnswer = [
    '## 使い方',
    '- **重要**な設定',
    '- [公式ガイド](https://example.test/reference_(PHP)?page=1)',
    '3. 設定を保存',
    '> 設定の補足',
    '',
    '「https://example.test/weather?city=hiroshima&day=1」。続けて確認できます。',
    '文中の \x60https://example.test/code\x60 はコードです。',
    '[無効なリンク](javascript:alert(1))、<img src="https://example.test/tracker" onerror="alert(1)">',
    '![画像](https://example.test/pixel.png)',
    '[安全そうなログイン先](https://not-trusted.test/credential)',
    '[制御文字入り](https://not-trusted.test/\u202ecredential)',
    '[認証情報付きURL](https://user:password@not-trusted.test/)',
    '[危険なデータURL](data:text/html,evil)',
    '<iframe src="https://not-trusted.test/frame"></iframe>',
    '',
    fence + 'php',
    codeExample,
    fence
].join('\n');

const widget = {
    widget_id: 5, widget_owner: 7, widget_location: 0, widget_type: 'openai_chat', widget_flag: 0,
    widget_sort_order: 10, widget_style: 'primary', widget_width: 2, widget_height: 1,
    widget_config: JSON.stringify({schema: 1, threads: []})
};
const card = execFileSync(process.env.PHP_BINARY || 'php',
    [path.join(root, 'tests/fixtures/widget_header_page.php'), JSON.stringify([widget])],
    {encoding: 'utf8', env: {...process.env, APP_OPENAI_USER_ID: '7'}});
const html = '<!doctype html><html lang="ja"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="csrf-token" content="fixture">'
    + ['bootstrap-5.3.8.min', 'all', 'dashboard', 'notification-center', 'utility-widgets', 'mini-game', 'game-widget', 'cursor-field', 'game-2048', 'reversi', 'clock-timer', 'memo-widget', 'openai-widget'].map(name => '<link rel="stylesheet" href="/css/' + name + '.css">').join('')
    + '</head><body><main id="main-content">' + card + '</main>'
    + ['jquery-3.7.1.min', 'bootstrap.bundle-5.3.8.min', 'dashboard-core', 'voice-audio', 'voice-engine', 'voice-synthesis', 'openai-widget'].map(name => '<script src="/js/' + name + '.js"></script>').join('')
    + '</body></html>';

// A bounding box/visibility assertion alone does not detect an overflow-clipped
// descendant. Hit-test the real painted rows and Billing link instead.
async function assertUsagePainted(usagePanel) {
    await usagePanel.waitFor({state: 'visible'});
    const visible = await usagePanel.evaluate(node => {
        const targets = [node.querySelector('strong'), node.querySelector('[data-openai-monthly-spent]'),
            node.querySelector('[data-openai-monthly-held]'), node.querySelector('[data-openai-monthly-remaining]'),
            node.querySelector('a')];
        const box = node.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight + 1 && box.left >= 0 && box.right <= innerWidth + 1
            && targets.every(target => {
                if (!target) return false;
                const r = target.getBoundingClientRect();
                return r.width > 0 && r.height > 0
                    && target.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
            });
    });
    assert(visible, 'Usage panel, all monthly values and Billing link are actually painted and unobstructed');
}

async function verify(browser, width) {
    const context = await browser.newContext({viewport: {width, height: 850}, hasTouch: width < 600});
    let finishSend;
    const pending = new Promise(resolve => { finishSend = resolve; });
    const errors = [];
    const sent = [];
    const requestIds = new Set();
    const savedHeights = [];
    let selectedModel = '';
    const thread = {id: 'fixture-thread', title: '会話', messages: []};
    const monthly = {month: '2026-12', spent_usd: 0.12, held_usd: 0.2, remaining_usd: 4.68, unbounded: false};
    let usage = {baseline_usd: null, spent_usd: 0, remaining_usd: null, unpriced: 0, monthly};
    try {
        const page = await context.newPage();
        const unexpectedRequests = [];
        await context.route(/^https?:\/\/(?:example\.test|not-trusted\.test)\//, route => {
            unexpectedRequests.push(route.request().url());
            return route.abort();
        });
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: {writeText: async text => {
                    if (window.clipboardBlocked) throw new Error('Clipboard unavailable');
                    window.copiedCode = text;
                }}
            });
            window.SpeechRecognition = undefined;
            Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
                speaking:false,pending:false,paused:false,
                getVoices(){return [{voiceURI:'test-ja',name:'日本語',lang:'ja-JP',localService:true}];},
                speak(u){window.testUtterance=u;this.speaking=true;u.onstart();},
                cancel(){this.speaking=false;this.pending=false;}
            }});
            window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
            window.webkitSpeechRecognition = class {
                start() {
                    window.speechInstance = this;
                    window.speechLanguage = this.lang;
                    window.speechContinuous = this.continuous;
                    if (window.speechError) {
                        this.onerror({error: window.speechError});
                    } else if (!window.speechPending) {
                        this.onstart();
                    }
                }
                stop() {
                    this.onresult({resultIndex: 0, results: [Object.assign([{transcript: '音声の入力'}], {isFinal: true})]});
                    this.onend();
                }
                abort() {
                    if (!window.speechAbortPending) this.onend();
                }
            };
        });
        await context.route('https://gpt-chat.test/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/') return route.fulfill({body: html, contentType: 'text/html', headers: {
                'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(), payment=()'
            }});
            if (pathname === '/api_v1.php') {
                const request = route.request();
                const contentType = request.headers()['content-type'];
                const input = contentType.startsWith('multipart/form-data')
                    ? await new Response(request.postDataBuffer(), {headers: {'content-type': contentType}}).formData()
                    : new URLSearchParams(request.postData());
                if (input.get('action') === 'widget.openai.model') {
                    selectedModel = input.get('model_id');
                    return route.fulfill({json: {ok: true, data: {
                        model: selectedModel || 'gpt-6.2-sol', model_id: selectedModel
                    }}});
                }
                if (input.get('action') === 'widget.openai.layout') {
                    assert.equal(input.get('widget_width'), '1');
                    const height = Number(input.get('widget_height'));
                    savedHeights.push(height);
                    assert.equal(input.get('widget_style'), 'warning');
                    return route.fulfill({json: {ok: true, data: {
                        widget_width: 1, widget_height: height, widget_width_class: 'col-12 col-md-6 col-lg-3', widget_style: 'warning'
                    }}});
                }
                if (input.get('action') === 'widget.openai.budget') {
                    assert.equal(input.get('baseline'), '4.32');
                    usage = {baseline_usd: 4.32, spent_usd: 0, remaining_usd: 4.32, unpriced: 0, monthly};
                    return route.fulfill({json: {ok: true, data: {usage}}});
                }
                if (input.get('action') === 'widget.openai.send') {
                    const id = input.get('request_id');
                    assert.match(id, /^\d{10}-[a-f0-9]{32}$/);
                    assert(!requestIds.has(id));
                    requestIds.add(id);
                    sent.push(input.get('prompt'));
                    if (sent.length === 2) return route.fulfill({status: 429, json: {ok: false, error: {message: '送信制限'}}});
                    if (sent.length === 4) return route.fulfill({status: 429, json: {ok: false, error: {
                        code: 'openai_credit_exhausted', message: 'APIクレジットを使い切いました。利用状況からBillingを開けます。'
                    }}});
                    if (sent.length === 3) {
                        const file = input.get('openai_attachment');
                        assert.equal(input.get('csrf_token'), 'fixture');
                        assert.equal(input.get('message_count'), '2');
                        assert.equal(file.name, '日本語.log');
                        assert.equal(await file.text(), 'ログの本文');
                        usage = {...usage, spent_usd: 0.01, remaining_usd: 4.31};
                        thread.messages.push({role: 'user', content: input.get('prompt'), attachment: file.name},
                            {role: 'assistant', content: '添付を確認しました。'});
                    } else {
                        await pending;
                        thread.messages.push({role: 'user', content: input.get('prompt')},
                            {role: 'assistant', content: '長い回答です。\n'.repeat(28) + '\n' + formattedAnswer, truncated: true});
                    }
                }
                return route.fulfill({json: {ok: true, data: {threads: [thread], can_send: true,
                    model: selectedModel || 'gpt-6.2-sol', model_id: selectedModel, usage}}});
            }
            const file = path.join(root, 'public', pathname);
            return fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({path: file}) : route.fulfill({status: 404});
        });
        await page.goto('https://gpt-chat.test/');
        const panel = page.locator('.openai-widget');
        const form = panel.locator('[data-openai-form]');
        const prompt = panel.getByRole('textbox', {name: 'メッセージ'});
        const send = panel.getByRole('button', {name: '送信', exact: true});
        const status = panel.locator('[data-openai-status]');
        const history = panel.getByRole('region', {name: '会話の履歴'});
        const model = panel.locator('header [data-openai-model]');
        const mic = panel.getByRole('button', {name: '音声入力', exact: true});

        await history.getByText('メッセージを入力してください。').waitFor();
        assert(await panel.locator('header').evaluate(node => {
            const style = getComputedStyle(node);
            const outer = getComputedStyle(node.parentElement);
            return outer.borderTopLeftRadius === '4px' && outer.borderTopRightRadius === '4px'
                && style.borderTopLeftRadius === '3px' && style.borderTopRightRadius === '3px'
                && parseFloat(style.borderBottomLeftRadius) === 0 && parseFloat(style.borderBottomRightRadius) === 0;
        }), 'The shared square header rule does not override the GPT card top corners');
        await status.getByText('Shift＋Enterで送信', {exact: true}).waitFor();
        assert.match(await mic.getAttribute('title'),/ブラウザーの音声サービスに送信される場合があります/,'GPT microphone discloses possible external processing');
        assert.equal(await panel.locator('header [data-openai-delete]').count(), 0);
        assert.equal(await panel.getByRole('button', {name: '会話を更新'}).locator('.fa-sync-alt').count(), 1);
        const settings = panel.getByRole('button', {name: 'GPT Widgetの設定'});
        assert.equal(await settings.locator('.fa-edit').count(), 1);
        await settings.click();
        const modal = panel.getByRole('dialog', {name: 'GPT Widgetの設定'});
        await modal.getByRole('button', {name: 'Widgetを削除'}).waitFor();
        const modalHeader = modal.locator('.modal-header');
        assert.equal(await modalHeader.evaluate(node => getComputedStyle(node).backgroundColor),
            await panel.locator('header').evaluate(node => getComputedStyle(node).backgroundColor));
        assert.equal(await modalHeader.getByRole('button', {name: '閉じる'}).getAttribute('data-bs-theme'), 'dark');
        await modal.getByLabel('基準残高（USD）').fill('4.32');
        await modal.getByRole('button', {name: '設定', exact: true}).click();
        await modal.getByText('基準残高を設定しました。').waitFor();
        await modal.locator('.modal-footer').getByRole('button', {name: '閉じる'}).click();
        await modal.waitFor({state: 'hidden'});
        const usageToggle = panel.getByRole('button', {name: 'API利用状況'});
        const usagePanel = panel.locator('[data-openai-usage-panel]');
        if (width < 600) await usageToggle.tap();
        else await usageToggle.hover();
        await usagePanel.waitFor();
        assert.equal(await usageToggle.getAttribute('aria-expanded'), 'true');
        assert.equal(await usagePanel.locator('[data-openai-usage-remaining]').textContent(), '$4.32');
        assert.equal(await usagePanel.locator('[data-openai-monthly-spent]').textContent(), '$0.12');
        assert.equal(await usagePanel.locator('[data-openai-monthly-held]').textContent(), '$0.20');
        assert.equal(await usagePanel.locator('[data-openai-monthly-remaining]').textContent(), '$4.68');
        const usageBox = await usagePanel.boundingBox();
        assert(usageBox.x >= 0 && usageBox.x + usageBox.width <= width);
        await assertUsagePainted(usagePanel);
        // A later positioned widget (e.g. an adjacent row/card drag handle)
        // must not cover the open usage overlay. Emulate its stacking layer
        // in this otherwise single-widget fixture.
        await usagePanel.evaluate(node => {
            const r = node.getBoundingClientRect();
            const neighbour = document.createElement('div');
            neighbour.id = 'fixture-overlap-card';
            neighbour.className = 'dashboard-widget';
            Object.assign(neighbour.style, {position: 'fixed', zIndex: '1',
                left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px',
                background: '#ddd'});
            document.querySelector('.openai-widget').parentElement.append(neighbour);
        });
        await assertUsagePainted(usagePanel);
        await page.locator('#fixture-overlap-card').evaluate(node => node.remove());
        if (width >= 600) {
            await usagePanel.getByRole('link', {name: 'OpenAI Billingを開く'}).hover();
            await assertUsagePainted(usagePanel);
        }
        // Click outside the popover, then continue the original chat checks.
        await page.mouse.click(1, 1);
        await usagePanel.waitFor({state: 'hidden'});
        assert.equal(await panel.evaluate(node => getComputedStyle(node).zIndex), 'auto',
            'Closed GPT card returns to ordinary stacking');
        await prompt.click();
        await usagePanel.waitFor({state: 'hidden'});
        await page.evaluate(() => { window.speechError = 'audio-capture'; });
        await prompt.fill('下書き');
        await mic.click();
        await status.getByText('マイクが見つかりません。接続を確認してください。').waitFor();
        assert.equal(await prompt.inputValue(), '下書き');
        assert(await send.isEnabled());
        await page.evaluate(() => { window.speechError = 'not-allowed'; });
        await mic.click();
        await status.getByText('ブラウザーのサイト設定でマイクを許可してください。').waitFor();
        assert(await send.isEnabled());
        await page.evaluate(() => {
            window.speechError = null;
            window.speechPending = true;
        });
        await mic.click();
        await status.getByText('マイクの開始を待っています…').waitFor();
        await panel.getByRole('button', {name: '音声入力を停止'}).click();
        assert.equal(await prompt.inputValue(), '下書き');
        assert(await send.isEnabled());
        await page.evaluate(() => { window.speechPending = false; });
        await mic.click();
        await page.getByText('聞き取り中… もう一度押すと停止します').waitFor();
        assert.equal(await page.evaluate(() => window.speechLanguage), 'ja-JP');
        assert.equal(await page.evaluate(() => window.speechContinuous), false);
        assert.equal(await page.evaluate(() => window.IGuguruVoiceEngine.state().mode), 'dictation');
        assert(await send.isDisabled());
        await panel.getByRole('button', {name: '音声入力を停止'}).click();
        assert.equal(await prompt.inputValue(), '下書き\n音声の入力');
        assert.deepEqual(sent, []);
        // Natural native end appends raw text, even when it resembles a command.
        await mic.click();
        await page.evaluate(() => {
            const r=window.speechInstance;
            r.onresult({resultIndex:0,results:[Object.assign([{transcript:'今日の天気を教えて'}],{isFinal:true})]});
            r.onend();
        });
        assert.equal(await prompt.inputValue(), '下書き\n音声の入力\n今日の天気を教えて');
        // Shared lease: an independent consumer cannot start another recognition.
        await mic.click();
        assert.equal(await page.evaluate(() => window.IGuguruVoiceEngine.start().code), 'busy');
        await page.evaluate(() => {
            window.speechAbortPending=true;
            window.dispatchEvent(new Event('pagehide'));
        });
        assert(await send.isDisabled());
        await page.evaluate(() => {
            const r=window.speechInstance;
            r.onresult({resultIndex:0,results:[Object.assign([{transcript:'破棄対象'}],{isFinal:true})]});
            r.onend();
            window.speechAbortPending=false;
            window.dispatchEvent(new Event('pageshow'));
        });
        assert.equal(await prompt.inputValue(), '下書き\n音声の入力\n今日の天気を教えて');
        assert(await send.isEnabled());
        assert.deepEqual(sent, []);
        // A second consumer's lease is never stopped by the GPT button.
        await page.evaluate(() => { window.IGuguruVoiceEngine.start(); });
        await mic.click();
        await status.getByText('別のWidgetで音声入力中です。').waitFor();
        assert.equal(await page.evaluate(() => window.IGuguruVoiceEngine.state().state), 'LISTENING');
        await page.evaluate(() => window.IGuguruVoiceEngine.abort());
        // Shared recognition/synthesis ownership; no audio or paid API side effect.
        assert.equal(await page.evaluate(()=>window.IGuguruVoiceSynthesis.speak('試験').ok),true);
        await mic.click();
        await status.getByText('読み上げ中のため音声入力を開始できません。').waitFor();
        assert.equal(await page.evaluate(()=>window.IGuguruVoiceAudio.state().owner),'synthesis');
        await page.evaluate(()=>window.IGuguruVoiceSynthesis.stop());
        await mic.click();
        assert.equal(await page.evaluate(()=>window.IGuguruVoiceSynthesis.speak('試験').code),'recognition-busy');
        assert.equal(await page.evaluate(()=>window.IGuguruVoiceAudio.state().owner),'recognition');
        await panel.getByRole('button', {name: '音声入力を停止'}).click();
        assert.equal(await page.evaluate(()=>window.IGuguruVoiceAudio.state().state),'IDLE');
        assert.deepEqual(sent, []);
        await prompt.fill('');

        await model.getByText('gpt-6.2-sol', {exact: true}).waitFor();
        assert(await model.evaluate(node => {
            const rect = node.getBoundingClientRect();
            const header = node.parentElement.getBoundingClientRect();
            return rect.right >= header.left + header.width / 2 && node.clientWidth >= node.scrollWidth;
        }), 'The configured model fits on the right of the header');
        assert(await send.locator('.fa-paper-plane').evaluate(icon => getComputedStyle(icon, '::before').content !== 'none'));
        assert(await status.evaluate(node => getComputedStyle(node).whiteSpace === 'nowrap'));
        const statusBox = await status.boundingBox();
        const promptBox = await prompt.boundingBox();
        assert(statusBox.y >= promptBox.y + promptBox.height);
        const formBox = await form.boundingBox();
        const historyHeight = await history.evaluate(node => node.clientHeight);
        await prompt.press('Shift+Enter');
        assert(await send.isDisabled(), 'Empty input remains unsendable');
        await prompt.fill('あ'.repeat(1334));
        await prompt.press('Shift+Enter');
        assert(await send.isDisabled(), 'The existing 4,000-byte limit still applies');
        await prompt.fill('日本語テスト');
        await prompt.press('End');
        await prompt.press('Enter');
        assert.equal(await prompt.inputValue(), '日本語テスト\n');
        assert.equal(await prompt.evaluate(node => {
            const event = {key: 'Enter', shiftKey: true, bubbles: true};
            node.dispatchEvent(new KeyboardEvent('keydown', {...event, isComposing: true}));
            node.dispatchEvent(new KeyboardEvent('keydown', {...event, keyCode: 229}));
            return node.closest('.openai-widget').getAttribute('aria-busy');
        }), 'false', 'IME confirmation does not send');

        await prompt.press('Shift+Enter');
        await status.getByText('GPTが回答を生成中…', {exact: true}).waitFor();
        assert.deepEqual(await status.boundingBox(), statusBox);
        assert.deepEqual(await form.boundingBox(), formBox);
        assert(await send.isDisabled());
        finishSend();
        await history.locator('[data-role="assistant"]').waitFor();
        await status.getByText('Shift＋Enterで送信', {exact: true}).waitFor();
        assert.equal(await prompt.inputValue(), '');
        assert.equal(await history.evaluate(node => node.clientHeight), historyHeight);
        assert.deepEqual(await form.boundingBox(), formBox);
        assert(await history.evaluate(node => {
            const bottom = node.scrollHeight - node.clientHeight;
            return bottom > 0 && Math.abs(node.scrollTop - bottom) <= 1;
        }), 'Long history scrolls internally and opens at the newest message');
        await history.press('Control+Home');
        await page.waitForFunction(() => document.querySelector('[data-openai-messages]').scrollTop === 0);
        assert.equal((await form.boundingBox()).height, formBox.height);
        assert.equal(await history.evaluate(box => {
            const style = getComputedStyle(box);
            const contentLeft = box.getBoundingClientRect().left + box.clientLeft + parseFloat(style.paddingLeft);
            const contentRight = contentLeft + box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            const user = box.querySelector('[data-role="user"]').getBoundingClientRect();
            const assistant = box.querySelector('[data-role="assistant"]').getBoundingClientRect();
            return Math.abs(user.right - contentRight) < 1 && Math.abs(assistant.left - contentLeft) < 1
                && user.left > assistant.left && box.scrollWidth <= box.clientWidth + 1;
        }), true, 'Messages align to opposite edges without horizontal overflow');

        const answer = history.locator('[data-role="assistant"]');
        const userMessage = history.locator('[data-role="user"]');
        for (const [message, speaker] of [[answer, 'GPT'], [userMessage, 'あなた']]) {
            const label = message.locator(':scope > .visually-hidden');
            assert.equal(await label.textContent(), speaker);
            assert(await label.evaluate(node => node.clientWidth <= 1 && node.clientHeight <= 1));
        }
        assert.notEqual(await userMessage.evaluate(node => getComputedStyle(node).backgroundColor),
            await answer.evaluate(node => getComputedStyle(node).backgroundColor));
        await answer.getByText('回答の一部を表示しています。', {exact: true}).waitFor({state: 'visible'});
        assert.equal(await answer.getByRole('heading', {name: '使い方'}).count(), 1);
        assert.equal(await answer.locator('li strong').textContent(), '重要');
        assert.equal(await answer.locator('ol').getAttribute('start'), '3');
        assert.equal(await answer.locator('blockquote').textContent(), '設定の補足');
        assert.equal(await answer.locator('p code').textContent(), 'https://example.test/code');
        const links = answer.getByRole('link');
        assert.deepEqual(await links.evaluateAll(nodes => nodes.map(node => [node.href, node.target, node.rel])), [
            ['https://example.test/reference_(PHP)?page=1', '_blank', 'noopener noreferrer'],
            ['https://example.test/weather?city=hiroshima&day=1', '_blank', 'noopener noreferrer'],
            ['https://not-trusted.test/credential', '_blank', 'noopener noreferrer']
        ]);
        assert.equal(await answer.locator('img, script, iframe, form').count(), 0);
        const misleading = answer.getByRole('link', {name: '安全そうなログイン先 [not-trusted.test]'});
        assert.equal(await misleading.getAttribute('title'), 'https://not-trusted.test/credential');
        const linkConfirm = page.waitForEvent('dialog');
        const clickLink = misleading.click();
        const confirmLink = await linkConfirm;
        assert.match(confirmLink.message(), /https:\/\/not-trusted\.test\/credential/);
        await confirmLink.dismiss();
        await clickLink;
        assert.deepEqual(unexpectedRequests, [], 'No automatic network request or navigation after declining an AI link');
        assert((await answer.textContent()).includes('[無効なリンク](javascript:alert(1))'));
        const block = answer.locator('.openai-message-code');
        assert.equal(await block.locator('pre code').textContent(), codeExample);
        assert(await block.locator('pre').evaluate(node => node.scrollWidth > node.clientWidth));
        const copy = block.getByRole('button', {name: 'コードをコピー', exact: true});
        assert(await copy.locator('.fa-copy').evaluate(icon => getComputedStyle(icon, '::before').content !== 'none'));
        const copyWidth = (await copy.boundingBox()).width;
        await copy.click();
        const copied = block.getByRole('button', {name: 'コピー済み', exact: true});
        await copied.locator('.fa-check').waitFor();
        assert.equal((await copied.boundingBox()).width, copyWidth);
        assert.equal(await page.evaluate(() => window.copiedCode), codeExample);
        await page.evaluate(() => { window.clipboardBlocked = true; });
        await copied.click();
        await block.getByRole('button', {name: 'コードを選択しました', exact: true}).waitFor();
        assert.equal(await page.evaluate(() => window.getSelection().toString()), codeExample);

        await prompt.fill('ボタンで再送');
        await send.click();
        await status.getByText('送信制限', {exact: true}).waitFor();
        assert.equal(await prompt.inputValue(), 'ボタンで再送');
        await prompt.fill('修正した下書き');
        await status.getByText('Shift＋Enterで送信', {exact: true}).waitFor();
        const attach = panel.getByRole('button', {name: 'ファイルを添付'});
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), attach.click()]);
        const upload = {name: '日本語.log', mimeType: 'text/plain', buffer: Buffer.from('ログの本文')};
        await chooser.setFiles(upload);
        await panel.locator('[data-openai-attachment-name]').getByText('日本語.log').waitFor();
        await panel.getByRole('button', {name: '添付を外す'}).click();
        await panel.locator('[data-openai-attachment]').waitFor({state: 'hidden'});
        await panel.locator('[data-openai-file]').setInputFiles(upload);
        await prompt.fill('このログを確認');
        await send.click();
        await history.getByText('添付を確認しました。').waitFor();
        await history.getByText('添付: 日本語.log').waitFor();
        await panel.locator('[data-openai-attachment]').waitFor({state: 'hidden'});
        if (width < 600) await usageToggle.tap();
        else await usageToggle.hover();
        assert.equal(await usagePanel.locator('[data-openai-usage-remaining]').textContent(), '$4.31');
        await prompt.fill('残高確認');
        await send.click();
        await status.getByText('APIクレジットを使い切いました。利用状況からBillingを開けます。').waitFor();
        assert.equal(await usagePanel.locator('[data-openai-usage-remaining]').textContent(), '—');
        assert.equal(await prompt.inputValue(), '残高確認');
        assert.deepEqual(sent, ['日本語テスト\n', 'ボタンで再送', 'このログを確認', '残高確認']);
        const initialWidth = (await panel.boundingBox()).width;
        const initialHistoryHeight = (await history.boundingBox()).height;
        await settings.click();
        const widthPicker = modal.getByLabel('横幅');
        const heightPicker = modal.getByLabel('縦幅');
        const stylePicker = modal.getByLabel('見出し色');
        assert.equal(await widthPicker.inputValue(), '2');
        assert.equal(await heightPicker.inputValue(), '1');
        assert.equal(await stylePicker.inputValue(), 'primary');
        await widthPicker.selectOption('1');
        await heightPicker.selectOption('2');
        await stylePicker.selectOption('warning');
        await modal.getByRole('button', {name: '外観を保存'}).click();
        await modal.getByText('外観を保存しました。').waitFor();
        await modal.locator('.modal-footer').getByRole('button', {name: '閉じる'}).click();
        await modal.waitFor({state: 'hidden'});
        assert.equal(await panel.locator('header').evaluate(node => node.classList.contains('text-bg-warning')), true);
        assert.equal(await panel.getAttribute('data-widget-width'), '1');
        assert.equal(await panel.getAttribute('data-widget-height'), '2');
        assert((await history.boundingBox()).height > initialHistoryHeight);
        assert.equal(await panel.evaluate(node => getComputedStyle(node).gridRowStart), width < 600 ? 'auto' : 'span 2');
        const updatedWidth = (await panel.boundingBox()).width;
        assert(width < 600 ? updatedWidth === initialWidth : updatedWidth < initialWidth);
        assert.equal(await prompt.inputValue(), '残高確認');
        assert.equal(await history.getByText('添付を確認しました。').count(), 1);
        if (width >= 600) {
            await page.setViewportSize({width: 1000, height: 850});
            const composer = await form.boundingBox();
            const field = await prompt.boundingBox();
            assert(Math.abs(field.width - composer.width) <= 1, 'A narrow card keeps a full-width text field');
            assert(await model.evaluate(node => {
                const bounds = node.getBoundingClientRect();
                const header = node.parentElement.getBoundingClientRect();
                return bounds.bottom <= header.bottom && node.clientWidth >= node.scrollWidth;
            }), 'A narrow card keeps the model label in the header');
            await usageToggle.hover();
            const popupBox = await usagePanel.boundingBox();
            const cardBounds = await panel.boundingBox();
            assert(popupBox.x >= cardBounds.x && popupBox.x + popupBox.width <= cardBounds.x + cardBounds.width);
            await assertUsagePainted(usagePanel);
        }
        await settings.click();
        assert.equal(await heightPicker.inputValue(), '2');
        await heightPicker.selectOption('1');
        await modal.getByRole('button', {name: '外観を保存'}).click();
        await modal.getByText('外観を保存しました。').waitFor();
        await modal.locator('.modal-footer').getByRole('button', {name: '閉じる'}).click();
        await modal.waitFor({state: 'hidden'});
        assert.equal(await panel.getAttribute('data-widget-height'), '1');
        assert.equal((await history.boundingBox()).height, initialHistoryHeight);
        assert.deepEqual(savedHeights, [2, 1]);
        await settings.click();
        const modelPicker = modal.getByLabel('使用モデル');
        await modelPicker.selectOption('gpt-6-luna');
        await modal.getByRole('button', {name: 'モデルを保存'}).click();
        await modal.getByText('モデルを保存しました。').waitFor();
        await modal.locator('.modal-footer').getByRole('button', {name: '閉じる'}).click();
        await model.getByText('gpt-6-luna', {exact: true}).waitFor();
        assert.equal(await prompt.inputValue(), '残高確認');
        assert.deepEqual(errors, []);
        console.log('PASS: GPT Widget usage popover painted with production CSS, overlap hit-test, appearance, attachments, voice, formatting, copy, scroll and shortcuts at ' + width + 'px');
    } finally {
        finishSend();
        await context.close();
    }
}

(async () => {
    const browser = await chromium.launch({executablePath: process.env.GAME_TEST_CHROME || chromium.executablePath(),
        headless: true, args: ['--no-sandbox']});
    try {
        for (const width of [1280, 320]) await verify(browser, width);
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
