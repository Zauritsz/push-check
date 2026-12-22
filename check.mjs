#!/usr/bin/env node
// node check.mjs [folder]            check everything Git would publish
// node check.mjs --install [folder]  check automatically before every push
// Read-only and offline. Exit code 0: clean. 1: something to look at. 2: could not check.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawnSync } from 'child_process'; import { fileURLToPath } from 'url';
const args = process.argv.slice(2), install = args.includes('--install'), dir = path.resolve(args.find(a => !a.startsWith('--')) || '.');
const git = (...a) => { const r = spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 }); return r.status === 0 ? r.stdout : null; };
const quit = m => { console.error(m); process.exit(2); };
const top = git('rev-parse', '--show-toplevel')?.trim(); if (!top) quit(dir + ' is not a Git folder.');
if (install) {
  const hook = path.resolve(dir, git('rev-parse', '--git-path', 'hooks/pre-push').trim()), me = fileURLToPath(import.meta.url).replace(/\\/g, '/').replace(/'/g, `'\\''`);
  if (fs.existsSync(hook) && !fs.readFileSync(hook, 'utf8').includes('push-check')) quit('This folder already has its own pre-push hook. Nothing was changed.');
  fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.writeFileSync(hook, `#!/bin/sh\n# push-check\nexec node '${me}' "$(git rev-parse --show-toplevel)"\n`, { mode: 0o755 }); console.log('Installed. Every push from this folder is checked first.'); process.exit(0);
}
const SECRET = [['AWS key', /\bAKIA[0-9A-Z]{16}\b/], ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/], ['AI service key', /\bsk-[A-Za-z0-9_-]{20,}/], ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/], ['Google key', /\bAIza[0-9A-Za-z_-]{35}/], ['Stripe key', /\b[rs]k_live_[0-9A-Za-z]{20,}/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/], ['login inside a link', /\b[a-z]+:\/\/[^\s\/:@"'`<>{}$]+:[^\s\/@"'`<>{}$]{3,}@[\w.-]+/], ['password in the code', /\b(password|passwd|secret|api_?key|access_?token)\b["']?\s*[:=]\s*["'][^"'\s<>{}$]{8,}["']/i]];
const PRIVATE = [['e-mail address', /\b(?!no-?reply@)[\w.+-]+@(?!example\.|users\.noreply\.github\.com|noreply\.)[\w-]+\.(?!png|jpe?g|webp|svg|gif|js|css)[A-Za-z]{2,}(\.[A-Za-z]{2,})?\b/], ['your user folder', /\b[A-Z]:[\\/]+Users[\\/]+(?![<%{$]|(user|username|you|name|public|runner\w*)\b)[\w.-]+|\/(Users|home)\/(?![<{$]|(user|username|you|name|runner|shared)\b)[\w.-]+\//i], ['hidden character', /[\u200b\u200e\u200f\u2060\u202a-\u202e\u2066-\u2069]/]];
const FILE = /(^|\/)(\.env(\.(?!example|sample|template)[^/]*)?|id_(rsa|ed25519|ecdsa)|cookies\.txt|credentials(\.json)?|\.git-credentials|\.npmrc|[^/]*\.(pem|key|p12|pfx|mobileprovision|kdbx|sqlite3?|log))$/i;
const allowFile = path.join(top, '.pushcheck-ok'), allow = fs.existsSync(allowFile) ? fs.readFileSync(allowFile, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#')) : [];
const user = os.userInfo().username, me = user.length > 3 && !/^(user|admin|runner|root|administrator)$/i.test(user) ? new RegExp('\\b' + user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i') : null;
const found = [], add = (what, where, hint = '') => { if (!allow.some(a => where === a || where.startsWith(a + ':') || (a.endsWith('/') && where.startsWith(a)))) found.push([what, where, hint]); };
const hide = s => s.length < 9 ? s.slice(0, 2) + '***' : s.slice(0, 4) + '***' + s.slice(-2);   // never print the secret itself
const scan = (text, where) => text.split('\n').forEach((line, i) => {
  if (line.length > 5000) line = line.replace(/base64,[A-Za-z0-9+/=]+/g, '');
  for (const [w, re] of [...SECRET, ...PRIVATE]) { const m = line.match(re); if (m) add(w, `${where}:${i + 1}`, w === 'hidden character' ? 'U+' + m[0].codePointAt(0).toString(16) : hide(m[0])); }
  if (me?.test(line)) add('your Windows or Mac user name', `${where}:${i + 1}`);
});
// 1. the files as they are committed (or staged), not files that Git ignores
const files = (git('-C', top, 'ls-files', '-z', '--cached') ?? quit('Git could not list the files.')).split('\0').filter(Boolean);
for (const f of files) {
  if (FILE.test(f)) add('file that should stay private', f);
  const r = spawnSync('git', ['-C', top, 'show', ':' + f], { maxBuffer: 1 << 28 }); if (r.status !== 0) continue; const b = r.stdout;
  if (b.length > 50e6) add('very big file', f, Math.round(b.length / 1e6) + ' MB');
  if (b.length < 5e6 && !b.subarray(0, 8000).includes(0)) scan(b.toString('utf8'), f);
}
// 2. the history that is not on the server yet: a secret stays there, even when a later commit removes it
const log = git('log', '-p', '--no-color', '--no-ext-diff', '--unified=0', '--format=%x01%h', 'HEAD', '--not', '--remotes') ?? '';
for (const part of log.split('\x01').slice(1)) {
  const id = part.slice(0, part.indexOf('\n')); let f = '';
  for (const l of part.split('\n')) { if (l.startsWith('+++ ')) { f = l.slice(6); if (FILE.test(f) && !files.includes(f)) add('private file in an old commit', `${f}:${id}`); } else if (l[0] === '+') for (const [w, re] of SECRET) { const m = l.match(re); if (m) add(w + ' in an old commit', `${f}:${id}`, hide(m[0])); } }
}
const mail = git('log', '--format=%ae%n%ce', 'HEAD', '--not', '--remotes'); for (const m of new Set((mail || '').split('\n').filter(m => m && !/noreply|@example\./.test(m)))) add('your e-mail in the commits', 'git', hide(m));
for (const [w, at, h] of found.slice(0, 60)) console.log(`${w}: ${at}${h ? '  (' + h + ')' : ''}`); if (found.length > 60) console.log(`and ${found.length - 60} more`);
console.log(found.length ? `\n${found.length} thing${found.length > 1 ? 's' : ''} to look at before you publish. If one is fine, add its line (like README.md or README.md:12) to .pushcheck-ok.` : `Clean: ${files.length} files checked.`); process.exit(found.length ? 1 : 0);
