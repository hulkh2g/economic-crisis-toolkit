import {readFileSync,existsSync} from 'node:fs';
const events=JSON.parse(readFileSync(new URL('../data/fx-events.json',import.meta.url),'utf8')).events,manifestPath=new URL('../data/fx-source-manifest.json',import.meta.url),manifest=existsSync(manifestPath)?JSON.parse(readFileSync(manifestPath,'utf8')):{sources:{}};
const ids=new Set();for(const e of events){if(!/^[a-z0-9-]+$/.test(e.id)||ids.has(e.id)||! /^[A-Z]{2}$/.test(e.area)||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||e.kind!=='policy_response'||!['primary_text_read','primary_excerpt_verified'].includes(e.verification)||!e.relationship||!e.sourceUrl.startsWith('https://'))throw new Error('Invalid FX event evidence');ids.add(e.id);}
export const fxEvents=area=>events.filter(e=>!area||e.area===area).map(e=>({...e,archive:manifest.sources[e.sourceUrl]||null}));
export const fxEventSource=id=>Object.values(manifest.sources).find(s=>s.id===id&&s.available)||null;
