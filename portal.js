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

  var PLATFORMS = ['ChatGPT', 'Perplexity', 'Gemini', 'Copilot', 'Google AI Overviews'];

  // Heatmap headers are 30px wide, so they get three or four letters and a
  // title. Everything else on the page uses the full name.
  var PLATFORM_SHORT = {
    ChatGPT: 'GPT',
    Perplexity: 'PPLX',
    Gemini: 'GEM',
    Copilot: 'COP',
    'Google AI Overviews': 'AIO'
  };

  // Pasted CSVs use the spelling the tool showed that day. Anything close goes
  // to the canonical name, so "AI Overviews" and "Google AIO" still chart.
  var PLATFORM_ALIASES = {
    'chatgpt': 'ChatGPT',
    'chat gpt': 'ChatGPT',
    'chatgpt 4': 'ChatGPT',
    'openai': 'ChatGPT',
    'perplexity': 'Perplexity',
    'perplexity ai': 'Perplexity',
    'gemini': 'Gemini',
    'google gemini': 'Gemini',
    'bard': 'Gemini',
    'copilot': 'Copilot',
    'microsoft copilot': 'Copilot',
    'bing copilot': 'Copilot',
    'google ai overviews': 'Google AI Overviews',
    'google ai overview': 'Google AI Overviews',
    'ai overviews': 'Google AI Overviews',
    'ai overview': 'Google AI Overviews',
    'google aio': 'Google AI Overviews',
    'aio': 'Google AI Overviews'
  };

  function platformName(raw) {
    var value = String(raw || '').trim();
    return PLATFORM_ALIASES[value.toLowerCase().replace(/\s+/g, ' ')] || value;
  }

  function platformShort(name) {
    return PLATFORM_SHORT[name] || name;
  }
  var CHECK_SERVICES = ['schema', 'crawler', 'page'];
  var TARGET_KINDS = ['directory', 'press', 'association', 'partner'];
  var TARGET_STATUSES = ['not started', 'contacted', 'listed', 'declined'];
  var INTENTS = ['informational', 'problem', 'commercial', 'comparison', 'transactional'];

  // The standard checklist for each service, in the order the work happens.
  // "Standard tasks" on a client profile inserts these titles into tasks and
  // skips any the client already has. Nothing is stored until the button is
  // pressed, so editing the words here changes what future presses create;
  // tasks already added keep the text they were created with.
  var TASK_TEMPLATES = {
    audit: [
      'Confirm the question panel with the client',
      'Run the baseline on every tracked tool',
      'Record who is named and who is cited',
      'Mark the gaps in entity, pages, crawler access and off-site',
      'Send the audit report and walk the client through it'
    ],
    schema: [
      'Audit the structured data already on the site',
      'Add Organization and LocalBusiness markup',
      'Add Service and FAQ markup on the money pages',
      'Check the name, address and phone match every listing',
      'Validate the markup and record the checks'
    ],
    page: [
      'Pick the pages that answer buying questions',
      'Rewrite each opening to answer the question first',
      'Add a direct answer, proof and next step to every page',
      'Publish the rewrites and request a recrawl',
      'Rerun the question panel against the rewritten pages'
    ],
    crawler: [
      'Check robots.txt allows the retrieval bots',
      'Confirm the sitemap is submitted and current',
      'Remove blocks that hide content from crawlers',
      'Serve the key pages as server-rendered HTML',
      'Fix the crawl errors found in the audit'
    ],
    offsite: [
      'List the directories and associations worth being in',
      'Draft the company description for each listing',
      'Submit the main directory listings',
      'Pitch two press or partner mentions',
      'Record each placement as a target with its status'
    ],
    monthly: [
      'Rerun the question panel for the month',
      'Record mentions, positions and cited URLs',
      'Update the competitor list with new names',
      'Flag the questions the client should answer next',
      'Send the monthly report'
    ]
  };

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
    // Admin only: true while one client's profile is open, false for the
    // create form and the list of client profiles.
    adminOpen: false,
    // Admin only: the owner guide is a third admin screen, not a client tab.
    adminGuide: false,
    previewId: null,
    loadErrors: 0,
    csv: null,
    // Questions in the pasted CSV that are not in the panel yet, so the insert
    // can offer to add them rather than silently creating a second question.
    csvMissing: [],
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

  // Matches the unique index on prompts: lower(btrim(prompt)). Used so the same
  // question typed with different spacing is not added twice.
  function promptKey(value) {
    return String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  }

  // Competitor matching is deliberately looser than prompt matching: case and
  // punctuation are dropped, so "Leeds Roof Co." and "leeds roof co" resolve
  // to the same company.
  function normName(value) {
    return String(value === null || value === undefined ? '' : value)
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // An admin needs the admin view even before a first client exists, so the
  // per-client data starts empty rather than null. A client with no link still
  // gets null and the "not linked" panel.
  function emptyData() {
    return { purchases: [], runs: [], tasks: [], checks: [], targets: [], documents: [], prompts: [], competitors: [] };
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
      var clientsResult = await db.from('clients').select('id,name,trade,area,site_url,created_at').order('name');
      state.clients = clientsResult.data || [];
      var current = null;
      for (var i = 0; i < state.clients.length; i++) {
        if (state.clients[i].id === state.clientId) current = state.clients[i];
      }
      if (!current) current = state.clients[0] || null;
      state.clientId = current ? current.id : null;
      state.clientName = current ? current.name : '';
      // A profile cannot stay open once no clients are left.
      if (!state.clients.length) state.adminOpen = false;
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
        .select('run_date,question,prompt_id,platform,mentioned,position,cited_url,competitors,is_monthly')
        .eq('client_id', state.clientId).order('run_date', { ascending: false }).limit(3000),
      db.from('tasks').select('id,service_key,title,status,done_on')
        .eq('client_id', state.clientId).order('id', { ascending: false }),
      db.from('checks').select('id,service_key,label,passed,checked_on')
        .eq('client_id', state.clientId).order('id', { ascending: false }),
      db.from('targets').select('id,name,kind,url,status,note')
        .eq('client_id', state.clientId).order('id', { ascending: false }),
      db.from('documents').select('id,title,storage_path,uploaded_at,size_bytes')
        .eq('client_id', state.clientId).order('uploaded_at', { ascending: false }),
      db.from('prompts').select('id,prompt,intent,active,sort_order')
        .eq('client_id', state.clientId).order('sort_order', { ascending: true }).order('id', { ascending: true }),
      db.from('competitors').select('id,name,aliases,active')
        .eq('client_id', state.clientId).order('name', { ascending: true })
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
      documents: results[5].data || [],
      prompts: results[6].data || [],
      competitors: results[7].data || []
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
        '<div class="plate"><p class="chart-empty">No baseline runs recorded yet. The audit runs twenty questions through every tracked tool on three separate days, then writes them here.</p></div>';
    }

    var byTool = PLATFORMS.map(function (platform) {
      var rows = baseline.filter(function (r) { return r.platform === platform; });
      return { label: platform, value: rows.length ? rate(rows) : null };
    });

    // One row per prompt, not per spelling of a question: runs that share a
    // prompt_id are the same question, and the panel's own order wins. Runs
    // recorded before the panel existed fall back to their text.
    var panelOrder = {};
    (data.prompts || []).forEach(function (prompt, index) {
      panelOrder['p' + prompt.id] = (prompt.sort_order || 0) * 1000 + index;
    });

    var groups = [];
    var groupIndex = {};
    baseline.forEach(function (run) {
      var key = run.prompt_id ? 'p' + run.prompt_id : 'q' + promptKey(run.question);
      if (!groupIndex[key]) {
        groupIndex[key] = { label: run.question, rows: [], order: run.prompt_id ? panelOrder[key] : undefined };
        groups.push(groupIndex[key]);
      }
      groupIndex[key].rows.push(run);
    });
    groups.sort(function (a, b) {
      var ao = typeof a.order === 'number' ? a.order : 1e9;
      var bo = typeof b.order === 'number' ? b.order : 1e9;
      if (ao !== bo) return ao - bo;
      return a.label.localeCompare(b.label);
    });

    var shown = groups.slice(0, 20);
    var heatRows = shown.map(function (group) {
      var cells = PLATFORMS.map(function (platform) {
        var rows = group.rows.filter(function (r) { return r.platform === platform; });
        if (!rows.length) return '<span class="heat-cell heat-miss" title="No run"></span>';
        if (rows.some(function (r) { return r.cited_url; })) return '<span class="heat-cell heat-cited" title="Cited"></span>';
        if (rows.some(function (r) { return r.mentioned; })) return '<span class="heat-cell heat-met" title="Mentioned"></span>';
        return '<span class="heat-cell heat-miss" title="Not mentioned"></span>';
      }).join('');
      return '<div class="heat-row"><span class="heat-q">' + esc(group.label) + '</span>' + cells + '</div>';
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
          '<p class="chart-note">Names the runs found in place of the business. Spelling variants listed as aliases on a competitor are counted once.</p>' +
        '</div>' +
      '</div>' +
      '<div class="plate mt-3">' +
        '<h2>Question heatmap</h2>' +
        '<div class="heat">' +
          '<div class="heat-head"><span></span>' + PLATFORMS.map(function (p) {
            return '<span title="' + esc(p) + '">' + esc(platformShort(p)) + '</span>';
          }).join('') + '</div>' +
          heatRows +
        '</div>' +
        '<ul class="heat-legend">' +
          '<li><span class="heat-cell heat-miss"></span>Not mentioned</li>' +
          '<li><span class="heat-cell heat-met"></span>Mentioned</li>' +
          '<li><span class="heat-cell heat-cited"></span>Page cited</li>' +
        '</ul>' +
        '<p class="chart-note">One square per question and tool. Dark means the business was mentioned and its page was cited, vermilion means mentioned, pale means it was not. ' +
          'GPT is ChatGPT, PPLX Perplexity, GEM Gemini, COP Copilot, AIO Google AI Overviews.' +
          (groups.length > shown.length ? ' Showing the first ' + shown.length + ' of ' + groups.length + ' questions.' : '') + '</p>' +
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

  // Every alias and spelling variant, normalised, pointing at the company it
  // belongs to. Built per render from the client's competitor rows.
  function competitorIndex() {
    var map = {};
    var rows = state.data && state.data.competitors ? state.data.competitors : [];
    rows.forEach(function (row) {
      var names = [row.name].concat(String(row.aliases || '').split(','));
      names.forEach(function (name) {
        var key = normName(name);
        if (key && !map[key]) map[key] = row.name;
      });
    });
    return map;
  }

  function findPrompt(question) {
    var key = promptKey(question);
    if (!key) return null;
    var rows = state.data && state.data.prompts ? state.data.prompts : [];
    for (var i = 0; i < rows.length; i++) {
      if (promptKey(rows[i].prompt) === key) return rows[i];
    }
    return null;
  }

  function competitorCounts(runs) {
    var index = competitorIndex();
    var buckets = {};
    runs.forEach(function (run) {
      if (!run.competitors) return;
      var seen = {};
      String(run.competitors).split(',').forEach(function (name) {
        var clean = name.trim();
        if (!clean) return;
        var canonical = index[normName(clean)] || clean;
        var key = normName(canonical);
        // One run that names the same company twice is still one answer.
        if (!key || seen[key]) return;
        seen[key] = true;
        if (!buckets[key]) buckets[key] = { name: canonical, count: 0 };
        buckets[key].count++;
      });
    });
    return Object.keys(buckets)
      .map(function (key) { return buckets[key]; })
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
          '<figcaption class="chart-caption">Mention rate by month, every tracked tool</figcaption>' +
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

  /* --- 9a. Owner guide (admin only) ---------------------------------------- */

  // The operating manual for whoever runs the studio. It is only rendered on
  // the admin tab, but that is a UI boundary, not a security one: the client
  // views never call it, and row level security still decides what data any
  // signed-in user can read.
  var OWNER_PANELS = [
    {
      panel: "Admin landing",
      does: "Create a client, open an existing profile, or open this guide. Nothing else lives here, so a panel can never be written to the wrong client by accident.",
      client: "Never sees it."
    },
    {
      panel: "Client details",
      does: "Name, trade, area and website. The name is used in headings and reports; trade and area describe the work.",
      client: "Sees the name on their portal; trade and area appear in reports."
    },
    {
      panel: "Services bought",
      does: "Ticking a service unlocks its tab. Unticking stores the row as paused: that tab locks and its tasks are hidden, but no history is deleted.",
      client: "Only tabs for active services are open. A locked tab says the service was not bought."
    },
    {
      panel: "Tasks",
      does: "Every task on the client, grouped by service with an x of y done count. Mark done, reopen, or delete. Tasks are the work record, not a promise of results.",
      client: "Sees the tasks for the services they bought, with their state."
    },
    {
      panel: "Add a task",
      does: "One task against one service. Use it for anything the standard checklist does not cover.",
      client: "Appears on that service's tab."
    },
    {
      panel: "Standard tasks",
      does: "Five preset tasks per service. Duplicates are skipped, so it is safe to press twice. Add every service bought seeds the whole account in one press.",
      client: "The same tasks, on the same service tabs."
    },
    {
      panel: "Add a check",
      does: "Only for schema, page and crawler. One yes/no check with today's date; click the row later to flip the result. Checks are evidence, so date them when you actually verify.",
      client: "Sees pass or fail and the date. Cannot change it."
    },
    {
      panel: "Add a target",
      does: "The off-site pipeline: name, kind (directory, press, association, partner), status and link. This is where a mention is tracked from idea to live page.",
      client: "Sees the target table, its status and note."
    },
    {
      panel: "Question panel",
      does: "The fixed questions every run is measured against, each with an intent. Panel order is heatmap order. Archive keeps history but retires a question; Delete removes it. Also downloads the run sheet.",
      client: "Not listed question by question, but the questions drive their Audit and Monthly charts. Archived questions stop counting for coverage."
    },
    {
      panel: "Competitors",
      does: "Who the tools name instead. One row per company, with spelling variants as aliases, so 'Leeds Roofing Co' and 'Leeds Roofing Company' count once.",
      client: "Sees the grouped list of names."
    },
    {
      panel: "Paste run results",
      does: "Import the filled run sheet as a file or paste. Preview parses first and reports skipped lines and unknown questions; nothing is written until Insert rows.",
      client: "Sees the rows once they are inserted, through the charts and the recorded-answers table."
    },
    {
      panel: "Visibility score",
      does: "Admin-only 0-100 from the latest run for each question. Mentions 45, position 25, panel coverage 20, competitor pressure 10; a part with no data is dropped and the rest share its weight.",
      client: "Does not see the score. Put the number in the report if they need it."
    },
    {
      panel: "Upload a document",
      does: "Stores a file privately in client-files at the client folder. Up to 25 MB. Reports, contracts and evidence go here.",
      client: "Sees title, date and size; Open creates a link that expires after five minutes."
    },
    {
      panel: "Link a login",
      does: "Ties an existing Supabase Authentication user to this client profile. It creates nothing; the login must exist first.",
      client: "Their sign-in lands on this profile instead of 'not linked'."
    },
    {
      panel: "Recorded data",
      does: "Collapsed archive of checks, targets, documents and runs, latest 25 per table, with a delete per row. Use it to remove a bad insert.",
      client: "Sees the live data, not this archive."
    },
    {
      panel: "Delete this client permanently",
      does: "Requires typing the exact name. Deletes the profile, purchases, questions, competitors, runs, tasks, checks, targets, documents and the stored files. No undo. The login is unlinked, not deleted.",
      client: "Afterwards the login shows 'not linked' on the next sign-in."
    },
    {
      panel: "Preview as this client",
      does: "Shows the client's tabs with a banner so you can check what they see. You are still signed in as the studio, so the admin controls on those tabs can still write: use it to look, not to edit.",
      client: "Never sees the banner or the preview mode."
    }
  ];

  var OWNER_SERVICES = [
    {
      key: "audit",
      what: "The baseline. Twenty questions a real buyer would ask, run through all five tracked tools on three separate days, recorded in the panel's exact wording. Every later month is compared with this, so a sloppy baseline poisons the whole trend.",
      good: [
        "20 questions in the panel, each with an intent, no duplicates, and the town or service area in most of them.",
        "Every question run on ChatGPT, Perplexity, Gemini, Copilot and Google AI Overviews on three separate days: 20 x 5 x 3 = 300 rows, or one complete 100-row day at the absolute minimum before a report goes out.",
        "mentioned, position and cited_url filled on every row; rivals named in competitors, spelled the way the answer spelled them.",
        "8-12 competitors with aliases, so the 'who is named instead' list is not split by spelling.",
        "A heatmap with both wins and gaps, a populated score, and an audit report in Documents that explains the method, the gaps and the next three moves."
      ],
      steps: [
        "Tick AI visibility audit under Services bought and save.",
        "Collect 20 questions from sales calls, quote requests, reviews and Search Console queries. Keep the customer's wording, not the trade's wording.",
        "Add them to the Question panel in batches by intent, then correct the intent select on each row.",
        "Add 8-12 competitors, every spelling variant as an alias on the same row.",
        "Press Add every service bought under Standard tasks so the audit checklist exists before you start.",
        "Download run sheet (CSV). It has five rows per question, one per tool, already dated today.",
        "On day one, run each question by hand on all five tools. Fill mentioned yes/no, position, cited_url and competitors. Save the file with the day in its name.",
        "Repeat on two more days. Download a fresh sheet each day so run_date is the real date, or edit the run_date column for that day.",
        "Upload each day under Paste run results, press Preview, check 100 rows per day, then Insert rows.",
        "Open Preview as this client, check the heatmap and every tool, then upload the written audit report to Documents."
      ],
      record: [
        "prompts: 20 rows, in the order the client should read them.",
        "runs: three dates x 20 questions x 5 tools.",
        "competitors: one row per company, aliases included.",
        "documents: the audit report, plus any evidence the client asked for.",
        "tasks: the audit checklist marked done as each step is finished."
      ]
    },
    {
      key: "schema",
      what: "Structured data that tells an engine what the business is, where it operates and what it sells. It does not create visibility on its own; it removes ambiguity when the engine already has a page it could quote.",
      good: [
        "One Organization or LocalBusiness subtype block sitewide with name, url, logo, telephone, address, areaServed and sameAs profiles.",
        "Service or Offer markup on every money page, matching the visible service and price range.",
        "FAQPage only where the questions and answers are actually visible on the page, and BreadcrumbList on inner pages.",
        "Rich Results Test: no errors, and no warnings that matter. The business name, address and phone match Google Business Profile, Companies House and the site footer character for character.",
        "A before/after validation note in Documents, so the client can see what changed."
      ],
      steps: [
        "Tick Entity and schema under Services bought and add its standard tasks.",
        "Run the home page and the five most important money pages through the Rich Results Test, and view-source to see what already exists. Record the current state as checks before changing anything.",
        "Fix the core entity first: legal name, trading name, address, phone, url, logo, sameAs (Google Business Profile, Facebook, LinkedIn, Companies House).",
        "Add Service markup per money page, mirroring the visible copy. Do not invent ratings, review counts or prices.",
        "Add FAQPage markup only for on-page FAQs, then BreadcrumbList on inner pages.",
        "Validate every template again. Fix errors, then record a dated check per template, for example 'Organization valid on all templates' or 'Service valid on 5 money pages'.",
        "Check the name, address and phone across the footer, Google Business Profile and the main directories; fix mismatches at the source, not just on the site.",
        "Upload validation screenshots or a PDF to Documents and mark the tasks done."
      ],
      record: [
        "checks: one per template or entity, each dated when validated.",
        "documents: before/after validation evidence.",
        "tasks: marked done as the markup ships, not in one batch at the end.",
        "No runs: this service is not measured with the AI tools."
      ]
    },
    {
      key: "page",
      what: "Rewriting the pages the questions land on so an engine can lift a direct, accurate answer. The unit of work is a money page, not the whole site: three to five pages that already attract impressions or enquiries.",
      good: [
        "H1 is the customer's question or the service in plain words, with a 40-60 word direct answer directly under it.",
        "Every H2 is a question a buyer asks, and the answer starts in the first sentence under it.",
        "Facts with units and dates: price ranges, areas covered, project examples, guarantees, lead times.",
        "One clear next step above and below the fold, and no filler history paragraph before the answer.",
        "Internal links from the answer block to the relevant service and proof pages; the mobile page passes Core Web Vitals.",
        "FAQs match the panel questions, so the page and the runs talk about the same thing."
      ],
      steps: [
        "Tick Page rewrite and add its standard tasks.",
        "Pick the 3-5 pages that already earn impressions or enquiries, using Search Console and the client's own leads.",
        "Map each panel question to the page that should answer it, and note the questions with no page.",
        "Rewrite in this order: title tag, H1, 40-60 word answer, question H2s, proof, FAQs, call to action.",
        "Add only proof the client can evidence: real projects, real price ranges, guarantees, photos with permission.",
        "Add internal links and keep one primary call to action per page.",
        "Publish, then check the mobile rendering and the page speed.",
        "Record dated checks for the things you verified, upload before/after screenshots to Documents, and mark the tasks done."
      ],
      record: [
        "checks: answer block in the first screen, every H2 a question, price or date present, mobile passes Core Web Vitals.",
        "documents: before/after screenshots or a PDF of the rewritten pages.",
        "tasks: one per page, marked done when it is live.",
        "No runs: the effect shows up in the next monthly run, not here."
      ]
    },
    {
      key: "crawler",
      what: "Making sure the pages can be fetched and read by search and AI crawlers. A perfect page that is blocked, challenged by a firewall or rendered only by JavaScript does not exist to the engine.",
      good: [
        "robots.txt allows the crawlers the client wants: Googlebot, Bingbot, GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, ClaudeBot and Applebot, plus Google-Extended where Gemini grounding matters.",
        "The XML sitemap lists every indexable page and is submitted in Google Search Console and Bing Webmaster Tools.",
        "No accidental noindex, canonical loops or redirect chains on money pages.",
        "Cloudflare or the host does not challenge verified bots, and each wanted crawler gets a 200.",
        "Key copy is in the HTML, not injected only by client-side JavaScript.",
        "Crawler hits appear in the logs or Cloudflare analytics after the fix, which is the proof the block is gone."
      ],
      steps: [
        "Tick Crawler access and technical setup and add its standard tasks.",
        "Fetch /robots.txt and read every Disallow. List which of the wanted bots are blocked.",
        "Fetch /sitemap.xml and compare it to the pages that should rank. Fix missing and 404 URLs.",
        "Check each money page returns 200 and has no noindex, using curl -I and view-source.",
        "Check Cloudflare Bot Fight Mode, WAF rules and the 'block AI bots' setting. Allow verified bots or the specific user agents.",
        "Test as the crawler: curl with the GPTBot, PerplexityBot and Googlebot user agents, and record the status codes.",
        "Fix JS-only content or blocking, then re-test with JavaScript disabled.",
        "Submit the sitemap in both consoles and record dated checks such as 'GPTBot gets 200' or 'sitemap lists every money page'."
      ],
      record: [
        "checks: one per crawler or technical fix, dated when tested.",
        "documents: headers, screenshots or a short PDF of before/after tests.",
        "tasks: marked done as each block is removed.",
        "No runs: this service protects the runs, it is not measured by them."
      ]
    },
    {
      key: "offsite",
      what: "Being named on sites an engine already trusts: directories, local press, trade associations and partner pages. Mentions correlate with AI visibility more strongly than backlinks, so the target is a live, accurate mention, not a link count.",
      good: [
        "20-30 well-chosen targets, not 300 sprayed links: 8-10 directories, 3-5 associations, 3-5 press or community, 5-8 partners.",
        "The same name, address, phone and site URL everywhere, matching the schema and the Google Business Profile.",
        "Every target has a URL once it is live, a kind, a status and a note with the contact and next step.",
        "At least five live, verifiable mentions in the first quarter, each rechecked monthly.",
        "No paid links, fake reviews or invented memberships. One takedown costs more than the mention is worth.",
        "Evidence for the mentions that matter, stored in Documents."
      ],
      steps: [
        "Start from the audit's 'who is named instead' list, then the client's existing memberships and supplier accounts.",
        "Choose 20-30 from the target library: relevance first, local before national, existing relationships before cold outreach.",
        "Add them under Add a target with the kind and status not started, leaving the URL blank until the page is live.",
        "Claim or create the core citations first: Google Business Profile, Bing Places, Apple Business Connect, Yell, the trade body, the local BID or council directory.",
        "Move a target to contacted when the pitch or application is sent, with the date and contact in the note.",
        "When it goes live, paste the exact URL, set listed, and keep a screenshot.",
        "Record a decline as declined with the reason, and do not chase more than twice.",
        "Recheck every listed row each month. A page that disappeared is no longer a mention, so set it back to contacted or declined."
      ],
      record: [
        "targets: the pipeline, client-visible, with exact URLs.",
        "documents: screenshots or a PDF for the mentions the report will cite.",
        "tasks: outreach steps marked done as they happen.",
        "No runs: off-site work is measured through the next monthly run."
      ]
    },
    {
      key: "monthly",
      what: "The same questions, run the same way, once a month, so the change is comparable. It is a measurement service, not a second audit: no rewording, no new tools mid-stream, no cherry-picking a good day.",
      good: [
        "Same 20 questions, same five tools, same manual method every month.",
        "One run date and 100 rows (20 x 5), every row marked is_monthly yes.",
        "A chart that starts at the audit baseline and shows the current month, with the baseline rule visible.",
        "Movement under 10 points reported as noise, not as success or failure.",
        "Targets rechecked and tasks updated in the same sitting; the monthly report uploaded within five working days."
      ],
      steps: [
        "Open the profile and confirm the panel still has the 20 active questions.",
        "Download the run sheet, then set is_monthly to yes on every row (one find/replace on the last column).",
        "Set run_date to the day of the run and leave it the same for the whole month's file.",
        "Run all 20 questions on all five tools, and fill mentioned, position, cited_url and competitors.",
        "Upload the file, preview it, check 100 rows, then Insert rows.",
        "Check the Monthly tab: a line per tool, the baseline rule and the month-by-month table.",
        "Recheck the listed off-site targets, and add new ones only if the list has gaps.",
        "Update tasks, upload the month's report, and note any model or prompt change that could explain a jump."
      ],
      record: [
        "runs: is_monthly yes, one date per month.",
        "documents: the monthly report.",
        "targets: rechecked, with notes.",
        "tasks: current, not left open from last month."
      ]
    }
  ];

  var OWNER_ORDER = [
    {
      when: "Phase 0 \u00b7 30 minutes, before the kickoff call",
      title: "Set the profile up",
      steps: [
        "Create the client with the name the business actually trades under, plus trade, area and website.",
        "Tick every service they bought and save. An unticked service is a locked tab, not a missing invoice.",
        "Link their login email. If the user does not exist in Supabase Authentication yet, create or invite it first.",
        "Standard tasks: Add every service bought. This seeds each checklist in one press and is safe to repeat.",
        "Upload the signed agreement or kickoff document to Documents.",
        "Press Preview as this client and check the name, the unlocked tabs and the banner. Nothing should be half-configured before the first call."
      ]
    },
    {
      when: "Phase 1 \u00b7 week 1",
      title: "Baseline",
      steps: [
        "Discovery call: ask for the questions customers actually ask, not the ones the trade wishes they asked.",
        "Write 20 questions, add the 8-12 competitors with aliases, and confirm the panel wording with the client in writing.",
        "Run the baseline on three separate days and upload each day. If time is short, one full day of 100 rows is the minimum.",
        "Check the Audit heatmap and the visibility score. Fix missing platforms and mismatched question wording before writing anything.",
        "Write the audit report: method, what the tools say, the gaps, the first three moves. Upload it."
      ]
    },
    {
      when: "Phase 2 \u00b7 weeks 1-2",
      title: "Foundations",
      steps: [
        "Schema: record the current state, fix the entity, add service and FAQ markup, validate, then record checks per template.",
        "Page rewrite: rewrite the 3-5 money pages answer-first. Publish, then check mobile and speed.",
        "Crawler access: robots, sitemap, noindex, Cloudflare and user-agent tests. Record each fix as a check on the day you verify it.",
        "Upload the evidence to Documents as you go. Do not leave the before screenshots until the end; the before state is gone by then."
      ]
    },
    {
      when: "Phase 3 \u00b7 weeks 3-4",
      title: "Off-site",
      steps: [
        "Pick 20-30 targets from the library with the client, based on trade, area and existing memberships.",
        "Work in this order: core citations, then memberships, then partners, then press. Each layer makes the next easier.",
        "Add every target before starting, so progress is visible rather than remembered.",
        "Pitch press only after the money pages are rewritten, so the link lands on a page worth reading.",
        "Update statuses and URLs the day something goes live, and recheck what is already listed."
      ]
    },
    {
      when: "Phase 4 \u00b7 day 30 and every month after",
      title: "Measure and report",
      steps: [
        "Rerun the same 20 questions on the same five tools, upload as a monthly run, and compare with the baseline.",
        "Treat anything under 10 points as noise. Do not report it as growth or decline.",
        "Recheck listed targets, update tasks, and agree the next three priorities with the client.",
        "Never reword a question mid-stream. Add the new wording as a new question and archive the old one, so history stays comparable.",
        "If the client bought only monthly tracking, run a baseline first anyway. A trend without a baseline is just a number."
      ]
    }
  ];

  var OWNER_FIXES = [
    {
      looks: "A client says one of their tabs is locked",
      cause: "The service row is missing or stored as paused, so the database hides that service's rows.",
      fix: "Open the profile, tick the service under Services bought, save, then press Preview as this client to confirm."
    },
    {
      looks: "A client signs in and sees 'This sign-in is not linked to a client account'",
      cause: "The login exists but no client profile is tied to that user id.",
      fix: "Link a login with the exact email. If that user does not exist yet, create or invite them under Authentication first; the link panel does not create users."
    },
    {
      looks: "Tasks exist in admin but the client cannot see them",
      cause: "The tasks belong to a service the client has not bought, and row level security hides them.",
      fix: "Tick that service, or move the work to a service they do own. The add-task message warns you when this happens."
    },
    {
      looks: "Audit tab is empty even though runs were uploaded",
      cause: "Every uploaded row is marked is_monthly yes, so it is treated as tracking rather than baseline.",
      fix: "Upload the baseline with is_monthly no, or look for those rows under the Monthly tab."
    },
    {
      looks: "Monthly tab is empty but the client has been tracked for months",
      cause: "No rows have is_monthly yes.",
      fix: "Set the last column to yes on the monthly file, re-upload, and let the preview show the rows before inserting."
    },
    {
      looks: "A heatmap square is pale and says 'No run'",
      cause: "There is no row for that question and tool. It is not the same as 'not mentioned'.",
      fix: "Run that question on that tool and upload the missing row. Do not report it as a miss until it has actually been run."
    },
    {
      looks: "A tool is missing from one chart or the heatmap columns look wrong",
      cause: "The platform was stored with an unrecognised spelling, so it does not match the five tracked names.",
      fix: "Use the canonical names, or the aliases the importer knows. Check the row under Recorded data and delete/re-upload it if it is wrong."
    },
    {
      looks: "The same question appears twice on the heatmap",
      cause: "The wording differs and the run has no prompt_id, so it is grouped as a second question.",
      fix: "Use the panel's exact wording in the CSV. If the wording is genuinely new, add it to the panel and archive the old one; never keep both active."
    },
    {
      looks: "Preview says 'Missing column: run_date'",
      cause: "The file is not a run sheet, or its header was edited or exported with different names.",
      fix: "Use the downloaded run sheet header, or rename the columns to run_date, question, platform, mentioned before uploading."
    },
    {
      looks: "Preview says 'mentioned must be yes or no'",
      cause: "The cell is blank. A blank means not run yet, and the importer refuses to turn that into 'no'.",
      fix: "Fill yes or no on every row you are importing. Leave unrun rows out of the file rather than importing them."
    },
    {
      looks: "Preview says some questions are not in the panel yet",
      cause: "A typo or a genuinely new question. Either way it would split the history.",
      fix: "Fix the spelling to match the panel, or tick Add the unknown questions to the panel if it is a real new question. Do not import a typo."
    },
    {
      looks: "The same day appears twice in the charts or the recorded answers",
      cause: "The same CSV was inserted twice.",
      fix: "Open Recorded data, expand Runs, and delete the duplicate set for that date. Then compare the remaining count with the file."
    },
    {
      looks: "The upload refuses a file over 5 MB",
      cause: "Too many rows for one import.",
      fix: "Split by day or by tool and upload the parts. The preview count should add up to the full run."
    },
    {
      looks: "The visibility score looks lower than the heatmap suggests",
      cause: "The score uses the latest run per question, not the best row ever, and it counts unanswered panel questions as a coverage gap.",
      fix: "Check panel coverage in the score detail and the dates in the runs table. It is a current-state score, not an average of everything on file."
    },
    {
      looks: "The visibility score is missing",
      cause: "There are no runs on the client at all, so there is nothing to score.",
      fix: "Insert a run against the panel wording and the score panel appears. If the panel is empty the score still shows, but panel coverage is left out of it."
    },
    {
      looks: "Mention rate moved five points and the client is excited or worried",
      cause: "AI answers vary between runs. Under 10 points is inside the noise floor.",
      fix: "Report it as flat, run the baseline again on another day, and compare three days before calling a trend."
    },
    {
      looks: "A document will not open for the client",
      cause: "The signed link expired after five minutes, or the stored object is missing.",
      fix: "Ask them to click Open again. If it still fails, re-upload the file; the signed URL is created per click and is never stored."
    },
    {
      looks: "A document upload fails",
      cause: "The file is over 25 MB, or the connection dropped during the upload.",
      fix: "Compress or split it, then try again on a stable connection. The private bucket limit is 25 MB per object."
    },
    {
      looks: "The permanent delete button stays disabled",
      cause: "The confirmation text does not match the client name exactly.",
      fix: "Retype the name exactly, including case and spacing. The button enables only on an exact match, and there is no undo."
    },
    {
      looks: "A competitor is counted twice in 'who is named instead'",
      cause: "Two rows hold spelling variants instead of one row with aliases.",
      fix: "Keep one company row, put the variants in its aliases field, and delete the duplicate."
    },
    {
      looks: "An archived question still shows on the heatmap",
      cause: "Archiving stops it counting for the panel and coverage; it does not rewrite past runs.",
      fix: "That is expected. If it must disappear entirely, delete the question and its runs deliberately, knowing the history goes with it."
    },
    {
      looks: "The client asks why the site changed but the charts did not",
      cause: "The portal never crawls the site. Charts only change when a run is uploaded.",
      fix: "Rerun the panel and upload the result. Explain that the charts are a measurement record, not a live rank tracker."
    },
    {
      looks: "One month has no line for one tool",
      cause: "No rows for that tool in that month. The chart skips the point instead of drawing zero.",
      fix: "Upload the missing tool for that month. A gap is a data problem, not a performance drop."
    },
    {
      looks: "You cannot see the Admin tab at all",
      cause: "The signed-in account is not marked as an admin in the profiles table.",
      fix: "Check the is_admin flag for that user in Supabase. The tab is hidden rather than disabled, and the admin actions check the same flag server-side."
    },
    {
      looks: "A new client sees an empty portal after signing in",
      cause: "The login is linked to a profile with no data yet, which is the normal day-one state.",
      fix: "Tick the services, add the standard tasks and upload the kickoff document before the first call. The empty state is honest, but it should not be the first impression."
    }
  ];

  // Outreach library: 50 named targets per kind, each with the route in. Names
  // are real organisations as of writing; submission rules change, so verify
  // the current route before adding a target to a client's list.
  var OWNER_TARGETS = {
    directory: [
      ["Google Business Profile", "Claim or create at business.google.com, verify the location, set categories and services, add hours, photos and the site link. Every other map source copies this record."],
      ["Bing Places", "Claim at bingplaces.com or import the Google profile, then confirm name, address, phone and categories. Feeds Bing and Copilot local answers."],
      ["Apple Business Connect", "Create the location at businessconnect.apple.com, verify the address and add hours, photos and action links. Feeds Apple Maps and Siri."],
      ["Facebook Page", "Create a business Page, complete About with the same NAP, add services and a pinned post, then link the site."],
      ["Instagram business profile", "Switch to professional, put the trade and area in the name field, use the link for the site and post proof of work."],
      ["LinkedIn Company Page", "Create the page, set industry, location and website, then post one case study a month; staff profiles link to it."],
      ["Nextdoor business page", "Claim the local business page, then ask happy customers to recommend you in their neighbourhood feed."],
      ["Yell", "Free listing at yell.com. Verify by phone or postcard, pick the closest categories, add description and hours."],
      ["Thomson Local", "Free business listing. Match categories and NAP to the other citations."],
      ["Scoot", "Free UK listing. Verify the email or phone and complete the description."],
      ["FreeIndex", "Free listing. Add description, opening hours, photos and payment methods, then reply to every review."],
      ["Bark", "Professional account. Select only the categories the client actually serves, complete the profile and respond fast."],
      ["Checkatrade", "Apply with insurance, references and ID; the vetting is the value. A full profile needs a paid membership."],
      ["Trustpilot", "Free business account. Add the domain, send review invitations after completed jobs and reply to every review."],
      ["TrustMark", "Apply through a scheme provider or trade body. Requires a qualification or competent-person route and an inspection."],
      ["Which? Trusted Traders", "Apply, pass the assessment and pay the annual fee. Use the badge only while the membership is live."],
      ["MyBuilder", "Create a trade profile with photos and references, then buy leads only in the postcodes served."],
      ["Rated People", "Register, set the trades and coverage, then buy credits for the jobs worth quoting."],
      ["Houzz", "Free professional profile. Upload real projects with room types and locations, and complete the contact details."],
      ["MyJobQuote", "Register as a tradesperson, choose local job categories and keep the response time low."],
      ["The Consumer Protection Association", "Apply for the home-improvement consumer protection scheme; membership includes a public listing and an insurance-backed guarantee."],
      ["TrustATrader", "Apply for vetting; membership includes the public profile and the badge."],
      ["FairTrades", "Apply to the trade directory and check which vetting tier the client qualifies for."],
      ["Buy With Confidence", "Apply through the local Trading Standards service; approval includes a compliance check."],
      ["The Guild of Master Craftsmen", "Apply for membership. The public directory entry is the target, not just the badge."],
      ["HomeOwners Alliance", "Check the trusted-trader or partner route for the client's trade and apply; editorial acceptance is selective."],
      ["NFRC member directory", "Join NFRC, then complete the public member profile with services and coverage."],
      ["FMB Find a Builder", "Join the Federation of Master Builders and complete the Find a Builder profile, keeping it current."],
      ["FENSA installer search", "Register with FENSA for window and door work; the consumer search listing comes with registration."],
      ["Certass", "Register for competent-person certification, then complete the public installer listing."],
      ["Gas Safe Register", "Register the gas engineers. The find-an-engineer listing is automatic and must stay current."],
      ["NICEIC", "Join for electrical work and complete the find-a-trusted-electrician profile."],
      ["NAPIT", "Join for electrical and heating work; the searchable member listing is part of membership."],
      ["ELECSA", "Register electrical work with ELECSA and complete the public contractor listing."],
      ["Constructionline", "Paid supplier registration. Complete the profile and certifications for public and private buyers."],
      ["CHAS", "Apply for accreditation; the CHAS database listing is the target, not only the certificate."],
      ["SafeContractor", "Apply for accreditation and complete the contractor profile."],
      ["Companies House", "Keep the registered name and address correct. Directories and credit sites republish it, so this is the source record."],
      ["Endole", "Claim the company profile and correct the details that come from Companies House."],
      ["Company Check", "Claim the profile and check the published NAP and SIC codes."],
      ["Cylex UK", "Free listing. Complete categories and hours, then check for duplicates."],
      ["Hotfrog UK", "Free listing. Verify it and add a description."],
      ["Brownbook", "Free listing. Add the site link and opening hours."],
      ["192.com business", "Claim the free business record; paid options add more detail but the free citation is the useful part."],
      ["Yelp UK", "Claim the business page, add photos and categories, and reply to reviews."],
      ["Foursquare", "Claim the venue and correct categories and location; many map products consume it."],
      ["OpenStreetMap", "Add or correct the business point with name, address and opening hours. It is for map accuracy, not promotion."],
      ["The Best of", "Apply to the local Best of franchise for the town; the listing comes with a social post."],
      ["Nicelocal", "Claim the aggregated listing and correct NAP and hours."],
      ["Local BID or council directory", "Ask the BID or council growth hub which local directory they run, then submit the same NAP and a short description."]
    ],
    press: [
      ["Yorkshire Evening Post", "Pitch the Leeds business desk: new jobs, investment, a first-of-its-kind service, or a seasonal cost warning with local numbers."],
      ["Yorkshire Post", "Regional business desk. Stronger for growth, investment and sector stories with a Yorkshire angle."],
      ["Leeds Live", "News desk. Consumer angles work best: what a job costs in Leeds, a local case study, a before/after with permission."],
      ["BBC Radio Leeds", "Pitch the daytime producer. Offer a named expert for a phone-in on housing, energy or home costs."],
      ["BBC Look North", "TV newsdesk. Visual stories: a street, a site, a transformation. Send a short video and a one-line hook."],
      ["ITV Calendar", "Regional newsdesk. Same picture-led pitch as Look North, with a named spokesperson available."],
      ["Greatest Hits Radio Yorkshire", "News and features team. Quick comment slots and local business features."],
      ["Heart Yorkshire", "News team. Consumer money and energy angles, plus charity partnerships."],
      ["The Business Desk Yorkshire", "Send a 150-word release with a quote, numbers and a photo; they run regional business news daily."],
      ["Yorkshire Business Insider", "Monthly and online business desk. Pitch longer features, rankings and sector analysis."],
      ["Bdaily", "Business news submission. Works for appointments, expansion and investment."],
      ["Prolific North", "Media, marketing and tech audience. Pitch campaigns, hires and creative work rather than general trade."],
      ["Bradford Telegraph & Argus", "Business desk for Bradford clients. Local jobs and investment angle."],
      ["Huddersfield Examiner", "News desk for Huddersfield and Kirklees clients. Consumer and business angles."],
      ["Wakefield Express", "News desk. Local business and community angles."],
      ["Harrogate Advertiser", "News desk. Premium-home and local business stories."],
      ["York Press", "Business desk for York and North Yorkshire angles."],
      ["The Star, Sheffield", "Sheffield business and consumer desk."],
      ["Doncaster Free Press", "Local news desk. Jobs, investment and community."],
      ["Halifax Courier", "Calderdale news and business desk."],
      ["Keighley News", "Local news desk. Community and business."],
      ["Ilkley Gazette", "Local news desk. Home and business features."],
      ["Wharfedale Observer", "Local news desk. Community and business."],
      ["Wetherby News", "Local news. Community and business."],
      ["Local community magazines", "Find the free magazines delivered in the client's postcodes and pitch a profile or an advertorial."],
      ["Parish and community newsletters", "Ask the clerk or editor for a local-business slot and supply 150 words plus a photo."],
      ["Residents association newsletters", "Offer a useful seasonal maintenance piece rather than an advert."],
      ["School newsletters", "Sponsor an event or give a safety talk; the listing is a mention plus goodwill."],
      ["Local podcasts", "Offer a 20-minute interview on one homeowner problem, and bring real numbers."],
      ["Local YouTube channels", "Offer a walkthrough or a cost-of-X-in-town segment with usable b-roll."],
      ["Roofing Today", "Trade editor. Pitch a project, a technical explainer or a training angle."],
      ["RCI Magazine", "Roofing, cladding and insulation trade press. Product or project case studies."],
      ["Professional Builder", "Trade audience. Pitch how-to, compliance and business stories."],
      ["Builders' Merchants News", "Supplier and merchant angle, only where there is a genuine trade partnership."],
      ["Electrical Review", "Electrical trade. Technical and compliance angles."],
      ["ECN", "Electrical contracting news. Project and regulation stories."],
      ["Installer Online", "Renewables and heat pumps. MCS-certified projects with real running costs."],
      ["PHAM News", "Plumbing, heating and air movement. Technical case studies."],
      ["HVP Magazine", "Heating, ventilation and plumbing, installer-focused."],
      ["Plumbing & Heating Magazine", "Trade features and product or project case studies."],
      ["elemental", "Heat pumps, retrofit and energy efficiency. Data-led case studies."],
      ["Solar Power Portal", "Solar and storage. Install data and payback stories."],
      ["Pro Landscaper", "Landscaping trade. Project and design stories."],
      ["Horticulture Week", "Landscape and garden trade. Professional practice angles."],
      ["Cleaning & Maintenance", "Cleaning and facilities management trade. Contract wins and method stories."],
      ["Tomorrow's Cleaning", "Cleaning trade news and case studies."],
      ["Property Week", "Commercial and property audience, only for larger commercial work."],
      ["Estate Agent Today", "Property industry. Useful for agent partnerships and market comment."],
      ["Qwoted", "Expert-commentary platform. Answer journalist requests in the client's trade with quick, attributable quotes."],
      ["ResponseSource and #JournoRequest", "Monitor the daily journalist requests and reply within the hour with a named expert and a usable quote."]
    ],
    association: [
      ["FMB", "Join the Federation of Master Builders for the Find a Builder listing, contract templates and lobbying support."],
      ["NFRC", "Join for roofing: member directory plus technical guidance."],
      ["FENSA", "Register for window and door installation; a competent-person scheme."],
      ["Certass", "Alternative competent-person scheme for glazing."],
      ["TrustMark", "Government-endorsed quality scheme. Join through a scheme provider."],
      ["Gas Safe Register", "Legal requirement for gas work, with a consumer-facing engineer search."],
      ["NICEIC", "Electrical competent-person scheme with a directory listing."],
      ["NAPIT", "Electrical and heating competent-person scheme."],
      ["ELECSA", "Electrical competent-person scheme, part of the NICEIC group."],
      ["CIPHE", "Chartered Institute of Plumbing and Heating Engineering. Professional membership and listing."],
      ["APHC", "Association of Plumbing and Heating Contractors, with a member directory."],
      ["WaterSafe", "Approved plumber search. Join through a member body."],
      ["ECA", "Electrical Contractors Association membership and directory."],
      ["SELECT", "Scottish electrical contractors association; only where relevant to the client's coverage."],
      ["MCS", "Certification required to install renewables, with a consumer installer search."],
      ["RECC", "Renewable Energy Consumer Code. Join for the consumer-protection listing."],
      ["HIES", "Renewable installer consumer-protection scheme."],
      ["HETAS", "Solid fuel and biomass registration with an installer search."],
      ["OFTEC", "Oil heating registration with a technician search."],
      ["GGF", "Glass and Glazing Federation. Member listing and technical backing."],
      ["DGCOS", "Glazing consumer-protection scheme with a member listing."],
      ["MLA", "Master Locksmiths Association. Vetting and member search."],
      ["SSAIB", "Security and fire certification with an approved-company listing."],
      ["NSI", "National Security Inspectorate. Approved contractor listing."],
      ["BAFE", "Fire safety registration with a registered-company listing."],
      ["FIA", "Fire Industry Association membership and directory."],
      ["BWF", "British Woodworking Federation member directory."],
      ["TRADA", "Timber research and membership. Technical credibility rather than leads."],
      ["PDA", "Painting and Decorating Association member listing."],
      ["FPDC", "Federation of Plastering and Drywall Contractors member listing."],
      ["BALI", "British Association of Landscape Industries member directory."],
      ["APL", "Association of Professional Landscapers. Vetted member listing."],
      ["BICSc", "British Institute of Cleaning Science. Training and membership."],
      ["BAR", "British Association of Removers. Vetted member directory."],
      ["BPCA", "British Pest Control Association member finder."],
      ["NASC", "Scaffolding association member directory."],
      ["NFDC", "Demolition contractors association member listing."],
      ["RICS", "Chartered surveyors and a find-a-surveyor listing."],
      ["RIBA", "Architects and a practice directory."],
      ["CIOB", "Chartered Institute of Building. Professional credibility."],
      ["Propertymark", "Estate and letting agents, with a member directory."],
      ["ARLA Propertymark", "Lettings. Use the Propertymark member search."],
      ["The Law Society", "Solicitors and a find-a-solicitor listing."],
      ["ICAEW", "Accountants and a chartered accountant directory."],
      ["ACCA", "Accountants and a member directory."],
      ["BIMA", "Digital and marketing businesses. Member directory and events."],
      ["CIM", "Chartered Institute of Marketing membership and listing."],
      ["DMA", "Data and Marketing Association member directory."],
      ["FSB", "Federation of Small Businesses membership and local networking."],
      ["West & North Yorkshire Chamber", "Join the local chamber for the directory listing and events."]
    ],
    partner: [
      ["Travis Perkins", "Open a trade account, ask the branch manager about the recommended-trades list, and offer a reciprocal referral plus a case study."],
      ["Jewson", "Trade account, branch noticeboard and recommended list. Meet the branch manager rather than emailing head office."],
      ["Selco", "Trade account plus local branch trade events and the referral board."],
      ["Howdens", "Join the kitchen fitter recommendation list through the trade account and showroom relationship."],
      ["City Plumbing", "Trade counter referrals. Ask the branch about its installer recommendation list."],
      ["Plumbase", "Same branch-level route: account, then the list, then a reciprocal referral."],
      ["Wolseley", "Trade account and branch referrals, strongest on larger plumbing and heating jobs."],
      ["Screwfix", "Trade account and local branch. Sponsor a trade morning or offer a product demo."],
      ["Toolstation", "Trade account and local branch. Less formal; use it for visibility, not as the main channel."],
      ["Velux", "Apply to the certified installer programme; the dealer locator lists approved installers."],
      ["Marley Roofing", "Apply to the approved contractor or installer scheme for technical training and a homeowner-facing listing."],
      ["Redland", "Apply to the approved installer programme for training and a listing."],
      ["Worcester Bosch", "Apply to the Accredited Installer programme for training and the installer finder."],
      ["Vaillant", "Apply to the Advance installer programme for training and the directory."],
      ["Ideal Heating", "Apply to the installer network or partner programme."],
      ["Mitsubishi Electric", "Apply to the approved installer or partner programme for heat pumps."],
      ["Daikin", "Apply to the D1 partner or installer programme."],
      ["Samsung Climate", "Apply to the approved partner programme."],
      ["Grant UK", "Apply to the G1 installer programme for oil and renewables."],
      ["NIBE", "Apply to the partner installer programme for heat pumps."],
      ["Kingspan", "Apply to the approved installer programme for insulation."],
      ["Rockwool", "Apply to the certified installer or contractor scheme."],
      ["British Gypsum", "Join the trade or contractor programme for training and specification support."],
      ["Dulux Trade", "Open a trade account and ask about the decorator programme; confirm the current scheme name."],
      ["Crown Trade", "Open a trade account and ask about the painter and decorator programme."],
      ["Local independent estate agents", "Offer a vetted trades list for sales and lettings completions, with a named contact and a response SLA."],
      ["Letting agents", "Ask to join the maintenance list. Insurance, guarantees and a 24-hour response are the entry ticket."],
      ["Block and property managers", "Pitch as an approved contractor for communal repairs, with RAMS and insurance ready."],
      ["Surveyors", "Build a referral relationship: they see defects before a sale, so offer a no-obligation quote route."],
      ["Architects", "Referral and specification partner. Attend a CPD session or offer a technical lunch-and-learn."],
      ["Planning consultants", "Mutual referrals on extensions and conversions; they need builders who understand approvals."],
      ["Interior designers", "Cross-referral for finishes and fit-out, starting with a showroom introduction."],
      ["Home stagers", "Referral for pre-sale repairs and presentation work."],
      ["Mortgage brokers", "Referral for pre-purchase repairs and surveys. Keep it compliance-safe with no inducements."],
      ["Insurance brokers and loss adjusters", "Ask to join the restoration or repair panel, with accreditation and response times."],
      ["Removal companies", "Cross-referral for pre-move repairs and post-move work."],
      ["Cleaning companies", "Cross-referral: cleaning sees repairs first. Agree a two-way, commission-free swap."],
      ["Scaffolders", "Reciprocal referral. Agree who quotes what and share site photos."],
      ["Skip and plant hire", "Reciprocal referral and account terms, then add the firm to the client's partner list."],
      ["Complementary trades", "Electricians, plumbers, joiners and plasterers: swap three named referrals a month and track them."],
      ["Housing associations", "Get onto the repairs or maintenance framework, starting with the procurement portal and PQQ."],
      ["Facilities management companies", "Get onto the approved supplier list for the buildings they manage; insurance and SLAs are the gate."],
      ["Office fit-out firms", "Subcontract partnership for electrical, plumbing and decoration packages."],
      ["Serviced accommodation managers", "Offer a maintenance partner service for changeovers and repairs; fast response is the pitch."],
      ["Holiday let agencies", "Same route as serviced accommodation, with a guaranteed peak-season callout."],
      ["Local developers", "Site work and subcontract packages. Meet at planning or site-start stage, not at completion."],
      ["Schools", "Get onto the approved contractor list with safeguarding checks, DBS and RAMS."],
      ["Churches and community buildings", "Offer a condition survey or a small pro-bono repair; the mention and goodwill follow."],
      ["Sports clubs", "Sponsor a kit or a matchday; the club page and programme are the mention."],
      ["Public procurement portals", "Register on Contracts Finder, ProContract and Delta eSourcing, then set alerts for the client's trade and area."]
    ]
  };

  function guideList(items, className) {
    return '<ul class="' + (className || 'guide-list') + '">' + items.map(function (item) {
      return '<li>' + item + '</li>';
    }).join('') + '</ul>';
  }

  function guideSteps(items) {
    return '<ol class="guide-steps">' + items.map(function (item) {
      return '<li>' + item + '</li>';
    }).join('') + '</ol>';
  }

  function guideTargetBlock(key, title, intro) {
    var rows = OWNER_TARGETS[key];
    return '<details class="admin-details guide-details">' +
      '<summary><span>' + esc(title) + '</span><span class="mono">' + rows.length + ' targets</span></summary>' +
      '<p class="chart-note">' + esc(intro) + '</p>' +
      '<ol class="guide-targets">' + rows.map(function (row) {
        return '<li><strong>' + esc(row[0]) + '</strong><span>' + esc(row[1]) + '</span></li>';
      }).join('') + '</ol>' +
    '</details>';
  }

  function viewOwnerGuide() {
    var panelRows = OWNER_PANELS.map(function (row) {
      return '<tr>' +
        '<th scope="row">' + esc(row.panel) + '</th>' +
        '<td data-label="What it does">' + esc(row.does) + '</td>' +
        '<td data-label="Client sees">' + esc(row.client) + '</td>' +
      '</tr>';
    }).join('');

    var services = OWNER_SERVICES.map(function (service) {
      return '<details class="admin-details guide-details">' +
        '<summary><span>' + esc(serviceOf(service.key).title) + '</span><span class="mono">' + esc(service.key) + '</span></summary>' +
        '<div class="guide-two">' +
          '<div><h3>What it is</h3><p class="guide-copy">' + esc(service.what) + '</p></div>' +
          '<div><h3>What a finished one looks like</h3>' + guideList(service.good) + '</div>' +
        '</div>' +
        '<h3>Do it in this order</h3>' + guideSteps(service.steps) +
        '<h3>What to record</h3>' + guideList(service.record) +
      '</details>';
    }).join('');

    var phases = OWNER_ORDER.map(function (phase) {
      return '<div class="guide-phase">' +
        '<p class="mono">' + esc(phase.when) + '</p>' +
        '<h3>' + esc(phase.title) + '</h3>' + guideSteps(phase.steps) +
      '</div>';
    }).join('');

    var fixRows = OWNER_FIXES.map(function (row) {
      return '<tr>' +
        '<th scope="row">' + esc(row.looks) + '</th>' +
        '<td data-label="Likely cause">' + esc(row.cause) + '</td>' +
        '<td data-label="Fix">' + esc(row.fix) + '</td>' +
      '</tr>';
    }).join('');

    var csvRows = [
      ['run_date', 'Required', 'YYYY-MM-DD, the day of the run. Use the local date, not UTC.'],
      ['question', 'Required', 'Exactly the panel wording. Matching ignores case and extra spaces.'],
      ['platform', 'Required', 'ChatGPT, Perplexity, Gemini, Copilot or Google AI Overviews. Aliases such as AI Overviews are mapped on import.'],
      ['mentioned', 'Required', 'yes or no. A blank cell means not run yet and that row is skipped.'],
      ['position', 'Optional', 'Whole number, 1 = first. Blank when the client was not named.'],
      ['cited_url', 'Optional', 'The exact page the tool linked, as a full https URL.'],
      ['competitors', 'Optional', 'Comma-separated names, spelled the way the answer spelled them.'],
      ['is_monthly', 'Optional', 'yes for monthly tracking, no for the audit baseline.'],
    ].map(function (row) {
      return '<tr><th scope="row"><code>' + esc(row[0]) + '</code></th><td data-label="Required">' + esc(row[1]) + '</td><td data-label="Notes">' + esc(row[2]) + '</td></tr>';
    }).join('');

    var scoreRows = [
      ['Mentions', '45', 'Share of the latest answers that named the client.'],
      ['Average position', '25', '1st = 100, each place lower costs 20, floored at 0.'],
      ['Panel coverage', '20', 'Active panel questions that have a run. A gap lowers this part.'],
      ['Competitor pressure', '10', 'Inverted share of answers that named a rival.'],
    ].map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td data-label="Weight">' + esc(row[1]) + '</td><td data-label="How it scores">' + esc(row[2]) + '</td></tr>';
    }).join('');

    var platformRows = [
      ['ChatGPT', 'GPT', 'chatgpt, chat gpt, chatgpt 4, openai'],
      ['Perplexity', 'PPLX', 'perplexity, perplexity ai'],
      ['Gemini', 'GEM', 'gemini, google gemini, bard'],
      ['Copilot', 'COP', 'copilot, microsoft copilot, bing copilot'],
      ['Google AI Overviews', 'AIO', 'google ai overviews, ai overviews, google ai overview, google aio, aio'],
    ].map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td data-label="Heatmap">' + esc(row[1]) + '</td><td data-label="Accepted spellings">' + esc(row[2]) + '</td></tr>';
    }).join('');

    return '<div class="admin-top">' +
        '<button class="btn btn-outline btn-sm" type="button" id="owner-guide-back">\u2190 Admin</button>' +
        '<span class="mono">Owner only \u00b7 never rendered for clients</span>' +
      '</div>' +
      '<div class="portal-head">' +
        '<p class="eyebrow">Owner guide</p>' +
        '<h1>How Weblyft runs</h1>' +
        '<p class="lede">The operating manual for the studio side: what every panel does, what a finished service looks like, the order to do the work, what to do when a client says something is wrong, and the target library.</p>' +
      '</div>' +
      '<nav class="guide-jump" aria-label="Owner guide sections">' +
        [['guide-panels', 'Panel map'], ['guide-services', 'Services'], ['guide-order', 'Order of work'], ['guide-fixes', 'When it looks wrong'], ['guide-targets', '200 targets'], ['guide-reference', 'Reference']].map(function (item) {
          return '<button class="guide-jump-link" type="button" data-guide-jump="' + esc(item[0]) + '">' + esc(item[1]) + '</button>';
        }).join('') +
      '</nav>' +

      '<section class="plate guide-section" id="guide-panels">' +
        '<p class="eyebrow">01</p>' +
        '<h2>What each panel does</h2>' +
        '<p class="chart-note">Every control on the admin side, what it writes, and what the client actually sees. If a panel is not in this table, it is not part of the workflow.</p>' +
        '<div class="table-wrap" role="region" aria-label="Admin panel map" tabindex="0"><table class="guide-ref">' +
          '<thead><tr><th scope="col">Panel</th><th scope="col">What it does</th><th scope="col">Client sees</th></tr></thead>' +
          '<tbody>' + panelRows + '</tbody>' +
        '</table></div>' +
        '<p class="chart-note">Admin-only surfaces: this guide and the visibility score. Everything else on a client profile is either data the client can read or a control that writes it.</p>' +
      '</section>' +

      '<section class="plate guide-section" id="guide-services">' +
        '<p class="eyebrow">02</p>' +
        '<h2>The six services, and what done looks like</h2>' +
        '<p class="chart-note">Each service is one tab and one checklist. The acceptance criteria below are the bar: if the list is not met, the service is not finished, even when every task is ticked.</p>' +
        services +
      '</section>' +

      '<section class="plate guide-section" id="guide-order">' +
        '<p class="eyebrow">03</p>' +
        '<h2>The order to do the work</h2>' +
        '<p class="chart-note">Run the phases in this order for every new client. The sequence is deliberate: the baseline defines the questions, the foundations make the pages quotable, and off-site comes last so mentions land on pages worth reading.</p>' +
        phases +
      '</section>' +

      '<section class="plate guide-section" id="guide-fixes">' +
        '<p class="eyebrow">04</p>' +
        '<h2>When something looks wrong</h2>' +
        '<p class="chart-note">The usual client-facing surprises, what actually causes them, and the fix. Most are configuration or data, not bugs. Work through the fix before changing any code.</p>' +
        '<div class="table-wrap" role="region" aria-label="Troubleshooting the portal" tabindex="0"><table class="guide-ref guide-fixes">' +
          '<thead><tr><th scope="col">What the client reports</th><th scope="col">Likely cause</th><th scope="col">Fix</th></tr></thead>' +
          '<tbody>' + fixRows + '</tbody>' +
        '</table></div>' +
      '</section>' +

      '<section class="plate guide-section" id="guide-targets">' +
        '<p class="eyebrow">05</p>' +
        '<h2>Top 50 targets for each section</h2>' +
        '<p class="chart-note">Two hundred named targets across the four kinds the Off-site panel tracks: 50 directories, 50 press and community outlets, 50 associations and 50 partner routes. Use this as a menu, not a checklist: 20-30 well-chosen, verified targets beat all 200.</p>' +
        guideList([
          'Relevance beats authority. A local directory the client\u2019s customers actually use is worth more than a national site nobody reads.',
          'Check that the target is live and still accepts listings before adding it. Submission routes and fees change.',
          'Keep the name, address, phone and URL identical everywhere, matching the schema and Google Business Profile.',
          'Existing relationships first: memberships, suppliers, agents and customers already have a route in.',
          'No paid links, fake reviews or invented memberships. One takedown costs more than the mention is worth.',
          'Record every target before starting. A status with no URL and no note is a memory, not a pipeline.',
          'Where to find more: search the trade and town and see who ranks, read competitors\u2019 mentions, ask suppliers, and check council, BID and trade-body member lists.'
        ]) +
        guideTargetBlock('directory', 'Directories and citations (50)', 'The core citation set and the trade-specific directories. Claim the first five for every client before anything else; the rest depend on trade and area.' ) +
        guideTargetBlock('press', 'Press and community (50)', 'Local news, trade press and the request channels that put a named expert in front of a journalist. Pitch one story at a time, with numbers and a photo.' ) +
        guideTargetBlock('association', 'Associations and memberships (50)', 'Membership bodies that give a public listing plus credibility. Only add the ones the client genuinely qualifies for; an unearned badge is a liability.' ) +
        guideTargetBlock('partner', 'Partners and referral routes (50)', 'Suppliers, manufacturer programmes, property professionals and community organisations. These are relationships, so the route matters as much as the listing.' ) +
      '</section>' +

      '<section class="plate guide-section" id="guide-reference">' +
        '<p class="eyebrow">06</p>' +
        '<h2>Reference</h2>' +
        '<h3>The CSV columns</h3>' +
        '<div class="table-wrap" role="region" aria-label="CSV columns" tabindex="0"><table class="guide-ref">' +
          '<thead><tr><th scope="col">Column</th><th scope="col">Required</th><th scope="col">Notes</th></tr></thead>' +
          '<tbody>' + csvRows + '</tbody>' +
        '</table></div>' +
        '<p class="chart-note">The downloaded run sheet already has this header and one row per question per tool. Do not rename the columns; extra columns are ignored.</p>' +
        '<h3>The visibility score</h3>' +
        '<div class="table-wrap" role="region" aria-label="Visibility score weights" tabindex="0"><table class="guide-ref">' +
          '<thead><tr><th scope="col">Part</th><th scope="col">Weight</th><th scope="col">How it scores</th></tr></thead>' +
          '<tbody>' + scoreRows + '</tbody>' +
        '</table></div>' +
        '<p class="chart-note">It uses the latest run per question, not every row on file, so an old baseline cannot hide the present. A part with no data is dropped and the remaining weights are renormalised. A change under 10 points is noise.</p>' +
        '<h3>Platforms and accepted spellings</h3>' +
        '<div class="table-wrap" role="region" aria-label="Tracked platforms" tabindex="0"><table class="guide-ref">' +
          '<thead><tr><th scope="col">Platform</th><th scope="col">Heatmap</th><th scope="col">Accepted spellings</th></tr></thead>' +
          '<tbody>' + platformRows + '</tbody>' +
        '</table></div>' +
        '<p class="chart-note">An unknown spelling is stored as written and will not chart. Use the canonical name in the run sheet; the aliases exist for pasted exports.</p>' +
      '</section>';
  }

  /* --- 9. Admin ------------------------------------------------------------ */

  function workingClient() {
    for (var i = 0; i < state.clients.length; i++) {
      if (state.clients[i].id === state.clientId) return state.clients[i];
    }
    return null;
  }

  function clientMeta(client) {
    var bits = [];
    if (client.trade) bits.push(client.trade);
    if (client.area) bits.push(client.area);
    if (client.site_url) bits.push(String(client.site_url).replace(/^https?:\/\//, ''));
    return bits.join(' \u00b7 ');
  }

  function viewAdmin() {
    if (!state.admin) return lockedPanel('audit');
    if (state.adminGuide) return viewOwnerGuide();
    if (state.adminOpen && state.clientId) return viewAdminClient();
    return viewAdminClients();
  }

  // Admin landing: only two things live here, the create form and the profiles
  // that already exist. Every other admin panel sits inside a profile, so
  // nothing can be written to the wrong client by accident.
  function viewAdminClients() {
    var cards = state.clients.map(function (client) {
      var meta = clientMeta(client);
      return '<li>' +
        '<button class="client-card" type="button" data-open-client="' + esc(client.id) + '">' +
          '<span class="client-card-text">' +
            '<span class="client-card-name">' + esc(client.name) + '</span>' +
            '<span class="client-card-meta">' +
              (meta ? esc(meta) + ' \u00b7 ' : '') + 'since ' + esc(dateText(client.created_at)) +
            '</span>' +
          '</span>' +
          '<span class="client-card-go" aria-hidden="true">Open \u2192</span>' +
        '</button>' +
      '</li>';
    }).join('');

    return '<div class="portal-head">' +
        '<p class="eyebrow">Client portal</p>' +
        '<h1>Admin</h1>' +
        '<p class="lede">Create a new client, or open an existing profile to change their details and upload or add what is theirs.</p>' +
        '<p class="mono">' + state.clients.length + (state.clients.length === 1 ? ' client on file' : ' clients on file') + '</p>' +
      '</div>' +
      '<div class="plate admin-panel">' +
        '<h2>Create a new client</h2>' +
        '<p>A name is enough. Trade and area show up in the reports. The profile opens as soon as it is created.</p>' +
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
      '<div class="plate mt-3">' +
        '<h2>Client profiles</h2>' +
        (state.clients.length
          ? '<ul class="client-list">' + cards + '</ul>' +
            '<p class="chart-note">Open a profile to edit its details, tick what it bought, add work, paste runs, upload documents or delete it permanently.</p>'
          : '<p class="chart-empty">No clients yet. The first one you create appears here as a profile.</p>') +
      '</div>' +
      '<div class="plate admin-panel owner-entry">' +
        '<div>' +
          '<p class="eyebrow">Owner only</p>' +
          '<h2>Owner guide</h2>' +
          '<p>The operating manual: every panel explained, what each service must produce, the order to do the work, fixes for the usual client-facing surprises, and 200 outreach targets with the route in. Clients never see this page.</p>' +
        '</div>' +
        '<button class="btn btn-outline" type="button" id="owner-guide">Open the owner guide</button>' +
      '</div>';
  }

  // One number for how visible a client is right now. It uses the latest run
  // for each question, not every row on file, so a long baseline cannot hide
  // the current state. Each part is 0-100; a part with no data is dropped and
  // the others share its weight rather than scoring the client zero for a gap
  // in the records.
  //
  //   mentions 45  share of answered questions where the client was named
  //   position 25  average position: 1st is 100, each place below costs 20
  //   coverage 20  active panel questions that have a run
  //   pressure 10  answers naming a rival, inverted
  function scoreRuns(runs, prompts) {
    runs = runs || [];
    prompts = (prompts || []).filter(function (p) { return p.active !== false; });
    if (!runs.length) return null;

    // loadContext asks for runs newest first, so the first row seen for a
    // question is the latest one.
    var latest = {};
    var order = [];
    runs.forEach(function (run) {
      var key = run.prompt_id ? 'p' + run.prompt_id : promptKey(run.question);
      if (!key || latest[key]) return;
      latest[key] = run;
      order.push(key);
    });

    var current = order.map(function (key) { return latest[key]; });
    var mentioned = current.filter(function (r) { return r.mentioned === true; });
    var parts = [];

    parts.push({
      label: 'Mention rate',
      detail: mentioned.length + ' of ' + current.length + ' questions named the client',
      weight: 45,
      value: (mentioned.length / current.length) * 100
    });

    var placed = mentioned
      .filter(function (r) { return r.position !== null && r.position !== undefined && r.position !== ''; })
      .map(function (r) { return Number(r.position); })
      .filter(function (n) { return !isNaN(n) && n > 0; });
    if (placed.length) {
      var average = 0;
      placed.forEach(function (n) { average += n; });
      average = average / placed.length;
      parts.push({
        label: 'Average position',
        detail: 'average ' + average.toFixed(1) + ' across the answers that named them',
        weight: 25,
        value: Math.max(0, 100 - (average - 1) * 20)
      });
    }

    if (prompts.length) {
      var measured = prompts.filter(function (p) { return latest['p' + p.id]; }).length;
      parts.push({
        label: 'Panel coverage',
        detail: measured + ' of ' + prompts.length + ' panel questions have a run',
        weight: 20,
        value: (measured / prompts.length) * 100
      });
    }

    var named = current.filter(function (r) { return String(r.competitors || '').trim(); }).length;
    parts.push({
      label: 'Competitor pressure',
      detail: named + ' of ' + current.length + ' answers named a rival',
      weight: 10,
      value: 100 - (named / current.length) * 100
    });

    var totalWeight = 0;
    var weighted = 0;
    parts.forEach(function (part) {
      totalWeight += part.weight;
      weighted += part.value * part.weight;
    });

    return { score: Math.round(weighted / totalWeight), parts: parts, questions: current.length };
  }

  function viewAdminClient() {
    var client = workingClient();
    if (!client) return viewAdminClients();

    var serviceTicks = SERVICES.map(function (service) {
      var row = state.data.purchases.filter(function (p) { return p.service_key === service.key; })[0];
      var checked = row && row.status !== 'paused' ? ' checked' : '';
      var paused = row && row.status === 'paused' ? ' (paused)' : '';
      return '<label class="tick"><input type="checkbox" name="service" value="' + esc(service.key) + '"' + checked + '>' +
        '<span>' + esc(service.title) + paused + '</span></label>';
    }).join('');

    var promptRows = (state.data.prompts || []).length
      ? '<ul class="admin-rows">' + state.data.prompts.map(function (prompt) {
          return '<li>' +
            '<span class="prompt-text">' + esc(prompt.prompt) +
              (prompt.active === false ? ' <em>archived</em>' : '') + '</span>' +
            '<span class="admin-row-actions">' +
              '<select class="input input-mini" data-prompt-intent="' + esc(prompt.id) + '" aria-label="Intent for this question">' +
                INTENTS.map(function (intent) {
                  return '<option value="' + esc(intent) + '"' + (intent === prompt.intent ? ' selected' : '') + '>' + esc(intent) + '</option>';
                }).join('') +
              '</select>' +
              '<button class="btn btn-outline" type="button" data-prompt-toggle="' + esc(prompt.id) + '">' +
                (prompt.active === false ? 'Restore' : 'Archive') + '</button>' +
              '<button class="btn btn-outline" type="button" data-delete="prompts" data-id="' + esc(prompt.id) + '">Delete</button>' +
            '</span>' +
          '</li>';
        }).join('') + '</ul>'
      : '';

    var competitorRows = (state.data.competitors || []).length
      ? '<ul class="admin-rows">' + state.data.competitors.map(function (company) {
          return '<li>' +
            '<span class="prompt-text">' + esc(company.name) +
              (company.aliases ? ' <em>' + esc(company.aliases) + '</em>' : '') + '</span>' +
            '<span class="admin-row-actions">' +
              '<button class="btn btn-outline" type="button" data-delete="competitors" data-id="' + esc(company.id) + '">Delete</button>' +
            '</span>' +
          '</li>';
        }).join('') + '</ul>'
      : '';

    // Task panel data: every task on this client, grouped by the service it
    // belongs to and ordered as the checklist was written.
    var doneTasks = state.data.tasks.filter(function (t) { return t.status === 'done'; }).length;
    var totalTasks = state.data.tasks.length;

    var byService = {};
    state.data.tasks.forEach(function (task) {
      if (!byService[task.service_key]) byService[task.service_key] = [];
      byService[task.service_key].push(task);
    });
    var serviceOrder = SERVICES.map(function (s) { return s.key; });
    var groupKeys = Object.keys(byService).sort(function (a, b) {
      var ai = serviceOrder.indexOf(a); if (ai < 0) ai = 99;
      var bi = serviceOrder.indexOf(b); if (bi < 0) bi = 99;
      return ai - bi;
    });

    var taskGroups = groupKeys.map(function (key) {
      var rows = byService[key].slice().sort(function (a, b) { return Number(a.id) - Number(b.id); });
      var done = rows.filter(function (t) { return t.status === 'done'; }).length;
      return '<div class="task-group">' +
        '<h3 class="task-group-head"><span>' + esc(serviceOf(key).title) + '</span>' +
          '<span class="mono">' + done + ' of ' + rows.length + ' done</span></h3>' +
        '<ul class="admin-rows">' + rows.map(function (task) {
          var isDone = task.status === 'done';
          return '<li' + (isDone ? ' class="is-done"' : '') + '>' +
            '<span class="task-title">' + esc(task.title) +
              (isDone && task.done_on ? ' <em>' + esc(dateText(task.done_on)) + '</em>' : '') + '</span>' +
            '<span class="admin-row-actions">' +
              '<button class="btn btn-outline" type="button" data-toggle-task="' + esc(task.id) + '">' +
                (isDone ? 'Reopen' : 'Mark done') + '</button>' +
              '<button class="btn btn-outline" type="button" data-delete="tasks" data-id="' + esc(task.id) + '">Delete</button>' +
            '</span>' +
          '</li>';
        }).join('') + '</ul>' +
      '</div>';
    }).join('');

    var coverage = scoreRuns(state.data.runs, state.data.prompts);
    var scorePanel = coverage
      ? '<div class="plate admin-panel admin-span-2">' +
          '<h2>Visibility score</h2>' +
          '<div class="score">' +
            '<p class="score-value">' + coverage.score + '<span>/100</span></p>' +
            '<ul class="score-parts">' + coverage.parts.map(function (part) {
              return '<li>' +
                '<span class="score-part-label">' + esc(part.label) + '</span>' +
                '<span class="score-part-bar"><i style="width:' + Math.round(part.value) + '%"></i></span>' +
                '<span class="mono">' + Math.round(part.value) + '</span>' +
                '<span class="score-part-detail">' + esc(part.detail) + '</span>' +
              '</li>';
            }).join('') + '</ul>' +
          '</div>' +
          '<p class="chart-note">From the latest run for each of the ' + coverage.questions +
            ' questions, not every row on file. Mentions 45, position 25, panel coverage 20, ' +
            'competitor pressure 10; a part with no data is dropped and the rest share its weight.</p>' +
        '</div>'
      : '';

    return '<div class="admin-top">' +
        '<button class="btn btn-outline btn-sm" type="button" id="admin-back">\u2190 All clients</button>' +
        '<button class="btn btn-outline btn-sm" type="button" data-preview="' + esc(client.id) + '">Preview as this client</button>' +
      '</div>' +
      head(client.name, 'Details, services, work, files and the permanent delete, all for this client.') +
      '<h2 class="admin-section">Client</h2>' +
      '<div class="admin-grid">' +
        '<div class="plate admin-panel">' +
          '<h2>Client details</h2>' +
          '<p>Change what appears on this client profile and in the reports.</p>' +
          '<form class="form" data-admin-form="update-client">' +
            '<div class="field"><label for="edit-name">Name</label><input class="input" id="edit-name" name="name" value="' + esc(client.name) + '" required></div>' +
            '<div class="form-row">' +
              '<div class="field"><label for="edit-trade">Trade</label><input class="input" id="edit-trade" name="trade" value="' + esc(client.trade || '') + '"></div>' +
              '<div class="field"><label for="edit-area">Area</label><input class="input" id="edit-area" name="area" value="' + esc(client.area || '') + '"></div>' +
            '</div>' +
            '<div class="field"><label for="edit-site">Website</label><input class="input" id="edit-site" name="site_url" type="url" placeholder="https://" value="' + esc(client.site_url || '') + '"></div>' +
            '<button class="btn" type="submit">Save details</button>' +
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
      '</div>' +
      '<h2 class="admin-section">Work</h2>' +
      '<div class="admin-grid">' +
        '<div class="plate admin-panel admin-span-2">' +
          '<h2>Tasks</h2>' +
          '<p>' + (totalTasks
            ? doneTasks + ' of ' + totalTasks + ' done. Grouped by the service the work belongs to; mark them here as you finish.'
            : 'No tasks yet. Add one task, or a whole service checklist, from the panels below.') + '</p>' +
          taskGroups +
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
          '<h2>Standard tasks</h2>' +
          '<p>Adds one service\u2019s whole checklist in a single press, or every service this client has bought. Tasks already on this client are skipped, so it is safe to press twice.</p>' +
          '<form class="form" data-admin-form="add-template">' +
            '<div class="field"><label for="template-service">Service</label>' +
              '<select class="input" id="template-service" name="service_key">' +
                SERVICES.map(function (s) {
                  return '<option value="' + esc(s.key) + '">' + esc(s.title) + ' (' + TASK_TEMPLATES[s.key].length + ')</option>';
                }).join('') +
              '</select></div>' +
            '<button class="btn" type="submit">Add standard tasks</button>' +
          '</form>' +
          '<form class="form" data-admin-form="add-template-all">' +
            '<button class="btn btn-outline" type="submit">Add every service bought</button>' +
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
      '</div>' +
      '<h2 class="admin-section">AI visibility</h2>' +
      '<div class="admin-grid">' +
        scorePanel +
        '<div class="plate admin-panel">' +
          '<h2>Question panel</h2>' +
          '<p>The fixed questions every run is measured against. Add one per line; pasted runs link to these, so the heatmap stops splitting on typos.</p>' +
          (promptRows
            ? '<div class="form-row"><button class="btn btn-outline" type="button" id="download-run-sheet">Download run sheet (CSV)</button></div>' +
              '<p class="chart-note">The sheet has one row per question and tool, already in the format the run results box reads. Run each question by hand, fill in mentioned (yes or no), position and the cited page, then upload the same file under Paste run results.</p>' +
              promptRows
            : '<p class="chart-note">No questions yet. The audit panel starts here.</p>') +
          '<form class="form" data-admin-form="add-prompt">' +
            '<div class="field"><label for="prompt-lines">Questions, one per line</label>' +
              '<textarea class="input" id="prompt-lines" name="prompts" rows="4" placeholder="who fits a new roof in leeds&#10;how much does a new roof cost in leeds" required></textarea></div>' +
            '<div class="field"><label for="prompt-intent">Intent</label><select class="input" id="prompt-intent" name="intent">' +
              INTENTS.map(function (intent) { return '<option value="' + esc(intent) + '">' + esc(intent) + '</option>'; }).join('') +
            '</select></div>' +
            '<button class="btn" type="submit">Add to panel</button>' +
          '</form>' +
        '</div>' +
        '<div class="plate admin-panel">' +
          '<h2>Competitors</h2>' +
          '<p>Who the engines name instead. List spelling variants as aliases so they count as one company.</p>' +
          (competitorRows || '<p class="chart-note">No competitors recorded yet.</p>') +
          '<form class="form" data-admin-form="add-competitor">' +
            '<div class="field"><label for="competitor-name">Company</label><input class="input" id="competitor-name" name="name" required></div>' +
            '<div class="field"><label for="competitor-aliases">Aliases, comma separated</label><input class="input" id="competitor-aliases" name="aliases" placeholder="Leeds Roofing Company"></div>' +
            '<button class="btn" type="submit">Add competitor</button>' +
          '</form>' +
        '</div>' +
        '<div class="plate admin-panel admin-span-2">' +
          '<h2>Paste run results</h2>' +
          '<p>One row per question, tool and date. Headers: run_date, question, platform, mentioned, position, cited_url, competitors, is_monthly. A question already in the panel is linked to it automatically. Upload the file or paste the rows below.</p>' +
          '<div class="form">' +
            '<div class="field"><label for="csv-file">CSV file</label>' +
              '<input class="input" id="csv-file" type="file" accept=".csv,text/csv">' +
              '<p class="hint">Loads the file into the box and previews it. Nothing is inserted until you press Insert rows.</p></div>' +
            '<div class="field"><label for="csv">CSV</label>' +
              '<textarea class="input" id="csv" rows="7" placeholder="run_date,question,platform,mentioned,position,cited_url,competitors,is_monthly&#10;2026-12-03,who fits a new roof in leeds,ChatGPT,yes,2,https://example.com/roof,Leeds Roof Co,no"></textarea></div>' +
            '<label class="tick" id="csv-add-missing-wrap" style="display:none"><input type="checkbox" id="csv-add-missing" checked><span>Add the unknown questions to the panel</span></label>' +
            '<p class="portal-msg" id="csv-status"></p>' +
            '<div class="form-row">' +
              '<button class="btn btn-outline" type="button" id="csv-preview">Preview</button>' +
              '<button class="btn" type="button" id="csv-insert">Insert rows</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<h2 class="admin-section">Files and access</h2>' +
      '<div class="admin-grid">' +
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
      recentRows() +
      '<div class="plate admin-panel danger-zone">' +
        '<h2><span class="warn-sign" aria-hidden="true">\u26a0</span> Delete this client permanently</h2>' +
        '<p class="danger-lede">This deletes <strong>' + esc(client.name) + '</strong>, everything recorded for them, and the files in their private folder. There is no undo and no soft delete.</p>' +
        '<ul class="danger-list">' +
          '<li>Removed: the profile, services bought, the question panel, competitors, every run, task, check, target and document row.</li>' +
          '<li>Their login is not deleted. It is unlinked and shows "not linked" the next time it signs in.</li>' +
          '<li>Reports already sent by email are not recalled.</li>' +
        '</ul>' +
        '<div class="field"><label for="delete-confirm">Type ' + esc(client.name) + ' to confirm</label>' +
          '<input class="input" id="delete-confirm" type="text" autocomplete="off" spellcheck="false" data-confirm-name="' + esc(client.name) + '"></div>' +
        '<button class="btn btn-danger" type="button" id="delete-client" data-client-id="' + esc(client.id) + '" disabled>' +
          '\u26a0 Delete ' + esc(client.name) + ' permanently</button>' +
      '</div>';
  }

  // Secondary rows, kept only so a mistake can be deleted. They are collapsed,
  // because the profile should open on the work rather than the archive.
  function recentRows() {
    var data = state.data;
    var blocks = [
      { table: 'checks', title: 'Checks', rows: data.checks, label: function (r) { return r.label + ' · ' + r.service_key; } },
      { table: 'targets', title: 'Targets', rows: data.targets, label: function (r) { return r.name + ' · ' + r.status; } },
      { table: 'documents', title: 'Documents', rows: data.documents, label: function (r) { return r.title; } },
      { table: 'runs', title: 'Runs', rows: data.runs, label: function (r) { return dateText(r.run_date) + ' · ' + r.platform + ' · ' + r.question; } }
    ].filter(function (block) { return block.rows.length; });

    if (!blocks.length) return '';

    return '<h2 class="admin-section">Recorded data</h2>' +
      '<div class="plate admin-panel">' +
      '<h2>Rows on file</h2>' +
      '<p>Open a table to delete a row. Tasks are handled in the Tasks panel above, so they are not repeated here.</p>' +
      blocks.map(function (block) {
        var shown = block.rows.slice(0, 25);
        return '<details class="admin-details">' +
          '<summary><span>' + esc(block.title) + '</span><span class="mono">' + block.rows.length + '</span></summary>' +
          '<ul class="admin-rows">' + shown.map(function (row) {
            return '<li><span class="prompt-text">' + esc(block.label(row)) + '</span>' +
              '<span class="admin-row-actions"><button class="btn btn-outline" type="button" data-delete="' + esc(block.table) + '" data-id="' + esc(row.id) + '">Delete</button></span></li>';
          }).join('') + '</ul>' +
          (block.rows.length > shown.length
            ? '<p class="chart-note">Showing the latest ' + shown.length + ' of ' + block.rows.length + '.</p>'
            : '') +
        '</details>';
      }).join('') +
      '</div>';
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
        state.adminOpen = true;
        message('Client created. Its profile is open: tick the services bought next.');
        await reload();
        return;
      }

      if (action === 'update-client') {
        var editedName = form.querySelector('[name="name"]').value.trim();
        if (!editedName) { adminFormError(form, 'A name is needed.'); return; }
        var edited = await db.from('clients').update({
          name: editedName,
          trade: emptyToNull(form.querySelector('[name="trade"]').value),
          area: emptyToNull(form.querySelector('[name="area"]').value),
          site_url: emptyToNull(form.querySelector('[name="site_url"]').value)
        }).eq('id', state.clientId);
        if (edited.error) { adminFormError(form, 'Not saved: ' + edited.error.message); return; }
        message('Client details saved.');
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

      if (action === 'add-template') {
        var templateKey = form.querySelector('[name="service_key"]').value;
        var template = TASK_TEMPLATES[templateKey] || [];
        if (!template.length) { adminFormError(form, 'No standard list for that service.'); return; }

        // Skip what this client already has, matched on the title. A reworded
        // task is treated as different on purpose: the checklist is a starting
        // point, not a record that must stay in step with this array.
        var onList = {};
        state.data.tasks.forEach(function (existing) {
          if (existing.service_key === templateKey) onList[promptKey(existing.title)] = true;
        });

        var taskRows = [];
        template.forEach(function (title) {
          var key = promptKey(title);
          if (onList[key]) return;
          onList[key] = true;
          taskRows.push({ client_id: state.clientId, service_key: templateKey, title: title, status: 'open' });
        });

        if (!taskRows.length) {
          message('Every standard task for that service is already on this client.');
          return;
        }

        var savedTasks = await db.from('tasks').insert(taskRows);
        if (savedTasks.error) { adminFormError(form, 'Not added: ' + savedTasks.error.message); return; }

        // Tasks are only visible to a client for a service they have bought, so
        // say so rather than leaving the admin wondering where they went.
        var bought = state.data.purchases.filter(function (p) {
          return p.service_key === templateKey && p.status !== 'paused';
        }).length > 0;
        message(taskRows.length + ' tasks added for ' + serviceOf(templateKey).title +
          (bought ? '.' : '. Tick the service under Services bought, or the client will not see them.'));
        await reload();
        return;
      }

      if (action === 'add-template-all') {
        var boughtKeys = SERVICES.filter(function (service) {
          return state.data.purchases.filter(function (p) {
            return p.service_key === service.key && p.status !== 'paused';
          }).length > 0;
        }).map(function (service) { return service.key; });

        if (!boughtKeys.length) {
          adminFormError(form, 'Nothing to add yet: tick the services bought and save that panel first.');
          return;
        }

        // Keyed by service as well as title, because two services can share a
        // wording and each needs its own task row.
        var already = {};
        state.data.tasks.forEach(function (existing) {
          already[existing.service_key + '|' + promptKey(existing.title)] = true;
        });

        var bulkRows = [];
        boughtKeys.forEach(function (key) {
          (TASK_TEMPLATES[key] || []).forEach(function (title) {
            var mark = key + '|' + promptKey(title);
            if (already[mark]) return;
            already[mark] = true;
            bulkRows.push({ client_id: state.clientId, service_key: key, title: title, status: 'open' });
          });
        });

        if (!bulkRows.length) {
          message('Every standard task for the services bought is already on this client.');
          return;
        }

        var savedBulk = await db.from('tasks').insert(bulkRows);
        if (savedBulk.error) { adminFormError(form, 'Not added: ' + savedBulk.error.message); return; }
        message(bulkRows.length + ' tasks added across ' + boughtKeys.length +
          (boughtKeys.length === 1 ? ' service.' : ' services.'));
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

      if (action === 'add-prompt') {
        var rawLines = form.querySelector('[name="prompts"]').value;
        var intent = form.querySelector('[name="intent"]').value;
        var lines = String(rawLines || '').split(/\r?\n/).map(function (line) { return line.trim(); })
          .filter(function (line) { return line; });
        if (!lines.length) { adminFormError(form, 'Add at least one question.'); return; }
        if (INTENTS.indexOf(intent) === -1) { adminFormError(form, 'Pick an intent from the list.'); return; }

        // Filter here rather than relying on the unique index: a paste of twenty
        // lines where one already exists would otherwise fail as a whole.
        var knownPrompts = {};
        state.data.prompts.forEach(function (prompt) { knownPrompts[promptKey(prompt.prompt)] = true; });

        var nextOrder = 0;
        state.data.prompts.forEach(function (prompt) {
          if ((prompt.sort_order || 0) >= nextOrder) nextOrder = (prompt.sort_order || 0) + 1;
        });

        var promptInserts = [];
        lines.forEach(function (line) {
          var key = promptKey(line);
          if (!key || knownPrompts[key]) return;
          knownPrompts[key] = true;
          promptInserts.push({ client_id: state.clientId, prompt: line, intent: intent, sort_order: nextOrder++ });
        });

        if (!promptInserts.length) { adminFormError(form, 'Those questions are already in the panel.'); return; }
        var savedPrompts = await db.from('prompts').insert(promptInserts);
        if (savedPrompts.error) { adminFormError(form, 'Not added: ' + savedPrompts.error.message); return; }
        message(promptInserts.length + (promptInserts.length === 1 ? ' question added.' : ' questions added.'));
        await reload();
        return;
      }

      if (action === 'add-competitor') {
        var company = form.querySelector('[name="name"]').value.trim();
        if (!company) { adminFormError(form, 'A company name is needed.'); return; }
        var knownNames = {};
        state.data.competitors.forEach(function (row) {
          [row.name].concat(String(row.aliases || '').split(',')).forEach(function (name) {
            var key = normName(name);
            if (key) knownNames[key] = true;
          });
        });
        if (knownNames[normName(company)]) { adminFormError(form, 'That name is already on the competitor list.'); return; }
        var addedCompetitor = await db.from('competitors').insert({
          client_id: state.clientId,
          name: company,
          aliases: emptyToNull(form.querySelector('[name="aliases"]').value)
        });
        if (addedCompetitor.error) { adminFormError(form, 'Not added: ' + addedCompetitor.error.message); return; }
        message('Competitor added.');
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
    var allowed = ['runs', 'tasks', 'checks', 'targets', 'documents', 'prompts', 'competitors'];
    if (allowed.indexOf(table) === -1) return;
    if (!window.confirm('Delete this row? There is no undo.')) return;
    var result = await db.from(table).delete().eq('id', id);
    message(result.error ? 'Not deleted: ' + result.error.message : 'Row deleted.', !!result.error);
    await reload();
  }

  // Permanent client delete. The caller has already checked the typed name;
  // the confirm() here is the second gate for a mis-click. Deleting the row
  // cascades to purchases, runs, tasks, checks, targets and documents; the
  // files in the private bucket are removed first, best effort, so a storage
  // error cannot block the delete itself.
  async function deleteClient(id) {
    if (!state.admin) return;
    var client = null;
    for (var i = 0; i < state.clients.length; i++) {
      if (state.clients[i].id === id) client = state.clients[i];
    }
    if (!client) return;

    var input = document.getElementById('delete-confirm');
    if (!input || input.value.trim() !== client.name) {
      message('Type the client name exactly as shown, then press delete.', true);
      render();
      return;
    }
    if (!window.confirm('Delete ' + client.name + ' permanently, with every run, task, check, target and document? There is no undo.')) return;

    var button = document.getElementById('delete-client');
    if (button) button.disabled = true;

    var listing = await db.storage.from('client-files').list(id, { limit: 1000 });
    if (!listing.error && listing.data && listing.data.length) {
      var paths = listing.data.map(function (file) { return id + '/' + file.name; });
      await db.storage.from('client-files').remove(paths);
    }

    var result = await db.from('clients').delete().eq('id', id);
    if (result.error) {
      message('Not deleted: ' + result.error.message, true);
      await reload();
      return;
    }

    state.adminOpen = false;
    if (state.clientId === id) {
      state.clientId = null;
      state.clientName = '';
    }
    if (state.previewId === id) state.previewId = null;
    message(client.name + ' was deleted permanently.');
    await reload();
  }

  async function togglePrompt(id) {
    if (!state.admin) return;
    var prompt = state.data.prompts.filter(function (p) { return String(p.id) === String(id); })[0];
    if (!prompt) return;
    var result = await db.from('prompts').update({ active: prompt.active === false }).eq('id', prompt.id);
    message(result.error ? 'Not saved: ' + result.error.message : 'Question updated.', !!result.error);
    await reload();
  }

  async function setPromptIntent(id, intent) {
    if (!state.admin || INTENTS.indexOf(intent) === -1) return;
    var result = await db.from('prompts').update({ intent: intent }).eq('id', id);
    message(result.error ? 'Not saved: ' + result.error.message : 'Intent saved.', !!result.error);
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

  // A cell only needs quotes when it holds the delimiter, a quote or a newline.
  function csvCell(value) {
    var text = String(value == null ? '' : value);
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  // A local date, not toISOString: a run started at 11pm should carry the day
  // the admin sees on the clock.
  function isoToday() {
    var now = new Date();
    return now.getFullYear() + '-' +
      ('0' + (now.getMonth() + 1)).slice(-2) + '-' +
      ('0' + now.getDate()).slice(-2);
  }

  // The panel as a run sheet: every question against every tracked tool, with
  // the columns the run results box reads. mentioned is deliberately blank, so
  // an unfilled sheet is rejected at preview instead of importing as all "no".
  function downloadRunSheet() {
    if (!state.admin) return;
    var prompts = state.data && state.data.prompts ? state.data.prompts : [];
    if (!prompts.length) return;

    var runDate = isoToday();
    var lines = ['run_date,question,platform,mentioned,position,cited_url,competitors,is_monthly'];
    prompts.forEach(function (prompt) {
      PLATFORMS.forEach(function (platform) {
        lines.push([
          runDate,
          csvCell(prompt.prompt),
          csvCell(platform),
          '', '', '', '',
          'no'
        ].join(','));
      });
    });

    var blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = safeName(state.clientName || 'client') + '-run-sheet-' + runDate + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // A chosen file is treated exactly like a paste: it fills the box and the
  // normal preview runs, so there is still one review step before any insert.
  function loadCsvFile(input) {
    var file = input.files && input.files[0];
    var box = document.getElementById('csv');
    if (!file || !box) return;

    function fail(text) {
      var status = document.getElementById('csv-status');
      if (status) {
        status.textContent = text;
        status.className = 'portal-msg is-error';
      }
      input.value = '';
    }

    if (file.size > 5 * 1024 * 1024) {
      fail('That file is over 5 MB. Split it by run.');
      return;
    }

    var reader = new FileReader();
    reader.onload = function () {
      box.value = String(reader.result || '');
      input.value = '';              // the same file can be picked again
      previewCsv();                  // fills #csv-status and the missing box
    };
    reader.onerror = function () { fail('That file could not be read.'); };
    reader.readAsText(file);
  }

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
        problems.push('Line ' + (i + 1) + ': run_date must look like YYYY-MM-DD, with a question and a platform.');
        continue;
      }

      // Left blank means the row has not been run yet. Treating that as "no"
      // would let a half-filled sheet report every tool as silent.
      if (!/^(yes|no|true|false|1|0|y|n)$/i.test(record.mentioned || '')) {
        problems.push('Line ' + (i + 1) + ': mentioned must be yes or no.');
        continue;
      }

      rows.push({
        run_date: record.run_date,
        question: record.question,
        platform: platformName(record.platform),
        mentioned: /^(true|yes|1|y)$/i.test(record.mentioned),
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
        ? parsed.problems.length + (parsed.problems.length === 1 ? ' line needs' : ' lines need') +
          ' fixing. ' + parsed.problems.slice(0, 2).join(' ')
        : 'No usable rows found.';
      status.className = 'portal-msg is-error';
      return;
    }
    var seen = {};
    state.csvMissing = [];
    parsed.rows.forEach(function (row) {
      var key = promptKey(row.question);
      if (!key || seen[key] || findPrompt(row.question)) return;
      seen[key] = true;
      state.csvMissing.push(row.question);
    });
    toggleMissingPromptBox(state.csvMissing.length);

    var text = parsed.rows.length + (parsed.rows.length === 1 ? ' row ready' : ' rows ready') + '.';
    if (parsed.problems.length) text += ' ' + parsed.problems.length + ' line' + (parsed.problems.length === 1 ? '' : 's') + ' skipped: ' + parsed.problems.slice(0, 2).join(' ');
    if (state.csvMissing.length) {
      text += ' ' + state.csvMissing.length + (state.csvMissing.length === 1 ? ' question is' : ' questions are') + ' not in the panel yet.';
    }
    status.textContent = text;
    status.className = 'portal-msg' + (parsed.problems.length ? ' is-error' : '');
  }

  function toggleMissingPromptBox(count) {
    var label = document.getElementById('csv-add-missing-wrap');
    var box = document.getElementById('csv-add-missing');
    if (!label || !box) return;
    label.style.display = count ? '' : 'none';
    if (box) box.checked = true;
    var span = label.querySelector('span');
    if (span) {
      span.textContent = count === 1
        ? 'Add this question to the panel'
        : 'Add these ' + count + ' questions to the panel';
    }
  }

  async function insertCsv() {
    if (!state.admin || !state.clientId) return;
    if (!state.csv || !state.csv.length) {
      message('Preview the paste first: nothing is inserted until the rows are checked.', true);
      render();
      return;
    }

    // An unknown question means a new prompt, not silence: adding it here is
    // the difference between a typo showing up once and a question that splits
    // the heatmap forever. The checkbox lets the paste stay strict instead.
    var addMissingBox = document.getElementById('csv-add-missing');
    if (state.csvMissing && state.csvMissing.length && addMissingBox && addMissingBox.checked) {
      var missingOrder = 0;
      state.data.prompts.forEach(function (prompt) {
        if ((prompt.sort_order || 0) >= missingOrder) missingOrder = (prompt.sort_order || 0) + 1;
      });
      var missingRows = state.csvMissing.map(function (question) {
        return { client_id: state.clientId, prompt: question, intent: 'commercial', sort_order: missingOrder++ };
      });
      var panelResult = await db.from('prompts').insert(missingRows);
      if (panelResult.error) {
        message('Stopped before the runs: the panel could not be updated (' + panelResult.error.message + ').', true);
        await reload();
        return;
      }
      await loadContext();
    }

    var payload = state.csv.map(function (row) {
      var prompt = findPrompt(row.question);
      return {
        client_id: state.clientId,
        run_date: row.run_date,
        question: row.question,
        prompt_id: prompt ? prompt.id : null,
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
    state.csvMissing = [];
    message('Inserted ' + inserted + (inserted === 1 ? ' run.' : ' runs.'));
    await reload();
  }

  /* --- 11. Router and events ---------------------------------------------- */

  // Only real tabs drive the router. Any other hash is an in-page anchor: the
  // owner guide's jump links use #guide-... and must let the browser scroll
  // instead of being read as an unknown tab and re-rendering the whole page.
  function tabFromHash() {
    var key = String(window.location.hash || '').replace('#', '');
    var known = ['overview', 'documents', 'admin'].concat(SERVICES.map(function (s) { return s.key; }));
    return known.indexOf(key) === -1 ? null : key;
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
    if (tabButton) {
      // The guide is a screen inside Admin; clicking the tab returns to the
      // landing rather than leaving the manual open forever.
      if (tabButton.getAttribute('data-tab') === 'admin') state.adminGuide = false;
      go(tabButton.getAttribute('data-tab'));
      return;
    }

    if (event.target.closest('#owner-guide')) {
      state.adminGuide = true;
      state.adminOpen = false;
      render();
      return;
    }

    if (event.target.closest('#owner-guide-back')) {
      state.adminGuide = false;
      render();
      return;
    }

    // Guide jumps scroll the existing page. They are not tabs, so they must
    // not touch the hash or the router would re-render and lose the target.
    var guideJump = event.target.closest('[data-guide-jump]');
    if (guideJump) {
      var guideTarget = document.getElementById(guideJump.getAttribute('data-guide-jump'));
      if (guideTarget) guideTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    var openClientButton = event.target.closest('[data-open-client]');
    if (openClientButton) {
      state.clientId = openClientButton.getAttribute('data-open-client');
      state.adminOpen = true;
      state.adminGuide = false;
      state.previewId = null;
      state.tab = 'admin';
      reload();
      return;
    }

    if (event.target.closest('#admin-back')) {
      state.adminOpen = false;
      state.previewId = null;
      render();
      return;
    }

    var deleteClientButton = event.target.closest('#delete-client');
    if (deleteClientButton) {
      deleteClient(deleteClientButton.getAttribute('data-client-id'));
      return;
    }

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

    var promptButton = event.target.closest('[data-prompt-toggle]');
    if (promptButton) { togglePrompt(promptButton.getAttribute('data-prompt-toggle')); return; }

    if (event.target.closest('#download-run-sheet')) { downloadRunSheet(); return; }
    if (event.target.closest('#csv-preview')) { previewCsv(); return; }
    if (event.target.closest('#csv-insert')) { insertCsv(); }
  });

  // Changing the intent of a panel question is a select, so it fires change
  // rather than click.
  root.addEventListener('change', function (event) {
    var intentSelect = event.target.closest('[data-prompt-intent]');
    if (intentSelect) setPromptIntent(intentSelect.getAttribute('data-prompt-intent'), intentSelect.value);

    var csvFile = event.target.closest('#csv-file');
    if (csvFile) loadCsvFile(csvFile);
  });

  // The permanent delete stays disabled until the name is typed exactly, so a
  // stray click cannot remove a client.
  root.addEventListener('input', function (event) {
    if (event.target.id !== 'delete-confirm') return;
    var button = document.getElementById('delete-client');
    if (!button) return;
    var expected = event.target.getAttribute('data-confirm-name') || '';
    button.disabled = event.target.value.trim() !== expected;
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
    if (tab && tab !== state.tab) {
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
        state.adminOpen = false;
        state.message = '';
        renderLogin();
        return;
      }
      loadContext().then(render).catch(render);
    }, 0);
  });

  /* --- 12. Boot ------------------------------------------------------------ */

  (async function boot() {
    state.tab = tabFromHash() || 'overview';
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
