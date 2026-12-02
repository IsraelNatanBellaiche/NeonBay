// Menus (main / pause / settings / controls), full map, shop, letterbox
import { G } from './globals.js';
import { clamp, formatMoney } from './utils.js';
import { drawBlip } from './hud.js';
import { WEAPONS } from './weapons.js';
import { fillKeys, I } from './hints.js';

export const VERSION = '3.0 ULTIMATE REALITY';
const TIPS = [
  'נסיעה דרך <b>צבע מהיר</b> (סמל ורוד במפה) מנקה את רמת המבוקש תמורת $100.',
  'בלם יד ({key:handbrake}) בזמן פנייה מאפשר להחליק דריפט מושלם.',
  'במונית לחץ {key:taxi} כדי להתחיל לעבוד כנהג מונית ולהרוויח כסף.',
  '12 אסימוני ניאון מוסתרים ברחבי העיר. מצא את כולם לבונוס גדול.',
  'רמפות בנמל ובחוף מאפשרות קפיצות פעלולים — יש בונוס על כל אחת.',
  'בבית (סמל ירוק) אפשר לשמור את המשחק ולמלא בריאות.',
  'המשטרה מאבדת אותך אם תתרחק ממנה ולא תיראה לזמן מה.',
  ['לחיצה על המפה (<kbd>M</kbd>) מסמנת יעד עם מסלול GPS.', 'הקשה על המפה הקטנה פותחת את המפה — הקשה במפה מסמנת יעד עם מסלול GPS.'],
  ['', 'דחיפת הג׳ויסטיק עד הקצה מריצה את רוני — ובירי, הכוונת ננעלת לבד על המטרה הקרובה.'],
  ['מטוסי קרב חמושים בתותח, טילים ופצצות מחכים בבסיס שבחוף הדרומי — או לחץ <kbd>J</kbd> להזמנת מטוס.', 'מטוסי קרב חמושים מחכים בבסיס שבחוף הדרומי — או הזמן מטוס מתפריט ההפסקה.'],
];
export function randomTip() {
  const list = TIPS.map((t) => (Array.isArray(t) ? t[G.touchMode ? 1 : 0] : t)).filter(Boolean);
  return fillKeys(list[Math.floor(Math.random() * list.length)]);
}
const ctlWord = () => (G.touchMode ? 'שליטה' : 'מקשים');
export function canFullscreen() {
  const de = document.documentElement;
  return !!(de.requestFullscreen || de.webkitRequestFullscreen) && (document.fullscreenEnabled !== false || document.webkitFullscreenEnabled === true);
}
export function toggleFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (G.touchMode && G.touch) G.touch.immersive();
    else { const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => { if (G.hud) G.hud.notify('מסך מלא לא זמין בחלון הזה — לחץ F11'); }); }
  } catch (e) { /* ignore */ }
}

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }

const CONTROLS = [
  ['ברגל', [['תנועה', 'W A S D'], ['ריצה מהירה', 'Shift'], ['קפיצה / מצנח בנפילה', 'רווח'], ['כניסה לרכב / סירה / מסוק', 'F'], ['ירי / אגרוף', 'לחצן שמאלי'], ['כיוון מדויק (צלפים: זום)', 'לחצן ימני'], ['החלפת נשק', 'Q / E / גלגלת / 1-0'], ['גלגל הנשקים', 'החזק Tab'], ['טעינה מחדש', 'R'], ['צלילה (כוח מתחת למים)', 'C / רווח']]],
  ['ברכב', [['האצה / בלימה ורוורס', 'W / S'], ['היגוי', 'A / D'], ['בלם יד (דריפט)', 'רווח'], ['יציאה מהרכב', 'F'], ['צופר / סירנה בניידת', 'H'], ['החלפת תחנת רדיו', 'R'], ['זווית מצלמה', 'V'], ['מבט לאחור', 'C'], ['ירי מהחלון', 'לחצן שמאלי'], ['עבודת מונית (במונית)', 'T']]],
  ['מטוס קרב', [['קריאה למטוס (או בבסיס בחוף)', 'J'], ['דחף', 'W / S'], ['היגוי והטיה', 'A / D / עכבר'], ['גובה (אף למעלה/למטה)', '↑ / ↓ / עכבר'], ['תותח', 'לחצן שמאלי'], ['טילים מונחים', 'לחצן ימני / רווח'], ['פצצות', 'B'], ['יציאה / צניחה', 'F']]],
  ['מסוק · VTOL · רחפן', [['קדימה / אחורה', 'W / S'], ['סיבוב', 'A / D / עכבר'], ['גובה', 'רווח / C'], ['הצדה', 'Q / E'], ['טורבו', 'Shift'], ['ירי / רקטות', 'לחצן שמאלי / ימני'], ['ריחוף ↔ סילון (VTOL)', 'G']]],
  ['ים ומיוחדים', [['צלילה / ציפה (צוללת)', 'C / רווח'], ['תותח (ספינת קרב)', 'לחצן שמאלי'], ['בוסט רקטי / ווילי', 'Shift'], ['קפיצה (מכונית רקטה)', 'G'], ['מכונית מעופפת: גובה', 'רווח / C']]],
  ['כללי', [['הטלפון: כוחות, רכבים, עולם…', 'I'], ['מפה', 'M'], ['ראיית לילה', 'N'], ['מבט גוף ראשון', 'V'], ['סיבוב מצלמה במקלדת', 'Z / X'], ['עצירה ותפריט', 'Esc / P'], ['מטוס קרב מיידי', 'J']]],
];

const TK = (svg) => `<span class="tkey">${svg}</span>`;
const TOUCH_CONTROLS = [
  ['ברגל', [['תנועה', 'ג׳ויסטיק בצד שמאל'], ['ריצה מהירה', 'ג׳ויסטיק עד הקצה'], ['ירי / אגרוף (כיוון אוטומטי)', 'כפתור הנשק'], ['קפיצה', TK(I.jump)], ['כניסה לרכב / גניבת רכב', TK(I.car)], ['החלפת נשק', 'הקשה על סמל הנשק']]],
  ['ברכב', [['היגוי', 'ג׳ויסטיק בצד שמאל'], ['גז', TK(I.gas)], ['בלם ורוורס', TK(I.brake)], ['בלם יד (דריפט)', TK(I.hb)], ['יציאה מהרכב', TK(I.exit)], ['רדיו · צופר · מצלמה', TK(I.radio) + TK(I.horn) + TK(I.cam)], ['עבודת מונית (במונית)', TK(I.taxi)]]],
  ['מטוס קרב', [['קריאה למטוס', 'תפריט ההפסקה'], ['היגוי וגובה', 'ג׳ויסטיק'], ['דחף', TK(I.gas) + TK(I.brake)], ['תותח · טילים · פצצות', TK(I.cannon) + TK(I.missile) + TK(I.bomb)], ['יציאה / צניחה', TK(I.exit)]]],
  ['כללי', [['הטלפון (כל היכולות)', 'כפתור הטלפון'], ['גלגל נשקים', 'לחיצה ארוכה על סמל הנשק'], ['גובה במסוק / תעופה / צלילה', '▲ / ▼'], ['סיבוב מצלמה', 'גרירה בצד ימין'], ['מפה', 'הקשה על המפה הקטנה'], ['הפסקה ותפריט', TK(I.pause)], ['דילוג על סצנה', 'הקשה על המסך']]],
];

export class UI {
  constructor(root) {
    this.root = root;
    this.layer = el('div', 'ui-layer'); root.appendChild(this.layer);
    this.letterbox = el('div', 'letterbox', '<i></i><i></i>'); root.appendChild(this.letterbox);
    this.fadeEl = el('div', 'fader'); root.appendChild(this.fadeEl);
    this.vignette = el('div', 'vignette'); root.insertBefore(this.vignette, root.firstChild);
    this.sceneFaderEl = el('div', 'scene-fader'); root.insertBefore(this.sceneFaderEl, root.firstChild);
    this.filmEl = el('div', 'film-credit'); root.appendChild(this.filmEl);
    this.skipEl = el('div', 'cine-skip', ''); root.appendChild(this.skipEl);
    this.filmTimers = [];
    this.cur = null;
    this.focusIdx = 0;
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  setLetterbox(on) { this.letterbox.classList.toggle('on', on); }
  sceneFade(on) { this.sceneFaderEl.classList.toggle('on', on); }
  cineSkip(on) {
    if (on) this.skipEl.textContent = G.touchMode ? 'הקש על המסך כדי לדלג' : 'רווח / לחיצה לדילוג';
    this.skipEl.classList.toggle('on', on);
  }
  // film titles. timed=true: wall clock (ms); timed=false: driven by filmTick(seconds)
  filmCredits(list, timed = true) {
    this.filmTimers.forEach(clearTimeout); this.filmTimers = [];
    this.filmEl.classList.remove('on');
    this.filmList = null; this.filmCur = -1;
    if (!list) return;
    if (!timed) { this.filmList = list; return; }
    for (const c of list) {
      this.filmTimers.push(setTimeout(() => { this.filmEl.innerHTML = c.html; this.filmEl.classList.add('on'); }, c.at));
      this.filmTimers.push(setTimeout(() => this.filmEl.classList.remove('on'), c.at + c.dur));
    }
  }
  filmTick(t) {
    if (!this.filmList) return;
    let idx = -1;
    this.filmList.forEach((c, i) => { if (t >= c.at && t < c.at + c.dur) idx = i; });
    if (idx !== this.filmCur) {
      this.filmCur = idx;
      if (idx >= 0) { this.filmEl.innerHTML = this.filmList[idx].html; this.filmEl.classList.add('on'); }
      else this.filmEl.classList.remove('on');
    }
  }
  fade(on, ms = 600) { this.fadeEl.style.transitionDuration = ms + 'ms'; this.fadeEl.classList.toggle('on', on); }

  clear() { this.layer.innerHTML = ''; this.cur = null; this.layer.className = 'ui-layer'; this.root.classList.remove('menu-open'); }

  buttons(container) { return [...container.querySelectorAll('button:not([disabled])')]; }
  focus(i) {
    const bs = this.buttons(this.layer); if (!bs.length) return;
    this.focusIdx = (i + bs.length) % bs.length;
    bs.forEach((b, k) => b.classList.toggle('focus', k === this.focusIdx));
  }
  onKey(e) {
    if (!this.cur) return;
    if (this.cur === 'map') {
      if (e.code === 'Escape' || e.code === 'KeyM' || e.code === 'Tab') { e.preventDefault(); this.closeMap(); }
      return;
    }
    const bs = this.buttons(this.layer);
    if (e.code === 'ArrowDown') { e.preventDefault(); this.focus(this.focusIdx + 1); if (G.audio) G.audio.ui('tick'); }
    else if (e.code === 'ArrowUp') { e.preventDefault(); this.focus(this.focusIdx - 1); if (G.audio) G.audio.ui('tick'); }
    else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); if (!e.repeat && bs[this.focusIdx]) bs[this.focusIdx].click(); }
    else if (e.code === 'Escape' || e.code === 'Backspace') {
      if (this.back) { e.preventDefault(); this.back(); }
    }
  }

  panel(cls, html) {
    const name = this.cur;
    this.clear();
    this.cur = name;
    const p = el('div', 'menu ' + cls, html);
    this.focusIdx = 0;
    this.layer.appendChild(p);
    this.layer.classList.add('active');
    this.root.classList.add('menu-open');
    p.querySelectorAll('button').forEach((b) => {
      b.addEventListener('mouseenter', () => { const bs = this.buttons(this.layer); this.focus(bs.indexOf(b)); });
    });
    setTimeout(() => this.focus(0), 0);
    return p;
  }

  // ---------------------------------------------------------------- main menu
  mainMenu(hasSave) {
    this.cur = 'main';
    const p = this.panel('main', `
      <div class="logo"><div class="l1"><span class="neon">NEON</span><span class="bay">BAY</span></div><div class="he">מפרץ ניאון</div><div class="ult">ULTIMATE EDITION</div><div class="tag">עיר, איים, ים ושמיים. אינסוף אפשרויות.</div><div class="credit"><div class="avatar"><img src="__AUTHOR_IMG__" alt="ישראל בלעיש" draggable="false"></div><div class="ct"><span>משחק מאת</span><b>ישראל בלעיש</b></div></div></div>
      <nav>
        ${hasSave ? '<button data-a="continue">המשך משחק</button>' : ''}
        <button data-a="new">משחק חדש</button>
        <button data-a="settings">הגדרות</button>
        <button data-a="controls">${ctlWord()}</button>
        <button data-a="credits">קרדיטים</button>
      </nav>
      <div class="foot"><span>© 2026 ישראל בלעיש · כל הזכויות שמורות</span><span class="foot-l">${canFullscreen() ? '<a class="fs-btn" data-a="fullscreen">⛶ מסך מלא</a>' : ''}<span class="ver">גרסה ${VERSION}</span></span></div>`);
    this.back = null;
    p.querySelector('nav').addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a; if (!a) return;
      if (G.audio) G.audio.ui('select');
      if (a === 'new') {
        if (hasSave) this.confirm('להתחיל משחק חדש? ההתקדמות השמורה תימחק.', () => G.game.newGame(), () => this.mainMenu(hasSave));
        else G.game.newGame();
      }
      if (a === 'continue') G.game.continueGame();
      if (a === 'settings') this.settings(() => this.mainMenu(hasSave));
      if (a === 'controls') this.controls(() => this.mainMenu(hasSave));
      if (a === 'credits') this.credits(() => this.mainMenu(hasSave));
    });
    const fs = p.querySelector('.fs-btn');
    if (fs) fs.addEventListener('click', () => toggleFullscreen());
  }

  // ---------------------------------------------------------------- credits
  credits(back) {
    this.cur = 'credits';
    const p = this.panel('credits', `
      <div class="cr-scroll">
        <div class="cr-logo"><span class="neon">NEON</span><span class="bay">BAY</span></div>
        <div class="cr-he">מפרץ ניאון</div>
        <div class="cr-author"><div class="avatar big"><img src="__AUTHOR_IMG__" alt="ישראל בלעיש" draggable="false"></div><div class="ct"><span>משחק מאת</span><b>ישראל בלעיש</b></div></div>
        <div class="cr-grid">
          <div><h4>רעיון, הפקה ובימוי</h4><p>ישראל בלעיש</p></div>
          <div><h4>עיצוב העיר והדמויות</h4><p>ישראל בלעיש</p></div>
          <div><h4>סיפור ומשימות</h4><p>ישראל בלעיש</p></div>
          <div><h4>מוזיקה וסאונד</h4><p>מוזיקה מקורית בסינתזה חיה</p></div>
        </div>
        <div class="cr-cast"><h4>בהשתתפות</h4><p>רוני · מוטי המוסכניק · שושנה · ויקטור והנחשים</p></div>
        <div class="cr-tech"><h4>טכנולוגיה</h4><p>WebGL · Web Audio · three.js</p></div>
        <div class="cr-tech"><h4>האנשים בעיר</h4><p>דמויות <bdi dir="ltr">MakeHuman (CC0)</bdi> דרך <bdi dir="ltr">ara3d (MIT)</bdi> · לכידת תנועה <bdi dir="ltr">CMU Graphics Lab Motion Capture Database</bdi></p></div>
        <div class="cr-lic"><bdi dir="ltr">The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.</bdi><br>מנוע תלת־ממד <bdi dir="ltr">three.js © three.js authors — MIT License</bdi> · דחיסת מודלים <bdi dir="ltr">meshoptimizer — MIT License</bdi> · גופן <bdi dir="ltr">Rubik — SIL Open Font License 1.1</bdi><br>כל הדמויות, השמות והמותגים במשחק בדיוניים. כל דמיון למציאות מקרי.</div>
        <div class="cr-ver">גרסה ${VERSION} · © 2026 ישראל בלעיש</div>
      </div>
      <nav><button data-a="back">חזרה</button></nav>`);
    this.back = back;
    p.querySelector('nav').addEventListener('click', () => back());
    // film-style roll when the credits do not fit the screen; any manual scroll takes over
    const sc = p.querySelector('.cr-scroll');
    const t0 = performance.now();
    let user = false;
    const stop = () => { user = true; };
    sc.addEventListener('wheel', stop, { passive: true }); sc.addEventListener('pointerdown', stop); sc.addEventListener('touchstart', stop, { passive: true });
    const roll = () => {
      if (!sc.isConnected || user) return;
      const max = sc.scrollHeight - sc.clientHeight;
      const el = performance.now() - t0 - 2500;
      if (max > 2 && el > 0) sc.scrollTop = Math.min(max, (el / 1000) * 30);
      if (max <= 2 || sc.scrollTop < max) requestAnimationFrame(roll);
    };
    requestAnimationFrame(roll);
  }

  // ---------------------------------------------------------------- intro sequence
  // gate: wait for first interaction (needed for audio), then play the studio intro
  gate(onStart) {
    const boot = document.getElementById('boot');
    if (!boot) { onStart(); return; }
    boot.classList.add('ready');
    const sub = boot.querySelector('.boot-sub');
    if (sub) sub.innerHTML = `<span class="press">${G.touchMode ? 'גע במסך כדי להתחיל' : 'לחץ על מקש כלשהו או על המסך כדי להתחיל'}</span>`;
    const tip = document.createElement('div'); tip.className = 'boot-tip';
    tip.innerHTML = '<b>טיפ:</b> ' + randomTip();
    boot.appendChild(tip);
    let done = false;
    const go = (e) => {
      if (done) return; done = true;
      if (e && e.type === 'keydown') { e.preventDefault(); e.stopImmediatePropagation(); }
      window.removeEventListener('keydown', go, true); window.removeEventListener('pointerdown', go, true);
      onStart();
    };
    window.addEventListener('keydown', go, true); window.addEventListener('pointerdown', go, true);
  }

  intro(onReveal, onDone) {
    const root = el('div', 'intro', `
      <div class="in-card"><div class="avatar huge"><img src="__AUTHOR_IMG__" alt="ישראל בלעיש" draggable="false"></div><div class="in-name">ישראל בלעיש</div><div class="in-pres">מציג</div></div>
      <div class="in-logo"><div class="l1"><span class="neon">NEON</span><span class="bay">BAY</span></div><div class="he">מפרץ ניאון</div></div>
      <div class="in-skip">${G.touchMode ? 'הקש על המסך כדי לדלג' : 'לחץ על מקש כלשהו כדי לדלג'}</div>`);
    this.root.appendChild(root);
    const timers = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    let finished = false;
    const finish = (skipped) => {
      if (finished) return; finished = true;
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', skip, true); window.removeEventListener('pointerdown', skip, true);
      onReveal();
      root.classList.add('out');
      setTimeout(() => { root.remove(); onDone && onDone(); }, skipped ? 500 : 1100);
    };
    // the key that skips must not also click the menu button that appears underneath
    const skip = (e) => { if (e.type === 'keydown') { e.preventDefault(); e.stopImmediatePropagation(); } finish(true); };
    setTimeout(() => { window.addEventListener('keydown', skip, true); window.addEventListener('pointerdown', skip, true); }, 250);
    at(250, () => { root.classList.add('s1'); if (G.audio) G.audio.introBoom(); });
    at(3000, () => root.classList.add('s1out'));
    at(3500, () => { root.classList.add('s2'); if (G.audio) G.audio.neonBuzz(); });
    at(4700, () => { if (G.audio) G.audio.setMenuMusic(true); });
    at(6000, () => finish(false));
  }

  confirm(text, yes, no) {
    this.cur = 'confirm';
    const p = this.panel('confirm', `<h2>${text}</h2><nav><button data-a="y">כן</button><button data-a="n">לא</button></nav>`);
    this.back = no;
    p.querySelector('nav').addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; if (a === 'y') yes(); if (a === 'n') no(); });
  }

  // ---------------------------------------------------------------- pause
  pauseMenu() {
    this.cur = 'pause';
    const P = G.player;
    const st = G.stats;
    const prog = G.missions ? G.missions.progressText() : '';
    const p = this.panel('pause', `
      <h1>הפסקה</h1>
      <div class="pause-grid">
        <nav>
          <button data-a="resume">חזרה למשחק</button>
          ${P.state !== 'playing' ? '' : `<div class="pm-row"><button data-a="phone" class="jetbtn">הטלפון</button>${P.aircraft ? '' : '<button data-a="jet" class="jetbtn">מטוס קרב ✈</button>'}</div>`}
          <button data-a="map">מפה</button>
          <button data-a="save">שמירת משחק</button>
          <button data-a="settings">הגדרות</button>
          <button data-a="controls">${ctlWord()}</button>
          <button data-a="quit">יציאה לתפריט הראשי</button>
        </nav>
        <div class="stats">
          <h3>סטטיסטיקה</h3>
          <div><span>כסף</span><b>${formatMoney(P.money)}</b></div>
          <div><span>משימות</span><b>${prog}</b></div>
          <div><span>אסימוני ניאון</span><b>${(G.save.tokens || []).length} / ${G.city.tokens.length}</b></div>
          <div><span>רכבים שנגנבו</span><b>${st.carsStolen}</b></div>
          <div><span>קפיצות פעלולים</span><b>${st.jumps}</b></div>
          <div><span>הרוגים</span><b>${st.kills}</b></div>
        </div>
      </div>`);
    this.back = () => G.game.resume();
    p.querySelector('nav').addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a; if (!a) return;
      if (G.audio) G.audio.ui('select');
      if (a === 'resume') G.game.resume();
      if (a === 'jet') { G.game.resume(); G.game.callJet(); }
      if (a === 'map') this.openMap(() => this.pauseMenu());
      if (a === 'phone') { G.game.resume(); setTimeout(() => G.phone.open(), 30); }
      if (a === 'save') { const ok = G.game.saveGame(); const b = e.target.closest('button'); b.textContent = ok ? 'נשמר ✓' : 'השמירה נכשלה'; }
      if (a === 'settings') this.settings(() => this.pauseMenu());
      if (a === 'controls') this.controls(() => this.pauseMenu());
      if (a === 'quit') this.confirm('לצאת לתפריט? התקדמות שלא נשמרה תאבד.', () => G.game.quitToMenu(), () => this.pauseMenu());
    });
  }

  // ---------------------------------------------------------------- settings
  settings(back) {
    this.cur = 'settings';
    const s = G.settings;
    const q = (v) => (s.quality === v ? 'selected' : '');
    const p = this.panel('settings', `
      <h1>הגדרות</h1>
      <div class="form">
        <label><span>עוצמת קול</span><input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-k="volume"></label>
        <label><span>מוזיקה ברדיו</span><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-k="music"></label>
        <label><span>רגישות מצלמה</span><input type="range" min="0.3" max="2.5" step="0.05" value="${s.sensitivity}" data-k="sensitivity"></label>
        <label><span>היפוך ציר אנכי</span><input type="checkbox" ${s.invertY ? 'checked' : ''} data-k="invertY"></label>
        <label><span>איכות גרפיקה</span><select data-k="quality"><option value="auto" ${q('auto')}>אוטומטי</option><option value="low" ${q('low')}>נמוכה</option><option value="medium" ${q('medium')}>בינונית</option><option value="high" ${q('high')}>גבוהה</option></select></label>
        <label><span>שדה ראייה</span><input type="range" min="55" max="85" step="1" value="${s.fov || 66}" data-k="fov"></label>
        <label><span>הצגת FPS</span><input type="checkbox" ${s.showFps ? 'checked' : ''} data-k="showFps"></label>
        <label class="wide"><span>מצב חופשי: כל הנשקים + כסף ללא הגבלה</span><input type="checkbox" ${s.sandbox ? 'checked' : ''} data-k="sandbox"></label>
      </div>
      <nav class="row"><button data-a="back">חזרה</button><button data-a="reset" class="danger">איפוס התקדמות</button></nav>`);
    p.querySelectorAll('[data-k]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const k = inp.dataset.k;
        s[k] = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' ? inp.value : parseFloat(inp.value);
        if (k === 'volume' || k === 'music') { if (G.audio) G.audio.setVolume(); }
        if (k === 'quality') G.game.applyQuality();
        if (k === 'sandbox' && G.state !== 'menu') G.game.applySandbox();
        G.game.saveSettings();
      });
    });
    this.back = back;
    p.querySelector('nav').addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'back') back();
      if (a === 'reset') this.confirm('למחוק את כל ההתקדמות השמורה? לא ניתן לבטל.', () => { G.game.resetProgress(); if (G.state === 'menu') this.mainMenu(false); else this.settings(back); }, () => this.settings(back));
    });
  }

  controls(back) {
    this.cur = 'controls';
    const touch = G.touchMode;
    const cell = (k) => (touch ? (k.startsWith('<') ? `<span class="tk">${k}</span>` : `<span class="tk txt">${k}</span>`) : `<kbd>${k}</kbd>`);
    const cols = (touch ? TOUCH_CONTROLS : CONTROLS).map(([title, rows]) => `<div class="ctl-col"><h3>${title}</h3>${rows.map(([a, k]) => `<div class="row"><span>${a}</span>${cell(k)}</div>`).join('')}</div>`).join('');
    const p = this.panel('controls', `<h1>${ctlWord()}</h1><div class="ctl">${cols}</div><nav><button data-a="back">חזרה</button></nav>`);
    this.back = back;
    p.querySelector('nav').addEventListener('click', () => back());
  }

  // ---------------------------------------------------------------- shop
  shop(onClose) {
    this.cur = 'shop';
    const P = G.player;
    const items = [
      ...['pistol', 'smg', 'shotgun', 'rpg'].map((id) => {
        const w = WEAPONS[id];
        const owned = P.hasAmmo(id) || id in P.ammo;
        return { id, name: w.name, price: owned ? w.ammoPrice : w.price, desc: owned ? `תחמושת +${w.ammoPack}` : `כולל ${w.ammoPack} כדורים`, kind: owned ? 'ammo' : 'weapon' };
      }),
      { id: 'armor', name: 'שכפ״ץ', price: 250, desc: 'מגן מלא', kind: 'armor' },
    ];
    const p = this.panel('shop', `
      <h1>התותחן · נשק ותחמושת</h1>
      <div class="money">${formatMoney(P.money)}</div>
      <nav>${items.map((it, i) => `<button data-i="${i}" ${P.money < it.price ? 'class="poor"' : ''}><span class="n">${it.name}</span><span class="d">${it.desc}</span><span class="p">${formatMoney(it.price)}</span></button>`).join('')}
      <button data-a="close">יציאה מהחנות</button></nav>`);
    const close = () => { this.clear(); onClose(); };
    this.back = close;
    p.querySelector('nav').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a === 'close') { close(); return; }
      const it = items[+b.dataset.i];
      if (P.money < it.price) { if (G.audio) G.audio.ui('empty'); return; }
      P.addMoney(-it.price);
      if (it.kind === 'armor') P.char.armor = 100;
      else P.giveWeapon(it.id, WEAPONS[it.id].ammoPack);
      if (G.audio) G.audio.ui('buy');
      this.shop(onClose);
    });
  }

  // ---------------------------------------------------------------- full map
  openMap(back) {
    this.cur = 'map';
    this.clear();
    this.cur = 'map';
    const wrap = el('div', 'bigmap', `<canvas></canvas><div class="legend">
      <h3>מקרא</h3>
      <div><i class="lg house"></i>הבית (שמירה)</div><div><i class="lg mission"></i>משימה חדשה</div><div><i class="lg gun"></i>חנות נשק</div>
      <div><i class="lg spray"></i>צבע מהיר (ניקוי מבוקש)</div><div><i class="lg jet"></i>בסיס מטוסי קרב</div><div><i class="lg hospital"></i>בית חולים</div><div><i class="lg police"></i>תחנת משטרה</div><div><i class="lg gas"></i>תחנת דלק</div><div><i class="lg cafe"></i>בית קפה / בר</div><div><i class="lg ems"></i>אמבולנס / כבאית בפעולה</div><div><i class="lg waypoint"></i>נקודת ציון</div>
      ${G.touchMode ? '<p>הקשה מסמנת נקודת ציון · צביטה להגדלה · גרירה להזזה</p>' : '<p>לחיצה על המפה מסמנת נקודת ציון · גלגלת להגדלה · גרירה להזזה</p><p class="close">M / Esc לסגירה</p>'}</div>
      <button class="map-close" aria-label="סגירת המפה">✕</button>`);
    this.layer.appendChild(wrap);
    this.layer.classList.add('active');
    this.root.classList.add('menu-open');
    const cvs = wrap.querySelector('canvas');
    const ctx = cvs.getContext('2d');
    const city = G.city;
    let zoom = 1.08, ox = -40, oz = 0;
    { const P = G.player.pos; if (Math.abs(P.x) > 560 || Math.abs(P.z) > 560) { zoom = 0.45; ox = P.x * 0.5; oz = P.z * 0.5; } }
    let moved = false;
    const draw = () => {
      if (this.cur !== 'map') return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = cvs.clientWidth, H = cvs.clientHeight;
      if (cvs.width !== Math.round(W * dpr)) { cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#1f4f6e'; ctx.fillRect(0, 0, W, H);
      const base = Math.min(W, H) / 1000;
      const s = base * zoom;
      const toS = (x, z) => [W / 2 + (x - ox) * s, H / 2 + (z - oz) * s];
      const half = city.mapSize / 2;
      const [mx, my] = toS(-half, -half);
      ctx.imageSmoothingEnabled = true;
      if (G.world2) { const [wx, wy] = toS(0, 0); G.world2.drawMap(ctx, wx, wy, s); }
      ctx.drawImage(city.mapCanvas, mx, my, city.mapSize * s, city.mapSize * s);
      // district labels
      ctx.font = `700 ${Math.max(10, 13 * Math.sqrt(zoom))}px Rubik, Arial`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.55)';
      const labels = [['מגדלי המפרץ', 80, -160], ['חוף הזהב', -440, -40], ['העיר העתיקה', -160, 140], ['הנמל', 240, 330], ['גבעת הגפנים', 240, 60], ['הפארק הגדול', 0, 80], ['מרכז העיר', -170, -150], ['נווה צפון', 0, -365], ['אזור התעשייה', 40, 330]];
      if (G.world2) labels.push(...G.world2.labels());
      for (const [n, x, z] of labels) { const [a, b] = toS(x, z); ctx.fillText(n, a, b); }
      if (G.hud.route && G.hud.route.pts.length > 1) {
        ctx.strokeStyle = G.hud.route.color; ctx.lineWidth = 3; ctx.beginPath();
        G.hud.route.pts.forEach((p, i) => { const [a, b] = toS(p.x, p.z); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); });
        ctx.stroke();
      }
      for (const b of G.hud.collectBlips()) { const [a, c] = toS(b.x, b.z); drawBlip(ctx, a, c, b, G.realTime, 1.3); }
      const P = G.player;
      const [px, py] = toS(P.pos.x, P.pos.z);
      const hd = P.vehicle ? P.vehicle.yaw : P.char.yaw;
      ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI - hd);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    const scale = () => (Math.min(cvs.clientWidth, cvs.clientHeight) / 1000) * zoom;
    // keep the world point under (cx, cy) fixed while zooming
    const zoomAt = (cx, cy, z, wx, wz) => {
      const r = cvs.getBoundingClientRect();
      if (wx === undefined) { const s0 = scale(); wx = ox + (cx - r.left - cvs.clientWidth / 2) / s0; wz = oz + (cy - r.top - cvs.clientHeight / 2) / s0; }
      zoom = clamp(z, 0.32, 6);
      const s = scale();
      ox = wx - (cx - r.left - cvs.clientWidth / 2) / s; oz = wz - (cy - r.top - cvs.clientHeight / 2) / s;
    };
    cvs.addEventListener('wheel', (e) => { zoomAt(e.clientX, e.clientY, zoom * (e.deltaY < 0 ? 1.15 : 0.87)); e.preventDefault(); }, { passive: false });
    // pointer events: mouse drag / one-finger pan, two-finger pinch zoom + pan, tap or click sets a waypoint
    const ptrs = new Map();
    let pinch0 = 0, zoom0 = zoom, sx0 = 0, sy0 = 0, pw = null;
    cvs.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { cvs.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) { moved = false; sx0 = e.clientX; sy0 = e.clientY; }
      else {
        const [a, b] = [...ptrs.values()];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoom; moved = true;
        const r = cvs.getBoundingClientRect(), s = scale(), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        pw = { x: ox + (mx - r.left - cvs.clientWidth / 2) / s, z: oz + (my - r.top - cvs.clientHeight / 2) / s };
      }
    });
    cvs.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      if (ptrs.size >= 2) {
        p.x = e.clientX; p.y = e.clientY;
        const [a, b] = [...ptrs.values()];
        if (pinch0 > 10 && pw) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, zoom0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch0, pw.x, pw.z);
        return;
      }
      if (Math.abs(e.clientX - sx0) + Math.abs(e.clientY - sy0) > 7) moved = true;
      if (moved) { const s = scale(); ox -= (e.clientX - p.x) / s; oz -= (e.clientY - p.y) / s; }
      p.x = e.clientX; p.y = e.clientY;
    });
    const end = (e) => {
      if (!ptrs.delete(e.pointerId)) return;
      if (ptrs.size === 1) { const [q] = [...ptrs.values()]; sx0 = q.x; sy0 = q.y; pw = null; } // the remaining finger keeps panning
      if (ptrs.size || moved || e.type !== 'pointerup' || this.cur !== 'map') return;
      const r = cvs.getBoundingClientRect();
      const s = scale();
      const x = ox + (e.clientX - r.left - cvs.clientWidth / 2) / s, z = oz + (e.clientY - r.top - cvs.clientHeight / 2) / s;
      if (G.waypoint && Math.hypot(G.waypoint.x - x, G.waypoint.z - z) < 25 / zoom) G.waypoint = null;
      else G.waypoint = { x, z };
      if (G.game) G.game.routeDirty = true;
      if (G.audio) G.audio.ui('tick');
    };
    cvs.addEventListener('pointerup', end); cvs.addEventListener('pointercancel', end);
    wrap.querySelector('.map-close').addEventListener('click', () => this.closeMap());
    this.mapBack = back;
  }
  closeMap() {
    this.clear();
    if (this.mapBack) this.mapBack();
  }
}
