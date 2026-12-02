// Achievements + the persistent "ultimate" profile (powers, garage, favourites, outfit, treasures, records…)
import { G } from './globals.js';

const KEY = 'neonbay_ultimate_v1';
const mem = {};
export function profileLoad() {
  try { const v = localStorage.getItem(KEY); if (v) return JSON.parse(v); } catch (e) { /* storage unavailable */ }
  return mem[KEY] ? JSON.parse(mem[KEY]) : null;
}
export function profileSave(p) {
  const j = JSON.stringify(p);
  mem[KEY] = j;
  try { localStorage.setItem(KEY, j); } catch (e) { /* session only */ }
}

export const ACH = [
  { id: 'god', name: 'בלתי מנוצח', desc: 'הפעל מצב אלמוות' },
  { id: 'flyer', name: 'גיבור השמיים', desc: 'טוס 2 ק״מ בכוח התעופה' },
  { id: 'speed', name: 'ברק', desc: 'הפעל מהירות על' },
  { id: 'boom', name: 'יוצר הפיצוצים', desc: 'צור פיצוץ בכוח' },
  { id: 'airstrike', name: 'גשם של אש', desc: 'הזמן תקיפה אווירית' },
  { id: 'remote', name: 'שלט רחוק', desc: 'השתלט מרחוק על רכב' },
  { id: 'flyingcar', name: 'מכונית מעופפת', desc: 'הפוך מכונית למעופפת' },
  { id: 'teleport', name: 'קפיצת חלל', desc: 'השתמש בטלפורט 5 פעמים', goal: 5 },
  { id: 'collector', name: 'אספן', desc: 'הזמן 10 כלי רכב שונים', goal: 10 },
  { id: 'pilot', name: 'טייס', desc: 'הטס כלי טיס כלשהו' },
  { id: 'rooftop', name: 'נחיתה על הגג', desc: 'הנחת מסוק על גג בניין' },
  { id: 'sailor', name: 'יורד ים', desc: 'שוט קילומטר בכלי שיט', goal: 1000 },
  { id: 'deep', name: 'מעמקים', desc: 'צלול עם הצוללת לעומק 30 מ׳' },
  { id: 'biker', name: 'רוכב אמיץ', desc: 'רכב על אופנוע ב־150 קמ״ש' },
  { id: 'amphib', name: 'דו־חי', desc: 'צא מהים אל החוף ברכב האמפיבי' },
  { id: 'mansion', name: 'בעל האחוזה', desc: 'הגע לאי האחוזה' },
  { id: 'base', name: 'הבסיס הסודי', desc: 'היכנס לתוך הר הגעש' },
  { id: 'treasure', name: 'צייד אוצרות', desc: 'מצא תיבת אוצר' },
  { id: 'alltreasure', name: 'שודד הים', desc: 'מצא את כל תיבות האוצר' },
  { id: 'rare', name: 'נדיר', desc: 'מצא רכב נדיר' },
  { id: 'storm', name: 'אדון הסערה', desc: 'זמן סופת ברקים' },
  { id: 'snow', name: 'חורף בעיר', desc: 'הורד שלג על העיר' },
  { id: 'fireworks', name: 'חגיגה', desc: 'הפעל מופע זיקוקים' },
  { id: 'race', name: 'מנצח', desc: 'סיים מרוץ כלשהו' },
  { id: 'goodsamaritan', name: 'השומר של העיר', desc: 'עזור ל־5 אנשים באירועי רחוב', goal: 5 },
  { id: 'ufo', name: 'מבקר מכוכב אחר', desc: 'הרם רכב בקרן המשיכה של הצלחת' },
  { id: 'allraces', name: 'אלוף המרוצים', desc: 'סיים את כל המרוצים', goal: 4 },
  { id: 'survivor', name: 'שורד', desc: 'שרוד מרדף 5 כוכבים' },
  { id: 'rescue', name: 'מציל', desc: 'הצל שחיין בים' },
  { id: 'hero', name: 'חליפת גיבור', desc: 'לבש את חליפת גיבור העל' },
  { id: 'maxgun', name: 'נשקייה מלאה', desc: 'שדרג נשק לרמה 5' },
  { id: 'weather', name: 'מזג אוויר לפי הזמנה', desc: 'שנה את מזג האוויר מהטלפון' },
];

export class Achievements {
  constructor() {
    this.p = profileLoad() || {};
    this.p.ach = this.p.ach || {};
    this.p.prog = this.p.prog || {};
    this.saveT = 0;
  }
  get profile() { return this.p; }
  has(id) { return !!this.p.ach[id]; }
  count() { return Object.keys(this.p.ach).length; }
  // increment a counted goal, or unlock directly
  event(id, amount = 1) {
    const a = ACH.find((x) => x.id === id);
    if (!a || this.p.ach[id]) return;
    if (a.goal) {
      this.p.prog[id] = (this.p.prog[id] || 0) + amount;
      if (this.p.prog[id] < a.goal) { this.dirty(); return; }
    }
    this.p.ach[id] = Date.now();
    this.dirty();
    if (G.hud) G.hud.achievement(a.name, a.desc);
    if (G.audio) G.audio.jingle('pass');
  }
  progress(id) { const a = ACH.find((x) => x.id === id); return a && a.goal ? Math.min(a.goal, this.p.prog[id] || 0) : this.p.ach[id] ? 1 : 0; }
  dirty() { this.saveT = 0.5; }
  update(dt) {
    if (this.saveT > 0) { this.saveT -= dt; if (this.saveT <= 0) profileSave(this.p); }
  }
  flush() { profileSave(this.p); }
}
