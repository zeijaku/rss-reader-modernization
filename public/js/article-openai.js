(function (window, document, $) {
    'use strict';
    const dialog = document.getElementById('articleOpenaiModal');
    const button = document.querySelector('#articleActionsMenu .article-action-openai');
    if (!dialog || !button) return;

    const get = name => dialog.querySelector('[data-article-openai-' + name + ']');
    const form = get('form');
    const model = document.getElementById('articleOpenaiModel');
    const question = document.getElementById('articleOpenaiQuestion');
    const submit = form.querySelector('button[type="submit"]');
    const status = get('status');
    const result = get('result');
    const core = window.IGuguruDashboardCore;

    // Keep only a pending marker in this tab, never the prompt or file contents.
    const paidPending = new Set();
    function paidBegin(scope) {
        const storageKey = 'rss-openai-pending:' + location.pathname + ':' + scope;
        let pending = paidPending.has(storageKey);
        try { pending = pending || sessionStorage.getItem(storageKey) === '1'; } catch (_) {}
        if (pending && !window.confirm('前の送信は課金済みの可能性があります。利用状況と回答を確認しましたか？ 新たに送信しますか？')) return null;
        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        const id = Math.floor(Date.now() / 1000) + '-' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        paidPending.add(storageKey);
        try { sessionStorage.setItem(storageKey, '1'); } catch (_) {}
        return {id, storageKey};
    }
    function paidFinish(attempt) {
        if (!attempt) return;
        paidPending.delete(attempt.storageKey);
        try { sessionStorage.removeItem(attempt.storageKey); } catch (_) {}
    }
    function paidKnownRejection(status, error) {
        if (error?.charge_uncertain === true) return false;
        return status === 400 || status === 401 || status === 403 || status === 404
            || status === 413 || status === 422 || status === 429
            || (status === 409 && error?.code === 'openai_chat_conflict')
            || ['openai_not_configured', 'openai_key_rejected', 'openai_model_unavailable'].includes(error?.code);
    }

    const encoder = new TextEncoder();
    let article = null;
    let busy = false;

    function boundedText(value, limit) {
        return Array.from(String(value || '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim())
            .slice(0, limit).join('');
    }

    function open(event) {
        event.preventDefault();
        const menu = window.IGuguruDashboardArticleMenu;
        const trigger = menu?.getTrigger();
        if (!trigger || button.disabled) return;
        const $trigger = $(trigger);
        const $card = $trigger.closest('.feed-card');
        const row = $trigger.closest('[data-feed-item-index]');
        const index = row.attr('data-feed-item-index');
        const item = index === undefined ? null : $card.data('feed-render-items')?.[Number(index)];
        const url = trigger.getAttribute('data-article-url');
        if (!url) return;
        article = {
            title: boundedText(trigger.getAttribute('data-article-title'), 500) || 'タイトルなし',
            url,
            summary: boundedText(item?.summary, 3000)
        };
        get('title').textContent = article.title;
        get('url').textContent = article.url;
        const details = get('details');
        details.hidden = article.summary === '';
        details.open = false;
        get('summary').textContent = article.summary;
        get('title-only').hidden = !details.hidden;
        question.value = '';
        model.value = '';
        model.disabled = busy;
        submit.disabled = busy;
        status.textContent = busy ? '前の質問を処理しています…' : '';
        result.hidden = true;
        get('answer').textContent = '';
        menu.closeArticleActionsMenu(false);
        window.bootstrap.Modal.getOrCreateInstance(dialog).show(trigger);
    }

    button.addEventListener('click', open);
    dialog.addEventListener('shown.bs.modal', () => question.focus());
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy || !article) return;
        const prompt = question.value.trim();
        if (!prompt || encoder.encode(prompt).length > 4000) {
            status.textContent = '質問を入力してください。上限は4,000バイトです。';
            return;
        }
        const attempt = paidBegin('article');
        if (!attempt) return;
        const current = article;
        busy = submit.disabled = true;
        model.disabled = true;
        result.hidden = true;
        status.textContent = 'GPTが回答を生成中…';
        try {
            const response = await core.apiRequestPromise('widget.openai.article',
                {...current, question: prompt, model_id: model.value, request_id: attempt.id}, 45000);
            if (response?.ok || paidKnownRejection(0, response?.error)) paidFinish(attempt);
            if (article !== current) return;
            if (response?.ok && response.data) {
                get('answer').textContent = response.data.answer;
                result.hidden = false;
                status.textContent = response.data.truncated ? '回答の一部を表示しています。' : '回答が届きました。';
            } else {
                status.textContent = response?.error?.message || '回答を取得できませんでした。';
            }
        } catch (failure) {
            const error = failure.xhr?.responseJSON?.error;
            if (paidKnownRejection(failure.xhr?.status, error)) paidFinish(attempt);
            if (article === current) status.textContent = core.apiErrorMessage(failure.xhr || null, failure.textStatus || '')
                + (paidPending.has(attempt.storageKey) ? ' 課金済みの可能性があります。再送前に確認してください。' : '');
        } finally {
            busy = submit.disabled = false;
            model.disabled = false;
            if (article !== current) status.textContent = '';
        }
    });
})(window, document, jQuery);
