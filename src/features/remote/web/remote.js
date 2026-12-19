/* HY300 Remote — self-contained phone page served by the projector on :8787.
   Talks only to its own origin: GET /api/state (every 5s), POST /api/command, POST /api/upload.
   No framework, no external requests. */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var TOKEN = new URLSearchParams(location.search).get('t') || '';

  var ROUTE_NAMES = {
    home: 'Home',
    apps: 'Apps',
    search: 'Search',
    mirror: 'Mirror',
    ambient: 'Ambient',
    settings: 'Settings',
    onboarding: 'Setup',
    wifi: 'Wi-Fi',
    bluetooth: 'Bluetooth',
    sound: 'Sound',
    storage: 'Storage',
  };

  var THEMES = [
    { id: 'aurora', name: 'Signal', tagline: 'Projector blue on black', signal: '#1D2EBD', lamp: '#F0E9DD', lamp2: '#A9A196', ink: '#F0E9DD' },
    { id: 'ember', name: 'Tungsten', tagline: 'Warm light for late nights', signal: '#7C420E', lamp: '#F4E6D0', lamp2: '#B0A08A', ink: '#F6E7D2' },
    { id: 'mono', name: 'Daylight', tagline: 'No color, only light', signal: '#3A3936', lamp: '#F2F0EC', lamp2: '#A8A6A2', ink: '#F2F0EC' },
  ];

  var TABS = [
    { id: 'home', label: 'Home' },
    { id: 'apps', label: 'Apps' },
    { id: 'push', label: 'Push' },
    { id: 'look', label: 'Look' },
  ];

  var state = {
    token: TOKEN,
    phase: 'boot',
    online: false,
    data: null,
    tab: 'home',
    renderedTab: null,
    appsQuery: '',
    pendingTheme: null,
    pendingThemeAt: 0,
    pendingAmbient: null,
    pendingAmbientAt: 0,
    powerConfirm: false,
    pendingPower: null,
    pendingPowerAt: 0,
    busy: {},
    push: {
      text: '',
      link: '',
      photo: null,
      blob: null,
      blobType: '',
      photoBusy: false,
      uploaded: false,
      announceBusy: false,
      linkBusy: false,
      photoNote: '',
      photoNoteTone: '',
    },
  };

  var shellMounted = false;
  var lastSig = '';
  var refreshing = false;
  var refreshTimer = null;
  var toastTimer = null;

  // ---------------------------------------------------------------- helpers

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function $(sel) {
    return document.querySelector(sel);
  }

  function launcher() {
    return (state.data && state.data.launcher) || null;
  }

  function apps() {
    return state.data && Array.isArray(state.data.apps) ? state.data.apps : [];
  }

  function device() {
    return (state.data && state.data.device) || {};
  }

  function deviceName() {
    var l = launcher();
    if (l && l.deviceName) return l.deviceName;
    return device().model || 'Projector';
  }

  function powerInfo() {
    var p = (state.data && state.data.power) || null;
    var asleep = state.pendingPower === 'off' ? true : state.pendingPower === 'on' ? false : !!(p && p.state === 'asleep');
    var canShutOff = !p || p.canShutOff !== false;
    return { asleep: asleep, canShutOff: canShutOff, known: !!p };
  }

  function appMap() {
    var m = {};
    apps().forEach(function (a) {
      m[a.pkg] = a;
    });
    return m;
  }

  function primaryAddress() {
    var list = (state.data && state.data.addresses) || [];
    var ts = list.find(function (a) { return a.kind === 'tailscale'; });
    if (ts) return ts;
    var wifi = list.find(function (a) { return a.kind === 'wifi'; });
    return wifi || list[0] || null;
  }

  function addrLine() {
    var a = primaryAddress();
    if (!a) return 'Waiting for a network address';
    var how = a.kind === 'tailscale' ? 'over Tailscale' : a.kind === 'wifi' ? 'over Wi-Fi' : 'on the local network';
    return a.ip + ' ' + how;
  }

  function kindLabel(kind) {
    return kind === 'tailscale' ? 'Over Tailscale' : kind === 'wifi' ? 'On the same Wi-Fi' : 'On the local network';
  }

  function relTime(at) {
    if (!at) return '';
    var d = Date.now() - at;
    if (d < 45000) return 'Just now';
    var m = Math.round(d / 60000);
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    if (h < 24) return h === 1 ? '1 hour ago' : h + ' hours ago';
    var days = Math.round(h / 24);
    if (days === 1) return 'Yesterday';
    if (days < 7) return days + ' days ago';
    try {
      return new Date(at).toLocaleDateString();
    } catch (e) {
      return '';
    }
  }

  function prettyPkg(id) {
    var last = String(id).split('.').pop() || id;
    return last.replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  function rowButton(attrs, label, meta, extraClass) {
    return (
      '<button type="button" class="row ' + (extraClass || '') + '" ' + attrs + '>' +
      '<span class="row-label">' + esc(label) + '</span>' +
      (meta ? '<span class="row-meta">' + esc(meta) + '</span>' : '') +
      '</button>'
    );
  }

  // ---------------------------------------------------------------- toast

  function showToast(text, tone) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.dataset.tone = tone || '';
    el.dataset.show = 'true';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.dataset.show = 'false';
    }, 2600);
  }

  // ---------------------------------------------------------------- api

  function apiFetch(path, opts) {
    opts = opts || {};
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, opts.timeout || 7000);
    var headers = { Authorization: 'Bearer ' + state.token };
    var body = opts.body;
    if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.json);
    }
    if (opts.headers) {
      Object.keys(opts.headers).forEach(function (k) { headers[k] = opts.headers[k]; });
    }
    return fetch(path, {
      method: opts.method || 'GET',
      headers: headers,
      body: body,
      signal: ctrl.signal,
      cache: 'no-store',
    }).then(function (res) {
      return res.json().then(function (data) { return { status: res.status, ok: res.ok, data: data }; }, function () {
        return { status: res.status, ok: res.ok, data: null };
      });
    }).catch(function () {
      return { status: 0, ok: false, data: null };
    }).then(function (r) {
      clearTimeout(timer);
      return r;
    });
  }

  function errorMessage(res, data) {
    if (!res || res.status === 0) return "Couldn't reach the projector.";
    var e = data && data.error;
    if (e === 'unauthorized') return 'This link is no longer valid. Open it again from the projector.';
    if (e === 'launcher unavailable') return "The projector didn't respond.";
    if (e === 'launcher not in foreground') return "The projector's launcher isn't in front.";
    if (e === 'photo not found') return 'That photo is no longer on the projector.';
    if (e === "Power control isn't set up yet." || e === "The projector didn't go to standby." || e === "The projector didn't wake.") return e;
    if (typeof e === 'string' && e && e.length < 80) return "The projector didn't accept that (" + e + ').';
    return "Couldn't reach the projector.";
  }

  function sendCommand(cmd) {
    return apiFetch('/api/command', { method: 'POST', json: cmd }).then(function (res) {
      if (res.ok && res.data && res.data.ok) return { ok: true, data: res.data };
      return { ok: false, message: errorMessage(res, res.data) };
    });
  }

  // ---------------------------------------------------------------- state loading

  function dataSig() {
    if (!state.data) return '';
    return JSON.stringify([
      state.data.launcher,
      state.data.apps,
      state.data.addresses,
      state.data.device,
      state.data.foreground,
      state.data.power,
      state.online,
      state.pendingTheme,
      state.pendingAmbient,
      state.powerConfirm,
      state.pendingPower,
    ]);
  }

  function refreshState() {
    if (refreshing) return Promise.resolve();
    refreshing = true;
    return apiFetch('/api/state', { timeout: 4500 }).then(function (res) {
      if (res.ok && res.data && res.data.ok !== false) {
        state.data = res.data;
        state.online = res.data.running !== false;
        state.phase = 'ready';
        var l = res.data.launcher;
        if (state.pendingTheme) {
          if ((l && l.theme === state.pendingTheme) || Date.now() - state.pendingThemeAt > 4000) state.pendingTheme = null;
        }
        if (state.pendingAmbient) {
          var wantRoute = state.pendingAmbient === 'on' ? 'ambient' : 'home';
          if ((l && l.route === wantRoute) || Date.now() - state.pendingAmbientAt > 4000) state.pendingAmbient = null;
        }
        if (state.pendingPower) {
          var pstate = res.data.power && res.data.power.state;
          if (
            (state.pendingPower === 'off' && pstate === 'asleep') ||
            (state.pendingPower === 'on' && pstate === 'awake') ||
            Date.now() - state.pendingPowerAt > 10000
          ) {
            state.pendingPower = null;
          }
        }
      } else {
        state.online = false;
        if (res.status === 401) state.phase = 'invalid';
        else if (!state.data) state.phase = 'offline';
      }
      render();
    }).then(function () {
      refreshing = false;
    }, function () {
      refreshing = false;
      state.online = false;
      if (!state.data) state.phase = 'offline';
      render();
    });
  }

  function scheduleRefresh(delay) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () { refreshState(); }, delay || 250);
    // A command queued while another app is in front runs after the launcher WebView wakes; poll a couple more
    // times so the phone catches up without waiting for the 5 s heartbeat.
    [1200, 2600].forEach(function (ms) {
      setTimeout(function () {
        if (!document.hidden) refreshState();
      }, ms);
    });
  }

  function retryState() {
    if (!state.data) {
      state.phase = 'boot';
      render();
    }
    refreshState();
  }

  // ---------------------------------------------------------------- static screens

  function renderBoot() {
    shellMounted = false;
    app.innerHTML = '<div class="boot"><p class="boot-word">Connecting</p><p class="boot-sub">Reaching the projector…</p></div>';
  }

  function renderStateScreen(title, body, meta, button) {
    shellMounted = false;
    app.innerHTML =
      '<div class="state-screen">' +
      '<h1 class="state-title">' + esc(title) + '</h1>' +
      '<p class="state-body">' + esc(body) + '</p>' +
      (meta ? '<p class="state-meta">' + esc(meta) + '</p>' : '') +
      (button ? '<button type="button" class="btn-primary" data-action="retry">' + esc(button) + '</button>' : '') +
      '</div>';
  }

  // ---------------------------------------------------------------- shell

  function mountShell() {
    shellMounted = true;
    state.renderedTab = null;
    app.innerHTML =
      '<div class="app">' +
      '<aside class="plane" id="plane" data-offline="false">' +
      '<div class="plane-top"><span class="plane-device" id="plane-device"></span><span class="plane-net" id="plane-net"></span></div>' +
      '<div class="plane-now">' +
      '<p class="plane-kicker" id="plane-kicker"></p>' +
      '<h1 class="plane-route" id="plane-route"></h1>' +
      '<p class="plane-meta" id="plane-meta"></p>' +
      '<p class="plane-addr" id="plane-addr"></p>' +
      '</div>' +
      '<div class="plane-clock" id="plane-clock" aria-hidden="true"></div>' +
      '<div class="plane-keys" id="plane-keys">' +
      '<button type="button" class="plate-btn" data-cmd="home">Home</button>' +
      '<button type="button" class="plate-btn" data-cmd="back">Back</button>' +
      '</div>' +
      '</aside>' +
      '<main class="main">' +
      '<nav class="tabs" id="tabs" role="tablist" aria-label="Remote sections">' +
      TABS.map(function (t) {
        return '<button type="button" class="tab" role="tab" data-tab="' + t.id + '" aria-selected="false">' + t.label + '</button>';
      }).join('') +
      '</nav>' +
      '<div id="banner-wrap"></div>' +
      '<div class="content" id="content" role="tabpanel"></div>' +
      '</main>' +
      '</div>';
    updateClock();
  }

  function render() {
    if (!state.token) {
      renderStateScreen(
        'This link is missing its key',
        'Open the full remote address from the projector again. It ends with a key after ?t=.',
        'The address is logged by the projector: adb logcat -s Hy300OS',
        null
      );
      return;
    }
    if (state.phase === 'invalid') {
      renderStateScreen(
        'This link is no longer valid',
        "The projector's key changed, so this address stopped working. Open the remote address from the projector again.",
        'The address is logged by the projector: adb logcat -s Hy300OS',
        'Try again'
      );
      return;
    }
    if (!state.data) {
      if (state.phase === 'boot') renderBoot();
      else {
        renderStateScreen(
          'Projector offline',
          "Couldn't reach the projector. Check that Tailscale is on for this phone and for the projector, then try again.",
          'The remote listens on port 8787 of the projector’s Tailscale address.',
          'Try again'
        );
      }
      return;
    }
    if (!shellMounted) mountShell();
    renderPlane();
    renderTabs();
    renderBanner();
    var sig = dataSig();
    var changed = sig !== lastSig || state.renderedTab !== state.tab;
    lastSig = sig;
    if (changed) renderContent(true);
    else renderContent(false);
  }

  function renderPlane() {
    var el = $('#plane');
    if (!el) return;
    var l = launcher();
    var d = device();
    var pi = powerInfo();
    el.dataset.offline = state.online ? 'false' : 'true';
    el.dataset.asleep = pi.asleep ? 'true' : 'false';
    $('#plane-device').textContent = deviceName();
    $('#plane-net').textContent = state.online ? (pi.asleep ? 'Asleep' : 'Online') : 'Offline';
    if (pi.asleep) {
      $('#plane-kicker').textContent = 'Projector';
      $('#plane-route').textContent = 'Asleep';
      $('#plane-meta').textContent = 'Lamp off. Power on to wake it.';
    } else {
      $('#plane-kicker').textContent = l ? 'On the wall' : 'Projector';
      $('#plane-route').textContent = l ? ROUTE_NAMES[l.route] || l.route : 'HY300 OS';
      $('#plane-meta').textContent = l
        ? l.themeName
          ? l.themeName + ' light'
          : 'HY300 OS'
        : ('HY300 OS ' + (d.appVersion || '')).trim();
    }
    $('#plane-addr').textContent = state.online ? addrLine() : state.data ? 'Trying to reconnect' : addrLine();
    var keys = $('#plane-keys');
    if (keys) {
      var sig = pi.asleep ? 'asleep' : 'awake';
      if (keys.dataset.sig !== sig) {
        keys.dataset.sig = sig;
        keys.innerHTML = pi.asleep
          ? '<button type="button" class="plate-btn plate-btn-wide" data-action="power-on">Wake</button>'
          : '<button type="button" class="plate-btn" data-cmd="home">Home</button><button type="button" class="plate-btn" data-cmd="back">Back</button>';
      }
    }
    updateClock();
  }

  function renderTabs() {
    var tabs = document.querySelectorAll('#tabs .tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute('aria-selected', tabs[i].dataset.tab === state.tab ? 'true' : 'false');
    }
  }

  function renderBanner() {
    var el = $('#banner-wrap');
    if (!el) return;
    el.innerHTML = state.data && !state.online
      ? '<div class="banner"><span>Projector offline. Retrying.</span><button type="button" data-action="retry">Retry</button></div>'
      : '';
  }

  var clockTimer = null;
  function updateClock() {
    var el = $('#plane-clock');
    if (!el) return;
    var now = new Date();
    try {
      el.textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (e) {
      el.textContent = '';
    }
  }

  function switchTab(tab) {
    if (!ROUTE_NAMES[tab] && !TABS.some(function (t) { return t.id === tab; })) return;
    if (state.tab === tab) return;
    state.tab = tab;
    state.renderedTab = null;
    renderTabs();
    renderContent(true);
    var main = $('.main');
    if (main && main.scrollTop) main.scrollTop = 0;
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- content router

  function renderContent(force) {
    var el = $('#content');
    if (!el) return;
    var tab = state.tab;
    if (!force && state.renderedTab === tab) return;
    state.renderedTab = tab;
    if (tab === 'home') {
      el.innerHTML = homeHtml();
    } else if (tab === 'apps') {
      el.innerHTML = appsHtml();
      renderAppsList();
    } else if (tab === 'push') {
      el.innerHTML = pushHtml();
      updatePushUi();
    } else {
      el.innerHTML = lookHtml();
    }
  }

  // ---------------------------------------------------------------- home

  function recencyFor(ids, recents) {
    for (var i = 0; i < recents.length; i++) {
      if (ids.indexOf(recents[i].id) >= 0) return recents[i];
    }
    return null;
  }

  function powerSectionHtml() {
    var pi = powerInfo();
    var body;
    if (state.powerConfirm) {
      body =
        '<div class="power-confirm">' +
        '<p class="power-confirm-text">The lamp goes dark and the projector goes to standby. Wi-Fi stays on, so you can power it back on from this page.</p>' +
        '<div class="power-confirm-actions">' +
        '<button type="button" class="btn-secondary" data-action="power-cancel">Cancel</button>' +
        '<button type="button" class="btn-danger" data-action="power-confirm-off"' + (isBusy('power') ? ' disabled' : '') + '>' +
        (isBusy('power') ? 'Shutting off…' : 'Shut off') +
        '</button>' +
        '</div>' +
        '</div>';
    } else {
      var offMeta = pi.asleep ? 'Asleep' : !pi.canShutOff ? 'Setup needed' : 'Standby';
      var onMeta = pi.asleep ? 'Wake' : 'Already on';
      body =
        '<div class="rows">' +
        '<button type="button" class="row" data-action="power-shutoff">' +
        '<span class="row-label">Shut off</span><span class="row-meta">' + offMeta + '</span>' +
        '</button>' +
        '<button type="button" class="row" data-action="power-on">' +
        '<span class="row-label">Power on</span><span class="row-meta">' + onMeta + '</span>' +
        '</button>' +
        '</div>';
    }
    return '<section class="sec" id="power-sec"><h2 class="sec-title">Power</h2>' + body + '</section>';
  }

  function homeHtml() {
    var l = launcher();
    var map = appMap();
    var recents = (l && l.recents) || [];
    var favoriteApps = l && Array.isArray(l.favoriteApps) ? l.favoriteApps : null;
    var favRows;
    if (favoriteApps) {
      favRows = favoriteApps.slice(0, 8).map(function (f) {
        var id = f.id || f.pkg || '';
        var pkg = f.pkg || id;
        var label = f.label || prettyPkg(pkg);
        if (f.installed === false) {
          return rowButton(
            'data-action="missing-app" data-label="' + esc(label) + '" data-missing="true"',
            label,
            'Not installed',
            'row-missing'
          );
        }
        var rec = recencyFor([id, pkg], recents);
        return rowButton('data-cmd="openApp" data-pkg="' + esc(pkg) + '"', label, rec ? relTime(rec.at) : 'App');
      }).join('');
    } else {
      var favs = ((l && l.favorites) || []).filter(function (id) { return String(id).indexOf('feature:') !== 0; });
      favRows = favs.slice(0, 5).map(function (id) {
        var a = map[id];
        var pkg = a ? a.pkg : id;
        var label = a ? a.label : prettyPkg(id);
        var rec = recencyFor([id, pkg], recents);
        return rowButton('data-cmd="openApp" data-pkg="' + esc(pkg) + '"', label, rec ? relTime(rec.at) : 'App');
      }).join('');
    }

    var appSection = favRows
      ? '<div class="rows">' + favRows + '</div>'
      : '<p class="empty-sub">No favorites reported yet. Open the Apps tab to see everything installed on the projector.</p>';

    var count = apps().length;
    var scenes = [
      { scene: 'mirror', label: 'Mirror your phone', meta: 'Screen' },
      { scene: 'ambient', label: 'Ambient mode', meta: l && l.route === 'ambient' ? 'Showing' : 'Screen' },
      { scene: 'settings', label: 'Settings', meta: 'Screen' },
      { scene: 'apps', label: 'All apps', meta: count ? String(count) : '' },
    ].map(function (s) {
      return rowButton('data-cmd="scene" data-scene="' + s.scene + '"', s.label, s.meta);
    }).join('');

    var powerHtml = powerSectionHtml();
    return (
      (powerInfo().asleep ? powerHtml : '') +
      '<section class="sec"><h2 class="sec-title">Open an app</h2>' + appSection + '</section>' +
      '<section class="sec"><h2 class="sec-title">Scenes</h2><div class="rows">' + scenes + '</div></section>' +
      (powerInfo().asleep ? '' : powerHtml)
    );
  }

  // ---------------------------------------------------------------- apps

  function sortedApps() {
    return apps().slice().sort(function (a, b) {
      var t = Number(!!b.isTv) - Number(!!a.isTv);
      if (t) return t;
      return String(a.label).localeCompare(String(b.label));
    });
  }

  function appsHtml() {
    var count = apps().length;
    var sub = count
      ? count + (count === 1 ? ' app' : ' apps') + ' on the projector'
      : 'Reading the projector’s apps';
    return (
      '<div class="apps-head">' +
      '<h1 class="title">Apps</h1>' +
      '<p class="sub" id="apps-count">' + esc(sub) + '</p>' +
      '<input class="field apps-search" id="apps-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Search apps" value="' + esc(state.appsQuery) + '" aria-label="Search apps">' +
      '</div>' +
      '<div class="apps-list" id="apps-list"></div>'
    );
  }

  function renderAppsList() {
    var el = $('#apps-list');
    if (!el) return;
    var all = sortedApps();
    if (!all.length) {
      el.innerHTML = '<p class="empty">No apps reported</p><p class="empty-sub">The projector didn’t list any launchable apps yet. Give it a moment and check again.</p>';
      return;
    }
    var q = state.appsQuery.trim().toLowerCase();
    var list = all.filter(function (a) {
      if (!q) return true;
      return String(a.label).toLowerCase().indexOf(q) >= 0 || String(a.pkg).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) {
      el.innerHTML =
        '<p class="empty">No apps match</p>' +
        '<p class="empty-sub">Try a different name, or clear the search to see all ' + all.length + ' apps.</p>' +
        '<div class="rows"><button type="button" class="row row-sm row-quiet" data-action="clear-search"><span class="row-label">Clear search</span></button></div>';
      return;
    }
    el.innerHTML = '<div class="rows">' + list.map(function (a) {
      return rowButton('data-cmd="openApp" data-pkg="' + esc(a.pkg) + '"', a.label, a.isTv ? 'TV' : 'App');
    }).join('') + '</div>';
  }

  // ---------------------------------------------------------------- push

  function pushHtml() {
    var p = state.push;
    return (
      '<h1 class="title">Push</h1>' +
      '<p class="sub">Send words, a photo or a link to the wall.</p>' +
      '<section class="push-sec">' +
      '<h2 class="sec-title">Text</h2>' +
      '<textarea class="field" id="announce-text" maxlength="1000" rows="3" placeholder="Say something on the wall" aria-label="Announcement text">' + esc(p.text) + '</textarea>' +
      '<div class="btn-row"><button type="button" class="btn-primary" id="announce-btn" data-action="show-announce">Show on the wall</button></div>' +
      '<p class="note">Shows full-screen on the wall for 20 seconds. Any key on the remote closes it.</p>' +
      '</section>' +
      '<section class="push-sec">' +
      '<h2 class="sec-title">Photo</h2>' +
      '<div id="photo-box"></div>' +
      '<input type="file" id="photo-input" class="photo-input" accept="image/jpeg,image/png,image/webp,image/*" tabindex="-1" aria-hidden="true">' +
      '<p class="note" id="photo-note"></p>' +
      '</section>' +
      '<section class="push-sec">' +
      '<h2 class="sec-title">Link</h2>' +
      '<input class="field" id="link-url" type="url" inputmode="url" enterkeyhint="go" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="youtube.com or any link" value="' + esc(p.link) + '" aria-label="Link to open on the projector">' +
      '<div class="btn-row"><button type="button" class="btn-primary" id="link-btn" data-action="submit-link">Open on the projector</button></div>' +
      '<p class="note">Opens YouTube links in YouTube, and other links in the projector’s browser.</p>' +
      '</section>'
    );
  }

  function updatePushUi() {
    var p = state.push;
    var ta = $('#announce-text');
    if (ta && ta.value !== p.text) ta.value = p.text;
    var ab = $('#announce-btn');
    if (ab) {
      ab.disabled = !p.text.trim() || p.announceBusy;
      ab.textContent = p.announceBusy ? 'Sending…' : 'Show on the wall';
    }
    var li = $('#link-url');
    if (li && li.value !== p.link) li.value = p.link;
    var lb = $('#link-btn');
    if (lb) {
      lb.disabled = !p.link.trim() || p.linkBusy;
      lb.textContent = p.linkBusy ? 'Opening…' : 'Open on the projector';
    }
    var box = $('#photo-box');
    if (box) {
      var sig = [p.photo ? p.photo.previewUrl : '', p.photoBusy ? '1' : '0', p.uploaded ? '1' : '0'].join('|');
      if (box.dataset.sig !== sig) {
        box.dataset.sig = sig;
        if (p.photo) {
          box.innerHTML =
            '<button type="button" class="photo-slot" data-filled="true" data-action="choose-another" aria-label="Change photo">' +
            '<img class="photo-preview" src="' + esc(p.photo.previewUrl) + '" alt="">' +
            '</button>' +
            '<div class="btn-row"><button type="button" class="btn-primary" id="photo-btn" data-action="upload-photo"' + (p.photoBusy || p.uploaded ? ' disabled' : '') + '>' +
            (p.photoBusy ? 'Sending…' : p.uploaded ? 'On the wall' : 'Show on the wall') +
            '</button></div>' +
            '<div class="rows photo-actions"><button type="button" class="row row-sm row-quiet" data-action="choose-another"' + (p.photoBusy ? ' disabled' : '') + '><span class="row-label">Choose another photo</span></button></div>';
        } else {
          box.innerHTML =
            '<button type="button" class="photo-slot" data-action="pick-photo">' +
            '<span class="photo-slot-title">Choose a photo</span>' +
            '<span class="photo-slot-meta">JPEG, PNG or WebP. Up to 12 MB.</span>' +
            '</button>';
        }
      }
    }
    var pn = $('#photo-note');
    if (pn) {
      pn.textContent = p.photoNote;
      pn.dataset.tone = p.photoNoteTone || '';
      pn.style.display = p.photoNote ? '' : 'none';
    }
  }

  function preparePhoto(file) {
    var allowed = ['image/jpeg', 'image/png', 'image/webp'];
    var MAX = 12 * 1024 * 1024;
    var typeOk = allowed.indexOf(file.type) >= 0;
    var needsWork = !typeOk || file.size > 1.5 * 1024 * 1024;
    if (!needsWork) return Promise.resolve({ blob: file, type: file.type });
    var decode = window.createImageBitmap ? createImageBitmap(file) : Promise.reject(new Error('no decoder'));
    return decode.then(function (bmp) {
      var w = bmp.width;
      var h = bmp.height;
      var maxDim = 1920;
      var scale = Math.min(1, maxDim / Math.max(w, h));
      if (typeOk && scale === 1 && file.size <= 3 * 1024 * 1024) {
        if (bmp.close) bmp.close();
        return { blob: file, type: file.type };
      }
      var outW = Math.max(1, Math.round(w * scale));
      var outH = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(bmp, 0, 0, outW, outH);
      if (bmp.close) bmp.close();
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error('encode')); }, 'image/jpeg', 0.88);
      }).then(function (blob) {
        if (blob.size > MAX) return { error: 'That photo is larger than 12 MB.' };
        return { blob: blob, type: 'image/jpeg' };
      });
    }).catch(function () {
      if (!typeOk) return { error: "That file isn't a JPEG, PNG or WebP photo." };
      if (file.size > MAX) return { error: 'That photo is larger than 12 MB.' };
      return { error: "Couldn't read that photo. Try another one." };
    });
  }

  function onFileChosen(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    var p = state.push;
    if (p.photo && p.photo.previewUrl) URL.revokeObjectURL(p.photo.previewUrl);
    p.photo = null;
    p.blob = null;
    p.blobType = '';
    p.uploaded = false;
    p.photoNote = '';
    p.photoNoteTone = '';
    updatePushUi();
    preparePhoto(file).then(function (prep) {
      if (prep.error) {
        p.photoNote = prep.error;
        p.photoNoteTone = 'bad';
        showToast(prep.error, 'error');
        updatePushUi();
        return;
      }
      p.photo = { previewUrl: URL.createObjectURL(prep.blob), name: file.name || 'Photo' };
      p.blob = prep.blob;
      p.blobType = prep.type;
      updatePushUi();
    });
  }

  function uploadPhoto() {
    var p = state.push;
    if (!p.blob || p.photoBusy) return Promise.resolve();
    p.photoBusy = true;
    p.photoNote = '';
    p.photoNoteTone = '';
    updatePushUi();
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 30000);
    return fetch('/api/upload', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + state.token,
        'Content-Type': p.blobType || p.blob.type || 'image/jpeg',
      },
      body: p.blob,
      signal: ctrl.signal,
    }).then(function (res) {
      return res.json().then(function (data) { return { res: res, data: data }; }, function () { return { res: res, data: null }; });
    }).then(function (r) {
      clearTimeout(timer);
      p.photoBusy = false;
      if (r.res.ok && r.data && r.data.ok) {
        p.uploaded = true;
        if (r.data.shown === false) {
          p.photoNote = "Saved on the projector, but the launcher couldn't come to the front.";
          p.photoNoteTone = '';
          showToast('Saved on the projector');
        } else {
          p.photoNote = 'Showing on the wall.';
          p.photoNoteTone = 'good';
          showToast('On the wall now');
        }
        scheduleRefresh(350);
      } else {
        var msg = errorMessage(r.res, r.data);
        if (r.res.status === 415) msg = "That file isn't a JPEG, PNG or WebP photo.";
        else if (r.res.status === 413) msg = 'That photo is larger than 12 MB.';
        p.photoNote = msg;
        p.photoNoteTone = 'bad';
        showToast(msg, 'error');
      }
      updatePushUi();
    }).catch(function () {
      clearTimeout(timer);
      p.photoBusy = false;
      p.photoNote = "Couldn't reach the projector.";
      p.photoNoteTone = 'bad';
      showToast("Couldn't reach the projector.", 'error');
      updatePushUi();
    });
  }

  function submitAnnounce() {
    var p = state.push;
    var text = p.text.trim();
    if (!text || p.announceBusy) return Promise.resolve();
    if (text.length > 1000) {
      showToast('Keep it under 1000 characters.', 'error');
      return Promise.resolve();
    }
    p.announceBusy = true;
    updatePushUi();
    return sendCommand({ type: 'announce', text: text }).then(function (r) {
      p.announceBusy = false;
      if (r.ok) {
        p.text = '';
        var ta = $('#announce-text');
        if (ta) ta.value = '';
        showToast('Shown on the wall');
        scheduleRefresh(250);
      } else {
        showToast(r.message, 'error');
      }
      updatePushUi();
    });
  }

  function submitLink() {
    var p = state.push;
    var raw = p.link.trim();
    if (!raw || p.linkBusy) return Promise.resolve();
    var url = raw;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
    var valid = false;
    try {
      var u = new URL(url);
      valid = (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname;
    } catch (e) {
      valid = false;
    }
    if (!valid) {
      showToast('Enter a link like youtube.com/watch?v=…', 'error');
      return Promise.resolve();
    }
    p.linkBusy = true;
    updatePushUi();
    return sendCommand({ type: 'openUrl', url: url }).then(function (r) {
      p.linkBusy = false;
      if (r.ok) {
        p.link = '';
        showToast('Opened on the projector');
        scheduleRefresh(300);
      } else {
        showToast(r.message, 'error');
      }
      updatePushUi();
    });
  }

  // ---------------------------------------------------------------- look

  function lookHtml() {
    var l = launcher();
    var current = state.pendingTheme || (l && l.theme) || 'aurora';
    var cards = THEMES.map(function (t) {
      var selected = t.id === current;
      return (
        '<button type="button" class="theme" data-cmd="setTheme" data-theme="' + t.id + '" aria-pressed="' + (selected ? 'true' : 'false') + '"' +
        ' style="--t-signal:' + t.signal + ';--t-lamp:' + t.lamp + ';--t-lamp2:' + t.lamp2 + ';--t-ink:' + t.ink + '">' +
        '<span class="theme-art" aria-hidden="true">' +
        '<span class="theme-plane"><span class="theme-plane-bar"></span></span>' +
        '<span class="theme-black"><span class="theme-black-bar"></span><span class="theme-black-bar short"></span></span>' +
        '</span>' +
        '<span class="theme-name">' + esc(t.name) + '</span>' +
        '<span class="theme-state">' + (selected ? 'In use' : esc(t.tagline)) + '</span>' +
        '</button>'
      );
    }).join('');

    var pendingAmbient = state.pendingAmbient;
    var ambientOn = pendingAmbient !== null ? pendingAmbient === 'on' : !!l && l.route === 'ambient';
    var minutes = l ? l.screensaverMinutes : 0;
    var ambientSub = pendingAmbient === 'on'
      ? 'Turning on the clock…'
      : pendingAmbient === 'off'
        ? 'Going back Home…'
        : ambientOn
          ? 'Showing on the wall'
          : minutes > 0
            ? 'Starts by itself after ' + minutes + ' minutes idle'
            : 'Turn it on from the projector’s settings';

    var d = device();
    var addrs = (state.data && state.data.addresses) || [];
    var facts = [];
    var modelLine = [d.manufacturer, d.model].filter(Boolean).join(' ');
    facts.push(
      '<div class="fact"><span class="fact-key">Device</span><span class="fact-val">' + esc(deviceName()) +
      (modelLine ? '<small>' + esc(modelLine) + '</small>' : '') + '</span></div>'
    );
    if (addrs.length) {
      addrs.slice(0, 3).forEach(function (a, i) {
        facts.push(
          '<div class="fact"><span class="fact-key">' + (i === 0 ? 'Address' : '') + '</span><span class="fact-val">' + esc(a.ip) +
          '<small>' + esc(kindLabel(a.kind)) + '</small></span></div>'
        );
      });
    } else {
      facts.push('<div class="fact"><span class="fact-key">Address</span><span class="fact-val">None yet<small>Join Wi-Fi or Tailscale on the projector</small></span></div>');
    }
    facts.push(
      '<div class="fact"><span class="fact-key">HY300 OS</span><span class="fact-val">' + esc(d.appVersion || '—') +
      (d.release ? '<small>Android ' + esc(d.release) + '</small>' : '') + '</span></div>'
    );

    return (
      '<h1 class="title">Look</h1>' +
      '<p class="sub">The light the projector throws, and what it does when left alone.</p>' +
      '<section class="sec"><h2 class="sec-title">Light</h2><div class="themes">' + cards + '</div></section>' +
      '<section class="sec"><h2 class="sec-title">Screensaver</h2>' +
      '<button type="button" class="switch-row" data-cmd="toggleAmbient" role="switch" aria-checked="' + (ambientOn ? 'true' : 'false') + '">' +
      '<span class="switch-text"><span class="switch-label">Ambient mode</span><span class="switch-sub">' + esc(ambientSub) + '</span></span>' +
      '<span class="switch-word">' + (ambientOn ? 'On' : 'Off') + '</span>' +
      '<span class="track" aria-hidden="true"><span class="knob"></span></span>' +
      '</button>' +
      '</section>' +
      '<section class="sec"><h2 class="sec-title">Connection</h2><div class="facts">' + facts.join('') + '</div></section>'
    );
  }

  // ---------------------------------------------------------------- commands

  function isBusy(key) {
    return !!state.busy[key];
  }

  function pressKey(cmd) {
    if (isBusy(cmd)) return Promise.resolve();
    state.busy[cmd] = true;
    var l = launcher();
    var atRoot = !!l && l.route === 'home' && !l.overlay && !l.remoteOverlay && !!state.data && state.data.foreground !== false;
    return sendCommand({ type: cmd }).then(function (r) {
      delete state.busy[cmd];
      if (!r.ok) {
        showToast(r.message, 'error');
      } else {
        if (atRoot) showToast('Already at Home');
        scheduleRefresh(280);
      }
    });
  }

  function launchApp(btn, pkg) {
    var key = 'app:' + pkg;
    if (!pkg || isBusy(key)) return Promise.resolve();
    state.busy[key] = true;
    var meta = btn.querySelector('.row-meta');
    var prev = meta ? meta.textContent : '';
    if (meta) meta.textContent = 'Opening';
    return sendCommand({ type: 'launchApp', pkg: pkg }).then(function (r) {
      delete state.busy[key];
      if (r.ok) {
        var labelEl = btn.querySelector('.row-label');
        var label = labelEl ? labelEl.textContent : 'app';
        showToast('Opening ' + label + ' on the projector');
        setTimeout(function () {
          if (meta && document.body.contains(meta)) meta.textContent = prev;
        }, 1600);
        scheduleRefresh(500);
      } else {
        if (meta) meta.textContent = prev;
        showToast(r.message, 'error');
      }
    });
  }

  function runScene(scene) {
    if (scene === 'apps') {
      switchTab('apps');
      return Promise.resolve();
    }
    var key = 'scene:' + scene;
    if (isBusy(key)) return Promise.resolve();
    state.busy[key] = true;
    var cmd =
      scene === 'mirror'
        ? { type: 'navigate', route: 'mirror' }
        : scene === 'settings'
          ? { type: 'navigate', route: 'settings' }
          : { type: 'openAmbient' };
    if (scene === 'ambient') {
      state.pendingAmbient = 'on';
      state.pendingAmbientAt = Date.now();
      if (state.renderedTab === 'look') renderContent(true);
    }
    return sendCommand(cmd).then(function (r) {
      delete state.busy[key];
      if (r.ok) {
        showToast(
          scene === 'mirror' ? 'Mirror is on the wall' : scene === 'settings' ? 'Settings is on the wall' : 'Ambient mode on'
        );
        scheduleRefresh(280);
      } else {
        if (scene === 'ambient') {
          state.pendingAmbient = null;
          if (state.renderedTab === 'look') renderContent(true);
        }
        showToast(r.message, 'error');
      }
    });
  }

  function setTheme(id) {
    var key = 'theme:' + id;
    if (!id || isBusy(key)) return Promise.resolve();
    state.busy[key] = true;
    state.pendingTheme = id;
    state.pendingThemeAt = Date.now();
    if (state.renderedTab === 'look') renderContent(true);
    return sendCommand({ type: 'setTheme', id: id }).then(function (r) {
      delete state.busy[key];
      if (r.ok) {
        scheduleRefresh(250);
      } else {
        state.pendingTheme = null;
        if (state.renderedTab === 'look') renderContent(true);
        showToast(r.message, 'error');
      }
    });
  }

  function refreshAfterPower(ms) {
    [ms[0], ms[1], ms[2]].forEach(function (t) {
      setTimeout(function () {
        if (!document.hidden) refreshState();
      }, t);
    });
  }

  function confirmPowerOff() {
    if (isBusy('power')) return Promise.resolve();
    state.busy.power = true;
    renderContent(true);
    return sendCommand({ type: 'powerOff' }).then(function (r) {
      delete state.busy.power;
      if (r.ok) {
        state.powerConfirm = false;
        state.pendingPower = 'off';
        state.pendingPowerAt = Date.now();
        showToast('Going to standby');
        refreshAfterPower([400, 1200, 2600]);
        scheduleRefresh(250);
      } else {
        state.powerConfirm = false;
        showToast(r.message, 'error');
      }
      renderContent(true);
    });
  }

  function wakePower() {
    var pi = powerInfo();
    if (!pi.asleep) {
      showToast('The projector is already on.');
      return Promise.resolve();
    }
    if (isBusy('power')) return Promise.resolve();
    state.busy.power = true;
    state.pendingPower = 'on';
    state.pendingPowerAt = Date.now();
    renderContent(true);
    return sendCommand({ type: 'powerOn' }).then(function (r) {
      delete state.busy.power;
      if (r.ok) {
        showToast('Waking the projector');
        refreshAfterPower([700, 1800, 3500]);
        scheduleRefresh(300);
      } else {
        state.pendingPower = null;
        showToast(r.message, 'error');
        scheduleRefresh(250);
      }
      renderContent(true);
    });
  }

  function toggleAmbient() {
    if (isBusy('ambient')) return Promise.resolve();
    state.busy.ambient = true;
    var l = launcher();
    var on = state.pendingAmbient !== null ? state.pendingAmbient === 'on' : !!l && l.route === 'ambient';
    var next = !on;
    state.pendingAmbient = next ? 'on' : 'off';
    state.pendingAmbientAt = Date.now();
    if (state.renderedTab === 'look') renderContent(true);
    return sendCommand({ type: next ? 'openAmbient' : 'home' }).then(function (r) {
      delete state.busy.ambient;
      if (r.ok) {
        showToast(next ? 'Ambient mode on' : 'Ambient mode off');
        scheduleRefresh(280);
      } else {
        state.pendingAmbient = null;
        if (state.renderedTab === 'look') renderContent(true);
        showToast(r.message, 'error');
      }
    });
  }

  // ---------------------------------------------------------------- events

  function handleAction(action, target) {
    if (action === 'retry') return retryState();
    if (action === 'missing-app') {
      var name = (target && target.dataset && target.dataset.label) || 'That app';
      showToast(name + " isn't installed on the projector.", 'error');
      return;
    }
    if (action === 'pick-photo' || action === 'choose-another') {
      var inp = $('#photo-input');
      if (inp) inp.click();
      return;
    }
    if (action === 'upload-photo') return uploadPhoto();
    if (action === 'show-announce') return submitAnnounce();
    if (action === 'submit-link') return submitLink();
    if (action === 'power-shutoff') {
      var pi = powerInfo();
      if (pi.asleep) {
        showToast('The projector is already asleep.');
        return;
      }
      if (!pi.canShutOff) {
        showToast("Power control isn't set up on the projector yet. Run the HY300 installer on your Mac.", 'error');
        return;
      }
      state.powerConfirm = true;
      renderContent(true);
      var confirmEl = $('.power-confirm');
      if (confirmEl && confirmEl.scrollIntoView) confirmEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (action === 'power-cancel') {
      state.powerConfirm = false;
      renderContent(true);
      var secEl = $('#power-sec');
      if (secEl && secEl.scrollIntoView) secEl.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (action === 'power-confirm-off') return confirmPowerOff();
    if (action === 'power-on') return wakePower();
    if (action === 'clear-search') {
      state.appsQuery = '';
      var q = $('#apps-q');
      if (q) {
        q.value = '';
        q.focus();
      }
      renderAppsList();
      return;
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-tab], [data-action], [data-cmd]') : null;
    if (!t) return;
    if (t.dataset.tab) {
      switchTab(t.dataset.tab);
      return;
    }
    if (t.dataset.action) {
      handleAction(t.dataset.action, t);
      return;
    }
    var cmd = t.dataset.cmd;
    if (cmd === 'home' || cmd === 'back') pressKey(cmd);
    else if (cmd === 'openApp') launchApp(t, t.dataset.pkg);
    else if (cmd === 'scene') runScene(t.dataset.scene);
    else if (cmd === 'setTheme') setTheme(t.dataset.theme);
    else if (cmd === 'toggleAmbient') toggleAmbient();
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'apps-q') {
      state.appsQuery = t.value;
      renderAppsList();
    } else if (t.id === 'announce-text') {
      state.push.text = t.value;
      updatePushUi();
    } else if (t.id === 'link-url') {
      state.push.link = t.value;
      updatePushUi();
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'photo-input') onFileChosen(e);
  });

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (e.key === 'Enter' && t.id === 'link-url') {
      e.preventDefault();
      submitLink();
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && t.id === 'announce-text') {
      e.preventDefault();
      submitAnnounce();
    }
  });

  // ---------------------------------------------------------------- boot

  document.body.insertAdjacentHTML('beforeend', '<div id="toast" class="toast" role="status" aria-live="polite"></div>');

  if (!TOKEN) {
    render();
  } else {
    renderBoot();
    refreshState();
  }

  clearInterval(clockTimer);
  clockTimer = setInterval(updateClock, 20000);
  setInterval(function () {
    if (!document.hidden && state.token && state.phase !== 'invalid') refreshState();
  }, 5000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.token) refreshState();
  });
})();
