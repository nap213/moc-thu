import crypto from 'node:crypto';
const COOKIE='mocthu_ai_session',TTL=7*86400000;
export function configured(){return Boolean(process.env.AI_EDITOR_USER && (process.env.AI_EDITOR_PASS||'').length>=24 && (process.env.SESSION_SECRET||'').length>=32);}
const equal=(a,b)=>crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(),crypto.createHash('sha256').update(String(b)).digest());
export function credentials(user,pass){return configured() && equal(user,process.env.AI_EDITOR_USER) && equal(pass,process.env.AI_EDITOR_PASS);}
function sign(payload){return crypto.createHmac('sha256',process.env.SESSION_SECRET||'').update('ai-editor-v1\0'+process.env.AI_EDITOR_USER+'\0'+process.env.AI_EDITOR_PASS+'\0'+payload).digest('base64url');}
export function session(){const p=Date.now()+'.'+crypto.randomBytes(24).toString('hex');return p+'.'+sign(p);}
export function editor(req){if(!configured())return false;const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);if(!token||token.length>200)return false;const [time,nonce,sig,...rest]=token.split('.');const age=Date.now()-Number(time);return !rest.length&&/^\d{13}$/.test(time)&&/^[a-f0-9]{48}$/.test(nonce||'')&&!!sig&&age>=0&&age<TTL&&equal(sig,sign(time+'.'+nonce));}
export function cookie(token='',expired=false){return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/api/ai; Max-Age=${expired?0:TTL/1000}${process.env.VERCEL==='1'||process.env.NODE_ENV==='production'?'; Secure':''}`;}
