/*
 * גשר – האפליקציה: מסך הוותיק ומסך המתנדב.
 */
{
  'use strict';

  const G = window.GesherGuides;
  const M = window.GesherMatcher;
  const S = window.GesherScam;
  const SV = window.GesherServices;
  const Store = window.GesherStore;
  const U = window.GesherUtil;
  const { AI, Voice, Dict, Files } = SV;

  /* ---------- כלים קטנים ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
  const now = () => Date.now();
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const parseDay = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const daysSince = s => Math.max(0, Math.round((parseDay(today()) - parseDay(s)) / 864e5));
  const fmtDate = s => { const d = parseDay(s); return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`; };
  const clock = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const minsSince = t => Math.max(0, Math.floor((now() - t) / 60000));
  const fmtMin = m => { m = Math.round(Number(m) || 0); const h = Math.floor(m / 60); return h ? `${h}:${pad(m % 60)} שע׳` : `${m} דק׳`; };
  const waitText = t => { const m = minsSince(t); return m < 1 ? 'פחות מדקה' : m < 60 ? `${m} דק׳` : `${Math.floor(m / 60)} שע׳ ${m % 60} דק׳`; };
  const icon = id => `<svg class="ic"><use href="#${id}"/></svg>`;
  const STATUSES = ['open', 'taken', 'done', 'cancelled'];
  const statusOf = r => STATUSES.includes(r.status) ? r.status : 'open';
  const STATUS_LABEL = { open: 'ממתינה', taken: 'בטיפול', done: 'הסתיימה', cancelled: 'בוטלה' };
  const PHONE_LABEL = { android: 'אנדרואיד', iphone: 'אייפון' };
  const CODES = ['תפוז', 'חמנייה', 'רימון', 'זית', 'שקד', 'ענן', 'פרפר', 'דבש', 'לימון', 'גפן', 'תאנה', 'אלון', 'כוכב', 'דקל', 'צדף', 'קשת'];

  const LS = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  };
  const SS = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };
  const SKEY = 'gesher.settings.v1';
  const CKEY = 'gesher.chat.v1';
  const FKEY = 'gesher.flow.v1';

  /* ---------- הגדרות ---------- */
  const TEAM = ['נועם', 'יונתן ל.', 'אורן', 'בן', 'יונתן מ.', 'מתן ס.', 'מתן מ.', 'עידו', 'אורי'];
  const SHARED_KEYS = ['name', 'seniorId', 'size', 'phone', 'autoRead', 'team'];
  const settings = Object.assign(
    { name: 'רחל', seniorId: '', size: 'l', phone: '', autoRead: false, me: TEAM[0], team: TEAM.slice() },
    LS.get(SKEY, {})
  );
  if (!Array.isArray(settings.team) || !settings.team.length) settings.team = TEAM.slice();
  // כל לשונית יכולה להיות מתנדב/ת אחר/ת (למשל שני מתנדבים בהדגמה), אז "אני" נשמר ללשונית.
  settings.me = SS.get('gesher.me') || settings.me || TEAM[0];

  /** שומר רק את המפתחות ששונו, כדי לא לדרוס שינויים מלשונית אחרת. */
  function saveSettings(...keys) {
    const cur = LS.get(SKEY, {});
    for (const k of keys) cur[k] = settings[k];
    LS.set(SKEY, cur);
    if (keys.includes('me')) SS.set('gesher.me', settings.me);
  }
  if (!settings.seniorId) { settings.seniorId = Store.uid(); saveSettings('seniorId'); }

  /* ---------- הודעות קטנות ---------- */
  let toastTimer = 0;
  function toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3800);
  }
  Store.onError = () => toast('לא הצלחנו לשמור. בדקו את החיבור או את ההרשאות.');

  function confirmBox(text) {
    const d = $('#confirm');
    $('#confirmText').textContent = text;
    return new Promise(res => {
      d.onclose = () => res(d.returnValue === 'yes');
      try { d.returnValue = ''; d.showModal(); } catch (e) { res(false); }
    });
  }

  function logEvent(type, extra) {
    Store.put('events', Object.assign({ id: Store.uid(), type, seniorId: settings.seniorId, senior: settings.name, t: now() }, extra || {}));
  }

  /* =====================================================================
   * מסך הוותיק
   * ===================================================================== */
  /** מה שנשמר בדפדפן עלול להיות ישן או שבור: מסננים לפני שמשתמשים. */
  function sanitizeChat(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter(x => x && typeof x === 'object' && x.id && typeof x.kind === 'string')
      .filter(x => x.kind !== 'scam' || (x.res && Array.isArray(x.res.signs) && S.HEADLINE[x.res.verdict]))
      .filter(x => x.kind !== 'choices' || Array.isArray(x.options))
      .map(x => (x.kind === 'scam' && x.aiPending && !aiWaiting.has(x.id)) ? Object.assign({}, x, { aiPending: false }) : x);
  }
  let reshow = false;
  function sanitizeFlow(f, list) {
    if (!f || typeof f !== 'object') return null;
    const g = G.byId(f.guideId);
    if (!g || !(Number.isInteger(f.step) && f.step >= 0 && f.step < g.steps.length)) return null;   // המדריך השתנה מאז
    if (!f.id) f.id = Store.uid();
    if (f.cur && !list.some(x => x.id === f.cur)) { f.cur = null; reshow = true; }
    return f;
  }

  const aiWaiting = new Set();
  let chat = sanitizeChat(LS.get(CKEY, []));
  let flow = sanitizeFlow(LS.get(FKEY, null), chat);
  let thinking = 0;
  let lastCount = 0;
  let epoch = 0;
  /** כל פעולה של הוותיק מקדמת את המונה; תשובה איטית מה-AI שמגיעה אחרי פעולה חדשה נזרקת. */
  const bump = () => ++epoch;

  function saveChat() {
    if (chat.length > 80) chat = chat.slice(-80);
    LS.set(CKEY, chat);
    LS.set(FKEY, flow);
  }

  /** מחליף HTML רק אם השתנה, ומחזיר את הפוקוס לאותו כפתור. */
  const FOCUS_ATTRS = ['data-act', 'data-id', 'data-arg', 'data-i', 'data-req', 'data-take', 'data-del', 'data-check', 'data-live'];
  function setHTML(el, html) {
    if (el._html === html) return false;
    const a = document.activeElement;
    let key = null;
    if (a && a !== el && el.contains(a)) {
      const parts = FOCUS_ATTRS.filter(x => a.hasAttribute(x)).map(x => `[${x}="${CSS.escape(a.getAttribute(x))}"]`);
      if (parts.length) key = a.tagName.toLowerCase() + parts.join('');
    }
    el.innerHTML = html;
    el._html = html;
    if (key) { const n = el.querySelector(key); if (n) n.focus({ preventScroll: true }); }
    return true;
  }
  function announce(id, text) {
    const el = $(id);
    if (!text) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = String(text).slice(0, 400); }, 30);
  }
  function push(item) {
    item.id = item.id || Store.uid();
    item.t = item.t || now();
    chat.push(item);
    saveChat();
    renderChat(true);
    return item;
  }
  const say = text => push({ from: 'bot', kind: 'text', text });
  const phoneOf = () => settings.phone || (flow && flow.phone) || 'android';

  const myReqs = () => Store.state.requests.filter(r => r.seniorId === settings.seniorId);
  const activeReq = () => myReqs()
    .filter(r => ['open', 'taken'].includes(statusOf(r)))
    .sort((a, b) => b.createdAt - a.createdAt)[0] || null;

  /** השיחה המלאה: הודעות העוזר + סטטוס הבקשות + הודעות מהתלמיד/ה, לפי זמן. */
  function chatItems() {
    const items = chat.slice();
    const mine = myReqs();
    const ids = new Set(mine.map(r => r.id));
    for (const r of mine) {
      items.push({ id: 'ro-' + r.id, t: r.createdAt, from: 'sys', kind: 'req-open', r });
      if (r.takenAt) items.push({ id: 'rt-' + r.id, t: r.takenAt, from: 'sys', kind: 'req-taken', r });
      if (r.doneAt) items.push({ id: 'rd-' + r.id, t: r.doneAt, from: 'sys', kind: 'req-done', r });
    }
    for (const m of Store.state.messages) {
      if (ids.has(m.reqId)) items.push({ id: 'm-' + m.id, t: m.t, from: m.who === 'senior' ? 'me' : 'vol', kind: 'text', text: m.text, name: m.name });
    }
    return items.sort((a, b) => (a.t || 0) - (b.t || 0));
  }

  const sayBtn = id => Voice.available()
    ? `<button class="say" type="button" data-act="speak" data-id="${esc(id)}">${icon(speakingId === id ? 'i-stop' : 'i-speaker')}${speakingId === id ? 'עצירה' : 'הקראה'}</button>`
    : '';
  const guideChips = () => G.GUIDES.map(g => `<button class="chip" type="button" data-act="guide" data-arg="${g.id}">${esc(g.title)}</button>`).join('');

  function itemHTML(it) {
    switch (it.kind) {
      case 'home':
        return `<div class="msg bot"><p>שלום ${esc(settings.name)}! אני העוזר של גשר. כתבו או אמרו לי מה רוצים לעשות, או בחרו כאן:</p>
          <div class="tiles">${G.GUIDES.map(g => `<button class="tile" type="button" data-act="guide" data-arg="${g.id}">${icon(g.icon)}${esc(g.title)}<small>${esc(g.sub)}</small></button>`).join('')}</div>
          ${sayBtn(it.id)}</div>`;
      case 'more':
        return `<div class="msg bot"><p>${esc(it.text || 'במה עוד אפשר לעזור?')}</p><div class="chips">${guideChips()}</div></div>`;
      case 'text':
        if (it.from === 'me') return `<div class="msg me"><p>${esc(it.text)}</p></div>`;
        if (it.from === 'vol') return `<div class="msg vol"><span class="who">${esc(it.name)} · תלמיד/ה מתנדב/ת</span><p>${esc(it.text)}</p>${sayBtn(it.id)}</div>`;
        return `<div class="msg bot"><p>${esc(it.text)}</p>${sayBtn(it.id)}</div>`;
      case 'choices':
        return `<div class="msg bot"><p>${esc(it.text)}</p>${it.used
          ? `<p class="res">${icon('i-check')}${esc((it.options[it.picked] || {}).label)}</p>`
          : staleChoice(it) ? '<p class="res">ההדרכה הזאת כבר הסתיימה.</p>'
          : `<div class="chips">${it.options.map((o, i) => `<button class="chip ${o.cls || ''}" type="button" data-act="choice" data-id="${esc(it.id)}" data-i="${i}">${esc(o.label)}</button>`).join('')}</div>`}</div>`;
      case 'step': return stepHTML(it);
      case 'done': {
        const g = G.byId(it.guideId) || { title: '' };
        return `<div class="msg done"><h3>${icon('i-check')}${it.alone ? `כל הכבוד, ${esc(settings.name)}!` : 'סיימנו!'}</h3>
          <p>${it.alone ? 'עשיתם את זה לבד' : 'עשינו את זה'}: ${esc(g.title)}.</p><p>רוצים לעשות עוד משהו?</p><div class="chips">${guideChips()}</div></div>`;
      }
      case 'scam': return scamHTML(it);
      case 'req-open':
        return `<div class="msg sys"><p>שלחנו את הבקשה לתלמידים המתנדבים. מי שיתפנה יכתוב לכם כאן.</p>
          <p>מילת הקוד שלכם: <span class="code">${esc(it.r.code)}</span>. אם מתקשרים אליכם בשם גשר, התלמיד/ה יגידו אותה. מי שלא אומר אותה, הוא לא מגשר: מנתקים.</p></div>`;
      case 'req-taken':
        return `<div class="msg sys taken"><p><b>${esc(it.r.volunteer)}</b> מצוות גשר מחובר/ת אליכם עכשיו.</p></div>`;
      case 'req-done':
        return `<div class="msg sys"><p>${statusOf(it.r) === 'cancelled' ? 'ביטלתם את הבקשה.' : `השיחה עם ${esc(it.r.volunteer)} הסתיימה. אפשר תמיד לפנות שוב.`}</p></div>`;
      default: return '';
    }
  }

  const staleChoice = it => !!it.flowId && (!flow || flow.id !== it.flowId);

  function stepHTML(it) {
    const g = G.byId(it.guideId);
    if (!g) return '';
    const live = flow && flow.cur === it.id;
    const dots = Array.from({ length: it.total }, (_, i) => `<i class="${i <= it.step ? 'on' : ''}"></i>`).join('');
    const res = { ok: 'הצלחתם', fail: 'לא הצליח הפעם', stop: 'עצרנו כאן' }[it.res];
    return `<div class="msg bot step ${live ? '' : 'past'}">
      <div class="lbl"><span>${esc(g.title)} · שלב ${it.step + 1} מתוך ${it.total}</span><span class="prog">${dots}</span></div>
      ${it.retry && it.tip ? `<p class="tip"><b>ננסה ככה:</b> ${esc(it.tip)}</p>` : ''}
      <p class="txt">${esc(it.text)}</p>
      ${live ? `<div class="acts">
          <button class="big ok" type="button" data-act="ok">${icon('i-check')}הצלחתי</button>
          <button class="big" type="button" data-act="fail">לא הצלחתי</button>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">${sayBtn(it.id)}<button class="stopflow" type="button" data-act="stop">להפסיק את ההדרכה</button></div>`
        : res ? `<p class="res">${it.res === 'ok' ? icon('i-check') : ''}${res}</p>` : ''}
    </div>`;
  }

  const aiReasons = it => U.safeReasons(it.ai, it.res.verdict, S.LEVEL);
  function finalVerdict(it) {
    const a = it.res.verdict;
    const b = it.ai && it.ai.verdict;
    return b && S.LEVEL[b] > S.LEVEL[a] ? b : a;
  }
  function scamHTML(it) {
    const v = finalVerdict(it);
    const ic = v === 'clear' ? 'i-shield' : 'i-alert';
    const signs = it.res.signs.map(s => `<li><b>${esc(s.title)}</b><span>${esc(s.why)}</span></li>`).join('');
    const ai = it.aiPending
      ? `<div class="ai"><b>העוזר החכם בודק גם...</b></div>`
      : aiReasons(it).length
        ? `<div class="ai"><b>העוזר החכם הוסיף:</b><ul>${aiReasons(it).map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`
        : '';
    return `<div class="msg verdict ${v}">
      <header>${icon(ic)}${esc(S.HEADLINE[v])}</header>
      <div class="body">
        <p class="quote">${esc(it.quote)}</p>
        ${signs ? `<h4>מה מצאנו:</h4><ul>${signs}</ul>` : ''}
        ${ai}
        <h4>מה עושים עכשיו:</h4>
        <ul>${S.ADVICE[v].map(a => `<li>${esc(a)}</li>`).join('')}</ul>
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-top:8px">${sayBtn(it.id)}
          <button class="chip vol" type="button" data-act="human-scam" data-id="${esc(it.id)}">לשאול תלמיד/ה</button></div>
      </div>
    </div>`;
  }

  function itemSpeech(it) {
    switch (it.kind) {
      case 'home': return `שלום ${settings.name}. אני העוזר של גשר. כתבו או אמרו לי מה רוצים לעשות. אפשר גם לבחור: ${G.GUIDES.map(g => g.title).join(', ')}.`;
      case 'step': return `שלב ${it.step + 1} מתוך ${it.total}. ${it.retry && it.tip ? it.tip + '. ' : ''}${it.text}`;
      case 'scam': {
        const v = finalVerdict(it);
        return [S.HEADLINE[v] + '.'].concat(it.res.signs.map(s => s.title + '.'), aiReasons(it), ['מה עושים עכשיו:'], S.ADVICE[v]).join(' ');
      }
      case 'req-open': return `שלחנו את הבקשה לתלמידים המתנדבים. מילת הקוד שלכם: ${it.r.code}.`;
      case 'req-taken': return `${it.r.volunteer} מצוות גשר מחובר/ת אליכם עכשיו.`;
      case 'req-done': return statusOf(it.r) === 'cancelled' ? 'ביטלתם את הבקשה.' : `השיחה עם ${it.r.volunteer} הסתיימה.`;
      case 'done': return it.alone ? `כל הכבוד ${settings.name}! עשיתם את זה לבד.` : 'סיימנו!';
      case 'more': case 'choices': return [it.text].concat(it.used || staleChoice(it) ? [] : (it.options || []).map(o => o.label)).join('. ');
      default: return it.text || '';
    }
  }

  function renderChat(force) {
    const el = $('#sChat');
    const items = chatItems();
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    const grew = items.length > lastCount;
    const changed = setHTML(el, items.map(itemHTML).join('') +
      (thinking > 0 ? '<div class="msg bot typing" aria-label="העוזר חושב"><i></i><i></i><i></i></div>' : ''));
    if (grew && lastCount > 0) {
      const last = items[items.length - 1];
      if (last && last.from !== 'me') announce('#sAnnounce', itemSpeech(last));
    }
    if (!changed) { lastCount = items.length; return; }
    if (force || grew) {
      // הודעה ארוכה (תפריט, תוצאת בדיקה): מראים את ההתחלה שלה, לא את הסוף.
      const last = el.lastElementChild;
      if (last && last.offsetHeight > el.clientHeight * 0.75) el.scrollTop = last.offsetTop - 12;
      else el.scrollTop = el.scrollHeight;
    } else if (near) el.scrollTop = el.scrollHeight;
    lastCount = items.length;
  }

  function renderLive() {
    const r = activeReq();
    const el = $('#sLive');
    const input = $('#sInput');
    if (!r) {
      el.hidden = true;
      input.placeholder = 'כתבו כאן מה רוצים לעשות';
      return;
    }
    el.hidden = false;
    if (statusOf(r) === 'open') {
      setHTML(el, `${icon('i-clock')}<span class="grow">מחכים לתלמיד/ה פנוי/ה · מילת קוד <span class="code">${esc(r.code)}</span></span>
        <button class="btn" type="button" data-live="cancel">ביטול הבקשה</button>`);
      input.placeholder = 'אפשר לכתוב כבר עכשיו לתלמיד/ה';
    } else {
      setHTML(el, `${icon('i-person')}<span class="grow">בשיחה עם <b>${esc(r.volunteer)}</b> · מילת קוד <span class="code">${esc(r.code)}</span></span>`);
      input.placeholder = `כתבו כאן ל${r.volunteer}`;
    }
  }

  /* ---------- הקראה ---------- */
  let speakingId = null;
  Voice.listeners.add(on => {
    if (!on && speakingId) { speakingId = null; renderChat(); }
  });
  function speakItem(id) {
    const it = chatItems().find(x => x.id === id);
    if (!it) return;
    if (speakingId === id) { Voice.stop(); speakingId = null; renderChat(); return; }
    Voice.stop();
    speakingId = id;
    Voice.speak(itemSpeech(it), 0.9);
    renderChat();
  }

  /* ---------- הדרכה צעד אחרי צעד ---------- */
  function startGuide(id) {
    const g = G.byId(id);
    if (!g) return;
    Voice.stop();
    if (flow && flow.cur) markCur('stop');
    flow = { id: Store.uid(), guideId: id, step: 0, fails: 0, escalated: false, cur: null, phone: '' };
    logEvent('guide_start', { guideId: id });
    say(`${g.title}: נעשה את זה יחד, שלב אחרי שלב.${g.intro ? ' ' + g.intro : ''} אחרי כל שלב לחצו "הצלחתי" או "לא הצלחתי".`);
    if (G.hasVariants(g) && !settings.phone) {
      push({ from: 'bot', kind: 'choices', flowId: flow.id, text: 'איזה טלפון יש לכם?', options: [
        { label: 'אנדרואיד (סמסונג, שיאומי ועוד)', act: 'phone', arg: 'android' },
        { label: 'אייפון', act: 'phone', arg: 'iphone' },
        { label: 'לא יודע/ת', act: 'phone', arg: 'unknown' }
      ] });
      return;
    }
    showStep(false);
  }

  function showStep(retry) {
    const g = G.byId(flow.guideId);
    const st = G.stepOf(g, flow.step, phoneOf());
    const id = Store.uid();
    flow.cur = id;
    push({ id, from: 'bot', kind: 'step', guideId: g.id, step: flow.step, total: g.steps.length, text: st.text, tip: retry ? st.tip : '', retry: !!retry });
    if (settings.autoRead) speakItem(id);
  }

  function markCur(res) {
    const it = flow && chat.find(x => x.id === flow.cur);
    if (it) it.res = res;
    if (flow) flow.cur = null;
    saveChat();
  }

  function stepOk() {
    if (!flow) return;
    markCur('ok');
    flow.step++;
    flow.fails = 0;
    if (flow.step >= G.byId(flow.guideId).steps.length) return finish();
    showStep(false);
  }

  function stepFail() {
    if (!flow) return;
    const g = G.byId(flow.guideId);
    const st = G.stepOf(g, flow.step, phoneOf());
    logEvent('step_fail', { guideId: g.id, step: flow.step });
    markCur('fail');
    flow.fails++;
    if (flow.fails === 1 && st.tip) return showStep(true);
    push({ from: 'bot', kind: 'choices', flowId: flow.id, text: 'זה קורה לכולם, וזה בסדר גמור. מה נעשה?', options: [
      { label: 'לנסות שוב את השלב', act: 'repeat' },
      { label: 'לחבר אותי לתלמיד/ה', act: 'human', cls: 'vol' },
      { label: 'להפסיק בינתיים', act: 'stop' }
    ] });
  }

  function finish() {
    const g = G.byId(flow.guideId);
    const alone = !flow.escalated;
    logEvent(alone ? 'guide_done_alone' : 'guide_done_helped', { guideId: g.id });
    flow = null;
    push({ from: 'bot', kind: 'done', guideId: g.id, alone });
    if (settings.autoRead) Voice.speak(alone ? `כל הכבוד ${settings.name}! עשיתם את זה לבד.` : 'סיימנו!', 0.9);
  }

  function stopFlow() {
    if (!flow) return;
    markCur('stop');
    flow = null;
    saveChat();
    push({ from: 'bot', kind: 'more', text: 'בסדר, עצרנו. אפשר לחזור לזה בכל רגע. במה עוד אפשר לעזור?' });
  }

  function pick(id, i) {
    const it = chat.find(x => x.id === id);
    if (!it || it.used) return;
    if (staleChoice(it)) { renderChat(); return; }
    const o = it.options[i];
    if (!o) return;
    it.used = true;
    it.picked = i;
    saveChat();
    renderChat();
    switch (o.act) {
      case 'guide': push({ from: 'me', kind: 'text', text: o.label }); startGuide(o.arg); break;
      case 'phone':
        if (o.arg === 'unknown') {
          if (flow) flow.phone = 'android';
          say('אין בעיה. אם על גב הטלפון יש סמל של תפוח נגוס, זה אייפון. נמשיך לפי אנדרואיד, ואם משהו לא מתאים, לחצו "לא הצלחתי".');
        } else {
          settings.phone = o.arg;
          saveSettings('phone');
          applySettingsUI();
        }
        if (flow) showStep(false);
        break;
      case 'repeat': if (flow) showStep(false); break;
      case 'human': openHuman(o.arg || ''); break;
      case 'scam': openScam(); break;
      case 'scan': runScam(String(o.arg || '')); break;
      case 'stop': stopFlow(); break;
      case 'home': push({ from: 'bot', kind: 'home' }); break;
    }
  }

  /* ---------- הבנת הבקשה ---------- */
  function route(id, text) {
    if (id === 'scam') return openScam();
    if (id === 'human') return openHuman(text && text.length > 12 ? text : '');
    startGuide(id);
  }

  async function ask(text) {
    push({ from: 'me', kind: 'text', text });
    const e = bump();
    const n = M.normalize(text);
    if (/^(תודה|תודה רבה|תנקס)( |$)/.test(n)) return say('בשמחה! אני כאן בכל שעה.');
    if (/^(שלומ|היי|הי|בוקר טוב|ערב טוב|מה נשמע)$/.test(n)) return push({ from: 'bot', kind: 'more', text: `שלום ${settings.name}! במה אפשר לעזור?` });
    if (S.hasLink(text)) {
      say('יש כאן קישור, אז נראה שזו הודעה שקיבלתם. בודק אותה בשבילכם.');
      return runScam(text);
    }
    const m = M.match(text, G.INTENTS);
    if (m.confident) return route(m.top.id, text);

    if (AI.ready()) {
      thinking++; renderChat(true);
      const id = await AI.classify(text, G.INTENTS);
      thinking--; renderChat();
      if (e !== epoch) return;            // הוותיק כבר עשה משהו אחר בינתיים
      if (id) return route(id, text);
    }
    const humanOpt = { label: 'לדבר עם תלמיד/ה', act: 'human', arg: text, cls: 'vol' };
    const opts = m.candidates.filter(c => c.id !== 'human' && c.id !== 'scam')
      .map(c => ({ label: G.intentTitle(c.id), act: 'guide', arg: c.id }));
    if (S.looksLikeMessage(text) || m.candidates.some(c => c.id === 'scam')) {
      return push({ from: 'bot', kind: 'choices', text: 'זו הודעה שקיבלתם ורוצים שאבדוק אותה? או שצריך עזרה במשהו אחר?', options:
        [{ label: 'כן, לבדוק את ההודעה', act: 'scan', arg: text }].concat(opts, [humanOpt]) });
    }
    if (opts.length) {
      return push({ from: 'bot', kind: 'choices', text: 'רק לוודא שהבנתי. התכוונתם לאחד מאלה?', options:
        opts.concat([Object.assign({}, humanOpt, { label: 'משהו אחר: לדבר עם תלמיד/ה' })]) });
    }
    push({ from: 'bot', kind: 'choices', text: 'על זה עוד אין לי מדריך בדוק, ואני לא רוצה לנחש ולבלבל אתכם. רוצים שתלמיד/ה מתנדב/ת יעזרו?', options: [
      Object.assign({}, humanOpt, { label: 'כן, לחבר אותי לתלמיד/ה' }),
      { label: 'לראות במה העוזר יודע לעזור', act: 'home' }
    ] });
  }

  /* ---------- בדיקת הודעה ---------- */
  const EXAMPLES = [
    'דואר ישראל: החבילה שלך מעוכבת במכס. יש להסדיר תשלום של 7.90 ש"ח תוך 24 שעות, אחרת החבילה תוחזר לשולח: https://doar-il-delivery.example/pay',
    'היי אמא, זה המספר החדש שלי, הטלפון נפל ונשבר. אני צריך דחוף להעביר תשלום ואין לי גישה לחשבון. תוכלי להעביר לי 2,400 ש"ח בביט? אחזיר מחר',
    'שלום רחל, תזכורת: התור שלך לד"ר כהן ביום שלישי 10.12 בשעה 09:30. לביטול השיבו "בטל".'
  ];

  async function runScam(text) {
    const res = S.analyze(text);
    const it = push({ from: 'bot', kind: 'scam', quote: text.slice(0, 400), res, ai: null, aiPending: AI.ready() });
    logEvent('scam_check', { verdict: res.verdict });
    if (settings.autoRead) speakItem(it.id);
    if (!AI.ready()) return;
    aiWaiting.add(it.id);
    const op = await AI.scamOpinion(text);
    aiWaiting.delete(it.id);
    const cur = chat.find(x => x.id === it.id);
    if (!cur) return;
    cur.aiPending = false;
    cur.ai = op;
    saveChat();
    renderChat();
  }

  /* ---------- גיליונות ---------- */
  function openSheet(el) {
    $$('.sheet').forEach(s => { s.hidden = s !== el; });
    el.hidden = false;
    const f = el.querySelector('textarea, input[type=text]');
    if (f) setTimeout(() => f.focus(), 40);
  }
  const closeSheets = () => $$('.sheet').forEach(s => { s.hidden = true; });

  function openScam() {
    $('#scamText').value = '';
    openSheet($('#sScamSheet'));
  }

  function openHuman(prefill) {
    if (activeReq()) { toast('כבר יש בקשה פתוחה. התלמיד/ה יכתבו לכם כאן.'); return; }
    let text = prefill || '';
    if (!text && flow) {
      const g = G.byId(flow.guideId);
      text = `נתקעתי ב"${g.title}", בשלב ${flow.step + 1}.`;
    }
    $('#humanText').value = text;
    openSheet($('#sHumanSheet'));
  }

  let sending = false;
  async function sendHuman() {
    if (sending) return;
    if (activeReq()) { closeSheets(); toast('כבר יש בקשה פתוחה. התלמיד/ה יכתבו לכם כאן.'); return; }
    sending = true;
    $('#humanGo').disabled = true;
    try { await createRequest(); } finally { sending = false; $('#humanGo').disabled = false; }
  }
  async function createRequest() {
    bump();
    const topic = ($('#humanText').value.trim() || 'צריך עזרה עם הטלפון').slice(0, 300);
    const g = flow ? G.byId(flow.guideId) : null;
    const st = g ? G.stepOf(g, flow.step, phoneOf()) : null;
    const transcript = chat
      .filter(x => (x.kind === 'text' && x.from !== 'vol') || x.kind === 'step')
      .slice(-10)
      .map(x => ({ w: x.from === 'me' ? 'ותיק' : 'עוזר', s: x.kind === 'step' ? `שלב ${x.step + 1}: ${x.text}` : String(x.text).slice(0, 300) }));
    const used = new Set(Store.state.requests.filter(r => ['open', 'taken'].includes(statusOf(r))).map(r => r.code));
    const free = CODES.filter(c => !used.has(c));
    const pool = free.length ? free : CODES;
    const r = {
      id: Store.uid(), seniorId: settings.seniorId, senior: settings.name, topic,
      guideId: g ? g.id : '', guideTitle: g ? g.title : '', step: g ? flow.step : -1, stepText: st ? st.text : '',
      phone: settings.phone || '', transcript, status: 'open',
      code: pool[Math.floor(Math.random() * pool.length)], createdAt: now()
    };
    closeSheets();
    const ok = await Store.put('requests', r);
    if (!ok) return;
    logEvent('escalated', { guideId: r.guideId });
    if (flow) {
      flow.escalated = true;
      saveChat();
      if (!flow.cur) setTimeout(() => { if (flow && !flow.cur) showStep(false); }, 50);
    }
  }

  /* ---------- הכתבה ---------- */
  let dictBase = '';
  Dict.init({
    partial: t => { $('#sInput').value = (dictBase + ' ' + t).trim(); },
    final: t => { dictBase = (dictBase + ' ' + t).trim(); $('#sInput').value = dictBase; },
    state: on => {
      const b = $('#sMic');
      b.hidden = !Dict.available();
      b.classList.toggle('on', on);
      b.setAttribute('aria-label', on ? 'להפסיק להקליט' : 'לדבר במקום להקליד');
      b.setAttribute('aria-pressed', String(on));
    },
    error: kind => toast(kind === 'denied' ? 'אין גישה למיקרופון. אפשר להקליד.' : 'ההקלטה לא הצליחה. נסו שוב או הקלידו.')
  });

  /* ---------- הגדרות הוותיק ---------- */
  function applySettingsUI() {
    $('#senior').dataset.size = settings.size;
    $('#sHello').textContent = `שלום, ${settings.name}`;
    $('#setName').value = settings.name;
    $$('#setSize button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.size === settings.size)));
    $$('#setPhone button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.phone === settings.phone)));
    $('#setAuto').checked = !!settings.autoRead;
    $('#setStatus').textContent = (AI.ready()
      ? 'העוזר החכם מחובר: הוא רק בוחר מדריך מתוך הרשימה הבדוקה, ונותן דעה שנייה על הודעות חשודות.'
      : 'העוזר עובד במצב מדריכים בלבד (בלי AI): מזהה את הבקשה לפי מילות מפתח.') +
      (Voice.available() ? '' : ' הקראה בקול לא זמינה בדפדפן הזה.');
  }

  /* ---------- אירועים: מסך הוותיק ---------- */
  $('#sChat').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, arg, id } = b.dataset;
    if (act !== 'speak') bump();
    if (act === 'guide') { push({ from: 'me', kind: 'text', text: G.byId(arg).title }); startGuide(arg); }
    else if (act === 'ok') stepOk();
    else if (act === 'fail') stepFail();
    else if (act === 'stop') stopFlow();
    else if (act === 'speak') speakItem(id);
    else if (act === 'choice') pick(id, Number(b.dataset.i));
    else if (act === 'human-scam') {
      const it = chat.find(x => x.id === id);
      openHuman(it ? `קיבלתי הודעה ואני רוצה לבדוק אם היא אמיתית: "${it.quote.slice(0, 200)}"` : '');
    }
  });

  $('#sForm').addEventListener('submit', e => {
    e.preventDefault();
    const input = $('#sInput');
    const t = input.value.trim();
    if (!t) return;
    input.value = '';
    dictBase = '';
    const r = activeReq();
    if (r) {
      Store.put('messages', { id: Store.uid(), reqId: r.id, who: 'senior', name: settings.name, text: t.slice(0, 1000), t: now() });
      return;
    }
    ask(t);
  });

  $('#sMic').addEventListener('click', () => {
    if (!Dict.listening) dictBase = $('#sInput').value.trim();
    Dict.toggle();
  });

  $('#sLive').addEventListener('click', async e => {
    if (!e.target.closest('[data-live=cancel]')) return;
    const r = activeReq();
    if (!r || statusOf(r) !== 'open') return;
    const res = await Store.claim('requests', r.id, x => statusOf(x) === 'open', { status: 'cancelled', doneAt: now() });
    if (res === 'conflict') toast('תלמיד/ה כבר לקח/ה את הבקשה, והוא/היא יכתבו לכם כאן.');
  });

  $('#sScamBtn').addEventListener('click', openScam);
  $('#sHumanBtn').addEventListener('click', () => openHuman(''));
  $('#sSettingsBtn').addEventListener('click', () => { applySettingsUI(); openSheet($('#sSettings')); });
  $('#scamGo').addEventListener('click', () => {
    const t = $('#scamText').value.trim();
    if (!t) { toast('הדביקו קודם את ההודעה'); return; }
    closeSheets();
    bump();
    push({ from: 'me', kind: 'text', text: 'בדקו לי את ההודעה הזאת' });
    runScam(t);
  });
  $$('[data-ex]').forEach(b => b.addEventListener('click', () => { $('#scamText').value = EXAMPLES[Number(b.dataset.ex)]; }));
  $('#humanGo').addEventListener('click', sendHuman);
  $$('.sheet').forEach(s => s.addEventListener('click', e => {
    if (e.target === s || e.target.closest('[data-close]')) closeSheets();
  }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });

  $('#setName').addEventListener('change', e => {
    settings.name = e.target.value.trim().slice(0, 30) || 'רחל';
    saveSettings('name'); applySettingsUI(); renderChat();
  });
  $('#setSize').addEventListener('click', e => {
    const b = e.target.closest('[data-size]');
    if (!b) return;
    settings.size = b.dataset.size; saveSettings('size'); applySettingsUI();
  });
  $('#setPhone').addEventListener('click', e => {
    const b = e.target.closest('[data-phone]');
    if (!b) return;
    settings.phone = b.dataset.phone; saveSettings('phone'); applySettingsUI();
  });
  $('#setAuto').addEventListener('change', e => { settings.autoRead = e.target.checked; saveSettings('autoRead'); });
  $('#setClear').addEventListener('click', () => {
    bump();
    chat = []; flow = null; saveChat(); closeSheets();
    push({ from: 'bot', kind: 'home' });
  });

  /* =====================================================================
   * מסך המתנדב
   * ===================================================================== */
  let vSel = null;

  function renderWho() {
    const names = Array.from(new Set(settings.team.concat(Store.state.hours.map(h => h.volunteer).filter(Boolean))));
    const opts = names.map(n => `<option ${n === settings.me ? 'selected' : ''}>${esc(n)}</option>`).join('');
    const prev = $('#shWho').value;
    $('#vWho').innerHTML = opts;
    $('#shWho').innerHTML = opts;
    if (prev && names.includes(prev)) $('#shWho').value = prev;
  }

  function reqItem(r) {
    const st = statusOf(r);
    const meta = st === 'open' ? `<span>ממתין/ה ${waitText(r.createdAt)}</span>`
      : st === 'taken' ? `<span>בטיפול: ${esc(r.volunteer)}</span>`
      : st === 'done' ? `<span>הסתיימה · ${fmtMin(r.minutes)}</span>`
      : '<span>בוטלה על ידי הוותיק</span>';
    return `<button class="q-item ${st}" type="button" data-req="${esc(r.id)}" aria-current="${r.id === vSel}">
      <b>${esc(r.senior)}</b><span class="topic">${esc(r.topic)}</span>
      <span class="meta">${meta}${r.guideTitle ? `<span>${esc(r.guideTitle)}</span>` : ''}</span></button>`;
  }

  function renderQueue() {
    const reqs = Store.state.requests;
    const open = reqs.filter(r => statusOf(r) === 'open').sort((a, b) => a.createdAt - b.createdAt);
    const taken = reqs.filter(r => statusOf(r) === 'taken').sort((a, b) => (a.takenAt || 0) - (b.takenAt || 0));
    const closed = reqs.filter(r => ['done', 'cancelled'].includes(statusOf(r))).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 8);
    $('#tabQueueN').textContent = open.length ? String(open.length) : '';
    const group = (title, list, emptyText) => `<div class="q-group"><h3>${title} (${list.length})</h3>${list.length ? list.map(reqItem).join('') : `<p class="q-empty">${emptyText}</p>`}</div>`;
    setHTML($('#vQueue'),
      group('ממתינות לתלמיד/ה', open, 'אין פניות שממתינות. אפשר לנסות מהמסך של הוותיק: "לדבר עם תלמיד/ה".') +
      group('בטיפול', taken, 'אף פנייה לא בטיפול כרגע.') +
      (closed.length ? group('הסתיימו לאחרונה', closed, '') : ''));
  }

  function renderDetail(fresh) {
    const r = Store.state.requests.find(x => x.id === vSel);
    $('#vEmpty').hidden = !!r;
    $('#vBody').hidden = !r;
    if (!r) return;
    const st = statusOf(r);
    const mine = st === 'taken' && r.volunteer === settings.me;
    const resLabel = { yes: 'נפתר', partly: 'נפתר חלקית', no: 'לא נפתר' }[r.resolved] || '';
    setHTML($('#vDHead'), `
      <div class="d-top"><h3>${esc(r.senior)}</h3><span class="pill ${st}">${STATUS_LABEL[st]}</span></div>
      <p class="d-topic">${esc(r.topic)}</p>
      <p class="hint">נפתחה ב-${clock(r.createdAt)}${st === 'open' ? ` · ממתין/ה ${waitText(r.createdAt)}` : ''}${r.takenAt ? ` · נלקחה ב-${clock(r.takenAt)}` : ''}</p>
      ${st === 'open' ? `<div class="d-code"><button class="btn take" type="button" data-take="${esc(r.id)}">אני לוקח/ת את הפנייה</button><span class="hint">מילת הקוד והשיחה יופיעו רק למי שלוקח/ת את הפנייה.</span></div>` : ''}
      ${mine ? `<div class="d-code"><span>מילת הקוד:</span><span class="code">${esc(r.code)}</span><span class="hint">אם מתקשרים לוותיק בטלפון, אומרים אותה בתחילת השיחה. לא כותבים אותה בצ'אט.</span></div>` : ''}
      ${st === 'taken' && !mine ? `<p class="d-code">בטיפול של ${esc(r.volunteer)}.</p>` : ''}
      ${st === 'done' ? `<div class="d-sum">טופל על ידי ${esc(r.volunteer)} · ${fmtMin(r.minutes)} · ${resLabel}${r.note ? ` · הערה: ${esc(r.note)}` : ''}</div>` : ''}`);

    // את השיחה עם העוזר ועם הוותיק רואה רק מי שלקח/ה את הפנייה (ואחר כך מי שטיפל/ה בה), לא כל מתנדב/ת.
    const canSee = r.volunteer === settings.me && (st === 'taken' || st === 'done');
    const tr = canSee && Array.isArray(r.transcript) ? r.transcript : [];
    setHTML($('#vDCtx'), (r.guideTitle ? `<div class="d-ctx"><b>איפה נתקע/ה:</b> ${esc(r.guideTitle)}, שלב ${Number(r.step) + 1}
        <p>${esc(r.stepText)}</p><p class="hint">טלפון: ${esc(PHONE_LABEL[r.phone] || 'לא ידוע')}</p></div>` : '') +
      (tr.length ? `<details class="tr"><summary>מה היה בשיחה עם העוזר (${tr.length})</summary><ol>${tr.map(x => `<li><span class="w">${esc(x.w)}:</span> ${esc(x.s)}</li>`).join('')}</ol></details>` : ''));

    const msgs = Store.state.messages.filter(m => m.reqId === r.id).sort((a, b) => a.t - b.t);
    const th = $('#vDMsgs');
    const near = th.scrollHeight - th.scrollTop - th.clientHeight < 60;
    const html = canSee
      ? msgs.map(m => `<div class="tmsg ${m.who === 'senior' ? '' : 'vol'}"><small>${esc(m.name)} · ${clock(m.t)}</small>${esc(m.text)}</div>`).join('')
      : msgs.length && st !== 'open' ? '<p class="hint">השיחה גלויה רק למתנדב/ת שלקח/ה את הפנייה.</p>' : '';
    const grew = canSee && th._req === r.id && msgs.length > (th._count || 0);
    if (setHTML(th, html) && (fresh || near || grew)) th.scrollTop = th.scrollHeight;
    if (grew && msgs[msgs.length - 1].who === 'senior') announce('#vAnnounce', `${r.senior}: ${msgs[msgs.length - 1].text}`);
    th._req = r.id;
    th._count = canSee ? msgs.length : 0;

    $('#vReply').hidden = !mine;
    $('#vFinish').hidden = !mine;
    const minutes = $('#vMinutes');
    if (mine && (fresh || !minutes.value) && document.activeElement !== minutes) {
      minutes.value = Math.max(5, Math.ceil(minsSince(r.takenAt || r.createdAt) / 5) * 5);
    }
    if (fresh) { $('#vNote').value = ''; $('#vReplyInput').value = ''; }
  }

  const busy = new Set();
  async function take(id) {
    if (busy.has(id)) return;
    busy.add(id);
    try {
      const me = settings.me;
      const res = await Store.claim('requests', id, x => statusOf(x) === 'open', { status: 'taken', volunteer: me, takenAt: now() });
      if (res === 'conflict') { toast('מישהו כבר לקח את הפנייה הזאת.'); return; }
      if (res !== 'ok') return;
      const r = Store.state.requests.find(x => x.id === id) || {};
      await Store.put('messages', { id: Store.uid(), reqId: id, who: 'volunteer', name: me,
        text: `שלום ${r.senior || ''}, אני ${me} מצוות גשר. איך אפשר לעזור?`, t: now() });
      renderDetail(true);
    } finally { busy.delete(id); }
  }

  /* ---------- שעות ---------- */
  function hoursRows() {
    return Store.state.hours.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.t || 0) - (a.t || 0));
  }

  function renderHours() {
    const rows = hoursRows();
    const by = {};
    for (const h of rows) by[h.volunteer] = (by[h.volunteer] || 0) + (Number(h.minutes) || 0);
    const tot = Object.entries(by).sort((a, b) => b[1] - a[1]);
    const max = tot.length ? tot[0][1] : 1;
    setHTML($('#vTotals'), tot.length
      ? tot.map(([n, m]) => `<div class="bar"><span>${esc(n)}</span><span class="t"><i style="width:${Math.max(3, m / max * 100)}%"></i></span><span class="v">${fmtMin(m)}</span></div>`).join('')
      : '<p class="q-empty">עוד אין שעות. הן נרשמות כשמסיימים פנייה, או כשמוסיפים משמרת בתחנה.</p>');
    setHTML($('#vHoursTable'), `<thead><tr><th>תאריך</th><th>מתנדב/ת</th><th>סוג</th><th>משך</th><th>פירוט</th><th><span class="sr">מחיקה</span></th></tr></thead><tbody>` +
      (rows.length ? rows.map(h => `<tr><td class="num" data-l="תאריך">${esc(fmtDate(h.date))}</td><td data-l="מתנדב/ת">${esc(h.volunteer)}</td><td data-l="סוג">${h.kind === 'station' ? 'משמרת בתחנה' : 'פנייה מהאפליקציה'}</td>
        <td class="num" data-l="משך">${fmtMin(h.minutes)}</td><td data-l="פירוט">${esc(h.note)}</td><td data-l=""><button class="x" type="button" data-del="${esc(h.id)}" aria-label="מחיקת השורה">${icon('i-x')}</button></td></tr>`).join('')
        : '<tr><td colspan="6" class="q-empty">היומן ריק.</td></tr>') + '</tbody>');
  }

  function hoursTable(sep) {
    const cell = v => U.csvCell(v, sep);
    const head = ['תאריך', 'מתנדב/ת', 'סוג', 'דקות', 'שעות', 'פירוט'];
    const lines = hoursRows().map(h => [fmtDate(h.date), h.volunteer, h.kind === 'station' ? 'משמרת בתחנה' : 'פנייה מהאפליקציה',
      Math.round(h.minutes), (h.minutes / 60).toFixed(2), h.note].map(cell).join(sep));
    return [head.join(sep)].concat(lines).join('\n');
  }

  /* ---------- מדריכים ---------- */
  function renderGuides() {
    const ev = Store.state.events;
    setHTML($('#vGuides'), G.GUIDES.map(g => {
      const checked = Store.state.checks[g.id] || g.checked;
      const days = daysSince(checked);
      const fresh = days <= 30;
      const starts = ev.filter(e => e.type === 'guide_start' && e.guideId === g.id).length;
      const alone = ev.filter(e => e.type === 'guide_done_alone' && e.guideId === g.id).length;
      const fails = g.steps.map((_, i) => ev.filter(e => e.type === 'step_fail' && e.guideId === g.id && Number(e.step) === i).length);
      const fmax = Math.max(1, ...fails);
      const notes = Store.state.requests.filter(r => r.guideId === g.id && r.note).slice(-3);
      return `<article class="g">
        <div class="g-top">${icon(g.icon)}<h4>${esc(g.title)}</h4><span class="pill ${fresh ? 'fresh' : 'stale'}">${fresh ? 'בדוק' : 'צריך בדיקה'}</span></div>
        <div class="meta"><span>${g.steps.length} שלבים</span><span>נבדק: ${fmtDate(checked)} (${days === 0 ? 'היום' : `לפני ${days} ימים`})</span></div>
        <div class="meta"><span>התחילו: ${starts}</span><span>סיימו לבד: ${alone}</span></div>
        <div class="fails" aria-label="מספר הפעמים שלחצו לא הצלחתי בכל שלב">${fails.map((n, i) => `<div class="f"><span>שלב ${i + 1}</span><span class="t"><i style="width:${n / fmax * 100}%"></i></span><span class="n">${n}</span></div>`).join('')}</div>
        ${notes.map(r => `<p class="hint">הערת מתנדב/ת: ${esc(r.note)}</p>`).join('')}
        <button class="btn" type="button" data-check="${g.id}">סימון: נבדק היום</button>
      </article>`;
    }).join(''));
  }

  /* ---------- מדדים ---------- */
  const PERSON = '<svg viewBox="0 0 20 27"><circle class="p" cx="10" cy="6" r="5"/><path class="p" d="M2 26c0-6 3.6-10.5 8-10.5S18 20 18 26z"/></svg>';
  function renderStats() {
    const ev = Store.state.events;
    const reqs = Store.state.requests;
    const aloneEv = ev.filter(e => e.type === 'guide_done_alone');
    const starts = ev.filter(e => e.type === 'guide_start').length;
    const seniors = new Set(aloneEv.map(e => e.seniorId)).size;
    const took = reqs.filter(r => r.takenAt && r.createdAt);
    const avgWait = took.length ? Math.round(took.reduce((s, r) => s + (r.takenAt - r.createdAt), 0) / took.length / 60000) : null;
    const scams = ev.filter(e => e.type === 'scam_check');
    const flagged = scams.filter(e => e.verdict && e.verdict !== 'clear').length;
    const minutes = Store.state.hours.reduce((s, h) => s + (Number(h.minutes) || 0), 0);
    const solved = reqs.filter(r => r.resolved === 'yes').length;

    $('#goalN').textContent = String(Math.min(seniors, 30));
    setHTML($('#goalDots'), Array.from({ length: 30 }, (_, i) =>
      `<span class="dot ${i < seniors ? 'on' : ''} ${i === 20 ? 'target' : ''}">${PERSON}</span>`).join(''));
    const k = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
    setHTML($('#vKpis'),
      k(aloneEv.length, 'הדרכות שהושלמו לבד') +
      k(starts ? Math.round(aloneEv.length / starts * 100) + '%' : '–', 'מההדרכות שהתחילו הסתיימו בלי עזרה') +
      k(reqs.length, `פניות לתלמידים · ${solved} נפתרו`) +
      k(avgWait == null ? '–' : `${avgWait} דק׳`, 'זמן המתנה ממוצע עד שתלמיד/ה עונה') +
      k(scams.length, `הודעות שנבדקו · ${flagged} חשודות או הונאה`) +
      k((minutes / 60).toFixed(1), 'שעות התנדבות'));
  }

  function renderVolunteer() {
    renderQueue();
    renderDetail(false);
    renderHours();
    renderGuides();
    renderStats();
  }

  /* ---------- אירועים: מסך המתנדב ---------- */
  $('#vWho').addEventListener('change', e => { settings.me = e.target.value; saveSettings('me'); renderDetail(true); });
  $('#vAddWho').addEventListener('submit', e => {
    e.preventDefault();
    const n = $('#vNewWho').value.trim().slice(0, 24);
    if (!n) return;
    if (!settings.team.includes(n)) settings.team.push(n);
    settings.me = n;
    saveSettings('team', 'me');
    $('#vNewWho').value = '';
    e.target.closest('details').open = false;
    renderWho();
    renderDetail(true);
  });

  $$('.v-tabs [role=tab]').forEach(b => b.addEventListener('click', () => {
    $$('.v-tabs [role=tab]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    $$('.v-pane').forEach(p => { p.hidden = p.id !== 'pane-' + b.dataset.tab; });
  }));

  $('#vQueue').addEventListener('click', e => {
    const b = e.target.closest('[data-req]');
    if (!b) return;
    vSel = b.dataset.req;
    renderQueue();
    renderDetail(true);
  });
  $('#vDHead').addEventListener('click', e => {
    const b = e.target.closest('[data-take]');
    if (b) take(b.dataset.take);
  });
  $('#vReply').addEventListener('submit', e => {
    e.preventDefault();
    const t = $('#vReplyInput').value.trim();
    const r = Store.state.requests.find(x => x.id === vSel);
    if (!t || !r || statusOf(r) !== 'taken' || r.volunteer !== settings.me) return;
    $('#vReplyInput').value = '';
    Store.put('messages', { id: Store.uid(), reqId: vSel, who: 'volunteer', name: settings.me, text: t.slice(0, 1000), t: now() });
  });
  $('#vFinish').addEventListener('submit', async e => {
    e.preventDefault();
    const r = Store.state.requests.find(x => x.id === vSel);
    if (!r || busy.has('finish')) return;
    busy.add('finish');
    const btn = e.target.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const me = settings.me;
      const minutes = Math.min(600, Math.max(1, Math.round(Number($('#vMinutes').value) || 5)));
      const resolved = (new FormData(e.target)).get('res') || 'yes';
      const note = $('#vNote').value.trim().slice(0, 200);
      const res = await Store.claim('requests', r.id, x => statusOf(x) === 'taken' && x.volunteer === me,
        { status: 'done', doneAt: now(), resolved, minutes, note });
      if (res === 'conflict') { toast('הפנייה כבר נסגרה.'); return; }
      if (res !== 'ok') return;
      await Store.put('hours', { id: Store.uid(), volunteer: me, minutes, kind: 'request', reqId: r.id, date: today(), note: `${r.senior}: ${r.topic}`.slice(0, 80), t: now() });
      toast(`נשמר. ${fmtMin(minutes)} נוספו ליומן של ${me}. תודה!`);
    } finally { busy.delete('finish'); btn.disabled = false; }
  });

  $('#shDate').value = today();
  $('#vShift').addEventListener('submit', e => {
    e.preventDefault();
    const hours = Number($('#shHours').value);
    if (!(hours > 0)) { toast('כמה שעות?'); return; }
    Store.put('hours', { id: Store.uid(), volunteer: $('#shWho').value || settings.me, minutes: Math.round(hours * 60), kind: 'station',
      date: $('#shDate').value || today(), note: $('#shNote').value.trim().slice(0, 80), t: now() });
    toast('המשמרת נוספה ליומן.');
  });
  $('#vHoursTable').addEventListener('click', async e => {
    const b = e.target.closest('[data-del]');
    if (b && await confirmBox('למחוק את השורה הזאת מיומן השעות?')) Store.remove('hours', b.dataset.del);
  });
  $('#vCsv').addEventListener('click', async () => {
    try {
      const ok = await Files.save(`gesher-hours-${today()}.csv`, '﻿' + hoursTable(','), 'text/csv;charset=utf-8');
      if (!ok) toast('ההורדה לא זמינה כאן. השתמשו ב"העתקה לטבלה".');
    } catch (err) { toast('ההורדה בוטלה.'); }
  });
  $('#vCopy').addEventListener('click', () => {
    const text = hoursTable('\t');
    if (!navigator.clipboard) { toast('ההעתקה לא זמינה בדפדפן הזה.'); return; }
    navigator.clipboard.writeText(text).then(() => toast('הועתק. אפשר להדביק באקסל או בגוגל שיטס.'), () => toast('ההעתקה לא הצליחה.'));
  });
  $('#vGuides').addEventListener('click', e => {
    const b = e.target.closest('[data-check]');
    if (b) { Store.setCheck(b.dataset.check, today()); toast('סומן כנבדק היום.'); }
  });
  $('#vReset').addEventListener('click', async () => {
    if (!await confirmBox('למחוק את כל הפניות, ההודעות, השעות והמדדים, ולהתחיל את ההדגמה מחדש?')) return;
    await Store.reset();
    bump();
    chat = []; flow = null; vSel = null; saveChat();
    push({ from: 'bot', kind: 'home' });
    toast('הנתונים אופסו.');
  });

  /* =====================================================================
   * מסגרת
   * ===================================================================== */
  const VIEWS = ['senior', 'volunteer', 'demo'];
  function routeView() {
    const h = location.hash.slice(1);
    const v = VIEWS.includes(h) ? h : (window.innerWidth >= 1100 ? 'demo' : 'senior');
    $('#stage').dataset.view = v;
    $$('.views a').forEach(a => { if (a.dataset.v === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  }
  window.addEventListener('hashchange', routeView);

  function renderSync() {
    const el = $('#sync');
    el.classList.toggle('shared', Store.mode === 'shared');
    el.textContent = Store.mode === 'shared' ? 'מסונכרן בין מכשירים' : Store.mode === 'connecting' ? 'מתחבר לנתונים...' : 'נשמר בדפדפן הזה';
    el.title = Store.note || '';
  }

  function renderAll() {
    renderSync();
    renderChat(false);
    renderLive();
    renderWho();
    renderVolunteer();
  }
  Store.sub(renderAll);

  window.addEventListener('storage', e => {
    if (e.key === SKEY) {
      const fresh = LS.get(SKEY, {});
      for (const k of SHARED_KEYS) if (k in fresh) settings[k] = fresh[k];
      applySettingsUI();
      renderAll();
    } else if (e.key === CKEY || e.key === FKEY) {
      chat = sanitizeChat(LS.get(CKEY, []));
      flow = sanitizeFlow(LS.get(FKEY, null), chat);
      renderChat(true);
      renderLive();
    }
  });

  let capsTried = false;
  async function initCaps() {
    if (capsTried || !SV.inClaude()) return;
    capsTried = true;
    await Promise.all([
      AI.init(), Voice.init(), Files.init(),
      Dict.cap ? null : Dict.init(Dict.handlers),
      Store.connect(SV.cap).then(ok => { if (!ok) renderSync(); })
    ]);
    applySettingsUI();
    renderAll();
  }

  // הפעלה
  routeView();
  applySettingsUI();
  if (!chat.length) chat.push({ id: Store.uid(), t: now(), from: 'bot', kind: 'home' });
  saveChat();
  renderAll();
  if (flow && reshow) showStep(false);
  setInterval(() => { renderQueue(); renderDetail(false); }, 30000);
  initCaps();
  window.addEventListener('load', initCaps);
}
