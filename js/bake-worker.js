import { bakeRows } from './gen.js';
onmessage = e => { const r = bakeRows(...e.data); postMessage(r, [r.H.buffer, r.bio.buffer, r.A.buffer, r.M.buffer]); };
