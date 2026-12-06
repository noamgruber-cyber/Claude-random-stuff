/*
 * גשר – שירותים חיצוניים, כולם אופציונליים:
 *   AI      – עוזר חכם (Claude) שמזהה איזה מדריך מתאים ומוסיף דעה שנייה על הודעה חשודה.
 *             הוא אף פעם לא כותב הוראות בעצמו: הוא רק בוחר מתוך רשימת המדריכים.
 *   Voice   – הקראה בקול.
 *   Dict    – הכתבה בקול במקום הקלדה.
 *   Files   – הורדת קובץ CSV.
 * כשהאפליקציה פתוחה כ-artifact ב-Claude, משתמשים ביכולות של Claude.
 * כשפותחים את index.html רגיל בדפדפן, עוברים ליכולות של הדפדפן, ובלי AI.
 */
(function (root) {
  'use strict';

  const caps = {};
  function cap(name) {
    const c = root.claude;
    if (!c || typeof c.use !== 'function') return Promise.resolve(null);
    if (!caps[name]) caps[name] = Promise.resolve().then(() => c.use(name)).catch(() => null);
    return caps[name];
  }
  const inClaude = () => !!(root.claude && typeof root.claude.use === 'function');
  const withTimeout = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res(null), ms))]);

  /* ---------- AI ---------- */
  const AI = {
    sample: null,
    off: false,
    async init() { this.sample = await cap('sample'); return !!this.sample; },
    ready() { return !!this.sample && !this.off; },

    async json(prompt) {
      if (!this.ready()) return null;
      try {
        const s = this.sample;
        const run = typeof s.json === 'function'
          ? s.json(prompt, { modelTier: 'quick' })
          : s(prompt, { modelTier: 'quick' }).then(r => {
              const m = String(r && r.text || '').match(/\{[\s\S]*\}/);
              return m ? JSON.parse(m[0]) : null;
            });
        const out = await withTimeout(run, 20000);
        return out && typeof out === 'object' ? out : null;
      } catch (e) {
        if (e && e.code === 'not_granted') this.off = true;
        return null;
      }
    },

    /** בוחר מדריך אחד מהרשימה, או null. לעולם לא מחזיר מזהה שלא ברשימה. */
    async classify(text, intents) {
      const list = intents.map(g => `- ${g.id}: ${g.title}${g.sub ? ' (' + g.sub + ')' : ''}`).join('\n');
      const prompt =
`You route requests in "Gesher", a help app for senior citizens in Israel.
Pick the ONE verified guide below that matches what the person wants to do.
You must not write instructions or answer the question yourself.
Use "scam" if they got a suspicious message or call, or ask whether something is a scam.
Use "human" if they ask for a person, a volunteer or a student.
If nothing fits, use null.

Guides:
${list}

Request (may be in Hebrew, Russian, Arabic or English):
"""${String(text).slice(0, 600)}"""

Reply with JSON only: {"id": "<guide id>" or null}`;
      const out = await this.json(prompt);
      const id = out && out.id;
      return intents.some(g => g.id === id) ? id : null;
    },

    /** דעה שנייה על הודעה חשודה: { verdict: 'scam'|'suspicious'|'clear', reasons: [] } */
    async scamOpinion(message) {
      const prompt =
`You help elderly people in Israel spot phone and WhatsApp scams.
Read the message below and judge it. Respond with JSON only:
{"verdict": "scam" | "suspicious" | "no_signs", "reasons": ["..."]}
"reasons": up to 3 short sentences in simple Hebrew (at most 14 words each), plural form ("אתם").
Never tell them to click a link or call a number that appears in the message.

Message:
"""${String(message).slice(0, 1500)}"""`;
      const out = await this.json(prompt);
      if (!out) return null;
      const map = { scam: 'scam', suspicious: 'suspicious', no_signs: 'clear', clear: 'clear' };
      const verdict = map[out.verdict];
      if (!verdict) return null;
      const reasons = (Array.isArray(out.reasons) ? out.reasons : [])
        .filter(r => typeof r === 'string').map(r => r.slice(0, 160)).slice(0, 3);
      return { verdict, reasons };
    }
  };

  /* ---------- Voice (הקראה) ---------- */
  const Voice = {
    tts: null,
    speaking: false,
    listeners: new Set(),
    async init() {
      this.tts = await cap('tts');
      if (this.tts && typeof this.tts.onState === 'function') {
        this.tts.onState(({ state }) => { if (state === 'idle' || state === 'speaking') this.set(state === 'speaking'); });
      }
      this.emit();
    },
    available() { return !!this.tts || 'speechSynthesis' in root; },
    set(v) { this.speaking = v; this.emit(); },
    emit() { this.listeners.forEach(fn => fn(this.speaking)); },
    token: 0,
    speak(text, rate) {
      rate = rate || 0.9;
      const token = ++this.token;
      const ended = () => { if (token === this.token) this.set(false); };
      if (this.tts) {
        this.set(true);
        const t = this.tts;
        t.speak(text, { language: 'he', rate }).then(ended, err => {
          const code = err && err.code;
          if (code === 'not_granted') { this.tts = null; ended(); return; }
          if (['busy', 'rate_limited', 'viewer_stopped'].includes(code) || token !== this.token) { ended(); return; }
          t.speak(text, { rate }).then(ended, ended);
        });
        return;
      }
      if (!('speechSynthesis' in root)) return;
      const synth = root.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'he-IL';
      u.rate = rate;
      const v = synth.getVoices().find(x => /^(he|iw)/i.test(x.lang));
      if (v) u.voice = v;
      u.onend = u.onerror = ended;
      this.set(true);
      synth.speak(u);
    },
    stop() {
      this.token++;
      if (this.tts) { try { this.tts.stop(); } catch (e) { /* ignore */ } }
      if ('speechSynthesis' in root) root.speechSynthesis.cancel();
      this.set(false);
    }
  };

  /* ---------- Dictation (הכתבה) ---------- */
  const Dict = {
    cap: null,
    rec: null,
    listening: false,
    handlers: null,
    bound: false,
    async init(handlers) {
      this.handlers = handlers;
      if (!this.cap) this.cap = await cap('dictation');
      if (this.cap && !this.bound) {
        this.bound = true;
        this.cap.onPartial(({ text }) => handlers.partial(text));
        this.cap.onFinal(({ text }) => handlers.final(text));
        this.cap.onState(({ state }) => { this.listening = state === 'listening'; handlers.state(this.listening); });
      }
      handlers.state(this.listening);
    },
    browserSR() { return inClaude() ? null : (root.SpeechRecognition || root.webkitSpeechRecognition || null); },
    available() { return !!this.cap || !!this.browserSR(); },
    /** חייב להיקרא ישירות מתוך לחיצה. */
    toggle() {
      const h = this.handlers;
      if (this.cap) {
        if (this.listening) { this.cap.stop().catch(() => {}); return; }
        this.cap.start().catch(err => h.error(err && err.code === 'not_granted' ? 'denied' : 'failed'));
        return;
      }
      const SR = this.browserSR();
      if (!SR) return;
      if (this.rec) { this.rec.stop(); return; }
      const rec = new SR();
      rec.lang = 'he-IL';
      rec.interimResults = true;
      rec.onresult = e => {
        let fin = '', part = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) fin += t; else part += t;
        }
        if (fin) h.final(fin); else h.partial(part);
      };
      rec.onerror = ev => h.error(ev.error === 'not-allowed' ? 'denied' : 'failed');
      rec.onend = () => { this.rec = null; this.listening = false; h.state(false); };
      this.rec = rec;
      this.listening = true;
      h.state(true);
      try { rec.start(); } catch (e) { rec.onend(); h.error('failed'); }
    }
  };

  /* ---------- Files ---------- */
  const Files = {
    dl: null,
    async init() { this.dl = await cap('downloads'); },
    available() { return !!this.dl || !inClaude(); },
    async save(filename, text, type) {
      if (this.dl) { await this.dl.save({ filename, data: text }); return true; }
      if (inClaude()) return false;
      const url = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    }
  };

  root.GesherServices = { cap, inClaude, AI, Voice, Dict, Files };
})(window);
