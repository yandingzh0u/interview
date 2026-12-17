/* 背题 · 前端逻辑 */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const SESSION_KEY = 'beiti.session.v3';

  const state = {
    items: [],
    fw: null,
    view: 'review',
    step: 0,
    session: null,
    filter: { domain: '', order: 'seq' },
    bankFilter: 'active',
    bankDomain: '',
    search: '',
    editing: null,
    editDomain: '',
    editFu: [],
    editNote: '',
  };

  const el = {
    banner: $('#banner'),
    offline: $('#offline'),
    offlineRetry: $('#offlineRetry'),
    posInfo: $('#posInfo'),
    filterState: $('#filterState'),
    saveState: $('#saveState'),
    btnFilter: $('#btnFilter'),
    progressBar: $('#progressBar'),
    viewReview: $('#view-review'),
    viewBank: $('#view-bank'),
    stage: $('#stage'),
    qMeta: $('#qMeta'),
    qText: $('#qText'),
    qAliases: $('#qAliases'),
    layers: $('#layers'),
    hint: $('#hint'),
    emptyState: $('#emptyState'),
    summary: $('#summary'),
    filterPop: $('#filterPop'),
    orderChips: $('#orderChips'),
    domainChips: $('#domainChips'),
    domainTabs: $('#domainTabs'),
    bankList: $('#bankList'),
    bankStat: $('#bankStat'),
    searchInput: $('#searchInput'),
    drawer: $('#drawer'),
    drawerTitle: $('#drawerTitle'),
    drawerId: $('#drawerId'),
    drawerOrigin: $('#drawerOrigin'),
    fQ: $('#fQ'),
    fAliases: $('#fAliases'),
    domainPicker: $('#domainPicker'),
    fDomain: $('#fDomain'),
    fAnswer: $('#fAnswer'),
    fuEditor: $('#fuEditor'),
    fNote: $('#fNote'),
    noteBlock: $('#noteBlock'),
    noteBody: $('#noteBody'),
    btnDelete: $('#btnDelete'),
    mask: $('#mask'),
    importModal: $('#importModal'),
    importText: $('#importText'),
    importCount: $('#importCount'),
  };

  // ---------------- 基础工具 ----------------

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function md(text) {
    if (!text) return '';
    const safe = String(text).replace(/<script/gi, '&lt;script');
    try {
      return marked.parse(safe, { breaks: true, gfm: true });
    } catch {
      return `<p>${escapeHtml(safe)}</p>`;
    }
  }

  function paint(root) {
    $$('pre code', root).forEach((block) => {
      try {
        hljs.highlightElement(block);
      } catch {}
    });
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function normQ(s) {
    return String(s)
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[，。？！、；：""''（）【】《》,.?!;:()\[\]]/g, '');
  }

  function setSaveState(text, isError = false) {
    el.saveState.textContent = text;
    el.saveState.classList.toggle('is-error', isError);
  }

  async function api(path, body) {
    const opt =
      body === undefined
        ? {}
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    const res = await fetch(path, opt);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
    return data;
  }

  // ---------------- 答案与展示层 ----------------

  function defaultCatId() {
    const first = state.fw && Array.isArray(state.fw.categories) && state.fw.categories[0];
    return (first && first.id) || '默认';
  }

  function answerOf(item) {
    return (item && Array.isArray(item.segments) ? item.segments : [])
      .map((s) => (typeof s === 'string' ? s.trim() : ''))
      .filter(Boolean)
      .join('\n\n');
  }

  function buildLayers(item) {
    const layers = [];
    const ans = answerOf(item);
    if (ans) {
      layers.push({ key: 'ans', kind: 'seg', label: '参考答案', text: ans });
    }
    if ((item.fu || []).length) {
      layers.push({ key: 'fu', kind: 'fu', label: '追问' });
    }
    return layers;
  }

  function isBlank(item) {
    return !answerOf(item) && !(item.fu || []).length;
  }

  function originBadgeHtml(item) {
    if (isBlank(item)) return '<span class="origin-pill is-blank">空白题</span>';
    if (item.edited) return '<span class="origin-pill is-edited">已修改</span>';
    return '<span class="origin-pill is-default">默认答案</span>';
  }

  // ---------------- 数据加载 ----------------

  async function loadAll() {
    try {
      const [fwRes, qRes] = await Promise.all([fetch('/api/frameworks'), fetch('/api/questions')]);
      if (!qRes.ok) throw new Error('服务返回 ' + qRes.status);
      hideOffline();

      if (fwRes.ok) {
        state.fw = await fwRes.json();
      }

      const data = await qRes.json();
      state.items = data.items || [];
      if (data.errors && data.errors.length) {
        const sample = data.errors.slice(0, 3).map((e) => `第 ${e.line} 行：${e.msg}`).join('；');
        showBanner(
          `bank.jsonl 有 ${data.errors.length} 行无法解析，已跳过。${sample}。如果在记事本里改过，请确认保存为 UTF-8 编码。`
        );
      }
      restoreSession();
      renderAll();
    } catch (err) {
      // 连不上服务 ≠ 题库为空。这两种情况必须分开显示，否则会以为题目丢了。
      showOffline();
    }
  }

  function showOffline() {
    el.offline.hidden = false;
  }

  function hideOffline() {
    el.offline.hidden = true;
  }

  function watchConnection() {
    el.offlineRetry.addEventListener('click', () => {
      loadAll();
    });
    setInterval(async () => {
      try {
        const r = await fetch('/api/questions', { cache: 'no-store' });
        if (r.ok && !el.offline.hidden) {
          hideOffline();
          await loadAll();
        } else if (!r.ok) {
          showOffline();
        }
      } catch {
        showOffline();
      }
    }, 8000);
  }

  function showBanner(text) {
    el.banner.textContent = text;
    el.banner.hidden = false;
  }

  // ---------------- 会话 ----------------

  function aliveItems() {
    return state.items.filter((x) => !x.deleted);
  }

  function domainOf(item) {
    const d = item && typeof item.domain === 'string' ? item.domain.trim() : '';
    return d || '未分类';
  }

  function domains() {
    const alive = aliveItems().slice().sort(byFixedOrder);
    const seen = new Map();
    for (const x of alive) {
      const d = domainOf(x);
      seen.set(d, (seen.get(d) || 0) + 1);
    }
    const list = [...seen.entries()];
    const idx = list.findIndex(([name]) => name === '未分类');
    if (idx > -1) {
      const [u] = list.splice(idx, 1);
      list.push(u);
    }
    return list;
  }

  function buildQueue(filter) {
    let pool = aliveItems();
    if (filter.domain) pool = pool.filter((x) => domainOf(x) === filter.domain);

    if (filter.order === 'random') {
      pool = shuffle(pool.slice());
    } else {
      pool = pool.slice().sort(byFixedOrder);
    }
    return pool.map((x) => x.id);
  }

  function newSession(filter) {
    const queue = buildQueue(filter);
    state.session = {
      queue,
      idx: 0,
      filter: { ...filter },
      startedAt: Date.now(),
      done: queue.length === 0,
    };
    state.step = 0;
    persistSession();
  }

  function persistSession() {
    if (!state.session) return;
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(state.session));
    } catch {}
  }

  function restoreSession() {
    let raw = null;
    try {
      raw = localStorage.getItem(SESSION_KEY);
    } catch {}
    if (!raw) return;
    let s;
    try {
      s = JSON.parse(raw);
    } catch {
      return;
    }
    if (!s || !Array.isArray(s.queue) || !s.queue.length || s.done) return;
    if (s.idx >= s.queue.length) return;
    const alive = new Set(aliveItems().map((x) => x.id));
    if (!s.queue.every((id) => alive.has(id))) return;
    const savedDomain = (s.filter && s.filter.domain) || '';
    state.session = {
      ...s,
      filter: { domain: savedDomain, order: (s.filter && s.filter.order) || 'seq' },
    };
    state.filter = {
      domain: savedDomain,
      order: (s.filter && s.filter.order) || 'seq',
    };
    syncQueueWithItems();
  }

  // 存档里的队列是上次打开时的快照，之后新录的题不在里面。
  // 每次渲染主页都按当前题库补一次，缺了就补回来——否则主页会一直少一道，刷新也不出现。
  function syncQueueWithItems() {
    const sess = state.session;
    if (!sess || sess.done) return;
    const want = buildQueue(sess.filter);
    const have = new Set(sess.queue);
    const missing = want.filter((id) => !have.has(id));
    if (!missing.length) return;
    const currentId = sess.queue[sess.idx];
    // 按录入顺序时直接按当前题库重建（顺序不变）；随机模式不动已有顺序，补在末尾
    sess.queue = sess.filter.order === 'random' ? sess.queue.concat(missing) : want;
    const at = sess.queue.indexOf(currentId);
    sess.idx = at < 0 ? 0 : at;
    persistSession();
  }

  function currentItem() {
    const s = state.session;
    if (!s || s.done) return null;
    return state.items.find((x) => x.id === s.queue[s.idx]) || null;
  }

  // ---------------- 渲染：背诵 ----------------

  function renderAll() {
    renderReview();
    renderDomainTabs();
    renderBank();
    renderFilterPopover();
  }

  // 顶部那个「只看 xxx」：筛选生效时必须看得见。
  function renderFilterState() {
    const dom = (state.filter && state.filter.domain) || '';
    const isReview = state.view === 'review';
    el.btnFilter.hidden = !isReview;
    el.btnFilter.classList.toggle('is-active', isReview && Boolean(dom || state.filter.order === 'random'));
    el.filterState.hidden = !dom || !isReview;
    el.filterState.innerHTML = dom
      ? `只看 ${escapeHtml(dom)}<button type="button" data-fclear title="取消筛选，回到全部题目">✕</button>`
      : '';
  }

  function renderReview() {
    if (state.view !== 'review') return;

    renderFilterState();

    if (aliveItems().length === 0) {
      el.stage.hidden = true;
      el.emptyState.hidden = false;
      el.summary.hidden = true;
      el.progressBar.style.width = '0';
      el.posInfo.textContent = '';
      return;
    }

    el.emptyState.hidden = true;

    if (!state.session) newSession(state.filter);
    if (!state.session || state.session.done) return renderSummary();
    syncQueueWithItems();

    const sess = state.session;
    let item = currentItem();
    let guard = 0;
    while (!item && guard < sess.queue.length) {
      sess.idx = (sess.idx + 1) % sess.queue.length;
      guard += 1;
      item = currentItem();
    }
    if (!item) {
      sess.done = true;
      persistSession();
      return renderReview();
    }

    el.stage.hidden = false;
    el.summary.hidden = true;

    const dom = item.domain && item.domain.trim();
    const domHtml = dom ? `<span class="domain-chip">${escapeHtml(dom)}</span>` : '';
    el.qMeta.innerHTML = `${domHtml}${originBadgeHtml(item)}`;

    el.qText.textContent = item.q;
    const aliases = Array.isArray(item.aliases) ? item.aliases.map((s) => String(s || '').trim()).filter(Boolean) : [];
    if (aliases.length) {
      el.qAliases.hidden = false;
      el.qAliases.innerHTML =
        `<span class="q-aliases-tag">另一些问法</span>` +
        `<ul class="q-aliases-list">${aliases.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>`;
    } else {
      el.qAliases.hidden = true;
      el.qAliases.innerHTML = '';
    }

    // 答案与追问：增量渲染，避免每次都重放动画
    renderLayers(item);

    const layers = buildLayers(item);
    el.hint.innerHTML = hintHtml(layers);

    if (!layers.length) {
      el.layers.innerHTML = `<div class="empty-note">这道题还没有参考答案。先自己讲一遍，再去「题库」把答案补上。</div>`;
      el.layers.dataset.qid = item.id;
      el.layers.dataset.count = '0';
    }

    renderNote(item);

    const total = sess.queue.length;
    el.posInfo.textContent = `${Math.min(sess.idx + 1, total)} / ${total}`;
    el.progressBar.style.width = `${((sess.idx + 1) / total) * 100}%`;
  }

  // 备注：写给自己看的注释。折叠收在步骤下面、答案上面——
  // 位置固定，不会被展开的答案挤到屏幕外；默认收起，不提前泄底。
  function renderNote(item) {
    el.noteBlock.hidden = false;

    // 换题就收起，免得上一题的注释留在下一题上
    if (el.noteBlock.dataset.qid !== item.id) {
      el.noteBlock.open = false;
      el.noteBlock.dataset.qid = item.id;
    }

    const note = item.note ? String(item.note).trim() : '';
    if (!note) {
      el.noteBlock.classList.add('is-empty');
      el.noteBody.innerHTML =
        `<div class="note-empty">这道题还没有备注。` +
        `<button type="button" class="note-add" data-noteadd="${escapeHtml(item.id)}">写一条</button>` +
        `</div>`;
      return;
    }

    el.noteBlock.classList.remove('is-empty');
    el.noteBody.innerHTML = md(note);
    paint(el.noteBlock);
  }

  function renderLayers(item) {
    const want = buildLayers(item).slice(0, state.step);
    const sameQuestion = el.layers.dataset.qid === item.id;
    let done = Number(el.layers.dataset.count || 0);

    // 换题、回退、或有旧内容需要清掉：整块重建一次
    if (!sameQuestion || done > want.length) {
      el.layers.innerHTML = '';
      el.layers.dataset.qid = item.id;
      el.layers.dataset.count = '0';
      done = 0;
    }

    if (done >= want.length) return;

    const html = want.slice(done).map((L) => layerHTML(L, item)).join('');
    const before = el.layers.children.length;
    el.layers.insertAdjacentHTML('beforeend', html);

    [...el.layers.children].slice(before).forEach((node) => paint(node));
    el.layers.dataset.count = String(want.length);
  }

  function layerHTML(L, item) {
    if (L.kind === 'fu') {
      return `<section class="layer l-fu">
        <div class="layer-head"><span class="layer-num is-plain">问</span><span class="layer-label">面试官接着会问</span></div>
        <div class="layer-body">${fuHtml(item)}</div>
      </section>`;
    }
    return `<section class="layer l-seg">
      <div class="layer-head">
        <span class="layer-label">${escapeHtml(L.label)}</span>
      </div>
      <div class="layer-body markdown">${md(L.text)}</div>
    </section>`;
  }

  function fuHtml(item) {
    return (
      '<div class="fu-list">' +
      item.fu
        .map(
          (f, i) => `<div class="fu-item${f.hint ? ' has-hint' : ''}">
            <div class="fu-item-head"${f.hint ? ` data-fu="${i}"` : ''}>
              <span class="fu-idx">${i + 1}</span>
              <span class="fu-q">${escapeHtml(f.q)}</span>
              ${f.hint ? `<button type="button" class="fu-toggle" data-fu="${i}">看答案</button>` : ''}
            </div>
            ${f.hint ? `<div class="fu-hint markdown" data-fuhint="${i}" hidden>${md(f.hint)}</div>` : ''}
          </div>`
        )
        .join('') +
      '</div>'
    );
  }

  function renderSummary() {
    el.stage.hidden = true;
    el.emptyState.hidden = true;
    el.summary.hidden = false;
    el.progressBar.style.width = '0';
    el.posInfo.textContent = '';

    el.summary.innerHTML = `
      <h2 class="summary-title">这个领域下没有题目</h2>
      <p class="summary-sub">换个领域，或者先把题目录进来。</p>
      <div class="summary-actions">
        <button class="primary-btn" id="btnResetScope">看全部题目</button>
        <button class="text-btn" id="btnToBank2">去题库</button>
      </div>`;

    $('#btnResetScope').addEventListener('click', () => {
      state.filter = { domain: '', order: 'seq' };
      state.session = null;
      renderFilterPopover();
      renderReview();
    });
    $('#btnToBank2').addEventListener('click', () => switchView('bank'));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // ---------------- 渲染：题库 ----------------

  function renderDomainTabs() {
    const list = domains();
    const total = aliveItems().length;
    if (state.bankDomain && !list.some(([name]) => name === state.bankDomain)) {
      state.bankDomain = '';
    }
    el.domainTabs.innerHTML =
      `<button class="domain-tab ${state.bankDomain ? '' : 'is-active'}" data-bankdomain="">` +
      `<span>全部领域</span><span class="domain-tab-count">${total}</span></button>` +
      list
        .map(
          ([name, count]) =>
            `<button class="domain-tab ${state.bankDomain === name ? 'is-active' : ''}" data-bankdomain="${escapeHtml(name)}">` +
            `<span>${escapeHtml(name)}</span><span class="domain-tab-count">${count}</span></button>`
        )
        .join('');
  }

  function byFixedOrder(a, b) {
    if (a.createdAt < b.createdAt) return -1;
    if (a.createdAt > b.createdAt) return 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  function bankRowHtml(x, num) {
    const numStr = String(num).padStart(2, '0');
    const hasNote = x.note && x.note.trim();
    return `
      <div class="q-row ${x.deleted ? 'is-deleted' : ''}" data-id="${x.id}">
        <span class="q-row-idx">${numStr}</span>
        <div class="q-row-title">${escapeHtml(x.q.replace(/\n+/g, ' '))}</div>
        <div class="q-row-tags">
          ${hasNote ? '<span class="has-note">备注</span>' : ''}
          ${x.deleted ? '' : originBadgeHtml(x)}
          <span class="q-row-arrow" aria-hidden="true">›</span>
        </div>
      </div>`;
  }

  function renderBank() {
    const activeOrdered = aliveItems().sort(byFixedOrder);
    const domainOrderMap = new Map();
    const domainCounters = new Map();
    for (const x of activeOrdered) {
      const d = domainOf(x);
      const n = (domainCounters.get(d) || 0) + 1;
      domainCounters.set(d, n);
      domainOrderMap.set(x.id, n);
    }

    let list = state.items.slice();
    const kw = state.search.trim().toLowerCase();
    const isIdQuery = /^q_[a-z0-9_]+$/i.test(kw);

    if (isIdQuery) {
      // 搜题目 ID（如 q_rd05dl）时跨领域/类型直达，优先匹配在用题，没命中再兜底查回收站
      const pool =
        state.bankFilter === 'deleted'
          ? list.filter((x) => x.deleted)
          : list.filter((x) => !x.deleted);
      list = pool.filter((x) => (x.id || '').toLowerCase().includes(kw));
      if (!list.length && state.bankFilter !== 'deleted') {
        list = state.items.filter((x) => x.deleted && (x.id || '').toLowerCase().includes(kw));
      }
    } else {
      if (state.bankFilter === 'deleted') {
        list = list.filter((x) => x.deleted);
      } else {
        list = list.filter((x) => !x.deleted);
        if (state.bankDomain) list = list.filter((x) => domainOf(x) === state.bankDomain);
        if (state.bankFilter === 'default') list = list.filter((x) => !x.edited && !isBlank(x));
        else if (state.bankFilter === 'edited') list = list.filter((x) => x.edited && !isBlank(x));
        else if (state.bankFilter === 'empty') list = list.filter((x) => isBlank(x));
      }

      if (kw) {
        list = list.filter((x) =>
          [
            x.id || '',
            x.domain || '',
            x.q,
            (x.aliases || []).join(' '),
            (x.segments || []).join(' '),
            (x.fu || []).map((f) => `${f.q || ''} ${f.hint || ''}`).join(' '),
            x.note || '',
          ]
            .join('\n')
            .toLowerCase()
            .includes(kw)
        );
      }
    }

    list.sort(byFixedOrder);
    el.bankStat.textContent = `${list.length} 题`;

    if (!list.length) {
      const text =
        state.bankFilter === 'deleted'
          ? '回收站是空的'
          : state.search
            ? '没有匹配的题目'
            : state.bankFilter === 'default'
              ? '当前筛选下没有未修改的默认答案'
              : state.bankFilter === 'edited'
                ? '当前筛选下还没有手动修改过的题目'
                : state.bankFilter === 'empty'
                  ? '没有空白题，答案已全部补齐'
                  : state.bankDomain
                    ? '当前领域下还没有题目'
                    : '还没有题目，点右上角「新建题目」或「批量导入」';
      el.bankList.innerHTML = `<div class="list-empty">${text}</div>`;
      return;
    }

    // 「全部领域」或按 ID 跨领域直达时按领域分组展示，方便一眼看出所属板块；回收站直接平铺。
    if (state.bankFilter !== 'deleted' && (!state.bankDomain || isIdQuery) && !list.some((x) => x.deleted)) {
      const domainOrder = domains().map(([name]) => name);
      const grouped = new Map(domainOrder.map((d) => [d, []]));
      for (const x of list) {
        const d = domainOf(x);
        if (!grouped.has(d)) grouped.set(d, []);
        grouped.get(d).push(x);
      }
      const chunks = [];
      for (const [d, rows] of grouped) {
        if (!rows.length) continue;
        chunks.push(
          `<div class="domain-group-head">` +
            `<span class="domain-group-name">${escapeHtml(d)}</span>` +
            `<span class="domain-group-count">${rows.length} 题</span>` +
          `</div>` +
          rows.map((x, idx) => bankRowHtml(x, domainOrderMap.get(x.id) || idx + 1)).join('')
        );
      }
      el.bankList.innerHTML = chunks.join('');
      return;
    }

    el.bankList.innerHTML = list
      .map((x, idx) => bankRowHtml(x, !x.deleted && domainOrderMap.has(x.id) ? domainOrderMap.get(x.id) : idx + 1))
      .join('');
  }

  function renderFilterPopover() {
    $$('[data-order]', el.orderChips).forEach((b) =>
      b.classList.toggle('is-active', b.dataset.order === state.filter.order)
    );

    el.domainChips.innerHTML =
      `<button class="chip ${state.filter.domain ? '' : 'is-active'}" data-fdomain="">不限</button>` +
      domains()
        .map(
          ([name]) =>
            `<button class="chip ${state.filter.domain === name ? 'is-active' : ''}" data-fdomain="${escapeHtml(name)}">${escapeHtml(name)}</button>`
        )
        .join('');
  }

  // ---------------- 背诵交互 ----------------

  function advance() {
    const item = currentItem();
    if (!item) return;
    const layers = buildLayers(item);
    if (state.step >= layers.length) return;

    state.step += 1;

    const before = el.layers.children.length;
    renderLayers(item);
    el.hint.innerHTML = hintHtml(layers);

    const added = [...el.layers.children].slice(before);
    if (added.length) {
      const last = added[added.length - 1];
      const rect = last.getBoundingClientRect();
      if (rect.bottom > window.innerHeight - 130) {
        window.scrollBy({ top: rect.top - 120, behavior: 'smooth' });
      }
    }
  }

  function hintHtml(layers) {
    const s = state.session;
    const total = s ? s.queue.length : 0;
    const idx = s ? s.idx : 0;

    if (state.step < layers.length) {
      const nextLayer = layers[state.step];
      const tip = nextLayer && nextLayer.kind === 'fu' ? '展开追问' : '先自己讲一遍，再展开参考答案';
      return `<span class="hint-item"><kbd>Space</kbd>${tip}</span>`;
    }
    if (total <= 1) return '';
    const parts = [];
    if (idx > 0) parts.push('<span class="hint-item"><kbd>←</kbd>上一题</span>');
    if (idx < total - 1) parts.push('<span class="hint-item"><kbd>→</kbd>下一题</span>');
    return parts.join('<span class="hint-sep"></span>');
  }

  function next() {
    const s = state.session;
    const item = currentItem();
    if (!s || !item || !s.queue.length) return;
    if (s.idx >= s.queue.length - 1) return;

    s.idx += 1;
    state.step = 0;

    persistSession();
    renderReview();
  }

  function goPrev() {
    const s = state.session;
    if (!s || !s.queue.length) return;
    if (s.idx <= 0) return;
    s.idx -= 1;
    const prev = state.items.find((x) => x.id === s.queue[s.idx]);
    state.step = prev ? buildLayers(prev).length : 0;
    persistSession();
    renderReview();
  }

  // ---------------- 视图 ----------------

  function switchView(view) {
    state.view = view;
    $$('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.view === view));
    el.viewReview.classList.toggle('is-active', view === 'review');
    el.viewBank.classList.toggle('is-active', view === 'bank');
    el.filterPop.hidden = true;
    if (view === 'review') {
      renderReview();
    } else {
      el.posInfo.textContent = '';
      el.progressBar.style.width = '0';
      renderFilterState();
      renderDomainTabs();
      renderBank();
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // ---------------- 抽屉 ----------------

  function openDrawer(id) {
    const found = id ? state.items.find((x) => x.id === id) : null;
    if (id && !found) return;
    state.editing = found || null;

    const item = state.editing;
    el.drawerTitle.textContent = item ? (item.deleted ? '查看题目（已删除）' : '编辑题目') : '新建题目';
    if (item && item.id) {
      el.drawerId.textContent = item.id;
      el.drawerId.hidden = false;
    } else {
      el.drawerId.hidden = true;
    }
    if (item && !item.deleted) {
      el.drawerOrigin.hidden = false;
      if (isBlank(item)) {
        el.drawerOrigin.className = 'origin-pill is-blank';
        el.drawerOrigin.textContent = '空白题';
      } else if (item.edited) {
        el.drawerOrigin.className = 'origin-pill is-edited';
        el.drawerOrigin.textContent = '已修改';
      } else {
        el.drawerOrigin.className = 'origin-pill is-default';
        el.drawerOrigin.textContent = '默认答案';
      }
    } else {
      el.drawerOrigin.hidden = true;
    }
    el.fQ.value = item ? item.q : '';
    el.fAliases.value = item && Array.isArray(item.aliases) ? item.aliases.join('\n') : '';
    state.editDomain = item ? item.domain || '' : state.bankDomain && state.bankDomain !== '未分类' ? state.bankDomain : '';
    el.fDomain.value = state.editDomain;
    el.fAnswer.value = item ? answerOf(item) : '';
    el.fNote.value = item ? item.note || '' : '';
    state.editNote = el.fNote.value;
    state.editFu = item ? item.fu.map((f) => ({ ...f })) : [];

    renderDomainPicker();
    renderFuEditor();

    el.btnDelete.hidden = !item;
    el.btnDelete.textContent = item && item.deleted ? '彻底删除' : '删除';

    el.drawer.classList.add('is-open');
    el.mask.classList.add('is-open');
    state.drawerDirty = false;
    // 抽屉打开后才有真实布局，这时再量一次高度
    setTimeout(() => {
      autoGrow(el.fQ);
      autoGrow(el.fAliases);
      autoGrow(el.fAnswer);
      autoGrow(el.fNote);
      $$('textarea', el.fuEditor).forEach(autoGrow);
    }, 130);
    setTimeout(() => el.fQ.focus(), 120);
  }

  function closeDrawer(force = false) {
    if (!force && state.drawerDirty) {
      if (!confirm('还没点「保存」，关掉就丢了。确定关闭？')) return false;
    }
    el.drawer.classList.remove('is-open');
    el.mask.classList.remove('is-open');
    state.editing = null;
    state.drawerDirty = false;
    return true;
  }

  function renderDomainPicker() {
    const names = domains()
      .map(([name]) => name)
      .filter((n) => n !== '未分类');
    el.domainPicker.innerHTML = names
      .map(
        (d) =>
          `<button type="button" class="${d === state.editDomain ? 'is-on' : ''}" data-domain="${escapeHtml(d)}">${escapeHtml(d)}</button>`
      )
      .join('');
  }

  // 输入框跟着内容长高，内部永远不出滚动条
  function autoGrow(node) {
    if (!node || node.tagName !== 'TEXTAREA') return;
    node.style.height = 'auto';
    // +6 留一点余量，最后一行不贴边；永远比刚好放下稍微长一点
    let minH = 96;
    if (node.id === 'fQ' || node.id === 'fAliases') minH = 54;
    else if (node.id === 'fAnswer') minH = 180;
    else if (node.classList.contains('fu-q-input')) minH = 42;
    else if (node.classList.contains('fu-h-input')) minH = 68;
    node.style.height = Math.max(node.scrollHeight + 6, minH) + 'px';
  }

  function renderFuEditor() {
    if (!state.editFu.length) {
      el.fuEditor.innerHTML = '<div class="focus-hint">还没有追问。答完这道题，面试官通常会接着问什么？</div>';
      return;
    }
    el.fuEditor.innerHTML = state.editFu
      .map(
        (f, i) => `<div class="fu-row">
          <div class="fu-row-head">
            <span class="fu-row-idx">追问 ${i + 1}</span>
            <button type="button" class="fu-del" data-fudel="${i}" title="删除这条追问">删除</button>
          </div>
          <textarea class="fu-q-input" data-fuq="${i}" rows="1" placeholder="追问的问题">${escapeHtml(f.q)}</textarea>
          <textarea class="fu-h-input" data-fuh="${i}" rows="2" placeholder="追问答案（支持换行与 Markdown，可空）">${escapeHtml(f.hint)}</textarea>
        </div>`
      )
      .join('');
    $$('textarea', el.fuEditor).forEach(autoGrow);
  }

  async function saveDrawer() {
    const q = el.fQ.value.trim();
    if (!q) {
      el.fQ.focus();
      return;
    }

    const ans = el.fAnswer.value.trim();
    const segs = ans ? [ans] : [];

    const aliases = el.fAliases.value
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      q,
      aliases,
      domain: el.fDomain.value.trim(),
      cat: defaultCatId(),
      segments: segs,
      fu: state.editFu.filter((f) => f.q.trim()),
      note: el.fNote.value.trim(),
      edited: Boolean(ans),
    };
    if (state.editing) payload.id = state.editing.id;

    const btn = $('#drawerSave');
    btn.disabled = true;
    try {
      const res = await api('/api/questions', payload);
      if (state.editing) {
        Object.assign(state.editing, res.item);
      } else {
        state.items.push(res.item);
        appendToQueue([res.item.id]);
      }
      setSaveState('已保存');
      state.drawerDirty = false;
      closeDrawer(true);
      renderAll();
    } catch (err) {
      setSaveState('保存失败：' + err.message, true);
      alert('保存失败：' + err.message);
    } finally {
      btn.disabled = false;
    }
  }

  async function deleteFromDrawer() {
    const item = state.editing;
    if (!item) return;

    if (item.deleted) {
      if (!confirm('彻底删除这道题？删了就找不回来了。')) return;
      try {
        await api('/api/questions/purge', { id: item.id });
        state.items = state.items.filter((x) => x.id !== item.id);
        closeDrawer(true);
        renderAll();
      } catch (err) {
        alert('删除失败：' + err.message);
      }
      return;
    }

    try {
      await api('/api/questions/delete', { id: item.id });
      item.deleted = true;
      closeDrawer(true);
      renderAll();
    } catch (err) {
      alert('删除失败：' + err.message);
    }
  }

  // ---------------- 导入 ----------------

  function appendToQueue(ids) {
    if (!ids || !ids.length || !state.session) return;
    if (state.session.done) {
      state.session = null;
      return;
    }
    state.session.queue.push(...ids);
    persistSession();
  }

  function parseImport(text) {
    const out = [];
    let cur = null;
    let field = null;

    const flush = () => {
      if (cur && cur.q.trim()) out.push(cur);
      cur = null;
      field = null;
    };

    for (const raw of text.split(/\r?\n/)) {
      const m = raw.match(/^\s*(Q|DOMAIN|CAT|SUB|A|BRIEF|S|SEG|FU|NOTE|SRC|TAGS|SOURCE)\s*[:：]\s*(.*)$/i);
      if (m) {
        const key = m[1].toUpperCase();
        const val = m[2];
        if (key === 'Q') {
          flush();
          cur = { q: val, domain: '', cat: '', sub: '', segments: [], fu: [], note: '' };
          field = 'q';
          continue;
        }
        if (!cur) continue;
        if (key === 'DOMAIN') {
          cur.domain = val.trim();
          field = null;
        } else if (key === 'CAT') {
          const parts = val.split(/[/／｜|>]/).map((s) => s.trim()).filter(Boolean);
          cur.cat = parts[0] || '';
          cur.sub = parts[1] || '';
          field = null;
        } else if (key === 'SUB') {
          cur.sub = val.trim();
          field = null;
        } else if (key === 'S' || key === 'SEG' || key === 'A') {
          cur.segments.push(val);
          field = 'seg';
        } else if (key === 'BRIEF') {
          if (!cur.segments.length) {
            cur.segments.push(val);
            field = 'seg';
          } else {
            field = null;
          }
        } else if (key === 'FU') {
          const [fq, fh] = val.split(/\s*\|\s*/);
          if (fq && fq.trim()) cur.fu.push({ q: fq.trim(), hint: (fh || '').trim() });
          field = null;
        } else if (key === 'NOTE') {
          cur.note = cur.note ? cur.note + '\n' + val : val;
          field = 'note';
        } else if (key === 'SRC' || key === 'SOURCE' || key === 'TAGS') {
          field = null;
        }
        continue;
      }
      if (cur && field === 'seg' && cur.segments.length) {
        cur.segments[cur.segments.length - 1] += '\n' + raw;
      } else if (cur && field) {
        cur[field] += (cur[field] ? '\n' : '') + raw;
      }
    }
    flush();

    return out
      .map((o) => ({
        ...o,
        q: o.q.trim(),
        segments: o.segments.map((s) => s.trim()).filter((s, i, arr) => s || i < arr.length - 1),
      }))
      .filter((o) => o.q);
  }

  function openImport() {
    el.importText.value = '';
    el.importCount.textContent = '';
    el.importModal.hidden = false;
    setTimeout(() => el.importText.focus(), 80);
  }

  function closeImport() {
    el.importModal.hidden = true;
  }

  async function doImport() {
    const parsed = parseImport(el.importText.value);
    if (!parsed.length) {
      el.importCount.textContent = '没识别出题目，检查一下格式';
      return;
    }

    const seen = new Set(aliveItems().map((x) => normQ(x.q)));
    const fresh = [];
    let dup = 0;
    for (const p of parsed) {
      const k = normQ(p.q);
      if (seen.has(k)) {
        dup += 1;
        continue;
      }
      seen.add(k);
      fresh.push(p);
    }

    if (!fresh.length) {
      el.importCount.textContent = `${parsed.length} 题全部重复，没有导入`;
      return;
    }

    const btn = $('#importConfirm');
    btn.disabled = true;
    el.importCount.textContent = `正在导入 ${fresh.length} 题…`;

    let ok = 0;
    const newIds = [];
    for (const p of fresh) {
      try {
        const mergedAns = (p.segments || []).map((s) => s.trim()).filter(Boolean).join('\n\n');
        const res = await api('/api/questions', {
          q: p.q,
          domain: p.domain || (state.bankDomain && state.bankDomain !== '未分类' ? state.bankDomain : ''),
          cat: defaultCatId(),
          segments: mergedAns ? [mergedAns] : [],
          fu: p.fu,
          note: p.note || '',
          edited: false,
        });
        state.items.push(res.item);
        newIds.push(res.item.id);
        ok += 1;
      } catch {}
    }

    btn.disabled = false;
    closeImport();
    appendToQueue(newIds);
    renderAll();
    setSaveState(`已导入 ${ok} 题${dup ? `，跳过 ${dup} 题重复` : ''}`);
  }

  // ---------------- 筛选 ----------------

  function applyFilter() {
    state.session = null;
    state.step = 0;
    newSession(state.filter);
    el.filterPop.hidden = true;
    renderReview();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // ---------------- 事件 ----------------

  function bindEvents() {
    $$('.tab').forEach((t) => t.addEventListener('click', () => switchView(t.dataset.view)));
    $$('[data-goto]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.goto)));

    // 备注为空时，点「写一条」直接开编辑抽屉并落到备注框
    el.noteBody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-noteadd]');
      if (!btn) return;
      e.preventDefault();
      openDrawer(btn.dataset.noteadd);
      setTimeout(() => el.fNote.focus(), 200);
    });


    el.layers.addEventListener('click', (e) => {
      const trigger = e.target.closest('.fu-toggle, .fu-item-head[data-fu]');
      if (!trigger) return;
      const idx = trigger.dataset.fu;
      const hint = el.layers.querySelector(`[data-fuhint="${idx}"]`);
      if (!hint) return;
      hint.hidden = !hint.hidden;
      const btn = el.layers.querySelector(`.fu-toggle[data-fu="${idx}"]`);
      if (btn) {
        btn.textContent = hint.hidden ? '看答案' : '收起';
        btn.classList.toggle('is-open', !hint.hidden);
      }
      if (!hint.hidden) paint(hint);
    });

    // 筛选
    $('#btnFilter').addEventListener('click', (e) => {
      e.stopPropagation();
      el.filterPop.hidden = !el.filterPop.hidden;
      if (!el.filterPop.hidden) renderFilterPopover();
    });
    el.orderChips.addEventListener('click', (e) => {
      const b = e.target.closest('[data-order]');
      if (!b) return;
      state.filter.order = b.dataset.order;
      renderFilterPopover();
    });
    el.domainChips.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fdomain]');
      if (!b) return;
      const next = b.dataset.fdomain;
      state.filter.domain = next && state.filter.domain === next ? '' : next;
      renderFilterPopover();
    });
    $('#btnResetFilter').addEventListener('click', () => {
      state.filter = { domain: '', order: 'seq' };
      renderFilterPopover();
    });
    $('#btnApplyFilter').addEventListener('click', applyFilter);

    // 点顶部那个「只看 xxx ✕」就取消筛选，回到全部题目
    el.filterState.addEventListener('click', (e) => {
      if (!e.target.closest('[data-fclear]')) return;
      state.filter = { ...state.filter, domain: '' };
      renderFilterPopover();
      applyFilter();
    });

    document.addEventListener('click', (e) => {
      if (!el.filterPop.hidden && !el.filterPop.contains(e.target) && !el.btnFilter.contains(e.target)) {
        el.filterPop.hidden = true;
      }
    });

    // 题库
    el.domainTabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bankdomain]');
      if (!b) return;
      const next = b.dataset.bankdomain;
      state.bankDomain = next && state.bankDomain === next ? '' : next;
      // 切领域时如果停在回收站，顺手切回「全部」，避免切完没反应
      if (state.bankFilter === 'deleted') {
        state.bankFilter = 'active';
        $$('[data-bankfilter]').forEach((x) => x.classList.toggle('is-active', x.dataset.bankfilter === 'active'));
      }
      renderDomainTabs();
      renderBank();
    });
    $$('[data-bankfilter]').forEach((b) =>
      b.addEventListener('click', () => {
        const next = b.dataset.bankfilter;
        state.bankFilter = next !== 'active' && state.bankFilter === next ? 'active' : next;
        $$('[data-bankfilter]').forEach((x) => x.classList.toggle('is-active', x.dataset.bankfilter === state.bankFilter));
        renderBank();
      })
    );
    el.searchInput.addEventListener('input', () => {
      state.search = el.searchInput.value;
      renderBank();
    });
    el.bankList.addEventListener('click', (e) => {
      const row = e.target.closest('.q-row');
      if (row) openDrawer(row.dataset.id);
    });

    // 抽屉
    $('#btnNew').addEventListener('click', () => openDrawer(null));
    el.drawerId.addEventListener('click', async () => {
      const id = state.editing && state.editing.id;
      if (!id) return;
      try {
        await navigator.clipboard.writeText(id);
        el.drawerId.textContent = '已复制';
        setTimeout(() => {
          if (state.editing && state.editing.id === id) el.drawerId.textContent = id;
        }, 1000);
      } catch {}
    });
    $('#drawerClose').addEventListener('click', () => closeDrawer());
    $('#drawerCancel').addEventListener('click', () => closeDrawer());
    $('#drawerSave').addEventListener('click', saveDrawer);
    el.btnDelete.addEventListener('click', deleteFromDrawer);
    el.mask.addEventListener('click', () => closeDrawer());
    // 抽屉里任何输入都算「未保存」，关闭前要拦一下
    el.drawer.addEventListener('input', (e) => {
      state.drawerDirty = true;
      autoGrow(e.target);
    });

    el.domainPicker.addEventListener('click', (e) => {
      const b = e.target.closest('[data-domain]');
      if (!b) return;
      state.editDomain = b.dataset.domain;
      el.fDomain.value = state.editDomain;
      state.drawerDirty = true;
      renderDomainPicker();
    });
    el.fDomain.addEventListener('input', () => {
      state.editDomain = el.fDomain.value.trim();
      renderDomainPicker();
    });

    $('#btnAddFu').addEventListener('click', () => {
      state.editFu.push({ q: '', hint: '' });
      state.drawerDirty = true;
      renderFuEditor();
      const inputs = $$('[data-fuq]', el.fuEditor);
      if (inputs.length) inputs[inputs.length - 1].focus();
    });
    el.fuEditor.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fudel]');
      if (!b) return;
      state.editFu.splice(Number(b.dataset.fudel), 1);
      state.drawerDirty = true;
      renderFuEditor();
    });
    el.fuEditor.addEventListener('input', (e) => {
      const qi = e.target.dataset.fuq;
      const hi = e.target.dataset.fuh;
      if (qi !== undefined) state.editFu[Number(qi)].q = e.target.value;
      if (hi !== undefined) state.editFu[Number(hi)].hint = e.target.value;
    });

    // 导入
    $('#btnImport').addEventListener('click', openImport);
    $('#importCancel').addEventListener('click', closeImport);
    $('#importConfirm').addEventListener('click', doImport);
    el.importText.addEventListener('input', () => {
      const n = parseImport(el.importText.value).length;
      el.importCount.textContent = n ? `识别到 ${n} 题` : '';
    });

    document.addEventListener('keydown', onKeyDown);
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    const tag = (e.target && e.target.tagName) || '';

    if (!el.importModal.hidden) {
      if (e.key === 'Escape') closeImport();
      return;
    }

    if (el.drawer.classList.contains('is-open')) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        saveDrawer();
      }
      return;
    }

    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (state.view !== 'review') {
      if (e.key === '/') {
        e.preventDefault();
        el.searchInput.focus();
      }
      return;
    }
    if (!state.session || state.session.done) return;

    // N：展开 / 收起备注。手在键盘上时不用去摸鼠标。
    if ((e.key === 'n' || e.key === 'N') && !el.noteBlock.hidden) {
      e.preventDefault();
      el.noteBlock.open = !el.noteBlock.open;
      return;
    }

    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      advance();
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      next();
    }
  }

  bindEvents();
  watchConnection();
  loadAll().then(() => {
    // 调试参数（正常使用不会带）：?step=N 展开前 N 段 / ?view=bank 进题库 / ?edit=new 开录入 / ?dbg=1 关动画
    const p = new URLSearchParams(location.search);
    if (p.has('dbg')) {
      el.drawer.style.transition = 'none';
      el.mask.style.transition = 'none';
    }
    if (p.get('view') === 'bank') switchView('bank');
    const n = Number(p.get('step') || 0);
    if (n > 0) {
      state.step = n;
      renderReview();
    }
    if (p.has('edit')) openDrawer(p.get('edit') === 'new' ? null : p.get('edit'));
    if (p.has('import')) openImport();
    if (p.has('note')) el.noteBlock.open = true;
  });
})();
