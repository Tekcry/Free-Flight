import { bakeRows } from './gen.js';
import { JOBS, ORDER } from './synth.js';
// rows of terrain on request, or every sound in the game, sent back one at a time as they are finished
onmessage = e => { if (e.data === 'sound') { for (const k of ORDER) { const c = JOBS[k](); postMessage([k, c], c.map(a => a.buffer)); } postMessage(null); return; } const r = bakeRows(...e.data); postMessage(r, [r.H.buffer, r.bio.buffer, r.A.buffer, r.M.buffer]); };
