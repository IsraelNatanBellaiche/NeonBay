// Input hints: keyboard keys on desktop, button icons on touch screens.
// Texts can embed {key:action} tokens; fillKeys() swaps them for the right hint.
import { G } from './globals.js';

export const I = {
  pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/></svg>',
  jump: '<svg viewBox="0 0 24 24"><path d="M12 3.5l7.5 8.5h-4.6v8.5H9.1V12H4.5z"/></svg>',
  car: '<svg viewBox="0 0 32 20"><path d="M5 9l3.2-5.2A3 3 0 0 1 10.8 2.4h10.4a3 3 0 0 1 2.6 1.4L27 9h1.5A2.5 2.5 0 0 1 31 11.5V15a1 1 0 0 1-1 1h-2.2a3.6 3.6 0 0 1-7 0h-9.6a3.6 3.6 0 0 1-7 0H2a1 1 0 0 1-1-1v-3.5A2.5 2.5 0 0 1 3.5 9zm4.2-.2h6V4.6h-3.6zm8 0h7.6l-2.4-3.6a1.4 1.4 0 0 0-1.2-.6h-4z"/></svg>',
  exit: '<svg viewBox="0 0 24 24"><path d="M4 3h9v4h-2V5H6v14h5v-2h2v4H4z"/><path d="M14 8l5 4-5 4v-3H9v-2h5z"/></svg>',
  gas: '<svg viewBox="0 0 24 24"><path d="M12 4l8 9h-5v7H9v-7H4z"/></svg>',
  brake: '<svg viewBox="0 0 24 24"><path d="M12 20l-8-9h5V4h6v7h5z"/></svg>',
  hb: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M9.6 7.4h3.3a3 3 0 0 1 0 6h-1.4v3.2H9.6zm1.9 1.7v2.6h1.3a1.3 1.3 0 0 0 0-2.6z"/></svg>',
  radio: '<svg viewBox="0 0 24 24"><path d="M5 9h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm11 2.6a2.9 2.9 0 1 0 0 5.8 2.9 2.9 0 0 0 0-5.8zM5.5 12v1.6h6V12zm0 3v1.6h6V15z"/><path d="M6 8.6L17.5 4l.6 1.5L9.8 8.6z"/></svg>',
  horn: '<svg viewBox="0 0 24 24"><path d="M3 9h4l6-4.5v15L7 15H3z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.6 6a8.6 8.6 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 7h3l1.6-2.2h6.8L17 7h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 7zm8 2.6a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z"/></svg>',
  cannon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="1.8"/><path d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5" stroke="currentColor" stroke-width="2"/></svg>',
  missile: '<svg viewBox="0 0 24 24"><path d="M19.8 4.2c-3.4.1-7 1.9-9.6 4.6L6.8 12.2l5 5 3.4-3.4c2.7-2.6 4.5-6.2 4.6-9.6zM5.4 13.6l-2.6.9 2 2zM8.4 16.6l-2 2 2.1 2 .9-2.6zM9.8 17.6l-3.4-3.4-1.2 1.2 3.4 3.4z"/></svg>',
  bomb: '<svg viewBox="0 0 24 24"><path d="M12 3c2.2 0 3.4 2.6 3.4 6.4v5.2c0 1.8-1.5 3.2-3.4 3.2s-3.4-1.4-3.4-3.2V9.4C8.6 5.6 9.8 3 12 3z"/><path d="M9.6 17.2 8 21.5h8l-1.6-4.3z"/></svg>',
  taxi: '<svg viewBox="0 0 32 16"><text x="16" y="12.5" text-anchor="middle" font-family="Rubik,Arial" font-weight="900" font-size="11">TAXI</text></svg>',
};

const KEYS = { enter: 'F', handbrake: 'רווח', jump: 'רווח', map: 'M', pause: 'Esc', taxi: 'T', radio: 'R', horn: 'H', reload: 'R', sprint: 'Shift', camera: 'V' };
const TOUCH = { enter: I.car, handbrake: I.hb, jump: I.jump, pause: I.pause, taxi: I.taxi, radio: I.radio, horn: I.horn, camera: I.cam };

export function keyHint(a) {
  if (G.touchMode) {
    if (TOUCH[a]) return `<span class="tkey">${TOUCH[a]}</span>`;
    if (a === 'map') return '<span class="tkey txt">המפה הקטנה</span>';
  }
  return `<kbd>${KEYS[a] || a}</kbd>`;
}
export function fillKeys(html) {
  if (!html || typeof html !== 'string' || html.indexOf('{key:') < 0) return html;
  return html.replace(/\{key:(\w+)\}/g, (m, a) => keyHint(a));
}
