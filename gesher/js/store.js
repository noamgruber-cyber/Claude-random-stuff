/*
 * גשר – שמירת הנתונים: פניות לתלמידים, הודעות, שעות התנדבות, אירועים למדדים, ותאריכי בדיקת מדריכים.
 *   מצב מקומי  – localStorage בדפדפן הזה. מסך הוותיק ומסך המתנדב מתעדכנים גם בין לשוניות.
 *   מצב משותף – כשהאפליקציה פתוחה כ-artifact ב-Claude עם מסד נתונים, הכל משותף בין מכשירים:
 *               הוותיק בטלפון, המתנדב במחשב.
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
        for (const c of COLS) if (Array.isArray(s[c])) out[c] = s[c];
        if (s.checks && typeof s.checks === 'object') out.checks = s.checks;
      }
    } catch (e) { /* no storage */ }
    return out;
  }

  const Store = {
    mode: 'local',          // local | connecting | shared
    note: '',
    state: readLocal(),
    db: null,
    canWrite: true,
    listeners: new Set(),
    onError: null,

    uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },
    sub(fn) { this.listeners.add(fn); },
    emit() { this.listeners.forEach(fn => { try { fn(this.state); } catch (e) { console.error(e); } }); },
    saveLocal() {
      if (this.mode === 'shared') return;
      try { root.localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) { /* full or blocked */ }
    },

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
      this.saveLocal(); this.emit();
      return true;
    },

    async patch(col, id, p) {
      if (this.mode === 'shared') return this.run(() => this.db.collection(col).doc(id).update(p));
      const cur = this.state[col].find(x => x.id === id);
      if (!cur) return false;
      Object.assign(cur, p);
      this.saveLocal(); this.emit();
      return true;
    },

    async remove(col, id) {
      if (this.mode === 'shared') return this.run(() => this.db.collection(col).doc(id).delete());
      this.state[col] = this.state[col].filter(x => x.id !== id);
      this.saveLocal(); this.emit();
      return true;
    },

    async setCheck(guideId, date) {
      const next = Object.assign({}, this.state.checks, { [guideId]: date });
      if (this.mode === 'shared') return this.run(() => this.db.doc('meta/checks').set(next));
      this.state.checks = next;
      this.saveLocal(); this.emit();
      return true;
    },

    async reset() {
      if (this.mode !== 'shared') {
        this.state = empty();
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
      const timer = setTimeout(() => {
        if (this.mode !== 'shared') {
          this.mode = 'local';
          this.note = 'אין חיבור לנתונים המשותפים כרגע. שומרים במכשיר הזה.';
          this.emit();
        }
      }, 10000);

      const arrived = (key) => {
        loaded.add(key);
        if (this.mode !== 'shared' && loaded.size >= need) {
          clearTimeout(timer);
          this.mode = 'shared';
          this.note = '';
        }
        if (this.mode === 'shared') { this.state = shared; this.emit(); }
      };
      const fail = (e) => {
        clearTimeout(timer);
        if (this.mode !== 'shared') {
          this.mode = 'local';
          this.note = 'אין גישה לנתונים המשותפים. שומרים במכשיר הזה.';
          this.emit();
        } else if (this.onError) this.onError(e);
      };

      for (const c of COLS) {
        db.collection(c).onSnapshot(snap => {
          shared[c] = snap.docs.map(d => Object.assign({}, d.data(), { id: d.id }));
          arrived(c);
        }, fail);
      }
      db.doc('meta/checks').onSnapshot(snap => {
        shared.checks = snap.exists ? Object.assign({}, snap.data()) : {};
        arrived('checks');
      }, fail);

      root.removeEventListener('storage', onStorage);
      return true;
    }
  };

  function onStorage(e) {
    if (e.key === KEY && Store.mode === 'local') { Store.state = readLocal(); Store.emit(); }
  }
  root.addEventListener('storage', onStorage);

  root.GesherStore = Store;
})(window);
