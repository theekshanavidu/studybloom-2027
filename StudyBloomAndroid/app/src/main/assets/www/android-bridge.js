'use strict';
(() => {
  const HAS_ANDROID = typeof window.AndroidBridge !== 'undefined';
  if (!HAS_ANDROID) return;

  let syncTimer = null;

  function buildAndroidPayload() {
    if (typeof session === 'undefined' || !session) return null;
    const sl = getSLClock();
    const weeks = Array.from({ length: 31 }, (_, i) => {
      const ow = typeof getWeekPlan === 'function' ? getWeekPlan(i) : (PLAN.ourWeeks[topicWeek(i)] || PLAN.ourWeeks[0]);
      return {
        id: ow.id || ('W' + (i + 1)),
        mp: ow.mp || '',
        ma: ow.ma || '',
        p: ow.p || '',
        c: ow.c || '',
        sp: ow.sp || ''
      };
    });
    return {
      profile: session.id,
      profileName: people[session.id] || session.id,
      sleepCfg: getSleepCfg(),
      gymCfg: getGymCfg(),
      weekSched: getWeekSched(),
      rampStage: getRampStage(w),
      weeks,
      counts: {
        dueReviews: allReviews().filter(a => a.late).length,
        openErrors: entries('error').filter(x => !db.ticks[x.key]).length,
        habitsDone: habitCount(sl.clampedDayIndex),
        minutesDone: num(db.times[sl.realW + '-' + sl.realD]?.done),
        openRecsThisWeek: assigned(sl.realW).filter(r => !r.finished).length,
        daysLeft: sl.daysLeft
      }
    };
  }

  function syncAndroidAlarms(immediate = false) {
    if (!session) return;
    clearTimeout(syncTimer);
    const run = () => {
      try {
        if (typeof window.AndroidBridge.syncFirestoreDb === 'function') {
          window.AndroidBridge.syncFirestoreDb(session.id, people[session.id] || session.id, JSON.stringify(db));
        } else {
          const payload = buildAndroidPayload();
          if (payload) window.AndroidBridge.syncSchedule(JSON.stringify(payload));
        }
      } catch (e) {
        console.warn('Android sync error', e);
      }
    };
    if (immediate) run();
    else syncTimer = setTimeout(run, 250);
  }
  window.syncAndroidAlarms = syncAndroidAlarms;

  function getStatusSafe() {
    try {
      return JSON.parse(window.AndroidBridge.getAlarmStatusJson() || '{}');
    } catch {
      return {};
    }
  }

  function ensureToolbarButton() {
    const toolsBar = document.querySelector('.toptools');
    if (!toolsBar || document.getElementById('android-alarms-btn')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'android-alarms-btn';
    b.className = 'android-tool-btn';
    b.dataset.action = 'androidAlarms';
    b.setAttribute('aria-label', 'Auto Alarms and Notifications');
    b.innerHTML = '🔔 <span>Alarms</span>';
    const themeBtn = document.getElementById('theme');
    if (themeBtn) toolsBar.insertBefore(b, themeBtn);
    else toolsBar.appendChild(b);
  }

  function updateToolbarBadge() {
    const b = document.getElementById('android-alarms-btn');
    if (!b) return;
    const st = getStatusSafe();
    const missing = !st.notifGranted || !st.exactAlarmGranted;
    b.classList.toggle('needs-perm', missing);
    b.title = missing ? 'Alarms permissions සකස් කරන්න' : ('ඊළඟ Alarm: ' + (st.nextWakeLabel || 'සක්‍රියයි'));
  }

  function injectSleepCardStrip() {
    if (route !== 'week') return;
    const sec = document.getElementById('sec-sleep');
    if (!sec || sec.querySelector('.android-bar')) return;
    const st = getStatusSafe();
    const permsOk = st.notifGranted && st.exactAlarmGranted;
    const bar = document.createElement('div');
    bar.className = 'android-bar' + (permsOk ? '' : ' warn');
    const nextTxt = st.nextWakeLabel ? ('⏰ ඊළඟ Alarm: <b>' + esc(st.nextWakeLabel) + '</b>') : '⏰ Auto Alarm සූදානම්';
    const countTxt = Number.isFinite(st.scheduledCount) ? (' · Alerts ' + st.scheduledCount + 'ක් auto') : '';
    const permNote = permsOk ? '' : ' <span class="android-warn-badge">⚠️ Permissions අවශ්‍යයි</span>';
    bar.innerHTML =
      '<div class="android-bar-info">' +
        '<div><strong>📱 Android Auto Alarm &amp; Notifications (v' + esc(st.versionName || '1.0.0') + ')</strong>' + permNote + '</div>' +
        '<div class="sm">' + nextTxt + countTxt + '</div>' +
      '</div>' +
      '<div class="android-bar-actions">' +
        btn('androidAlarms', '⚙️ Settings', 'border') +
        btn('androidTestNotif', '🔔 Test', 'border') +
        btn('androidTestAlarm', '⏰ Alarm (5s)', 'primary') +
      '</div>';
    sec.appendChild(bar);
  }

  function openAndroidAlarmModal() {
    syncAndroidAlarms(true);
    const st = getStatusSafe();
    const cats = st.categories || {};
    const permRow = (ok, title, desc, action, btnLabel) =>
      '<div class="perm-item ' + (ok ? 'ok' : 'missing') + '">' +
        '<div><strong>' + (ok ? '✅ ' : '⚠️ ') + title + '</strong><div class="sm">' + desc + '</div></div>' +
        (ok ? '<span class="pill">OK</span>' : btn(action, btnLabel, 'primary')) +
      '</div>';
    const catRow = (key, label, desc) =>
      '<label class="todo android-cat-row">' +
        '<input type="checkbox" data-android-cat="' + key + '" ' + (cats[key] !== false ? 'checked' : '') + '>' +
        '<span><b>' + label + '</b><br><small>' + desc + '</small></span>' +
      '</label>';
    const upcoming = Array.isArray(st.upcoming) ? st.upcoming : [];
    const upcomingHtml = upcoming.length
      ? '<div class="upcoming-list">' + upcoming.map(ev =>
          '<div class="upcoming-row ' + esc(ev.category || '') + (ev.isAlarm ? ' is-alarm' : '') + '">' +
            '<span class="up-time">' + esc(ev.dayLabel || '') + '<br><b>' + esc(ev.timeLabel || '') + '</b></span>' +
            '<div class="up-body"><strong>' + esc(ev.title || '') + '</strong><small>' + esc(ev.body || '') + '</small></div>' +
          '</div>'
        ).join('') + '</div>'
      : '<p class="empty">දැනට schedule වුණු alarms නැහැ. "නැවත Schedule කරන්න" ඔබන්න.</p>';

    modal('📱 Auto Alarms &amp; Notifications (v' + esc(st.versionName || '1.0.0') + ')',
      '<div class="stack" id="android-alarm-modal">' +
        '<p class="tip">Profile: <b>' + esc(st.profileName || people[session?.id] || 'StudyBloom') + '</b> · Scheduled Alerts: <b>' + (st.scheduledCount || 0) + '</b> · ඊළඟ Alarm: <b>' + esc(st.nextWakeLabel || '—') + '</b></p>' +
        '<div class="subline"><h3>1. Phone Permissions</h3><div class="perm-grid">' +
          permRow(!!st.notifGranted, 'Notifications', 'සෑම පාඩම් වාරයක්, Gym, පන්ති හා නින්ද Alert එකක්ම එන්න.', 'androidReqNotif', 'Allow') +
          permRow(!!st.exactAlarmGranted, 'Exact Wake-Up Alarms', 'හරියටම වෙලාවට Auto Alarm එක වදින්න (Android 12+).', 'androidReqExact', 'Enable') +
          permRow(!!st.batteryUnrestricted, 'Unrestricted Battery', 'Phone එක sleep වුණත් Alarm එක miss නොවෙන්න.', 'androidReqBattery', 'Allow') +
        '</div></div>' +
        '<div class="subline"><h3>2. Notification &amp; Alarm වර්ග</h3>' +
          catRow('wakeup', '⏰ උදේ නැගිටින Auto Alarm', 'සද්දෙට වදින Full-Screen Alarm (Dismiss + 5m Snooze)') +
          catRow('departure', '🏋️🏫 Gym සහ පන්ති පිටත්වීමේ Alerts', 'උදේ 6:00 Gym / පන්ති වලට වි. 10කට කලින් &amp; පටන් ගද්දී') +
          catRow('blocks', '📚 උදේ / දවල් / රෑ පාඩම් වාර', 'ඒ සතියේ Pure / Applied / Physics / Chemistry පාඩමත් එක්ක') +
          catRow('breaks_habits', '☕ විවේක, රෑ පුරුදු 4, Revision &amp; ඉරිදා Review', 'කෑම/විවේක, 1-3-7-21 revision &amp; වැරදි පොත check-in') +
          catRow('bedtime', '🌙 රෑ නිදාගන්න වෙලාව (6h) &amp; හෙට Alarm', 'වි. 15කට කලින් wind-down + නින්දට වෙලාවේදී හෙට alarm දැනුම්දීම') +
        '</div>' +
        '<div class="row">' +
          btn('androidTestAlarm', '⏰ Alarm Test (5s)', 'primary grow') +
          btn('androidTestNotif', '🔔 Notification Test', 'border grow') +
          btn('androidFbSync', '☁️ Firebase Sync', 'tinted') +
          btn('androidResched', '🔄 Reschedule', 'border') +
        '</div>' +
        '<div class="subline"><h3>3. ඊළඟට Auto එන්න තියෙන Alarms &amp; Notifications</h3>' + upcomingHtml + '</div>' +
      '</div>'
    );
  }

  // Hook existing functions cleanly
  if (typeof switchTo === 'function') {
    const _switchTo = switchTo;
    window.switchTo = function (id) {
      _switchTo(id);
      syncAndroidAlarms(true);
      updateToolbarBadge();
    };
  }
  if (typeof persist === 'function') {
    const _persist = persist;
    window.persist = function () {
      _persist();
      syncAndroidAlarms(false);
    };
  }
  if (typeof receive === 'function') {
    const _receive = receive;
    window.receive = function (p, value) {
      _receive(p, value);
      if (p === session) syncAndroidAlarms(false);
    };
  }
  if (typeof paintTools === 'function') {
    const _paintTools = paintTools;
    window.paintTools = function () {
      _paintTools();
      try { window.AndroidBridge.setDarkMode(extra('mode') === 'dark'); } catch { }
    };
  }
  if (typeof render === 'function') {
    const _render = render;
    window.render = function () {
      _render();
      ensureToolbarButton();
      injectSleepCardStrip();
      updateToolbarBadge();
    };
  }
  window.exportFile = function () {
    if (!session) return;
    try {
      window.AndroidBridge.exportBackup('StudyBloom-' + people[session.id] + '-Backup.json', JSON.stringify({ ...db, owner: session.id }));
    } catch {
      toast('Backup සුරැකීමේදී ගැටලුවක්.');
    }
  };
  window.print = function () {
    try { window.AndroidBridge.printPage(); } catch { }
  };

  // Expose callbacks for native Android Activity
  window.onAndroidStatusChanged = function () {
    updateToolbarBadge();
    if (dialog.open && document.getElementById('android-alarm-modal')) openAndroidAlarmModal();
    else if (typeof session !== 'undefined' && session) {
      const old = document.querySelector('#sec-sleep .android-bar');
      if (old) old.remove();
      injectSleepCardStrip();
    }
  };

  window.onAndroidNavigate = function (target) {
    if (typeof session === 'undefined' || !session) return;
    if (target === 'timer') {
      if (typeof clockDialog === 'function') clockDialog();
      return;
    }
    if (target === 'alarms') {
      openAndroidAlarmModal();
      return;
    }
    if (target === 'revision') {
      activeTool = 'revise';
      location.hash = 'tools';
      return;
    }
    if (target === 'mistakes') {
      activeTool = 'mistakes';
      location.hash = 'tools';
      return;
    }
    if (target === 'sunday') {
      activeTool = 'sunday';
      location.hash = 'tools';
      return;
    }
    const sl = getSLClock();
    w = sl.realW;
    day = sl.realD;
    location.hash = 'week';
    render();
  };

  // Handle native UI button clicks & category toggles
  document.addEventListener('click', e => {
    const tap = e.target.closest('[data-action]');
    if (!tap || !session) return;
    const act = tap.dataset.action;
    if (act === 'androidAlarms') openAndroidAlarmModal();
    else if (act === 'androidTestAlarm') {
      try {
        window.AndroidBridge.triggerTestAlarm(5);
        toast('⏰ තත්පර 5කින් Test Alarm එක වදිනවා!');
      } catch { }
    } else if (act === 'androidTestNotif') {
      try {
        window.AndroidBridge.triggerTestNotification();
        toast('🔔 Test Notification එක යැවුවා!');
      } catch { }
    } else if (act === 'androidResched') {
      syncAndroidAlarms(true);
      toast('🔄 සියලු Alarms & Notifications නැවත සකස් කළා!');
      setTimeout(openAndroidAlarmModal, 150);
    } else if (act === 'androidFbSync') {
      try {
        if (typeof window.AndroidBridge.forceFirebaseAlarmSync === 'function') {
          window.AndroidBridge.forceFirebaseAlarmSync();
          toast('☁️ Firebase Firestore දත්ත වලින් Alarms sync කරමින්...');
        } else {
          syncAndroidAlarms(true);
        }
      } catch { }
      setTimeout(openAndroidAlarmModal, 600);
    } else if (act === 'androidReqNotif') {
      try { window.AndroidBridge.requestNotificationPermission(); } catch { }
    } else if (act === 'androidReqExact') {
      try { window.AndroidBridge.requestExactAlarmPermission(); } catch { }
    } else if (act === 'androidReqBattery') {
      try { window.AndroidBridge.requestBatteryUnrestricted(); } catch { }
    }
  });

  document.addEventListener('change', e => {
    const cat = e.target.dataset?.androidCat;
    if (!cat) return;
    try {
      window.AndroidBridge.setCategoryEnabled(cat, !!e.target.checked);
      toast(e.target.checked ? 'සක්‍රිය කළා.' : 'අක්‍රිය කළා.');
      setTimeout(() => {
        if (dialog.open && document.getElementById('android-alarm-modal')) openAndroidAlarmModal();
        updateToolbarBadge();
      }, 150);
    } catch { }
  });

  ensureToolbarButton();
  // Auto-open last active Android profile? Wait for user unless Activity already sent profile info
  try {
    const last = window.AndroidBridge.getLastProfile();
    if (last && Object.hasOwn(people, last) && !session) {
      // Keep profile selector visible if user tapped switch, otherwise auto-login seamlessly
      window.switchTo(last);
    }
  } catch { }
})();
