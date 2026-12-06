// Secret Santa draw + personal invitation links. Zero dependencies, needs Node 18+.
// Usage: node make_draw.mjs participants.csv https://<toi>.gitlab.io/<projet>/
// Writes:
//   public/draw.json  encrypted draw, safe to publish
//   links.html        private: one row per guest with link, code, e-mail and WhatsApp buttons (never commit)
//   links.csv         private: name,email,code,url (never commit)
// The script never prints who draws whom.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes, randomInt, pbkdf2Sync, createCipheriv, createDecipheriv } from "node:crypto";

const ITER = 250000;
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O/1/I/L
const CODE_LEN = 10; // 31^10, about 49 bits, on top of 250k PBKDF2 iterations

// Message sent to each guest. Edit freely.
const SUBJECT = "Ton invitation au dîner de Noël 🎄";
const message = (first, url) =>
  `Salut ${first} ! 🎄\n\nVoici ton invitation au dîner de Noël chez Max, avec ton tirage Secret Santa :\n${url}\n\nLe lien est perso, ne le transfère à personne.`;

const [csvPath = "participants.csv", baseArg = ""] = process.argv.slice(2);
if (!/^https?:\/\//.test(baseArg)) {
  console.error('Missing page URL.\nUsage: node make_draw.mjs participants.csv https://<toi>.gitlab.io/<projet>/\n(GitLab: Deploy > Pages shows the URL.)');
  process.exit(1);
}
const base = baseArg.replace(/#.*$/, "").replace(/\/?$/, "/").replace(/index\.html\/$/, "");

const rows = readFileSync(csvPath, "utf8").replace(/^﻿/, "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
if (rows.length && /^name\s*[;,]/i.test(rows[0])) rows.shift();
const people = rows.map((l, i) => {
  const [name, email = ""] = l.split(/[;,]/).map(x => (x || "").trim());
  if (!name) throw new Error(`Line ${i + 1}: empty name (got "${l}")`);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`Line ${i + 1}: invalid email "${email}"`);
  return { name, email: email.toLowerCase() };
});
if (people.length < 3) throw new Error("Need at least 3 participants.");
if (new Set(people.map(p => p.name.toLowerCase())).size !== people.length) throw new Error("Two participants share the same name. Add an initial to tell them apart.");

// Random cycle: shuffle, then each person gives to the next one. Nobody draws themselves.
const order = [...people];
for (let i = order.length - 1; i > 0; i--) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }

const makeCode = () => { let c = ""; for (let i = 0; i < CODE_LEN; i++) c += ALPHABET[randomInt(ALPHABET.length)]; return c; };
const salt = randomBytes(16);
const entries = {};
const out = [];
const used = new Set();

order.forEach((giver, i) => {
  const receiver = order[(i + 1) % order.length];
  let code; do { code = makeCode(); } while (used.has(code)); used.add(code);
  const bits = pbkdf2Sync(code, salt, ITER, 64, "sha256");
  const key = bits.subarray(0, 32), id = bits.subarray(32, 40).toString("hex");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plain = JSON.stringify({ from: giver.name.split(/\s+/)[0], to: receiver.name });
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final(), cipher.getAuthTag()]);
  entries[id] = { iv: iv.toString("base64"), ct: ct.toString("base64") };
  out.push({ giver, receiver, code, id, key });
});

// Self-check: every code opens exactly its entry, nobody drew themselves, everyone receives once. Nothing printed about pairs.
const received = new Set();
for (const c of out) {
  const e = entries[c.id];
  const ct = Buffer.from(e.ct, "base64");
  const d = createDecipheriv("aes-256-gcm", c.key, Buffer.from(e.iv, "base64"));
  d.setAuthTag(ct.subarray(ct.length - 16));
  const o = JSON.parse(Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]).toString("utf8"));
  if (o.to === c.giver.name) throw new Error("Self draw detected, run again.");
  received.add(o.to);
}
if (received.size !== people.length || Object.keys(entries).length !== people.length) throw new Error("Draw check failed, run again.");

mkdirSync("public", { recursive: true });
writeFileSync("public/draw.json", JSON.stringify({ v: 2, iter: ITER, salt: salt.toString("base64"), entries }));

const fmt = c => `${c.slice(0, 5)}-${c.slice(5)}`;
const list = [...out].sort((a, b) => a.giver.name.localeCompare(b.giver.name)).map(c => {
  const first = c.giver.name.split(/\s+/)[0];
  const url = `${base}#${fmt(c.code)}`;
  return { name: c.giver.name, email: c.giver.email, code: fmt(c.code), url, msg: message(first, url) };
});

const csvq = s => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
writeFileSync("links.csv", "name,email,code,url\n" + list.map(r => [r.name, r.email, r.code, r.url].map(csvq).join(",")).join("\n") + "\n");

const data = JSON.stringify({ subject: SUBJECT, list }).replace(/</g, "\\u003c");
writeFileSync("links.html", `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Liens d'invitation (privé)</title>
<style>
body{font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;padding:24px 16px;background:#160812;color:#fff9ee}
main{max-width:860px;margin:0 auto}
h1{font-size:24px;margin:0 0 4px}
.warn{background:#5a1230;border:1px solid #e8c777;border-radius:12px;padding:10px 14px;margin:12px 0 20px}
.card{display:grid;gap:8px;padding:14px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(232,199,119,.35);margin-bottom:12px}
.card.sent{opacity:.55}
.top{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline}
.top b{font-size:18px}.top span{opacity:.75;font-size:14px}
code{font:14px ui-monospace,Menlo,monospace;color:#e8c777;word-break:break-all}
.btns{display:flex;gap:8px;flex-wrap:wrap}
.btns a,.btns button{font:600 14px system-ui,sans-serif;border-radius:999px;padding:9px 14px;border:1px solid rgba(232,199,119,.6);background:rgba(255,255,255,.08);color:#fff9ee;text-decoration:none;cursor:pointer}
.btns .wa{background:#1f8f4e;border-color:#1f8f4e}.btns .mail{background:#e8c777;color:#2a1604;border-color:#e8c777}
label{font-size:14px;opacity:.85;display:flex;gap:6px;align-items:center}
</style></head><body><main>
<h1>Liens d'invitation</h1>
<p>Un lien par personne. Il ouvre son invitation et son tirage.</p>
<div class="warn">Page privée. Ne la publie pas et ne la partage pas : chaque lien dévoile le tirage de quelqu'un.</div>
<div id="list"></div>
</main>
<script>
var D=${data};
function copy(s,b){var done=function(){var o=b.textContent;b.textContent="Copié ✓";setTimeout(function(){b.textContent=o},1500)};
 if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(s).then(done,function(){fb(s);done()});}else{fb(s);done();}}
function fb(s){var t=document.createElement("textarea");t.value=s;document.body.appendChild(t);t.select();try{document.execCommand("copy")}catch(_){}t.remove();}
function el(tag,attrs,text){var e=document.createElement(tag);for(var k in attrs)e.setAttribute(k,attrs[k]);if(text!=null)e.textContent=text;return e;}
var sent={};try{sent=JSON.parse(localStorage.getItem("xmas.sent")||"{}")}catch(_){}
D.list.forEach(function(r){
 var c=el("div",{class:"card"+(sent[r.code]?" sent":"")});
 var top=el("div",{class:"top"});top.appendChild(el("b",{},r.name));top.appendChild(el("span",{},r.email||"(pas d'e-mail)"));c.appendChild(top);
 var l=el("div");l.appendChild(el("code",{},r.url));c.appendChild(l);
 var k=el("div");k.appendChild(document.createTextNode("Code : "));k.appendChild(el("code",{},r.code));c.appendChild(k);
 var b=el("div",{class:"btns"});
 var cm=el("button",{type:"button"},"Copier le message");cm.onclick=function(){copy(r.msg,cm)};b.appendChild(cm);
 var cl=el("button",{type:"button"},"Copier le lien");cl.onclick=function(){copy(r.url,cl)};b.appendChild(cl);
 if(r.email)b.appendChild(el("a",{class:"mail",href:"mailto:"+encodeURIComponent(r.email)+"?subject="+encodeURIComponent(D.subject)+"&body="+encodeURIComponent(r.msg)},"E-mail"));
 b.appendChild(el("a",{class:"wa",href:"https://wa.me/?text="+encodeURIComponent(r.msg),target:"_blank",rel:"noopener"},"WhatsApp"));
 c.appendChild(b);
 var lb=el("label");var cb=el("input",{type:"checkbox"});cb.checked=!!sent[r.code];
 cb.onchange=function(){sent[r.code]=cb.checked;c.classList.toggle("sent",cb.checked);try{localStorage.setItem("xmas.sent",JSON.stringify(sent))}catch(_){}};
 lb.appendChild(cb);lb.appendChild(document.createTextNode("Envoyé"));c.appendChild(lb);
 document.getElementById("list").appendChild(c);
});
</script></body></html>
`);

console.log(`Draw done for ${people.length} people.`);
console.log("  public/draw.json  -> commit and push (safe, encrypted)");
console.log("  links.html        -> open it in your browser to send each link (private, never commit)");
console.log("  links.csv         -> same links as a table (private, never commit)\n");
for (const r of list) console.log(`${r.name}: ${r.url}`);
