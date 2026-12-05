/* ===========================================================================
   Weblyft Design — client portal
   ---------------------------------------------------------------------------
   Plain JavaScript, loaded by portal.html after vendor/supabase.2.45.4.js.

   This file is public. Only the anon key belongs here: row level security in
   backend/schema.sql decides what a signed-in user can read, so the key on its
   own returns nothing. The admin actions call database functions that check
   is_admin() themselves, which is why no privileged key exists in this file, in
   the repository, or in the portal's config.

   Escaping: every value read from the database goes through esc() before it
   enters markup, and every number through pct(). No form value is inserted as
   HTML.

   Storage: the session lives in sessionStorage, so closing the tab signs the
   user out and a shared machine keeps no signed-in token. Nothing is written to
   localStorage, and a document link is used once and not kept.
   =========================================================================== */
(function () {
  'use strict';

  /* --- 1. Configuration --------------------------------------------------- */

  var CONFIG = {
    // Supabase dashboard > Project Settings > API > Project URL.
    // Replace YOUR-PROJECT here AND in the connect-src line for /portal in
    // _headers: if the two disagree, the browser blocks every request.
    url: 'https://lqnsxqkhfzirbmtzrceb.supabase.co',

    // The anon (public) key from the same screen. Public by design: it names
    // the project and reads nothing without a signed-in user.
    anonKey: 'sb_publishable_CP5vrTSuXNVf-M2ABmH16w_wqKBZ5Vl'
  };

  var MAIL = 'hello@weblyftgo.online';

  var SERVICES = [
    { key: 'audit', tab: 'Audit', title: 'AI visibility audit' },
    { key: 'schema', tab: 'Entity and schema', title: 'Entity and schema foundation' },
    { key: 'page', tab: 'Page rewrite', title: 'Answer-ready page rewrite' },
    { key: 'crawler', tab: 'Crawler access', title: 'Crawler access and technical setup' },
    { key: 'offsite', tab: 'Off-site', title: 'Off-site mention plan' },
    { key: 'monthly', tab: 'Monthly', title: 'Monthly AI visibility tracking' }
  ];

  var PLATFORMS = ['ChatGPT', 'Perplexity', 'Gemini', 'Copilot'];
  var CHECK_SERVICES = ['schema', 'crawler', 'page'];
  var TARGET_KINDS = ['directory', 'press', 'association', 'partner'];
  var TARGET_STATUSES = ['not started', 'contacted', 'listed', 'declined'];

  /* --- 2. Supabase client ------------------------------------------------- */

  var sessionOnly = {
    getItem: function (key) {
      try { return window.sessionStorage.getItem(key); } catch (e) { return null; }
    },
    setItem: function (key, value) {
      try { window.sessionStorage.setItem(key, value); } catch (e) { /* private mode */ }
    },
    removeItem: function (key) {
      try { window.sessionStorage.removeItem(key); } catch (e) { /* private mode */ }
    }
  };

  var root = document.getElementById('portal-app');
  var signOutButton = document.getElementById('sign-out');

  if (!root) return;

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    root.innerHTML = '<div class="plate portal-login">' +
      '<p class="eyebrow">Client portal</p>' +
      '<h1>The sign-in library did not load</h1>' +
      '<p>Reload the page. If it keeps happening, write to ' +
      '<a href="mailto:' + MAIL + '">' + MAIL + '</a> and the report will be sent by email.</p>' +
      '</div>';
    return;
  }

  var db = window.supabase.createClient(CONFIG.url, CONFIG.anonKey, {
    auth: {
      storage: sessionOnly,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      // Implicit, not PKCE: a one-time link is often opened in a different
      // tab, which has no PKCE verifier stored. Implicit returns the tokens
      // in the URL hash and supabase-js consumes them here.
      flowType: 'implicit'
    }
  });

  /* --- 3. State and helpers ----------------------------------------------- */

  var state = {
    session: null,
    admin: false,
    clientId: null,
    clientName: '',
    clients: [],
    services: [],
    data: null,
    tab: 'overview',
    previewId: null,
    loadErrors: 0,
    csv: null,
    message: '',
    messageError: false
  };

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/[&<>"']/g, function (ch) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
      });
  }

  function pct(fraction) {
    var n = Number(fraction);
    if (!isFinite(n)) return '0';
    return String(Math.round(n * 1000) / 10);
  }

  function dateText(value) {
    if (!value) return '—';
    var d = new Date(String(value).slice(0, 10) + 'T00:00:00');
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function monthName(key) {
    var d = new Date(key + '-01T00:00:00');
    if (isNaN(d.getTime())) return key;
    return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }

  function monthShort(key) {
    var d = new Date(key + '-01T00:00:00');
    if (isNaN(d.getTime())) return key;
    return d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
  }

  function uniq(list) {
    return list.filter(function (item, index) { return list.indexOf(item) === index; });
  }

  function rate(rows) {
    if (!rows.length) return null;
    var hit = 0;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].mentioned) hit++;
    }
    return hit / rows.length;
  }

  function bought(key) {
    return state.services.indexOf(key) !== -1;
  }

  function serviceOf(key) {
    for (var i = 0; i < SERVICES.length; i++) {
      if (SERVICES[i].key === key) return SERVICES[i];
    }
    return { key: key, tab: key, title: key };
  }

  function message(text, isError) {
    state.message = text;
    state.messageError = isError === true;
  }

  function safeName(name) {
    return String(name).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'file';
  }

  function chunk(list, size) {
    var out = [];
    for (var i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  // An admin needs the admin view even before a first client exists, so the
  // per-client data starts empty rather than null. A client with no link still
  // gets null and the "not linked" panel.
  function emptyData() {
    return { purchases: [], runs: [], tasks: [], checks: [], targets: [], documents: [] };
  }

  /* --- 4. Charts (hand-written SVG) ---------------------------------------- */

  function sparkline(values) {
    if (values.length < 2) {
      return '<p class="chart-empty">The line appears after the second monthly run.</p>';
    }
    var w = 320;
    var h = 92;
    var pad = 6;
    var max = Math.max.apply(null, values);
    var min = Math.min.apply(null, values);
    if (max === min) max = min + 0.05;
    var points = values.map(function (value, index) {
      var x = pad + (index / (values.length - 1)) * (w - pad * 2);
      var y = h - pad - ((value - min) / (max - min)) * (h - pad * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    });
    var label = 'Mention rate by month: ' + values.map(function (v) { return pct(v) + '%'; }).join(', ');
    return '<svg class="chart-spark" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label) + '">' +
      '<line class="chart-base" x1="0" y1="' + (h - pad) + '" x2="' + w + '" y2="' + (h - pad) + '"></line>' +
      '<polyline class="chart-line" points="' + points.join(' ') + '"></polyline>' +
      '</svg>';
  }

  function donut(done, total) {
    var r = 46;
    var c = 2 * Math.PI * r;
    var fraction = total > 0 ? Math.min(1, done / total) : 0;
    return '<svg class="chart-donut" viewBox="0 0 120 120" role="img" aria-label="' +
      esc(done + ' of ' + total + ' tasks complete') + '">' +
      '<circle class="donut-track" cx="60" cy="60" r="' + r + '"></circle>' +
      '<circle class="donut-value" cx="60" cy="60" r="' + r + '" stroke-dasharray="' +
        (fraction * c).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 60 60)"></circle>' +
      '<text class="donut-text" x="60" y="62" text-anchor="middle">' + pct(fraction) + '%</text>' +
      '<text class="donut-sub" x="60" y="80" text-anchor="middle">' + done + ' / ' + total + '</text>' +
      '</svg>';
  }

  function hbars(rows) {
    if (!rows.length) return '<p class="chart-empty">No runs recorded yet.</p>';
    return '<div class="hbars">' + rows.map(function (row) {
      var value = row.value === null ? 0 : row.value;
      return '<div class="hbar">' +
        '<span class="hbar-label">' + esc(row.label) + '</span>' +
        '<span class="hbar-track"><span class="hbar-fill" style="width:' + pct(value) + '%"></span></span>' +
        '<span class="hbar-value">' + (row.value === null ? '—' : pct(value) + '%') + '</span>' +
        '</div>';
    }).join('') + '</div>';
  }

  function lineChart(keys, series, baselineRate) {
    var w = 520;
    var h = 230;
    var left = 36;
    var right = 12;
    var top = 12;
    var bottom = 28;
    var innerW = w - left - right;
    var innerH = h - top - bottom;

    function x(index) {
      if (keys.length === 1) return left + innerW / 2;
      return left + (index / (keys.length - 1)) * innerW;
    }
    function y(value) {
      var clamped = Math.max(0, Math.min(1, value === null ? 0 : value));
      return top + (1 - clamped) * innerH;
    }

    var grid = [0, 0.5, 1].map(function (v) {
      return '<line class="chart-axis" x1="' + left + '" y1="' + y(v).toFixed(1) + '" x2="' + (w - right) + '" y2="' + y(v).toFixed(1) + '"></line>' +
        '<text class="chart-tick" x="0" y="' + (y(v) + 3).toFixed(1) + '">' + Math.round(v * 100) + '%</text>';
    }).join('');

    var lines = series.map(function (values, index) {
      var points = [];
      values.forEach(function (value, i) {
        if (value === null) return;
        points.push(x(i).toFixed(1) + ',' + y(value).toFixed(1));
      });
      if (points.length < 2) return '';
      return '<polyline class="chart-series series-' + (index + 1) + '" points="' + points.join(' ') + '"></polyline>';
    }).join('');

    var reference = baselineRate === null ? '' :
      '<line class="chart-ref" x1="' + left + '" y1="' + y(baselineRate).toFixed(1) +
      '" x2="' + (w - right) + '" y2="' + y(baselineRate).toFixed(1) + '"></line>';

    var labels = keys.map(function (key, i) {
      return '<text class="chart-tick" x="' + x(i).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle">' +
        esc(monthShort(key)) + '</text>';
    }).join('');

    return '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' +
      esc('Mention rate by month for ' + PLATFORMS.join(', ')) + '">' +
      grid + reference + lines + labels + '</svg>';
  }

  function legend(baselineRate) {
    var items = PLATFORMS.map(function (platform, index) {
      return '<li><i class="legend-swatch series-' + (index + 1) + '"></i>' + esc(platform) + '</li>';
    });
    if (baselineRate !== null) {
      items.push('<li><i class="legend-swatch chart-ref"></i>Audit baseline ' + pct(baselineRate) + '%</li>');
    }
    return '<ul class="chart-legend">' + items.join('') + '</ul>';
  }

  /* --- 5. Login ------------------------------------------------------------ */

  function renderLogin() {
    if (signOutButton) signOutButton.hidden = true;
    root.innerHTML =
      '<div class="plate portal-login">' +
        '<p class="eyebrow">Client portal</p>' +
        '<h1>Sign in</h1>' +
        '<p>For AEO and GEO clients of Weblyft Design. Your progress, the runs recorded so far and the private documents for your account.</p>' +
        '<form class="form" id="login-form" novalidate>' +
          '<div class="field">' +
            '<label for="login-email">Email</label>' +
            '<input class="input" id="login-email" name="email" type="email" autocomplete="username" required>' +
          '</div>' +
          '<div class="field">' +
            '<label for="login-password">Password</label>' +
            '<input class="input" id="login-password" name="password" type="password" autocomplete="current-password" required>' +
          '</div>' +
          '<p class="err" id="login-err" role="alert"></p>' +
          '<button class="btn" type="submit">Sign in</button>' +
        '</form>' +
        '<hr>' +
        '<form class="form" id="magic-form" novalidate>' +
          '<div class="field">' +
            '<label for="magic-email">Or ask for a one-time link</label>' +
            '<input class="input" id="magic-email" name="email" type="email" autocomplete="email" required>' +
            '<p class="hint" id="magic-hint">A link is emailed if the address is on file. It works once and expires in an hour. Nothing is created.</p>' +
          '</div>' +
          '<p class="err" id="magic-err" role="alert"></p>' +
          '<button class="btn btn-outline" type="submit">Email me a link</button>' +
        '</form>' +
        '<p class="footnote">There is no sign-up. Accounts are created by Weblyft. Forgotten the password? Use the one-time link, or write to ' +
          '<a href="mailto:' + MAIL + '">' + MAIL + '</a>.</p>' +
      '</div>';
  }

  function showError(node, text) {
    if (!node) return;
    node.textContent = text;
    node.classList.add('show');
  }

  async function signIn(form) {
    var errorNode = document.getElementById('login-err');
    if (errorNode) {
      errorNode.textContent = '';
      errorNode.classList.remove('show');
    }
    var email = form.querySelector('#login-email').value.trim();
    var password = form.querySelector('#login-password').value;
    if (!email || !password) {
      showError(errorNode, 'Enter the email and the password on your account.');
      return;
    }
    var button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    var result = await db.auth.signInWithPassword({ email: email, password: password });
    button.disabled = false;
    if (result.error) {
      // The same line for every failure: no account-existence leak.
      showError(errorNode, 'That sign-in did not work. Check the email and password, or ask for a one-time link.');
    }
  }

  async function sendMagicLink(form) {
    var errorNode = document.getElementById('magic-err');
    var hint = document.getElementById('magic-hint');
    var email = form.querySelector('#magic-email').value.trim();
    if (errorNode) {
      errorNode.textContent = '';
      errorNode.classList.remove('show');
    }
    if (!email) {
      showError(errorNode, 'Enter the email on your account.');
      return;
    }
    var button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    await db.auth.signInWithOtp({
      email: email,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + '/portal' }
    });
    button.disabled = false;
    form.querySelector('#magic-email').value = '';
    if (hint) {
      hint.textContent = 'If ' + email + ' is on file, the link is on its way. It works once and expires in an hour. Nothing was created.';
    }
  }

  /* --- 6. Data ------------------------------------------------------------- */

  async function loadContext() {
    if (!state.session) return;

    var adminResult = await db.rpc('is_admin');
    state.admin = adminResult.data === true;

    if (state.admin) {
      var clientsResult = await db.from('clients').select('id,name').order('name');
      state.clients = clientsResult.data || [];
      var current = null;
      for (var i = 0; i < state.clients.length; i++) {
        if (state.clients[i].id === state.clientId) current = state.clients[i];
      }
      if (!current) current = state.clients[0] || null;
      state.clientId = current ? current.id : null;
      state.clientName = current ? current.name : '';
    } else {
      var mine = await db.rpc('my_client');
      state.clientId = mine.data || null;
      state.clientName = '';
      if (state.clientId) {
        var row = await db.from('clients').select('name').eq('id', state.clientId).maybeSingle();
        state.clientName = row.data && row.data.name ? row.data.name : 'Your account';
      }
    }

    if (!state.clientId) {
      state.services = [];
      state.data = state.admin ? emptyData() : null;
      return;
    }

    var results = await Promise.all([
      db.from('purchases').select('service_key,status').eq('client_id', state.clientId),
      db.from('runs')
        .select('run_date,question,platform,mentioned,position,cited_url,competitors,is_monthly')
        .eq('client_id', state.clientId).order('run_date', { ascending: false }).limit(3000),
      db.from('tasks').select('id,service_key,title,status,done_on')
        .eq('client_id', state.clientId).order('id', { ascending: false }),
      db.from('checks').select('id,service_key,label,passed,checked_on')
        .eq('client_id', state.clientId).order('id', { ascending: false }),
      db.from('targets').select('id,name,kind,url,status,note')
        .eq('client_id', state.clientId).order('id', { ascending: false }),
      db.from('documents').select('id,title,storage_path,uploaded_at,size_bytes')
        .eq('client_id', state.clientId).order('uploaded_at', { ascending: false })
    ]);

    state.loadErrors = results.filter(function (r) { return r.error; }).length;

    var purchases = results[0].data || [];
    state.services = purchases
      .filter(function (p) { return p.status !== 'paused'; })
      .map(function (p) { return p.service_key; });

    state.data = {
      purchases: purchases,
      runs: results[1].data || [],
      tasks: results[2].data || [],
      checks: results[3].data || [],
      targets: results[4].data || [],
      documents: results[5].data || []
    };
  }

  async function reload() {
    await loadContext();
    render();
  }

  /* --- 7. Shell ------------------------------------------------------------ */

  function head(title, note) {
    var count = state.data ? state.data.runs.length : 0;
    return '<div class="portal-head">' +
      '<p class="eyebrow">' + (state.previewId ? 'Preview of the client view' : 'Client portal') + '</p>' +
      '<h1>' + esc(title) + '</h1>' +
      '<p class="lede">' + esc(note) + '</p>' +
      '<p class="mono">' + esc(state.clientName || 'Your account') +
        (state.data && count ? ' · ' + count + ' recorded answers' : '') + '</p>' +
      '</div>';
  }

  function kpi(label, value, note) {
    return '<div class="kpi">' +
      '<p class="kpi-label">' + esc(label) + '</p>' +
      '<p class="kpi-value">' + esc(value) + '</p>' +
      '<p class="kpi-note">' + esc(note) + '</p>' +
      '</div>';
  }

  function shellHtml() {
    var tabs = [{ key: 'overview', label: 'Overview' }];

    SERVICES.forEach(function (service) {
      tabs.push({ key: service.key, label: service.tab, locked: !bought(service.key) });
    });
    tabs.push({ key: 'documents', label: 'Documents' });
    if (state.admin) tabs.push({ key: 'admin', label: 'Admin' });

    var nav = tabs.map(function (tab) {
      var current = state.tab === tab.key;
      return '<li><button class="portal-tab" type="button" data-tab="' + esc(tab.key) + '" aria-current="' +
        (current ? 'true' : 'false') + '">' +
        '<span>' + esc(tab.label) + '</span>' +
        (tab.locked ? '<span class="lock-glyph">Locked</span>' : '') +
        '</button></li>';
    }).join('');

    var banner = state.previewId
      ? '<div class="portal-banner"><span>Previewing the client view as <strong>' + esc(state.clientName) +
        '</strong>. You are still signed in as the studio; nothing here acts as the client.</span>' +
        '<button class="btn btn-outline" type="button" id="exit-preview">Exit preview</button></div>'
      : '';

    var notice = state.message
      ? '<div class="portal-msg' + (state.messageError ? ' is-error' : '') + '" role="status">' + esc(state.message) + '</div>'
      : '';

    var failed = state.loadErrors
      ? '<div class="portal-msg is-error" role="status">Some sections did not load. If this repeats, write to ' +
        '<a href="mailto:' + MAIL + '">' + MAIL + '</a>.</div>'
      : '';

    return '<div class="portal-shell">' +
      '<aside class="portal-nav" aria-label="Portal sections">' +
        '<h2>Your account</h2>' +
        '<p class="portal-who">' + esc(state.clientName || 'Your account') + '</p>' +
        '<ul>' + nav + '</ul>' +
        '<p class="portal-note mono">' + (state.admin ? 'Studio view' : 'Only what you bought is unlocked') + '</p>' +
      '</aside>' +
      '<div class="portal-body">' + banner + notice + failed + panelHtml() + '</div>' +
      '</div>';
  }

  function panelHtml() {
    if (!state.data) return emptyPanel();
    if (state.tab === 'admin') return state.admin ? viewAdmin() : viewOverview();
    if (state.tab === 'overview') return viewOverview();
    if (state.tab === 'documents') return viewDocuments();

    if (!bought(state.tab)) return lockedPanel(state.tab);
    if (state.tab === 'audit') return viewAudit();
    if (state.tab === 'monthly') return viewMonthly();
    if (state.tab === 'offsite') return viewOffsite();
    if (CHECK_SERVICES.indexOf(state.tab) !== -1) return viewChecks(state.tab);
    return viewOverview();
  }

  function emptyPanel() {
    return '<div class="plate">' +
      '<p class="eyebrow">Nothing linked yet</p>' +
      '<h1>This sign-in is not linked to a client account</h1>' +
      '<p>Your login works, but no client is attached to it yet, so there is nothing to show. Write to ' +
      '<a href="mailto:' + MAIL + '">' + MAIL + '</a> and it will be linked.</p>' +
      '<p class="actions mt-3"><a class="btn" href="mailto:' + MAIL + '?subject=Link%20my%20portal%20login">Ask to be linked</a></p>' +
      '</div>';
  }

  function lockedPanel(key) {
    var service = serviceOf(key);
    return '<div class="plate lock">' +
      '<p class="eyebrow">Not in your package</p>' +
      '<h2>' + esc(service.title) + '</h2>' +
      '<p>This tab is closed because ' + esc(service.title.toLowerCase()) +
        ' is not part of what this account bought. Nothing is hidden by the page itself: a request for this data returns no rows for your account, because the rule that gates it lives in the database.</p>' +
      '<p class="actions mt-3"><a class="btn btn-outline" href="mailto:' + MAIL + '?subject=' +
        encodeURIComponent('Adding ' + service.title) + '">Ask about adding it</a></p>' +
      '</div>';
  }

  /* --- 8. Views ------------------------------------------------------------ */

  function monthSeries(monthly) {
    var keys = uniq(monthly.map(function (r) { return r.run_date.slice(0, 7); })).sort();
    return keys.map(function (key) {
      var rows = monthly.filter(function (r) { return r.run_date.slice(0, 7) === key; });
      return { key: key, value: rate(rows) === null ? 0 : rate(rows) };
    });
  }

  function viewOverview() {
    var data = state.data;
    var baseline = data.runs.filter(function (r) { return !r.is_monthly; });
    var monthly = data.runs.filter(function (r) { return r.is_monthly; });
    var months = monthSeries(monthly);
    var baselineRate = rate(baseline);
    var latest = months.length ? months[months.length - 1] : null;
    var doneTasks = data.tasks.filter(function (t) { return t.status === 'done'; }).length;
    var totalTasks = data.tasks.length;
    var trend = months.length >= 2 ? months[months.length - 1].value - months[0].value : null;

    return head('Overview', 'What the AI tools say now, how it moved since the audit, and what work is open.') +
      '<div class="kpi-grid">' +
        kpi('Mention rate, audit', baselineRate === null ? '—' : pct(baselineRate) + '%',
          baselineRate === null ? 'No audit runs recorded yet.' : 'Share of the audit questions where the business appeared.') +
        kpi('Latest month', latest ? pct(latest.value) + '%' : '—',
          latest ? monthName(latest.key) + ' tracking run.' : 'Monthly tracking has not run yet.') +
        kpi('Tasks done', totalTasks ? doneTasks + ' of ' + totalTasks : '—',
          totalTasks ? 'Work items marked done for this account.' : 'No tasks have been added yet.') +
        kpi('Services bought', String(state.services.length),
          state.services.length === 1 ? 'One tab is unlocked.' : state.services.length + ' tabs are unlocked.') +
      '</div>' +
      '<div class="chart-grid">' +
        '<div class="plate">' +
          '<figure class="chart-figure">' + sparkline(months.map(function (m) { return m.value; })) +
            '<figcaption class="chart-caption">Mention rate by month' +
              (months.length ? ', ' + monthName(months[0].key) + ' to ' + monthName(months[months.length - 1].key) : '') +
            '</figcaption>' +
          '</figure>' +
          '<p class="chart-note">' + esc(trendNote(trend, months.length)) + '</p>' +
        '</div>' +
        '<div class="plate">' +
          '<figure class="chart-figure">' + donut(doneTasks, totalTasks) +
            '<figcaption class="chart-caption">Work completed</figcaption>' +
          '</figure>' +
          '<p class="chart-note">Tasks marked done against every task added. A task is one named piece of work, not a promise of a result.</p>' +
        '</div>' +
      '</div>' +
      (data.runs.length ? '' : '<div class="plate mt-3"><p class="chart-empty">No runs recorded yet. The audit writes the first twenty questions before anything is charted.</p></div>');
  }

  function trendNote(trend, count) {
    if (count < 2) return 'One month so far. A trend needs at least two monthly runs against the same questions.';
    if (trend === null) return 'Not enough months to compare yet.';
    var points = Math.abs(Math.round(trend * 1000) / 10);
    if (points < 10) return 'The change since the first month is ' + points + ' points, which is inside the noise. AI answers vary between runs, so a change under ten points is not a trend.';
    return trend > 0
      ? 'Up ' + points + ' points since the first recorded month. That is above the ten-point noise floor, and the questions are rerun unchanged so the comparison holds.'
      : 'Down ' + points + ' points since the first recorded month. Above the ten-point noise floor, so it is a real change and not a single bad run.';
  }

  function viewAudit() {
    var data = state.data;
    var baseline = data.runs.filter(function (r) { return !r.is_monthly; });

    if (!baseline.length) {
      return head('Audit', 'The baseline from the AI visibility audit.') +
        '<div class="plate"><p class="chart-empty">No baseline runs recorded yet. The audit runs twenty questions through four tools on three separate days, then writes them here.</p></div>';
    }

    var byTool = PLATFORMS.map(function (platform) {
      var rows = baseline.filter(function (r) { return r.platform === platform; });
      return { label: platform, value: rows.length ? rate(rows) : null };
    });

    var questions = uniq(baseline.map(function (r) { return r.question; })).slice(0, 20);

    var heatRows = questions.map(function (question) {
      var cells = PLATFORMS.map(function (platform) {
        var rows = baseline.filter(function (r) { return r.question === question && r.platform === platform; });
        if (!rows.length) return '<span class="heat-cell heat-miss" title="No run"></span>';
        if (rows.some(function (r) { return r.cited_url; })) return '<span class="heat-cell heat-cited" title="Cited"></span>';
        if (rows.some(function (r) { return r.mentioned; })) return '<span class="heat-cell heat-met" title="Mentioned"></span>';
        return '<span class="heat-cell heat-miss" title="Not mentioned"></span>';
      }).join('');
      return '<div class="heat-row"><span class="heat-q">' + esc(question) + '</span>' + cells + '</div>';
    }).join('');

    var competitors = competitorCounts(baseline);
    var recent = baseline.slice(0, 40);

    return head('Audit', 'The baseline: which tools mention the business, which questions it wins, and who is named instead.') +
      '<div class="chart-grid">' +
        '<div class="plate">' +
          '<h2>Mention rate by AI tool</h2>' +
          hbars(byTool) +
          '<p class="chart-note">Share of the audit questions where the business appeared in an answer from that tool. A dash means the tool was not run yet.</p>' +
        '</div>' +
        '<div class="plate">' +
          '<h2>Who is named instead</h2>' +
          (competitors.length
            ? '<ul class="ticks">' + competitors.slice(0, 8).map(function (row) {
                return '<li>' + esc(row.name) + ' · ' + row.count + (row.count === 1 ? ' answer' : ' answers') + '</li>';
              }).join('') + '</ul>'
            : '<p class="chart-note">No competitors were recorded in the runs.</p>') +
          '<p class="chart-note">Names the runs found in place of the business. Recorded as typed, so a spelling variant counts separately.</p>' +
        '</div>' +
      '</div>' +
      '<div class="plate mt-3">' +
        '<h2>Question heatmap</h2>' +
        '<div class="heat">' +
          '<div class="heat-head"><span></span>' + PLATFORMS.map(function (p) { return '<span>' + esc(p) + '</span>'; }).join('') + '</div>' +
          heatRows +
        '</div>' +
        '<ul class="heat-legend">' +
          '<li><span class="heat-cell heat-miss"></span>Not mentioned</li>' +
          '<li><span class="heat-cell heat-met"></span>Mentioned</li>' +
          '<li><span class="heat-cell heat-cited"></span>Page cited</li>' +
        '</ul>' +
        '<p class="chart-note">One square per question and tool. Dark means the business was mentioned and its page was cited, vermilion means mentioned, pale means it was not.</p>' +
      '</div>' +
      '<div class="plate mt-3">' +
        '<h2>Recorded answers</h2>' +
        '<div class="table-wrap" role="region" aria-label="Audit runs" tabindex="0">' +
          '<table>' +
            '<thead><tr><th scope="col">Date</th><th scope="col">Question</th><th scope="col">Tool</th><th scope="col">In the answer</th><th scope="col">Position</th><th scope="col">Cited page</th></tr></thead>' +
            '<tbody>' + recent.map(function (run) {
              return '<tr>' +
                '<td data-label="Date">' + esc(dateText(run.run_date)) + '</td>' +
                '<td data-label="Question">' + esc(run.question) + '</td>' +
                '<td data-label="Tool">' + esc(run.platform) + '</td>' +
                '<td data-label="In the answer">' + (run.mentioned ? 'Yes' : 'No') + '</td>' +
                '<td data-label="Position">' + (run.position ? esc(run.position) : '—') + '</td>' +
                '<td data-label="Cited page">' + (run.cited_url
                  ? '<a href="' + esc(run.cited_url) + '" rel="noopener noreferrer">' + esc(shortUrl(run.cited_url)) + '</a>'
                  : '—') + '</td>' +
                '</tr>';
            }).join('') + '</tbody>' +
          '</table>' +
        '</div>' +
        '<p class="chart-note">The most recent ' + recent.length + ' of ' + baseline.length + ' baseline runs. Cited pages open in a new tab with rel="noopener noreferrer".</p>' +
      '</div>';
  }

  function shortUrl(url) {
    var text = String(url).replace(/^https?:\/\//, '');
    return text.length > 42 ? text.slice(0, 39) + '…' : text;
  }

  function competitorCounts(runs) {
    var counts = {};
    runs.forEach(function (run) {
      if (!run.competitors) return;
      String(run.competitors).split(',').forEach(function (name) {
        var clean = name.trim();
        if (!clean) return;
        counts[clean] = (counts[clean] || 0) + 1;
      });
    });
    return Object.keys(counts)
      .map(function (name) { return { name: name, count: counts[name] }; })
      .sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
  }

  function viewChecks(key) {
    var service = serviceOf(key);
    var checks = state.data.checks.filter(function (c) { return c.service_key === key; });
    var passed = checks.filter(function (c) { return c.passed; }).length;
    var tasks = state.data.tasks.filter(function (t) { return t.service_key === key; });

    return head(service.title, 'The checks recorded for this service, and the work still open.') +
      '<div class="chart-grid">' +
        '<div class="plate">' +
          '<h2>Checks</h2>' +
          '<figure class="chart-figure">' + donut(passed, checks.length) +
            '<figcaption class="chart-caption">Checks passed</figcaption>' +
          '</figure>' +
          '<p class="chart-note">Each check is a single question with a yes or no answer, recorded on a date. ' +
            (checks.length ? passed + ' of ' + checks.length + ' passed.' : 'No checks recorded yet.') + '</p>' +
        '</div>' +
        '<div class="plate">' +
          '<h2>Task list</h2>' + taskList(tasks) +
          '<p class="chart-note">Tasks for this service only. Other services have their own tab.</p>' +
        '</div>' +
      '</div>' +
      (checks.length
        ? '<div class="plate mt-3">' +
            '<h2>Check by check</h2>' +
            '<div class="table-wrap" role="region" aria-label="Checks" tabindex="0"><table>' +
              '<thead><tr><th scope="col">Check</th><th scope="col">Result</th><th scope="col">Date</th>' + (state.admin ? '<th scope="col">Change</th>' : '') + '</tr></thead>' +
              '<tbody>' + checks.map(function (check) {
                return '<tr>' +
                  '<td data-label="Check"><strong>' + esc(check.label) + '</strong></td>' +
                  '<td data-label="Result">' + (check.passed ? 'Pass' : 'Fail') + '</td>' +
                  '<td data-label="Date">' + esc(dateText(check.checked_on)) + '</td>' +
                  (state.admin ? '<td data-label="Change"><button class="btn btn-outline btn-sm" type="button" data-toggle-check="' + esc(check.id) + '">' +
                    (check.passed ? 'Mark failed' : 'Mark passed') + '</button></td>' : '') +
                  '</tr>';
              }).join('') + '</tbody>' +
            '</table></div>' +
          '</div>'
        : '');
  }

  function taskList(tasks) {
    if (!tasks.length) return '<p class="chart-empty">No tasks for this service yet.</p>';
    return '<ul class="ticks">' + tasks.map(function (task) {
      var done = task.status === 'done';
      return '<li>' + esc(task.title) + ' — ' + (done ? 'done' + (task.done_on ? ' ' + dateText(task.done_on) : '') : 'open') +
        (state.admin ? ' <button class="btn btn-outline btn-sm" type="button" data-toggle-task="' + esc(task.id) + '">' +
          (done ? 'Reopen' : 'Mark done') + '</button>' : '') + '</li>';
    }).join('') + '</ul>';
  }

  function viewOffsite() {
    var targets = state.data.targets;

    if (!targets.length) {
      return head('Off-site mentions', 'The outreach list and where each target stands.') +
        '<div class="plate"><p class="chart-empty">No targets recorded yet. The off-site plan starts with the list of directories, local press, associations and partner pages.</p></div>';
    }

    var bars = TARGET_STATUSES.map(function (status) {
      var count = targets.filter(function (t) { return t.status === status; }).length;
      return { label: status, value: targets.length ? count / targets.length : 0, count: count };
    }).filter(function (row) { return row.count > 0; });

    return head('Off-site mentions', 'What is on the list, how far each one got, and what is still to do.') +
      '<div class="chart-grid">' +
        '<div class="plate">' +
          '<h2>Outreach status</h2>' +
          hbars(bars) +
          '<p class="chart-note">Share of targets in each state. ' + targets.length +
            ' targets recorded; "listed" means the mention is live on the other site, not that it stays there.</p>' +
        '</div>' +
        '<div class="plate">' +
          '<h2>Why this is not a backlink count</h2>' +
          '<p class="chart-note">Mentions correlate with AI visibility more strongly than backlinks do, so the list is about being named elsewhere, not about link equity.</p>' +
          '<p class="chart-note">A target marked listed is a page that existed when it was checked. Rechecking is part of the monthly run.</p>' +
        '</div>' +
      '</div>' +
      '<div class="plate mt-3">' +
        '<h2>Targets</h2>' +
        '<div class="table-wrap" role="region" aria-label="Off-site targets" tabindex="0"><table>' +
          '<thead><tr><th scope="col">Target</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Note</th></tr></thead>' +
          '<tbody>' + targets.map(function (target) {
            return '<tr>' +
              '<th scope="row">' + (target.url
                ? '<a href="' + esc(target.url) + '" rel="noopener noreferrer">' + esc(target.name) + '</a>'
                : esc(target.name)) + '</th>' +
              '<td data-label="Type">' + esc(target.kind) + '</td>' +
              '<td data-label="Status">' + esc(target.status) + '</td>' +
              '<td data-label="Note">' + (target.note ? esc(target.note) : '—') + '</td>' +
              '</tr>';
          }).join('') + '</tbody>' +
        '</table></div>' +
      '</div>';
  }

  function viewMonthly() {
    var data = state.data;
    var monthly = data.runs.filter(function (r) { return r.is_monthly; });
    var baselineRate = rate(data.runs.filter(function (r) { return !r.is_monthly; }));

    if (!monthly.length) {
      return head('Monthly tracking', 'The same twenty questions rerun each month.') +
        '<div class="plate"><p class="chart-empty">No monthly runs recorded yet. The first monthly run is compared against the audit baseline, not against memory.</p></div>';
    }

    var keys = uniq(monthly.map(function (r) { return r.run_date.slice(0, 7); })).sort();
    var series = PLATFORMS.map(function (platform) {
      return keys.map(function (key) {
        var rows = monthly.filter(function (r) {
          return r.platform === platform && r.run_date.slice(0, 7) === key;
        });
        return rows.length ? rate(rows) : null;
      });
    });

    var rowsHtml = keys.slice().reverse().map(function (key) {
      var cells = PLATFORMS.map(function (platform, index) {
        var value = series[index][keys.indexOf(key)];
        return '<td data-label="' + esc(platform) + '">' + (value === null ? '—' : pct(value) + '%') + '</td>';
      }).join('');
      var overall = rate(monthly.filter(function (r) { return r.run_date.slice(0, 7) === key; }));
      return '<tr><th scope="row">' + esc(monthName(key)) + '</th>' + cells +
        '<td data-label="Overall">' + (overall === null ? '—' : pct(overall) + '%') + '</td></tr>';
    }).join('');

    return head('Monthly tracking', 'One line per AI tool against the audit baseline, month by month.') +
      '<div class="plate">' +
        '<figure class="chart-figure">' + lineChart(keys, series, baselineRate) +
          '<figcaption class="chart-caption">Mention rate by month, four tools</figcaption>' +
        '</figure>' +
        legend(baselineRate) +
        '<p class="chart-note">A month with no run for a tool is left out of that tool\u2019s line rather than drawn as zero. ' +
          'The dashed rule is the audit baseline. A change under ten points is noise: AI answers vary between runs.</p>' +
      '</div>' +
      '<div class="plate mt-3">' +
        '<h2>Month by month</h2>' +
        '<div class="table-wrap" role="region" aria-label="Monthly runs" tabindex="0"><table>' +
          '<thead><tr><th scope="col">Month</th>' +
            PLATFORMS.map(function (p) { return '<th scope="col">' + esc(p) + '</th>'; }).join('') +
            '<th scope="col">Overall</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table></div>' +
      '</div>';
  }

  function viewDocuments() {
    var documents = state.data.documents;

    return head('Documents', 'Reports and files for this account, opened with a five-minute link.') +
      (documents.length
        ? '<div class="plate">' +
            '<div class="table-wrap" role="region" aria-label="Documents" tabindex="0"><table>' +
              '<thead><tr><th scope="col">Document</th><th scope="col">Uploaded</th><th scope="col">Size</th><th scope="col">Open</th></tr></thead>' +
              '<tbody>' + documents.map(function (doc) {
                return '<tr>' +
                  '<th scope="row">' + esc(doc.title) + '</th>' +
                  '<td data-label="Uploaded">' + esc(dateText(doc.uploaded_at)) + '</td>' +
                  '<td data-label="Size">' + (doc.size_bytes ? Math.round(doc.size_bytes / 1024) + ' KB' : '—') + '</td>' +
                  '<td data-label="Open"><div class="doc-actions"><button class="btn btn-outline" type="button" data-doc="' + esc(doc.id) + '">Open</button></div></td>' +
                  '</tr>';
              }).join('') + '</tbody>' +
            '</table></div>' +
            '<p class="chart-note">A link is created when you click and expires after five minutes. It is not stored in the page or remembered by the browser.</p>' +
          '</div>'
        : '<div class="plate"><p class="chart-empty">No documents have been uploaded for this account yet.</p></div>');
  }

  async function openDocument(id) {
    var doc = state.data.documents.filter(function (d) { return String(d.id) === String(id); })[0];
    if (!doc) return;
    var result = await db.storage.from('client-files').createSignedUrl(doc.storage_path, 300);
    if (result.error || !result.data || !result.data.signedUrl) {
      message('That file is not available right now. Ask for it by email and it will be resent.', true);
      render();
      return;
    }
    window.open(result.data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  /* --- 9. Admin ------------------------------------------------------------ */

  function viewAdmin() {
    if (!state.admin) return lockedPanel('audit');

    var options = state.clients.map(function (client) {
      return '<option value="' + esc(client.id) + '"' + (client.id === state.clientId ? ' selected' : '') + '>' +
        esc(client.name) + '</option>';
    }).join('');

    var serviceTicks = SERVICES.map(function (service) {
      var row = state.data.purchases.filter(function (p) { return p.service_key === service.key; })[0];
      var checked = row && row.status !== 'paused' ? ' checked' : '';
      var paused = row && row.status === 'paused' ? ' (paused)' : '';
      return '<label class="tick"><input type="checkbox" name="service" value="' + esc(service.key) + '"' + checked + '>' +
        '<span>' + esc(service.title) + paused + '</span></label>';
    }).join('');

    var clientList = state.clients.map(function (client) {
      return '<li><span><span class="who">' + esc(client.name) + '</span><br><span class="meta">' + esc(client.id) + '</span></span>' +
        '<button class="btn btn-outline" type="button" data-preview="' + esc(client.id) + '">Preview as this client</button></li>';
    }).join('');

    return head('Admin', 'Create clients, record what they bought, and paste run results.') +
      (state.clients.length
        ? '<div class="plate mb-0">' +
            '<h2>Working client</h2>' +
            '<div class="field"><label for="admin-client">Client</label>' +
              '<select class="input" id="admin-client">' + options + '</select></div>' +
            '<p class="chart-note">Everything below writes to this client. Switching client reloads the page content.</p>' +
          '</div>'
        : '') +
      '<div class="admin-grid mt-3">' +
        '<div class="plate admin-panel">' +
          '<h2>Create a client</h2>' +
          '<p>A name is enough. Trade and area show up in the reports.</p>' +
          '<form class="form" data-admin-form="create-client">' +
            '<div class="field"><label for="new-name">Name</label><input class="input" id="new-name" name="name" required></div>' +
            '<div class="form-row">' +
              '<div class="field"><label for="new-trade">Trade</label><input class="input" id="new-trade" name="trade"></div>' +
              '<div class="field"><label for="new-area">Area</label><input class="input" id="new-area" name="area"></div>' +
            '</div>' +
            '<div class="field"><label for="new-site">Website</label><input class="input" id="new-site" name="site_url" type="url" placeholder="https://"></div>' +
            '<button class="btn" type="submit">Create client</button>' +
          '</form>' +
        '</div>' +
        '<div class="plate admin-panel">' +
          '<h2>Services bought</h2>' +
          '<p>Tick what this client paid for. A stored row with status paused hides the tab without deleting the history.</p>' +
          '<form class="form" data-admin-form="save-services">' +
            '<div class="tick-list">' + serviceTicks + '</div>' +
            '<button class="btn" type="submit">Save services</button>' +
          '</form>' +
        '</div>' +
        '<div class="plate admin-panel">' +
          '<h2>Add a task</h2>' +
          '<form class="form" data-admin-form="add-task">' +
            '<div class="field"><label for="task-service">Service</label>' +
              '<select class="input" id="task-service" name="service_key">' +
                SERVICES.map(function (s) { return '<option value="' + esc(s.key) + '">' + esc(s.title) + '</option>'; }).join('') +
              '</select></div>' +
            '<div class="field"><label for="task-title">Task</label><input class="input" id="task-title" name="title" required></div>' +
            '<button class="btn" type="submit">Add task</button>' +
          '</form>' +
        '</div>' +
        '<div class="plate admin-panel">' +
          '<h2>Add a check</h2>' +
          '<form class="form" data-admin-form="add-check">' +
            '<div class="field"><label for="check-service">Service</label>' +
              '<select class="input" id="check-service" name="service_key">' +
                CHECK_SERVICES.map(function (key) {
                  return '<option value="' + esc(key) + '">' + esc(serviceOf(key).title) + '</option>';
                }).join('') +
              '</select></div>' +
            '<div class="field"><label for="check-label">Check</label><input class="input" id="check-label" name="label" required></div>' +
            '<label class="tick"><input type="checkbox" name="passed"><span>It passes today</span></label>' +
            '<button class="btn" type="submit">Add check</button>' +
          '</form>' +
        '</div>' +
        '<div class="plate admin-panel">' +
          '<h2>Add a target</h2>' +
          '<form class="form" data-admin-form="add-target">' +
            '<div class="field"><label for="target-name">Target</label><input class="input" id="target-name" name="name" required></div>' +
            '<div class="form-row">' +
              '<div class="field"><label for="target-kind">Type</label><select class="input" id="target-kind" name="kind">' +
                TARGET_KINDS.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + '</option>'; }).join('') +
              '</select></div>' +
              '<div class="field"><label for="target-status">Status</label><select class="input" id="target-status" name="status">' +
                TARGET_STATUSES.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('') +
              '</select></div>' +
            '</div>' +
            '<div class="field"><label for="target-url">Link</label><input class="input" id="target-url" name="url" type="url" placeholder="https://"></div>' +
            '<button class="btn" type="submit">Add target</button>' +
          '</form>' +
        '</div>' +
        '<div class="plate admin-panel">' +
          '<h2>Paste run results</h2>' +
          '<p>One row per question, tool and date. Headers: run_date, question, platform, mentioned, position, cited_url, competitors, is_monthly.</p>' +
          '<div class="form">' +
            '<div class="field"><label for="csv">CSV</label>' +
              '<textarea class="input" id="csv" rows="7" placeholder="run_date,question,platform,mentioned,position,cited_url,competitors,is_monthly&#10;2026-12-03,who fits a new roof in leeds,ChatGPT,yes,2,https://example.com/roof,Leeds Roof Co,no"></textarea></div>' +
            '<p class="portal-msg" id="csv-status"></p>' +
            '<div class="form-row">' +
              '<button class="btn btn-outline" type="button" id="csv-preview">Preview</button>' +
              '<button class="btn" type="button" id="csv-insert">Insert rows</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="plate admin-panel">' +
          '<h2>Upload a document</h2>' +
          '<form class="form" data-admin-form="upload-document">' +
            '<div class="field"><label for="doc-title">Title</label><input class="input" id="doc-title" name="title" required></div>' +
            '<div class="field"><label for="doc-file">File</label><input class="input" id="doc-file" name="file" type="file" required>' +
              '<p class="hint">Up to 25 MB. Stored privately at the client folder inside client-files.</p></div>' +
            '<button class="btn" type="submit">Upload</button>' +
          '</form>' +
        '</div>' +
        '<div class="plate admin-panel">' +
          '<h2>Link a login</h2>' +
          '<p>The login must exist under Authentication first. This ties it to the working client; nothing is created.</p>' +
          '<form class="form" data-admin-form="link-login">' +
            '<div class="field"><label for="link-email">Email on the login</label>' +
              '<input class="input" id="link-email" name="email" type="email" required></div>' +
            '<button class="btn" type="submit">Link to this client</button>' +
          '</form>' +
        '</div>' +
      '</div>' +
      (state.clients.length
        ? '<div class="plate">' +
            '<h2>Clients</h2>' +
            '<ul class="admin-clients">' + clientList + '</ul>' +
            '<p class="chart-note">Preview opens the client view with the same admin session. It is not a sign-in as the client and no password is involved.</p>' +
          '</div>'
        : '') +
      recentRows();
  }

  function recentRows() {
    var data = state.data;
    var blocks = [
      { table: 'tasks', title: 'Tasks', rows: data.tasks.slice(0, 10), label: function (r) { return r.title + ' · ' + r.service_key; } },
      { table: 'checks', title: 'Checks', rows: data.checks.slice(0, 10), label: function (r) { return r.label + ' · ' + r.service_key; } },
      { table: 'targets', title: 'Targets', rows: data.targets.slice(0, 10), label: function (r) { return r.name + ' · ' + r.status; } },
      { table: 'documents', title: 'Documents', rows: data.documents.slice(0, 10), label: function (r) { return r.title; } },
      { table: 'runs', title: 'Latest runs', rows: data.runs.slice(0, 10), label: function (r) { return dateText(r.run_date) + ' · ' + r.platform + ' · ' + r.question; } }
    ];

    var html = blocks.map(function (block) {
      if (!block.rows.length) return '';
      return '<div class="plate admin-panel">' +
        '<h2>' + esc(block.title) + '</h2>' +
        '<ul class="admin-clients">' + block.rows.map(function (row) {
          return '<li><span>' + esc(block.label(row)) + '</span>' +
            '<button class="btn btn-outline" type="button" data-delete="' + esc(block.table) + '" data-id="' + esc(row.id) + '">Delete</button></li>';
        }).join('') + '</ul>' +
        '</div>';
    }).join('');

    return html ? '<div class="admin-grid mt-3">' + html + '</div>' : '';
  }

  function adminFormError(form, text) {
    var node = form.querySelector('.portal-msg');
    if (!node) {
      node = document.createElement('p');
      node.className = 'portal-msg is-error';
      node.setAttribute('role', 'alert');
      form.insertBefore(node, form.firstChild);
    }
    node.textContent = text;
  }

  async function adminSave(form) {
    var action = form.getAttribute('data-admin-form');
    if (action !== 'create-client' && !state.clientId) {
      adminFormError(form, 'Create or pick a client first.');
      return;
    }

    var button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;

    try {
      if (action === 'create-client') {
        var name = form.querySelector('[name="name"]').value.trim();
        if (!name) { adminFormError(form, 'A name is needed.'); return; }
        var created = await db.from('clients').insert({
          name: name,
          trade: emptyToNull(form.querySelector('[name="trade"]').value),
          area: emptyToNull(form.querySelector('[name="area"]').value),
          site_url: emptyToNull(form.querySelector('[name="site_url"]').value)
        }).select('id').single();
        if (created.error) { adminFormError(form, 'Not created: ' + created.error.message); return; }
        state.clientId = created.data.id;
        message('Client created. Tick the services bought next.');
        await reload();
        return;
      }

      if (action === 'save-services') {
        var checked = Array.prototype.slice.call(form.querySelectorAll('input[name="service"]:checked'))
          .map(function (input) { return input.value; });
        var rows = SERVICES.map(function (service) {
          return { client_id: state.clientId, service_key: service.key, status: checked.indexOf(service.key) === -1 ? 'paused' : 'active' };
        });
        var saved = await db.from('purchases').upsert(rows, { onConflict: 'client_id,service_key' });
        if (saved.error) { adminFormError(form, 'Not saved: ' + saved.error.message); return; }
        message('Services saved.');
        await reload();
        return;
      }

      if (action === 'add-task') {
        var title = form.querySelector('[name="title"]').value.trim();
        if (!title) { adminFormError(form, 'A task needs a title.'); return; }
        var task = await db.from('tasks').insert({
          client_id: state.clientId,
          service_key: form.querySelector('[name="service_key"]').value,
          title: title,
          status: 'open'
        });
        if (task.error) { adminFormError(form, 'Not added: ' + task.error.message); return; }
        message('Task added.');
        await reload();
        return;
      }

      if (action === 'add-check') {
        var label = form.querySelector('[name="label"]').value.trim();
        if (!label) { adminFormError(form, 'A check needs a label.'); return; }
        var check = await db.from('checks').insert({
          client_id: state.clientId,
          service_key: form.querySelector('[name="service_key"]').value,
          label: label,
          passed: form.querySelector('[name="passed"]').checked
        });
        if (check.error) { adminFormError(form, 'Not added: ' + check.error.message); return; }
        message('Check added.');
        await reload();
        return;
      }

      if (action === 'add-target') {
        var targetName = form.querySelector('[name="name"]').value.trim();
        if (!targetName) { adminFormError(form, 'A target needs a name.'); return; }
        var target = await db.from('targets').insert({
          client_id: state.clientId,
          name: targetName,
          kind: form.querySelector('[name="kind"]').value,
          status: form.querySelector('[name="status"]').value,
          url: emptyToNull(form.querySelector('[name="url"]').value)
        });
        if (target.error) { adminFormError(form, 'Not added: ' + target.error.message); return; }
        message('Target added.');
        await reload();
        return;
      }

      if (action === 'upload-document') {
        var input = form.querySelector('input[type="file"]');
        var file = input && input.files ? input.files[0] : null;
        var docTitle = form.querySelector('[name="title"]').value.trim();
        if (!file || !docTitle) { adminFormError(form, 'A title and a file are both needed.'); return; }
        if (file.size > 26214400) { adminFormError(form, 'That file is over 25 MB.'); return; }
        var path = state.clientId + '/' + Date.now() + '-' + safeName(file.name);
        var upload = await db.storage.from('client-files').upload(path, file, { upsert: false });
        if (upload.error) { adminFormError(form, 'Upload failed: ' + upload.error.message); return; }
        var documentRow = await db.from('documents').insert({
          client_id: state.clientId,
          title: docTitle,
          storage_path: path,
          size_bytes: file.size
        });
        if (documentRow.error) {
          adminFormError(form, 'The file uploaded but the row failed: ' + documentRow.error.message);
          return;
        }
        message('Document uploaded.');
        await reload();
        return;
      }

      if (action === 'link-login') {
        var email = form.querySelector('[name="email"]').value.trim();
        if (!email) { adminFormError(form, 'An email is needed.'); return; }
        var linked = await db.rpc('admin_link_profile', { p_email: email, p_client: state.clientId });
        if (linked.error) { adminFormError(form, 'Not linked: ' + linked.error.message); return; }
        message('Login linked to this client.');
        await reload();
        return;
      }
    } finally {
      if (button) button.disabled = false;
    }
  }

  function emptyToNull(value) {
    var text = String(value || '').trim();
    return text ? text : null;
  }

  async function deleteRow(table, id) {
    if (!state.admin) return;
    var allowed = ['runs', 'tasks', 'checks', 'targets', 'documents'];
    if (allowed.indexOf(table) === -1) return;
    if (!window.confirm('Delete this row? There is no undo.')) return;
    var result = await db.from(table).delete().eq('id', id);
    message(result.error ? 'Not deleted: ' + result.error.message : 'Row deleted.', !!result.error);
    await reload();
  }

  async function toggleTask(id) {
    if (!state.admin) return;
    var task = state.data.tasks.filter(function (t) { return String(t.id) === String(id); })[0];
    if (!task) return;
    var done = task.status !== 'done';
    var result = await db.from('tasks').update({
      status: done ? 'done' : 'open',
      done_on: done ? new Date().toISOString().slice(0, 10) : null
    }).eq('id', task.id);
    message(result.error ? 'Not saved: ' + result.error.message : 'Task updated.', !!result.error);
    await reload();
  }

  async function toggleCheck(id) {
    if (!state.admin) return;
    var check = state.data.checks.filter(function (c) { return String(c.id) === String(id); })[0];
    if (!check) return;
    var result = await db.from('checks').update({
      passed: !check.passed,
      checked_on: new Date().toISOString().slice(0, 10)
    }).eq('id', check.id);
    message(result.error ? 'Not saved: ' + result.error.message : 'Check updated.', !!result.error);
    await reload();
  }

  /* --- 10. CSV import ------------------------------------------------------ */

  function splitCsvLine(line) {
    var out = [];
    var current = '';
    var quoted = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (ch === '"') {
        if (quoted && line.charAt(i + 1) === '"') { current += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === ',' && !quoted) {
        out.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current);
    return out;
  }

  function parseCsv(text) {
    var lines = String(text || '').trim().split(/\r?\n/).filter(function (line) { return line.trim(); });
    if (!lines.length) return { rows: [], problems: ['Nothing was pasted.'] };

    var header = splitCsvLine(lines[0]).map(function (cell) { return cell.trim().toLowerCase(); });
    var required = ['run_date', 'question', 'platform', 'mentioned'];
    var missing = required.filter(function (key) { return header.indexOf(key) === -1; });
    if (missing.length) return { rows: [], problems: ['Missing column: ' + missing.join(', ') + '.'] };

    var rows = [];
    var problems = [];

    for (var i = 1; i < lines.length; i++) {
      var cells = splitCsvLine(lines[i]);
      var record = {};
      header.forEach(function (key, index) {
        record[key] = (cells[index] || '').trim();
      });

      if (!/^\d{4}-\d{2}-\d{2}$/.test(record.run_date) || !record.question || !record.platform) {
        problems.push('Line ' + (i + 1) + ': run_date must be 2026-12-05, with a question and a platform.');
        continue;
      }

      rows.push({
        run_date: record.run_date,
        question: record.question,
        platform: record.platform,
        mentioned: /^(true|yes|1|y)$/i.test(record.mentioned || ''),
        position: record.position ? (parseInt(record.position, 10) || null) : null,
        cited_url: record.cited_url || null,
        competitors: record.competitors || null,
        is_monthly: /^(true|yes|1|y)$/i.test(record.is_monthly || '')
      });
    }

    return { rows: rows, problems: problems };
  }

  function previewCsv() {
    var box = document.getElementById('csv');
    var status = document.getElementById('csv-status');
    if (!box || !status) return;
    var parsed = parseCsv(box.value);
    state.csv = parsed.rows.length ? parsed.rows : null;
    if (!parsed.rows.length) {
      status.textContent = parsed.problems.length
        ? parsed.problems.slice(0, 3).join(' ')
        : 'No usable rows found.';
      status.className = 'portal-msg is-error';
      return;
    }
    var text = parsed.rows.length + (parsed.rows.length === 1 ? ' row ready' : ' rows ready') + '.';
    if (parsed.problems.length) text += ' ' + parsed.problems.length + ' line' + (parsed.problems.length === 1 ? '' : 's') + ' skipped: ' + parsed.problems.slice(0, 2).join(' ');
    status.textContent = text;
    status.className = 'portal-msg' + (parsed.problems.length ? ' is-error' : '');
  }

  async function insertCsv() {
    if (!state.admin || !state.clientId) return;
    if (!state.csv || !state.csv.length) {
      message('Preview the paste first: nothing is inserted until the rows are checked.', true);
      render();
      return;
    }
    var payload = state.csv.map(function (row) {
      return {
        client_id: state.clientId,
        run_date: row.run_date,
        question: row.question,
        platform: row.platform,
        mentioned: row.mentioned,
        position: row.position,
        cited_url: row.cited_url,
        competitors: row.competitors,
        is_monthly: row.is_monthly
      };
    });

    var groups = chunk(payload, 500);
    var inserted = 0;
    for (var i = 0; i < groups.length; i++) {
      var result = await db.from('runs').insert(groups[i]);
      if (result.error) {
        message('Stopped after ' + inserted + ' rows: ' + result.error.message, true);
        await reload();
        return;
      }
      inserted += groups[i].length;
    }

    state.csv = null;
    message('Inserted ' + inserted + (inserted === 1 ? ' run.' : ' runs.'));
    await reload();
  }

  /* --- 11. Router and events ---------------------------------------------- */

  function tabFromHash() {
    var key = String(window.location.hash || '').replace('#', '');
    var known = ['overview', 'documents', 'admin'].concat(SERVICES.map(function (s) { return s.key; }));
    return known.indexOf(key) === -1 ? 'overview' : key;
  }

  function go(tab) {
    state.tab = tab;
    if (window.location.hash !== '#' + tab) {
      try { window.history.replaceState(null, '', '#' + tab); } catch (e) { /* file:// */ }
    }
    render();
  }

  function render() {
    if (!state.session) {
      renderLogin();
      return;
    }
    if (signOutButton) signOutButton.hidden = false;
    root.innerHTML = shellHtml();
  }

  root.addEventListener('click', function (event) {
    var tabButton = event.target.closest('[data-tab]');
    if (tabButton) { go(tabButton.getAttribute('data-tab')); return; }

    var previewButton = event.target.closest('[data-preview]');
    if (previewButton) {
      state.previewId = previewButton.getAttribute('data-preview');
      state.clientId = state.previewId;
      state.tab = 'overview';
      reload();
      return;
    }

    if (event.target.closest('#exit-preview')) {
      state.previewId = null;
      state.tab = 'overview';
      reload();
      return;
    }

    var deleteButton = event.target.closest('[data-delete]');
    if (deleteButton) { deleteRow(deleteButton.getAttribute('data-delete'), deleteButton.getAttribute('data-id')); return; }

    var docButton = event.target.closest('[data-doc]');
    if (docButton) { openDocument(docButton.getAttribute('data-doc')); return; }

    var taskButton = event.target.closest('[data-toggle-task]');
    if (taskButton) { toggleTask(taskButton.getAttribute('data-toggle-task')); return; }

    var checkButton = event.target.closest('[data-toggle-check]');
    if (checkButton) { toggleCheck(checkButton.getAttribute('data-toggle-check')); return; }

    if (event.target.closest('#csv-preview')) { previewCsv(); return; }
    if (event.target.closest('#csv-insert')) { insertCsv(); }
  });

  root.addEventListener('change', function (event) {
    if (event.target.id === 'admin-client' && state.admin) {
      state.clientId = event.target.value;
      state.previewId = null;
      state.tab = 'admin';
      reload();
    }
    if (event.target.id === 'admin-client' && !state.admin) return;
  });

  root.addEventListener('submit', function (event) {
    var form = event.target;
    if (form.id === 'login-form') {
      event.preventDefault();
      signIn(form);
      return;
    }
    if (form.id === 'magic-form') {
      event.preventDefault();
      sendMagicLink(form);
      return;
    }
    if (form.hasAttribute('data-admin-form')) {
      event.preventDefault();
      adminSave(form);
    }
  });

  window.addEventListener('hashchange', function () {
    var tab = tabFromHash();
    if (tab !== state.tab) {
      state.tab = tab;
      render();
    }
  });

  if (signOutButton) {
    signOutButton.addEventListener('click', async function () {
      await db.auth.signOut();
    });
  }

  db.auth.onAuthStateChange(function (event, session) {
    state.session = session;
    // Deferred: Supabase warns against awaiting its own calls inside this
    // callback, so the refresh runs on the next tick.
    window.setTimeout(function () {
      if (!state.session) {
        state.data = null;
        state.services = [];
        state.tab = 'overview';
        state.previewId = null;
        state.message = '';
        renderLogin();
        return;
      }
      loadContext().then(render).catch(render);
    }, 0);
  });

  /* --- 12. Boot ------------------------------------------------------------ */

  (async function boot() {
    state.tab = tabFromHash();
    try {
      var session = await db.auth.getSession();
      state.session = session.data ? session.data.session : null;
    } catch (e) {
      state.session = null;
    }

    if (!state.session) {
      renderLogin();
      return;
    }

    try {
      await loadContext();
    } catch (e) {
      state.loadErrors = 1;
    }
    render();
  })();
})();
