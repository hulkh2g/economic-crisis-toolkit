import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
export function bankCreditEvidence(kind){if(!['definition','api'].includes(kind))return null;const file=({definition:'definition.html',api:'api-definition.json'})[kind];if(!file)return null;const root=new URL('../data/bank-credit-evidence/',import.meta.url),m=JSON.parse(readFileSync(new URL('manifest.json',root))),s=m.entries.find(s=>s.file===file);if(!s)return null;const bytes=readFileSync(new URL(file,root));if(hash(bytes)!==s.sha256)throw new Error('信贷定义原文指纹不符');return {...s,bytes,capturedAt:m.capturedAt};}
