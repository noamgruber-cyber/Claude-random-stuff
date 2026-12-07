/*
 * גשר – שמירת הנתונים: פניות לתלמידים, הודעות, שעות התנדבות, אירועים למדדים, ותאריכי בדיקת מדריכים.
 *   מצב מקומי  – localStorage בדפדפן הזה. מסך הוותיק ומסך המתנדב מתעדכנים גם בין לשוניות.
 *   מצב משותף – כשהאפליקציה פתוחה כ-artifact ב-Claude עם מסד נתונים, הכל משותף בין מכשירים:
 *               הוותיק בטלפון, המתנדב במחשב.
 * כתיבות שנעשות בזמן החיבור למסד המשותף נשמרות מקומית ונשלחות אליו ברגע שהוא מחובר.
 */
(function (root) {
  'use strict';

  const KEY = 'gesher.data.v1';
  const COLS = ['requests', 'messages', 'hours', 'events'];
  const empty = () => ({ requests: [], messages: [], hours: [], events: [], checks: {} });

  function readLocal() {
    const out = empty();
    try {
      const s = JSON.parse(root.localStorage.getItem(KEY));
      if (s && typeof s === 'object') {
        for (const c of COLS) if (Array.isArray(s[c])) out[c] = s[c].filter(x => x && typeof x === 'object' && x.id);
        if (s.checks && typeof s.checks === 'object') out.checks = s.checks;
      }
    } catch (e) { /* no storage */ }
    return out;
  }

  function hasSaved() {
    try { return root.localStorage.getItem(KEY) !== null; } catch (e) { return false; }
  }

  const Store = {
    mode: 'local',          // local | connecting | shared
    note: '',
    state: readLocal(),
    db: null,
    canWrite: true,
    listeners: new Set(),
    onError: null,
    pending: [],            // כתיבות מזמן ההתחברות, לשליחה למסד המשותף
    unsubs: [],

    uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },
    holder: Date.now().toString(36) + Math.random().toString(36).slice(2, 10),   // מזהה ללשונית הזאת, לנעילות
    sub(fn) { this.listeners.add(fn); },
    emit() { this.listeners.forEach(fn => { try { fn(this.state); } catch (e) { console.error(e); } }); },
    saveLocal() {
      if (this.mode === 'shared') return;
      try { root.localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) { /* full or blocked */ }
    },
    queue(op) { if (this.mode === 'connecting') this.pending.push(op); },

    async run(op) {
      try { await op(); return true; } catch (e) {
        if (e && e.code === 'invalid_argument') this.canWrite = false;
        if (this.onError) this.onError(e);
        return false;
      }
    },

    async put(col, item) {
      if (this.mode === 'shared') return this.run(() => this.db.collection(col).doc(item.id).set(item));
      const arr = this.state[col];
      const i = arr.findIndex(x => x.id === item.id);
      if (i >= 0) arr[i] = item; else arr.push(item);
      if (col === 'events' && arr.length > 3000) arr.splice(0, arr.length - 3000);
      this.queue({ op: 'put', col, item });
      this.saveLocal(); this.emit();
      return true;
    },

    async patch(col, id, p) {
      if (this.mode === 'shared') return this.run(() => this.db.collection(col).doc(id).update(p));
      const cur = this.state[col].find(x => x.id === id);
      if (!cur) return false;
      Object.assign(cur, p);
      this.queue({ op: 'patch', col, id, p });
      this.saveLocal(); this.emit();
      return true;
    },

    /**
     * שינוי מצב שרק אחד יכול לנצח בו (למשל שני מתנדבים לוחצים "אני לוקח/ת" ביחד).
     * check(item) בודק על המצב העדכני ביותר; מחזיר 'ok', 'conflict' או 'error'.
     */
    async claim(col, id, check, p) {
      if (this.mode === 'shared') {
        const ref = this.db.collection(col).doc(id);
        try {
          if (typeof ref.acquire === 'function') {
            // נעילה קצרה (אין שחרור ידני, היא פגה לבד). אם מישהו אחר באמצע, מחכים שתפוג ובודקים שוב.
            let lease = await ref.acquire({ holder: this.holder, ttlMs: 2000 });
            if (!lease.acquired) {
              const wait = Math.min(2500, Math.max(200, (Date.parse(lease.expiresAt) || 0) - Date.now() + 100));
              await new Promise(r => setTimeout(r, wait));
              lease = await ref.acquire({ holder: this.holder, ttlMs: 2000 });
              if (!lease.acquired) return 'conflict';
            }
          }
          const snap = await ref.get();
          if (!snap.exists || !check(snap.data())) return 'conflict';
          await ref.update(p);
          return 'ok';
        } catch (e) {
          if (this.onError) this.onError(e);
          return 'error';
        }
      }
      if (this.mode === 'local' && hasSaved()) this.state = readLocal();   // אולי לשונית אחרת כבר שינתה
      const cur = this.state[col].find(x => x.id === id);
      if (!cur || !check(cur)) { this.emit(); return 'conflict'; }
      Object.assign(cur, p);
      this.queue({ op: 'patch', col, id, p });
      this.saveLocal(); this.emit();
      return 'ok';
    },

    async remove(col, id) {
      if (this.mode === 'shared') return this.run(() => this.db.collection(col).doc(id).delete());
      this.state[col] = this.state[col].filter(x => x.id !== id);
      this.queue({ op: 'remove', col, id });
      this.saveLocal(); this.emit();
      return true;
    },

    async setCheck(guideId, date) {
      const next = Object.assign({}, this.state.checks, { [guideId]: date });
      if (this.mode === 'shared') return this.run(() => this.db.doc('meta/checks').set(next));
      this.state.checks = next;
      this.queue({ op: 'check', guideId, date });
      this.saveLocal(); this.emit();
      return true;
    },

    async reset() {
      if (this.mode !== 'shared') {
        this.state = empty();
        this.pending = [];
        this.saveLocal(); this.emit();
        return true;
      }
      return this.run(async () => {
        for (const c of COLS) {
          for (const item of this.state[c].slice()) await this.db.collection(c).doc(item.id).delete();
        }
        await this.db.doc('meta/checks').delete();
      });
    },

    /** שולח למסד המשותף את מה שנכתב מקומית בזמן ההתחברות. */
    async flush(shared) {
      const ops = this.pending;
      this.pending = [];
      for (const o of ops) {
        await this.run(() => {
          const ref = o.col ? this.db.collection(o.col) : null;
          if (o.op === 'put') return ref.doc(o.item.id).set(o.item);
          if (o.op === 'patch') return ref.doc(o.id).update(o.p);
          if (o.op === 'remove') return ref.doc(o.id).delete();
          return this.db.doc('meta/checks').set(Object.assign({}, shared.checks, { [o.guideId]: o.date }));
        });
      }
    },

    /** מתחבר למסד הנתונים המשותף, אם יש. */
    async connect(cap) {
      const db = await cap('db');
      if (!db) return false;
      this.db = db;
      this.mode = 'connecting';
      this.emit();

      const shared = empty();
      const loaded = new Set();
      const need = COLS.length + 1;
      let gaveUp = false;

      const stop = (note) => {
        gaveUp = true;
        this.unsubs.forEach(u => { try { u(); } catch (e) { /* ignore */ } });
        this.unsubs = [];
        this.pending = [];
        this.mode = 'local';
        this.note = note;
        this.emit();
      };
      const timer = setTimeout(() => {
        if (this.mode !== 'shared') stop('אין חיבור לנתונים המשותפים כרגע. שומרים במכשיר הזה.');
      }, 10000);

      const arrived = (key) => {
        if (gaveUp) return;
        loaded.add(key);
        if (this.mode !== 'shared' && loaded.size >= need) {
          clearTimeout(timer);
          root.removeEventListener('storage', onStorage);
          this.mode = 'shared';
          this.note = '';
          this.state = shared;
          this.emit();
          this.flush(shared);
          return;
        }
        if (this.mode === 'shared') { this.state = shared; this.emit(); }
      };
      const fail = (e) => {
        if (gaveUp) return;
        if (this.mode !== 'shared') {
          clearTimeout(timer);
          stop('אין גישה לנתונים המשותפים. שומרים במכשיר הזה.');
        } else if (this.onError) this.onError(e);
      };

      for (const c of COLS) {
        this.unsubs.push(db.collection(c).onSnapshot(snap => {
          shared[c] = snap.docs.map(d => Object.assign({}, d.data(), { id: d.id }));
          arrived(c);
        }, fail));
      }
      this.unsubs.push(db.doc('meta/checks').onSnapshot(snap => {
        shared.checks = snap.exists ? Object.assign({}, snap.data()) : {};
        arrived('checks');
      }, fail));
      return true;
    }
  };

  function onStorage(e) {
    if (e.key === KEY && Store.mode === 'local') { Store.state = readLocal(); Store.emit(); }
  }
  root.addEventListener('storage', onStorage);

  root.GesherStore = Store;
})(window);
