// UI-røgtest: jsdom, stub for __TAURI__ (invoke + event.listen),
// ingen netværk. Programmet er én side (ui/index.html) med hash-navigation; hver blok indlæser siden med sin egen adresse.
// Brug: npm run test:ui (= node tests/ui/ui-roeg.mjs). Tidszonen er altid UTC. Notifikationspluginnets init-script læses fra
// Cargos register i den version, Cargo.lock binder (eller HM_NOTIF_IIFE). HM_REPO peger testen på en anden kopi af repoet
// (bruges til mutationstest). HM_SOV ganger alle ventetider (fx HM_SOV=4 på en meget belastet maskine).
process.env.TZ = 'UTC';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { dykFraVaern, SIDER, svar, VURD7, dom, NU_MS, UR_AAR, UR_STUB, flytAar, siderIAar, B2, B2C_HULLER, B2C_TEK, B2C_TRAFIK, B2C_VERDEN, KORT, LAND_UD, BESOEG_AAR, BESOEG_LAND, BESOEG_SIDE, BESOEG_UD, BES_404, BES_NOEGLE, BES_SIDER, LOGIN_STIER, LOGIN_UD, MED_TOKEN, NU_ISO, OVERBLIK, REACT, REGEL_HOVED, ROBOT_UD, SIDEN_RK, dage, dykDage, dykSvar, kortRegel, landDage, loginDage, raekke, vaernUd , subSvar, SUB_FIRE, SUB_EN, BES_VAERT, BES_SHOP, BES_API, dageFraTil, driftModel, DRIFT_NAT, DRIFT_UDEN, D_DAGE, DRIFT_ROLIG, DRIFT_IKKE, D_OVERBLIK, D_NAT } from './sider.mjs';
const repo = process.env.HM_REPO || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (!process.env.HM_NOTIF_IIFE) {
  const lock = fs.readFileSync(path.join(repo, 'src-tauri', 'Cargo.lock'), 'utf8');
  const ver = lock.match(/name = "tauri-plugin-notification"\nversion = "([^"]+)"/)[1];
  const reg = path.join(process.env.CARGO_HOME || path.join(os.homedir(), '.cargo'), 'registry', 'src');
  const kilde = fs.readdirSync(reg).map(d => path.join(reg, d, `tauri-plugin-notification-${ver}`, 'src', 'init-iife.js')).find(f => fs.existsSync(f));
  if (!kilde) throw new Error(`tauri-plugin-notification ${ver} findes ikke i ${reg} (kør cargo fetch, eller sæt HM_NOTIF_IIFE)`);
  process.env.HM_NOTIF_IIFE = kilde;
}
const ui = p => fs.readFileSync(path.join(repo, 'ui', p), 'utf8');
let ok = 0, fejl = 0;
const tjek = (navn, betingelse, detalje = '') => { if (betingelse) { ok++; console.log('ok   ' + navn); } else { fejl++; console.log('FEJL ' + navn + (detalje ? ' — ' + detalje : '')); } };
const sov = ms => new Promise(r => setTimeout(r, ms * (Number(process.env.HM_SOV) || 1)));
/* Det faste ur og årstallet bor i sider.mjs, sammen med testdataene. HM_KILDE: det er kopien med et andet årstal, der kører. */
const START_MS = Date.now(); /* uret */
if (UR_AAR !== 2026 && !process.env.HM_KILDE) {
  const fil = fileURLToPath(import.meta.url), kopi = siderIAar();
  const r = spawnSync(process.execPath, ['--input-type=module', '-'], { input: flytAar(fs.readFileSync(fil, 'utf8')).replace("from './sider.mjs'", `from '${kopi}'`), cwd: path.dirname(fil), stdio: ['pipe', 'inherit', 'inherit'], env: { ...process.env, HM_REPO: repo, HM_KILDE: fil } });
  fs.rmSync(path.dirname(fileURLToPath(kopi)), { recursive: true, force: true });
  process.exit(r.status ?? 1);
}
let urSkift = 0;
/* Kl. 01 UTC sidste søndag i måneden: sommertidens skift i EU. Mandagen i en uge. Begge passer i alle år. */
const sidsteSoendag = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0, 1)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.getTime(); };
const mandag = dag => { const t = new Date(`${dag}T00:00:00Z`); return new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); };
const urNu = () => NU_MS + urSkift + (Date.now() - START_MS); /* uret */
const fastUr = w => { const D = w.Date; w.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(urNu()); } static now() { return urNu(); } }; };

/* Skallen (V-KIT2.1 B3): domænetræet i navigationsruden og landevælgeren i båndet (Wi24rd UI Kit 2) afløser de to <select> i det
   gamle bånd. Adapterne lader testene spørge som før: value er det valgte, options er punkterne ("Alle domæner (N)" først),
   og value = …; dispatchEvent(…) er et klik på punktet. De læser altid den levende side, også efter at træet er bygget om. */
const oensker = new WeakMap(); /* pr. side: det, value = … har bedt om, til dispatchEvent klikker */
const zoneVaelger = d => {
  const punkter = () => [...d.querySelectorAll('#trae .tr')], o = oensker.get(d) || oensker.set(d, {}).get(d);
  return {
    get value() { const b = d.querySelector('#trae .tr.on'); return o.zone ?? (b ? b.dataset.punkt : ''); },
    set value(v) { o.zone = v; },
    get options() { return punkter().map(b => ({ value: b.dataset.punkt, textContent: b.querySelector('span:not(.ant)').textContent + (b.querySelector('.ant') ? ` (${b.querySelector('.ant').textContent})` : '') })); },
    get selectedIndex() { return punkter().findIndex(b => b.classList.contains('on')); },
    dispatchEvent() { const b = punkter().find(x => x.dataset.punkt === o.zone); o.zone = null; if (b) b.click(); return true; },
  };
};
/* Træet står altid i navigationsruden; "skjult" betyder nu, at der ikke er nogen domæner at vælge imellem. */
/* Køen står i kittets Kit.fodstatus (#koe): den lange tekst er title, den korte den synlige tekst. */
const koeTekst = d => ({ get textContent() { return d.getElementById('koe').title; } });
const sidenTal = d => d.querySelector('a[data-visning="siden-sidst"] > .ant');
const bandZone = d => ({ get hidden() { return !d.querySelector('#trae .tr'); } });
const landValg = d => {
  const v = () => d.defaultView.hmRamme.landVaelger, punkter = () => [...v().liste.querySelectorAll('.vlg-p')], o = oensker.get(d) || oensker.set(d, {}).get(d);
  return {
    get value() { const id = o.land ?? v().valgt; return id === 'ukendt' || id == null ? '' : id; },
    set value(x) { o.land = x; },
    get options() { return punkter().map(li => ({ value: li.dataset.punkt === 'ukendt' ? '' : li.dataset.punkt, textContent: li.querySelector('.vlg-navn').textContent })); },
    dispatchEvent() { const li = punkter().find(x => x.dataset.punkt === (o.land === '' ? 'ukendt' : o.land)); o.land = null; if (li) li.click(); return true; },
  };
};

const URL0 = 'http://tauri.localhost/index.html';
/* Indlæser rammen med adressen (fx '#vaernet?samlet=1'). platform = det, Rust ellers sætter i init-scriptet. listen giver
   en rigtig afmeldingsfunktion, så dobbelte lyttere kan tælles. 'online'-lyttere på window tælles også. indlaes(w, scripts, koer) kan
   styre, hvornår scriptene kører (startrækkefølgen); ellers kører de alle med det samme. */
function side(hash, svar, sprog = 'da', platform = 'windows', foer = null, indlaes = null) {
  const html = ui('index.html');
  const scripts = [...html.matchAll(/<script src="([^"]+)"(?: defer)?><\/script>/g)].map(m => m[1]);
  const dom = new JSDOM(html.replace(/<script[^>]*><\/script>/g, ''), { url: URL0 + (hash || ''), runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  fastUr(w);
  w.localStorage.setItem('hm-sprog', sprog);
  if (platform) w.__HM_PLATFORM__ = platform;
  w.localStorage.setItem('hm-guide', 'vist'); // guiden åbner kun af sig selv i de tjek, der fjerner mærket
  if (foer) foer(w);
  // jsdom har ikke showModal/close.
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function (v) { if (!this.hasAttribute('open')) return; this.removeAttribute('open'); if (v !== undefined) this.returnValue = v; this.dispatchEvent(new w.Event('close')); };
  const kald = [], lyttere = {}, online = { n: 0 };
  const hent = x => { if (typeof x !== 'function') return x; try { return x({}); } catch (e) { return null; } };
  const add = w.addEventListener.bind(w), fjern = w.removeEventListener.bind(w);
  w.addEventListener = (t, f, o) => { if (t === 'online') online.n++; return add(t, f, o); };
  w.removeEventListener = (t, f, o) => { if (t === 'online') online.n--; return fjern(t, f, o); };
  w.__TAURI__ = {
    core: { invoke: async (cmd, args) => { kald.push([cmd, JSON.parse(JSON.stringify(args || {}))]); let f = svar[cmd]; if (f === undefined && cmd === 'dyk') { /* siden tegner fra dyk: en stub til Angreb har kun tallene i vaern_* */ const v = hent(svar.vaern_oversigt) || hent(svar.vaern_cache) || (hent(svar.vaern_samlet_cache) || {}).vaern; if (v) return dykFraVaern(v); } if (f === undefined) throw { kode: 'intern' }; return typeof f === 'function' ? f(args) : JSON.parse(JSON.stringify(f)); } },
    event: { listen: async (navn, cb) => { (lyttere[navn] ||= []).push(cb); return () => { lyttere[navn] = lyttere[navn].filter(x => x !== cb); }; } },
    app: { getVersion: async () => '9.8.7' },
  };
  const koer = s => w.eval(ui(s));
  if (indlaes) indlaes(w, scripts, koer); else scripts.forEach(koer);
  const emit = (navn, payload) => (lyttere[navn] || []).forEach(cb => cb({ payload }));
  const tast = (key, x = {}) => w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...x }));
  return { w, d: w.document, kald, emit, lyttere, online, tast };
}
const udenKommentarer = k => k.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const sidsteDyk = s => s.kald.filter(k => k[0] === 'dyk').pop()[1];
/* Som rammen: data-dyk uden periode er 30 dage. */
const fraDyk = q => { const p = new URLSearchParams(q); if (!['periode', 'dag', 'fra', 'til'].some(k => p.has(k))) p.set('periode', '30'); return p.toString(); };
const synlige = d => [...d.querySelectorAll('section[data-visning]')].filter(s => !s.hidden).map(s => s.getAttribute('data-visning'));
/* V-INDST.1: Indstillinger er en popup, Domæner og Om egne dialoger, og første start en guide. */
const aaben = (d, id) => d.getElementById(id + '-dialog').hasAttribute('open');
const aabneDialoger = d => [...d.querySelectorAll('dialog[open]')].map(x => x.id).join();

// ── Data ──
const celler = tr => [...tr.querySelectorAll('td')];
const hv = tr => tr.querySelector('.hv-tekst');

// ── Overblik (tidligere "Forsiden") ──
{
  let valg = ['z1', 'z2'];
  const s = side('', {
    token_status: { sat: true }, zones_cache: { zoner: OVERBLIK.map(r => ({ id: r.id, navn: r.navn })), hentet: NU_ISO },
    zones: OVERBLIK.map(r => ({ id: r.id, navn: r.navn })), overblik: OVERBLIK, valg_hent: () => valg,
    koe_status: null, koe_prioritet: null,
  });
  await sov(50);
  const { d, kald, emit, w } = s;
  const rows = [...d.querySelectorAll('#overblik-raekker tr')];
  tjek('overblik: tre rækker i Rusts rækkefølge', rows.length === 3 && rows[0].textContent.includes('wi24rd.com') && rows[2].textContent.includes('abe.wi24rd.com'));
  const st = rows[0].querySelector('.chip');
  tjek('status som kittets chip (Hold øje, warn, symbol + ord)', st && st.querySelector('.ord').textContent === 'Hold øje' && st.firstElementChild.getAttribute('aria-hidden') === 'true' && st.classList.contains('warn'), st && st.outerHTML);
  const u0 = hv(rows[0]), u1 = hv(rows[1]);
  tjek('P3 årsag: top 3 uden CVE og "alle stoppet"', u0.textContent === '30 angreb i går (snit 12,4) – alle stoppet. Mest et kendt hul i React (20), angreb på WordPress (7) og din egen regel »min-regel« (2). Bed din webmand tjekke, at siden er opdateret.', u0.textContent);
  tjek('P3 årsag: blandet → "20 blokeret, 8 udfordret"', u1.textContent === '28 angreb i går (snit 23,1) – alle stoppet (20 blokeret, 8 udfordret). Mest et kendt hul i React (25) og browsertjekket (3).', u1.textContent);
  tjek('P3 årsag: CVE-nummeret står i title', u0.closest('td').querySelector('.hv-tekst').title === '20 React RCE (CVE-2025-55182), 7 Wordpress, 2 min-regel: max 100 kald pr. minut pr. IP (20 pr. 10 s)', u0.closest('td').querySelector('.hv-tekst').title);
  const c0 = celler(rows[0]).map(c => c.textContent);
  tjek('tal: i går, 7 og 30 dage med dansk tusindtalsskille', c0[2] === '1.260' && c0[3] === '3.408' && c0[4] === '8.200', c0.join(' | '));
  const uge0 = celler(rows[0])[5], uge1 = celler(rows[1])[5];
  tjek('P4 "Angreb denne uge": 45 (neutral) mod 36, +25 % i title (angreb, ikke alt afvist)', uge0.textContent === '45' && !uge0.querySelector('.op, .ned') && celler(rows[0])[6].textContent === '36' && uge0.querySelector('.uge-celle').title === '+25 % mod ugen før', uge0.outerHTML);
  tjek('P4 "Angreb denne uge": 140 (neutral) mod 210, −33 % i title', uge1.textContent === '140' && !uge1.querySelector('.op, .ned') && celler(rows[1])[6].textContent === '210' && uge1.querySelector('.uge-celle').title === '−33 % mod ugen før', uge1.outerHTML);
  const th = [...d.querySelectorAll('#overblik-tabel thead th')].map(x => x.textContent);
  tjek('Overblik-tabel: overskrift i to niveauer: Afvist over i går, 7 og 30 dage, Angreb over denne uge og sidste uge', th.slice(3, 5).join() === 'Afvist,Angreb' && th.slice(6).join() === 'i går,7 dage,30 dage,denne uge,sidste uge', th.join(','));
  tjek('grå række: streger og "Ingen tal endnu"', rows[2].querySelector('.chip .ord').textContent === 'Ukendt' && hv(rows[2]).textContent === 'Ingen tal endnu – henter.' && celler(rows[2]).slice(2, 7).every(c => c.textContent === '–'));
  tjek('D4: ingen afkrydsning i tabellen', !d.querySelector('#overblik-tabel input') && !d.getElementById('valg-alle'));
  tjek('D4: titlen siger antal domæner, og knappen "Angreb for alle"', d.getElementById('overblik-antal').textContent === '· 3 domæner' && d.getElementById('samlet').textContent === 'Angreb for alle' && !d.getElementById('samlet').disabled, d.getElementById('overblik-antal').textContent);
  tjek('D4: intet slået fra: ingen linje om det', d.getElementById('fravalgt-note').hidden);
  tjek('koe_status hentes ved sideindlæsning', kald.some(k => k[0] === 'koe_status'));
  tjek('ingen køstatus endnu: pillen er skjult', d.getElementById('koe').hidden);
  emit('hentekoe', { zone: 'z3', navn: 'abe.wi24rd.com', doegn_faerdige: 87, doegn_i_alt: 229, zoner_faerdige: 4, zoner_i_alt: 12, zoner_fejl: 0, tilstand: 'henter' });
  const bar = d.querySelector('#koe .fodstatus-bjaelke'), tekst = koeTekst(d);
  tjek('progress fra event: 87 af 229', !d.getElementById('koe').hidden && bar.value === 87 && bar.max === 229, `${bar.value}/${bar.max}`);
  tjek('statustekst fra event', tekst.textContent === 'Henter i baggrunden: 4 af 12 domæner · 87 af 229 dage · nu: abe.wi24rd.com', tekst.textContent);
  await sov(2100);
  tjek('"henter …" i rækken, der hentes nu (overblik hentet igen)', [...d.querySelectorAll('#overblik-raekker tr')][2].textContent.includes('henter …'));
  const antalOverblik = kald.filter(k => k[0] === 'overblik').length;
  for (let i = 0; i < 5; i++) emit('hentekoe', { zone: 'z3', navn: 'abe.wi24rd.com', doegn_faerdige: 88 + i, doegn_i_alt: 229, zoner_faerdige: 4, zoner_i_alt: 12, zoner_fejl: 0, tilstand: 'henter' });
  await sov(50);
  tjek('overblikket hentes højst hvert 2. sekund', kald.filter(k => k[0] === 'overblik').length - antalOverblik <= 1);
  emit('hentekoe', { zone: 'z1', navn: 'wi24rd.com', doegn_faerdige: 93, doegn_i_alt: 229, zoner_faerdige: 5, zoner_i_alt: 12, zoner_fejl: 0, tilstand: 'venter_kvote', fortsaetter_kl: '2026-11-03T09:21:00.000Z' });
  tjek('kvote: gul pille og linje "fortsætter kl. 09.21"', d.getElementById('koe').dataset.status === 'warn' && tekst.textContent === 'Cloudflare beder os vente (kvoten er brugt) – fortsætter kl. 09.21.' && d.getElementById('koe-besked').textContent === tekst.textContent, d.getElementById('koe').dataset.status + ' ' + tekst.textContent);
  emit('hentekoe', { zone: 'z1', navn: 'wi24rd.com', doegn_faerdige: 93, doegn_i_alt: 229, zoner_faerdige: 5, zoner_i_alt: 12, zoner_fejl: 0, tilstand: 'pause', fejl: { kode: 'forbindelse' }, fortsaetter_kl: '2026-11-03T09:00:15.000Z' });
  tjek('ingen forbindelse: gul "prøver igen kl. 09.00"', tekst.textContent === 'Ingen forbindelse til Cloudflare – prøver igen kl. 09.00.', tekst.textContent);
  emit('hentekoe', { zone: 'z1', navn: 'wi24rd.com', doegn_faerdige: 93, doegn_i_alt: 229, zoner_faerdige: 5, zoner_i_alt: 12, zoner_fejl: 0, tilstand: 'fejl', fejl: { kode: 'afvist', status: 403 } });
  tjek('afvist: rød pille med fejltekst', d.getElementById('koe').dataset.status === 'danger' && tekst.textContent.startsWith('Hentningen i baggrunden er stoppet: Cloudflare afviste API Tokenet'), tekst.textContent);
  emit('hentekoe', { zone: null, navn: null, doegn_faerdige: 229, doegn_i_alt: 229, zoner_faerdige: 13, zoner_i_alt: 12, zoner_fejl: 0, tilstand: 'faerdig' });
  tjek('færdig: grøn, fuld progress', d.getElementById('koe').dataset.status === 'ok' && bar.hidden && tekst.textContent.startsWith('Alle domæner er hentet'), tekst.textContent);
  w.dispatchEvent(new w.Event('online')); await sov(10);
  tjek('online: koe_prioritet {zone: null}', kald.some(k => k[0] === 'koe_prioritet' && k[1].zone === null));
  tjek('ingen style= i Overblikkets tegnede markup', !d.getElementById('visning-overblik').outerHTML.includes('style='));
  tjek('zones (Cloudflare) kaldes efter zones_cache', kald.findIndex(k => k[0] === 'zones') > kald.findIndex(k => k[0] === 'zones_cache'));
  d.querySelector('#overblik-raekker tr').click(); await sov(30);
  tjek('rækken åbner zonens Angreb (#vaernet?zone=z1&navn=wi24rd.com)', w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com' && synlige(d).join() === 'vaernet', w.location.hash);
}

// ── Overblik på engelsk ──
{
  const s = side('', { token_status: { sat: true }, zones_cache: { zoner: [], hentet: null }, zones: [], overblik: OVERBLIK, valg_hent: ['z1'], koe_status: { zone: null, navn: null, doegn_faerdige: 1, doegn_i_alt: 2, zoner_faerdige: 1, zoner_i_alt: 3, zoner_fejl: 0, tilstand: 'henter' } }, 'en');
  await sov(50);
  const r0 = s.d.querySelector('#overblik-raekker tr');
  tjek('P3/P4 engelsk: årsag og "Attacks this week"', hv(r0).textContent === '30 attacks yesterday (average 12.4) – all stopped. Mostly a known hole in React (20), attacks on WordPress (7) and your own rule “min-regel” (2). Ask your web person to check that the site is up to date.'
    && [...s.d.querySelectorAll('#overblik-tabel thead th')].slice(3, 5).map(x => x.textContent).join() === 'Refused,Attacks' && [...s.d.querySelectorAll('#overblik-tabel thead th')][9].textContent === 'this week' && celler(r0)[5].textContent === '45', hv(r0).textContent);
  tjek('engelsk: "3 domains", status "Watch", koe_status vises straks', s.d.getElementById('overblik-antal').textContent === '· 3 domains' && s.d.querySelector('.chip .ord').textContent === 'Watch' && koeTekst(s.d).textContent.startsWith('Fetching in the background: 1 of 3 domains'));
}

// ── P3/P5: kanttilfælde i "Hvorfor" ──
{
  const rk = [
    raekke('n1', 'nat.wi24rd.com', 'roed', { opdateres: true, angreb_i_gaar: 40, angreb_snit: 2, sidst_hentet: NU_ISO, angreb_i_gaar_top: [{ navn: 'React RCE (CVE-2025-55182)', n: 40 }], angreb_fordeling: { blokeret: 40, udfordret: 0, labyrint: 0, andet: 0 } }),
    raekke('n2', 'nul.wi24rd.com', 'groen', { sidst_hentet: NU_ISO, hele7: 5 }),
    raekke('n3', 'gammel.wi24rd.com', 'gul', { gammel: true, angreb_i_gaar: 99, sidst_hentet: NU_ISO, angreb_i_gaar_top: [{ navn: 'X', n: 99 }] }),
    raekke('n4', 'labyrint.wi24rd.com', 'gul', { angreb_i_gaar: 12, angreb_snit: 1, sidst_hentet: NU_ISO, angreb_i_gaar_top: [{ navn: 'Egen regel', n: 12 }], angreb_fordeling: { blokeret: 2, udfordret: 0, labyrint: 9, andet: 1 } }),
    raekke('n5', '<b>x</b>.wi24rd.com', 'groen', { sidst_hentet: NU_ISO, angreb_i_gaar: 1, angreb_i_gaar_top: [{ navn: '<img src=x>', n: 1 }], angreb_fordeling: { blokeret: 1, udfordret: 0, labyrint: 0, andet: 0 } }),
  ];
  const s = side('', { token_status: { sat: true }, zones_cache: { zoner: [], hentet: null }, zones: [], overblik: rk, valg_hent: [], koe_status: null });
  await sov(50);
  const sm = [...s.d.querySelectorAll('#overblik-raekker .hv-tekst')].map(x => x.textContent);
  tjek('P5 natten: "i forgårs … Opdateres …", Handl', sm[0] === '40 angreb i forgårs (snit 2) – alle stoppet. Mest et kendt hul i React (40). Bed din webmand tjekke, at siden er opdateret. Opdateres …' && s.d.querySelector('.chip .ord').textContent === 'Handl', sm[0]);
  tjek('P3 nul angreb: ingen årsag, ingen "alle stoppet"', sm[1] === 'Ingen angreb i går.', sm[1]);
  tjek('P3 gamle tal: kun "Tallene er gamle" (ingen årsag, ingen title)', sm[2] === 'Tallene er gamle – henter nye.' && !s.d.querySelectorAll('#overblik-raekker td.hv .hv-tekst')[2].title, sm[2]);
  tjek('P3 labyrint og andet nævnes, når de findes', sm[3] === '12 angreb i går (snit 1) – 11 af 12 stoppet (2 blokeret, 0 udfordret, 9 i labyrinten, 1 andet). Mest Egen regel (12).', sm[3]);
  tjek('P3 regelnavn og domæne som tekst (ingen HTML)', !s.d.querySelector('#overblik-raekker img, #overblik-raekker b') && sm[4].includes('<img src=x>'), sm[4]);
  tjek('P3/P4 ingen style= i overblikket', !s.d.getElementById('overblik-raekker').outerHTML.includes('style='));
}
{
  const s = side('', { token_status: { sat: true }, zones_cache: { zoner: [], hentet: null }, zones: [], overblik: [raekke('n1', 'nat.wi24rd.com', 'gul', { opdateres: true, angreb_i_gaar: 12, angreb_snit: 1, sidst_hentet: NU_ISO })], valg_hent: [], koe_status: null }, 'en');
  await sov(50);
  tjek('P5 engelsk: "the day before yesterday … Updating …"', s.d.querySelector('#overblik-raekker .hv-tekst').textContent === '12 attacks the day before yesterday (average 1) – 0 of 12 stopped (0 blocked, 0 challenged). Updating …', s.d.querySelector('#overblik-raekker .hv-tekst').textContent);
}

// ── Samlet Angreb (Værnet) ──
{
  const VALGTE = [{ id: 'z3', navn: 'abe.wi24rd.com', med_tal: false }, { id: 'z1', navn: 'wi24rd.com', med_tal: true }, { id: 'z2', navn: 'xyz.wi24rd.com', med_tal: true }];
  let cache = { domaener: 3, med_tal: 2, valgte: VALGTE, vaern: vaernUd() };
  const s = side('#vaernet?samlet=1', {
    ...MED_TOKEN, kortdata: KORT, valg_hent: ['z1', 'z2', 'z3'], vaern_samlet_cache: () => cache, koe_status: { tilstand: 'henter', zoner_i_alt: 12 }, koe_prioritet: null,
  });
  await sov(100);
  const { d, kald, emit, w } = s;
  tjek('samlet: valget hentes fra Rust og sendes til vaern_samlet_cache', JSON.stringify(kald.find(k => k[0] === 'vaern_samlet_cache')[1]) === '{"zoner":["z1","z2","z3"]}');
  tjek('samlet: overskriften "Angreb · 3 domæner"', d.getElementById('vaernet-h').textContent === 'Angreb · 3 domæner', d.getElementById('vaernet-h').textContent);
  tjek('samlet: titel "Angreb · 3 domæner · …"', d.title.startsWith('Angreb · 3 domæner ·'), d.title);
  const valgteBoks = d.getElementById('valgte'), valgteA = [...valgteBoks.querySelectorAll('a')];
  tjek('P2 etiketterne står lige under titellinjen', !valgteBoks.hidden && valgteBoks.previousElementSibling === d.querySelector('#visning-vaernet .titelrad'));
  tjek('P2 tre etiketter i Rusts rækkefølge (efter navn)', valgteA.map(a => a.firstChild.textContent).join(',') === 'abe.wi24rd.com,wi24rd.com,xyz.wi24rd.com', valgteA.map(a => a.textContent).join(','));
  tjek('P2 klik åbner domænets eget Angreb', valgteA[1].getAttribute('href') === '#vaernet?zone=z1&navn=wi24rd.com', valgteA[1].getAttribute('href'));
  tjek('P2 domæne uden tal: stiplet klasse + skjult "(ingen tal endnu)"', valgteA[0].parentElement.className === 'hm-valgt-uden' && valgteA[0].querySelector('.sr-only').textContent === ' (ingen tal endnu)' && !valgteA[1].querySelector('.sr-only'));
  tjek('P2 "M af N har tal" som i dag', d.querySelector('.vg-advarsel.vg-gul').textContent.startsWith('2 af 3 domæner har tal endnu'));
  tjek('P2 liste med aria-label, ingen "+ flere" ved 3', valgteBoks.querySelector('ul').getAttribute('aria-label') === 'Dine domæner' && !valgteBoks.querySelector('details'));
  tjek('P2 ingen style= i etiketterne', !valgteBoks.outerHTML.includes('style='));
  tjek('samlet: flertal i lead og m1', d.querySelector('[data-t=lead]').textContent.startsWith('Hver dag banker robotter på dine 3 domæner') && d.querySelector('[data-t=m1]').textContent.includes('dine zoner (3 domæner)'));
  tjek('samlet: forsøg-teksten i flertal', d.getElementById('vg-forsoeg').textContent.includes('Her svarede dine 3 domæner 404'));
  tjek('samlet: "2 af 3 domæner har tal endnu" (gul)', d.querySelector('.vg-advarsel.vg-gul').textContent.startsWith('2 af 3 domæner har tal endnu'));
  tjek('samlet: "hentet" = ældste, og køen henter (gul prik)', d.querySelector('.vg-status').textContent.includes('(det ældste af de valgte) · henter i baggrunden') && d.getElementById('vagt').classList.contains('vg-henter'));
  const fliser = [...d.querySelectorAll('.sflise')].map(f => f.textContent);
  tjek('flise "Afvist i går" med "i dag hidtil"', fliser[0] === 'Afvist i går1.373i dag hidtil: 58', fliser[0]);
  tjek('fliser 7 og 30 hele dage', fliser[1].startsWith('Afvist på 7 dage3.816') && fliser[2].startsWith('Afvist på 30 dage11.006'), fliser.slice(1, 3).join(' | '));
  const ford = d.querySelector('.vg-fordeling').textContent;
  tjek('fordeling i går med labyrinten synlig', ford.includes('I går: heraf 30 blokeret · 134 udfordret · 1.200 lokket ind i labyrinten'), ford);
  tjek('fordeling for perioden', ford.includes('7 dage: heraf 676 blokeret · 4.278 udfordret · 6.124 lokket ind i labyrinten'));
  const th = [...d.querySelectorAll('#vg-seneste th')].map(x => x.textContent);
  tjek('seneste: domænekolonne i samlet visning', th[1] === 'Domæne' && d.querySelector('#vg-seneste tbody td:nth-child(2)').textContent === 'wi24rd.com', th.join(','));
  tjek('ord: "Afvist" i tabellen og "De seneste, der blev afvist"', d.getElementById('vg-seneste-h').textContent === 'De seneste, der blev afvist' && d.querySelector('#vg-dage thead').textContent.includes('Afvist'));
  tjek('samlet: intet vaern_oversigt-kald (køens job)', !kald.some(k => k[0] === 'vaern_oversigt'));
  const foer = kald.filter(k => k[0] === 'vaern_samlet_cache').length;
  cache = { domaener: 3, med_tal: 3, valgte: VALGTE.map(v => ({ ...v, med_tal: true })), vaern: vaernUd({ i_gaar: 1400 }) };
  for (let i = 0; i < 4; i++) emit('hentekoe', { zone: 'z3', tilstand: 'henter' });
  emit('hentekoe', { zone: 'zandet', tilstand: 'henter' });
  await sov(100);
  tjek('hentekoe: ingen ny tegning før der er gået 3 s', kald.filter(k => k[0] === 'vaern_samlet_cache').length === foer);
  await sov(3100);
  tjek('hentekoe: tegnet igen én gang efter 3 s', kald.filter(k => k[0] === 'vaern_samlet_cache').length === foer + 1, String(kald.filter(k => k[0] === 'vaern_samlet_cache').length - foer));
  tjek('ny tegning: nye tal og ingen "M af N"', d.querySelector('.sflise .sflise-tal').textContent === '1.400' && !d.querySelector('.vg-advarsel:not(.dato-fejl)'));
  tjek('P2 ny tegning: etiketterne opdateres (ingen stiplet nu, stadig tre)', d.querySelectorAll('#valgte a').length === 3 && !d.querySelector('#valgte .hm-valgt-uden'));
  emit('hentekoe', { zone: 'zandet', tilstand: 'henter' }); await sov(3200);
  tjek('hentekoe for en zone uden for valget: ingen ny tegning', kald.filter(k => k[0] === 'vaern_samlet_cache').length === foer + 1);
  w.dispatchEvent(new w.Event('online')); await sov(10);
  tjek('samlet online: koe_prioritet {zone: null}', kald.some(k => k[0] === 'koe_prioritet' && k[1].zone === null));
  const nyMarkup = d.querySelector('.vg-fliser').outerHTML + d.querySelector('.vg-fordeling').outerHTML + d.querySelector('#vg-seneste').outerHTML + d.querySelector('.vg-bjaelke').outerHTML;
  tjek('ingen style= i det nye markup (fliser, fordeling, seneste, statuslinje)', !nyMarkup.includes('style='));
}

// ── Samlet: ingen tal / intet valgt / engelsk ──
{
  const a = side('#vaernet?samlet=1', { ...MED_TOKEN, kortdata: KORT, valg_hent: ['z3'], vaern_samlet_cache: { domaener: 1, med_tal: 0, vaern: null }, koe_status: null });
  await sov(80);
  tjek('samlet uden tal: gul besked, "1 domæne"', a.d.querySelector('.vg-advarsel.vg-gul').textContent.startsWith('Ingen af dine domæner har tal endnu') && a.d.getElementById('vaernet-h').textContent === 'Angreb · 1 domæne');
  const b = side('#vaernet?samlet=1', { ...MED_TOKEN, kortdata: KORT, valg_hent: [] });
  await sov(80);
  tjek('samlet uden domæner: velkomsten', b.d.querySelector('#vagt .velkomst-situation').textContent.startsWith('Du har ikke valgt nogen domæner endnu'));
  const c = side('#vaernet?samlet=1', { ...MED_TOKEN, kortdata: KORT, valg_hent: ['z1', 'z2', 'z3'], vaern_samlet_cache: { domaener: 3, med_tal: 3, vaern: vaernUd() }, koe_status: { tilstand: 'faerdig' } }, 'en');
  await sov(80);
  tjek('engelsk samlet: "3 domains", "Refused yesterday", "lured into the labyrinth"', c.d.getElementById('vaernet-h').textContent === 'Attacks · 3 domains' && c.d.querySelector('.sflise').textContent.includes('Refused yesterday') && c.d.querySelector('.vg-fordeling').textContent.includes('1,200 lured into the labyrinth') && c.d.getElementById('vg-forsoeg').textContent.includes('Here your 3 domains answered 404'));
  tjek('engelsk samlet: køen færdig → ingen gul prik', !c.d.getElementById('vagt').classList.contains('vg-henter'));
}

// ── P2: mange domæner, "+ N flere", HTML i navne, engelsk ──
{
  const mange = Array.from({ length: 11 }, (_, i) => ({ id: 'm' + i, navn: i === 9 ? '<b>fed</b>.wi24rd.com' : `d${String(i).padStart(2, '0')}.wi24rd.com`, med_tal: true }));
  const s = side('#vaernet?samlet=1', { ...MED_TOKEN, kortdata: KORT, valg_hent: mange.map(v => v.id), vaern_samlet_cache: { domaener: 11, med_tal: 11, valgte: mange, vaern: vaernUd() }, koe_status: null });
  await sov(100);
  const b = s.d.getElementById('valgte'), [forste] = b.querySelectorAll(':scope > ul'), det = b.querySelector('details');
  tjek('P2 11 domæner: de første 8 synlige', forste.querySelectorAll('a').length === 8, String(forste.querySelectorAll('a').length));
  tjek('P2 "+ 3 flere" kan foldes ud med <details>', det && det.querySelector('summary').textContent === '+ 3 flere' && det.querySelectorAll('a').length === 3 && !det.open, det && det.outerHTML.slice(0, 120));
  tjek('P2 navne som tekst (ingen HTML fra Cloudflare)', !b.querySelector('b') && [...b.querySelectorAll('a')].some(a => a.textContent === '<b>fed</b>.wi24rd.com'));
  tjek('P2 titel "Angreb · 11 domæner"', s.d.title.startsWith('Angreb · 11 domæner'), s.d.title);
  const en = side('#vaernet?samlet=1', { ...MED_TOKEN, kortdata: KORT, valg_hent: mange.map(v => v.id), vaern_samlet_cache: { domaener: 11, med_tal: 0, valgte: mange.map(v => ({ ...v, med_tal: false })), vaern: null }, koe_status: null }, 'en');
  await sov(100);
  tjek('P2 engelsk og uden tal: etiketterne står alligevel, "+ 3 more"', en.d.querySelector('#valgte summary').textContent === '+ 3 more' && en.d.querySelectorAll('#valgte .hm-valgt-uden').length === 11 && en.d.querySelector('#valgte .sr-only').textContent === ' (no figures yet)' && en.d.title.startsWith('Attacks · 11 domains'), en.d.title);
}

// ── Én zone ──
{
  const enZone = vaernUd({ seneste: [{ t: '2026-11-03T05:00:00Z', regel: 'R', cve: null, land: 'US', sti: '/', colo: 'EWR', metode: 'GET' }] });
  const s = side('#vaernet?zone=z1&navn=wi24rd.com', { ...MED_TOKEN, kortdata: KORT, vaern_cache: enZone, vaern_oversigt: enZone, koe_prioritet: null });
  await sov(80);
  tjek('én zone: koe_prioritet {zone: z1} (zonen på skærmen først)', s.kald.some(k => k[0] === 'koe_prioritet' && k[1].zone === 'z1'));
  tjek('én zone: vaern_oversigt kaldes stadig', s.kald.some(k => k[0] === 'vaern_oversigt' && k[1].zoneId === 'z1'));
  tjek('én zone: ingen domænekolonne, overskriften siger domænet', ![...s.d.querySelectorAll('#vg-seneste th')].some(x => x.textContent === 'Domæne') && s.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com');
  tjek('P2 én zone: ingen etiketter', s.d.getElementById('valgte').hidden && !s.d.querySelector('#valgte a'));
  tjek('én zone: m1 i ental, m2 nævner to kald', s.d.querySelector('[data-t=m1]').textContent.includes('for zonen wi24rd.com') && s.d.querySelector('[data-t=m2]').textContent.includes('Højst to kald ad gangen'));
  tjek('én zone: domænet escapes (ingen HTML fra adressen)', !side('#vaernet?zone=z1&navn=%3Cimg%20src%3Dx%3E', { ...MED_TOKEN, kortdata: KORT, vaern_cache: enZone, vaern_oversigt: enZone, koe_prioritet: null }).d.querySelector('img[src=x]'));
}
// ── Indstillinger (start ved login, "Glem tokenet") og sproget til Rust ──
{
  let til = true;
  const s = side('#indstillinger', {
    token_status: { sat: true }, zones_cache: { zoner: [], hentet: null }, zones: [], overblik: OVERBLIK, valg_hent: [], koe_status: null,
    autostart_hent: () => til, autostart_saet: a => { til = a.til; return til; }, forbindelse_glem: null,
  });
  await sov(50);
  const { d, kald } = s;
  tjek('Opstart, Indstillinger er en popup over visningen (den gamle adresse åbner den); Om står i sin egen dialog, og hjælpeskuffen henviser til Om-knappen', synlige(d).join() === 'overblik' && s.w.location.hash === '#overblik' && aaben(d, 'indst') && d.getElementById('indst-knap').getAttribute('aria-expanded') === 'true' && !d.querySelector('main [data-t=om2]') && !d.querySelector('#indst-dialog [data-t=om2]') && d.querySelector('#om-dialog [data-t=om2]') && !d.querySelector('#hjaelp [data-t=om2]') && d.querySelector('#hjaelp [data-t=hjOm]').textContent === 'Version, licenser og varemærke står bag Om-knappen (i) øverst til højre.', synlige(d).join() + ' ' + s.w.location.hash + ' ' + aabneDialoger(d));
  tjek('Opstart, overskrift og kontakt på dansk', d.getElementById('indst-h').textContent === 'Indstillinger' && d.querySelector('label[for=autostart] [data-t=autostart]').textContent === 'Start ved login');
  tjek('Opstart, "Glem nøglen…" er flyttet til Indstillinger', d.querySelector('#indst-dialog #glem') && !d.querySelector('#visning-overblik #glem') && !d.getElementById('glem').hidden);
  const boks = d.getElementById('autostart');
  tjek('Opstart, afkrydsningen læses fra OS (autostart_hent → ☑)', kald.some(k => k[0] === 'autostart_hent') && boks.checked);
  boks.click(); await sov(10);
  tjek('Opstart, klik → autostart_saet {til: false} og ☐', JSON.stringify(kald.filter(k => k[0] === 'autostart_saet').pop()) === '["autostart_saet",{"til":false}]' && !boks.checked && !boks.disabled, JSON.stringify(kald.filter(k => k[0] === 'autostart_saet')));
  tjek('Start ved login: fravalg giver det røde banner med knappen, aldrig en grøn besked', d.getElementById('indst-status').textContent === '' && !d.getElementById('autostart-banner').hidden && d.getElementById('autostart-banner').textContent.includes('Programmet starter ikke ved login.'), d.getElementById('indst-status').textContent);
  boks.click(); await sov(10);
  tjek('Opstart, klik igen → {til: true} og ☑', JSON.stringify(kald.filter(k => k[0] === 'autostart_saet').pop()) === '["autostart_saet",{"til":true}]' && boks.checked);
  tjek('Opstart, sprog_saet kaldes ved start med det afgjorte sprog', JSON.stringify(kald.find(k => k[0] === 'sprog_saet')) === '["sprog_saet",{"sprog":"da"}]' && kald[0][0] === 'sprog_saet', JSON.stringify(kald.slice(0, 2)));
  const v = d.getElementById('sprog'); v.value = 'en'; v.dispatchEvent(new s.w.Event('change')); await sov(10);
  tjek('Opstart, sprog_saet kaldes ved skift (en)', JSON.stringify(kald.filter(k => k[0] === 'sprog_saet').pop()) === '["sprog_saet",{"sprog":"en"}]' && kald.filter(k => k[0] === 'sprog_saet').length === 2);
  d.getElementById('glem').click(); d.getElementById('glem-ja').click(); await sov(20);
  tjek('Opstart, "Glem nøglen…" + Glem kalder forbindelse_glem', kald.some(k => k[0] === 'forbindelse_glem'));
  tjek('Opstart, ingen style= i Indstillinger', !d.getElementById('indst-dialog').outerHTML.includes('style='));
}
{
  const s = side('', {
    token_status: { sat: false }, autostart_hent: false, autostart_saet: () => { throw { kode: 'autostart' }; },
  });
  await sov(50);
  const { d } = s, boks = d.getElementById('autostart');
  const indstLink = d.querySelector('#indst-knap');
  tjek('Opstart, uden token: opsætningen vises, Indstillinger kan åbnes, "Glem nøglen…" skjult', synlige(d).join() === 'opsaetning' && indstLink.tagName === 'BUTTON' && !indstLink.disabled && d.getElementById('glem').hidden);
  tjek('Opstart, OS siger fra: ☐', !boks.checked);
  boks.click(); await sov(10);
  tjek('Opstart, fejl vises som fejl, og afkrydsningen går tilbage', !boks.checked && d.getElementById('indst-status').className === 'r6-status fejl' && d.getElementById('indst-status').textContent === 'Start ved login kunne ikke læses eller ændres.', d.getElementById('indst-status').className + ' ' + d.getElementById('indst-status').textContent);
}
{
  const s = side('#indstillinger', { token_status: { sat: false }, autostart_hent: () => { throw { kode: 'autostart' }; } }, 'en');
  await sov(50);
  tjek('Opstart, engelsk: Settings, Start at login, fejl ved læsning', s.d.getElementById('indst-h').textContent === 'Settings' && s.d.querySelector('label[for=autostart] [data-t=autostart]').textContent === 'Start at login' && s.d.getElementById('indst-status').textContent === 'Start at login could not be read or changed.', s.d.getElementById('indst-status').textContent);
  tjek('Opstart, engelsk: sprog_saet {sprog: en}', JSON.stringify(s.kald.find(k => k[0] === 'sprog_saet')) === '["sprog_saet",{"sprog":"en"}]');
  const a = side('', { token_status: { sat: false }, autostart_hent: true }, 'auto');
  await sov(50);
  tjek('Opstart, "Systemets sprog" sendes afgjort (jsdom: en-US → en), aldrig "auto"', JSON.stringify(a.kald.find(k => k[0] === 'sprog_saet')) === '["sprog_saet",{"sprog":"en"}]', JSON.stringify(a.kald.find(k => k[0] === 'sprog_saet')));
  const vg = side('#vaernet?zone=z1&navn=a.wi24rd.com', { kortdata: KORT, vaern_cache: null, koe_prioritet: null }, 'da');
  await sov(50);
  tjek('Opstart, Angreb-adressen (samme side) sender også sproget', JSON.stringify(vg.kald.find(k => k[0] === 'sprog_saet')) === '["sprog_saet",{"sprog":"da"}]');
}

// ── "Siden sidst" ──
const basis = x => Object.assign({ token_status: { sat: true }, zones_cache: { zoner: [], hentet: null }, zones: [], overblik: SIDEN_RK, valg_hent: [], koe_status: null, autostart_hent: true, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} }, siden_sidst_set: null }, x);
{
  let vis = true;
  const s = side('', basis({ siden_sidst: () => ({ vis, vist: '2026-11-02T07:12:00.000Z', nye: ['z2'], raekker: SIDEN_RK }) }));
  await sov(60);
  const { d, kald, emit, w } = s;
  tjek('N siden: vis=true → rammen skifter til visningen Siden sidst', w.location.hash === '#siden-sidst' && synlige(d).join() === 'siden-sidst', w.location.hash + ' ' + synlige(d).join());
  tjek('N siden: vis=true → synlig, overskrift "Siden sidst" har fokus', !d.getElementById('visning-siden').hidden && d.getElementById('siden-sidst-h').textContent === 'Siden sidst' && d.activeElement === d.getElementById('siden-sidst-h'));
  tjek('N siden: "du kiggede her sidst …" fra vist', d.getElementById('siden-vist').textContent === 'Status for i går. Du kiggede her sidst ' + s.w.hmSprog.kl('2026-11-02T07:12:00.000Z') + '. Døgn i UTC, vist i din tid.', d.getElementById('siden-vist').textContent);
  const li = [...d.querySelectorAll('#siden-liste li')];
  tjek('N siden: Handl og Hold øje hver for sig (Handl først) med statuschip', li[0].className === 'hm-siden-roed' && li[0].querySelector('.chip.danger .ord').textContent === 'Handl' && li[0].querySelector('b').textContent === 'xyz.wi24rd.com' && li[1].className === 'hm-siden-gul', li.map(x => x.className).join(','));
  tjek('N siden: linjen som i overblikket', li[0].querySelector('small').textContent === '28 angreb i går (snit 23,1) – alle stoppet (20 blokeret, 8 udfordret). Mest et kendt hul i React (25) og browsertjekket (3). Bed din webmand tjekke, at siden er opdateret.', li[0].querySelector('small').textContent);
  tjek('N siden: "ny" kun ved nye domæner', li[0].querySelector('.ny') && li[0].querySelector('.ny').textContent === 'ny' && !li[1].querySelector('.ny'));
  tjek('N siden: grønne samlet, gamle og grå hver i én linje', li.slice(2).map(x => x.textContent).join(' | ') === '2 domæner: intet usædvanligt | 1 domæne: tallene er gamle – Huginn henter | 1 domæne: ingen tal endnu', li.slice(2).map(x => x.textContent).join(' | '));
  tjek('N siden: markeres som set (siden_sidst_set) efter visning', kald.findIndex(k => k[0] === 'siden_sidst_set') > kald.findIndex(k => k[0] === 'siden_sidst'));
  d.getElementById('siden-skjul').click(); await sov(20);
  tjek('N siden: [Til overblikket] skifter til Overblik', d.getElementById('visning-siden').hidden && w.location.hash === '#overblik');
  const foer = kald.filter(k => k[0] === 'siden_sidst').length;
  emit('siden_sidst'); await sov(30);
  tjek('N siden: hændelsen siden_sidst (menu/notifikation) henter og viser visningen igen', kald.filter(k => k[0] === 'siden_sidst').length === foer + 1 && !d.getElementById('visning-siden').hidden);
  tjek('N siden: ingen style= og ingen HTML i visningen', !d.getElementById('visning-siden').outerHTML.includes('style='));
}
{
  const s = side('', basis({ siden_sidst: { vis: false, vist: null, nye: [], raekker: SIDEN_RK } }));
  await sov(60);
  tjek('N siden: vis=false → skjult, intet siden_sidst_set', s.d.getElementById('visning-siden').hidden && !s.kald.some(k => k[0] === 'siden_sidst_set'));
  const u = side('', basis({ token_status: { sat: false }, siden_sidst: { vis: true, nye: [], raekker: [] } }));
  await sov(60);
  tjek('N siden: uden token spørges der ikke, og visningen er skjult', u.d.getElementById('visning-siden').hidden && !u.kald.some(k => k[0] === 'siden_sidst'));
}
{
  const groen = [raekke('a', '<b>x</b>.wi24rd.com', 'groen', { angreb_i_gaar: 20, angreb_fordeling: { blokeret: 20 } }), raekke('b', 'b.wi24rd.com', 'groen', { angreb_i_gaar: 10, angreb_fordeling: { blokeret: 10 } })];
  const s = side('', basis({ siden_sidst: { vis: true, vist: null, nye: [], raekker: groen } }));
  await sov(60);
  tjek('N siden: alt grønt → "Alt er roligt: 2 domæner, 30 angreb i går, alle blokeret." og "første gang"', s.d.querySelector('#siden-liste li').textContent === 'Alt er roligt: 2 domæner, 30 angreb i går, alle blokeret.' && s.d.getElementById('siden-vist').textContent === 'Status for i går på alle dine domæner. Døgn i UTC, vist i din tid.', s.d.querySelector('#siden-liste li').textContent);
  const blandet = [raekke('a', 'a.wi24rd.com', 'groen', { angreb_i_gaar: 5, angreb_fordeling: { blokeret: 3, udfordret: 2 } })];
  const b = side('', basis({ siden_sidst: { vis: true, vist: null, nye: [], raekker: blandet } }));
  await sov(60);
  tjek('N siden: "alle blokeret" kun når alle er blokeret', b.d.querySelector('#siden-liste li').textContent === 'Alt er roligt: 1 domæne, 5 angreb i går.', b.d.querySelector('#siden-liste li').textContent);
  const h = side('', basis({ siden_sidst: { vis: true, vist: null, nye: ['a'], raekker: [raekke('a', '<img src=x>.wi24rd.com', 'roed', { angreb_i_gaar: 9, angreb_i_gaar_top: [{ navn: '<b>r</b>', n: 9 }] })] } }));
  await sov(60);
  tjek('N siden: domæne- og regelnavne som tekst (ingen HTML)', !h.d.querySelector('#siden-liste img, #siden-liste small b') && h.d.querySelector('#siden-liste b').textContent === '<img src=x>.wi24rd.com');
  const e = side('', basis({ siden_sidst: { vis: true, vist: null, nye: ['z2'], raekker: SIDEN_RK } }), 'en');
  await sov(60);
  const eli = [...e.d.querySelectorAll('#siden-liste li')];
  tjek('N siden engelsk: overskrift, "new", linjer', e.d.getElementById('siden-sidst-h').textContent === 'Since last time' && eli[0].querySelector('.ny').textContent === 'new' && eli[2].textContent === '2 domains: nothing unusual' && eli[3].textContent === '1 domain: the figures are old – Huginn is fetching', eli.map(x => x.textContent).join(' | '));
}

// ── Notifikationer under Indstillinger og i opsætningen ──
{
  let gemt = null;
  const s = side('#indstillinger', basis({
    overblik: OVERBLIK, siden_sidst: { vis: false, nye: [], raekker: [] },
    notifikation_hent: { niveau: 'alt', roed: false, zoner: { z2: 'fra' } },
    notifikation_saet: a => { gemt = a; return null; }, notifikation_zone_saet: null,
  }));
  await sov(60);
  const { d, kald } = s;
  const valgt = g => [...d.querySelectorAll(`input[name="${g}"]`)].filter(i => i.checked).map(i => i.value).join(',');
  const saetninger = 'Kun alvorligt, højst én gang om dagen|Ved alvorligt (anbefalet)|Også når et domæne skal holdes øje med';
  tjek('N indst: radioknapperne har hele sætninger, og opsætningen bruger de samme tre', [...d.querySelectorAll('#indst-niveau label')].map(b => b.textContent).join('|') === saetninger && [...d.querySelectorAll('#opsaet-niveau label')].map(b => b.textContent).join('|') === saetninger && d.getElementById('indst-niveau-h').textContent.startsWith('Hvornår vil du have besked?'));
  tjek('N indst: notifikation_hent → Alt valgt i begge grupper, "kræver handling" slået fra', valgt('indst-niveau') === 'alt' && valgt('opsaet-niveau') === 'alt' && !d.getElementById('notif-roed').checked, valgt('indst-niveau') + '/' + valgt('opsaet-niveau'));
  const sel = [...d.querySelectorAll('#pr-domaene-liste select')];
  const navne = [...d.querySelectorAll('#pr-domaene-liste tr > th[scope=row]')].map(x => x.textContent);
  tjek('N pr. domæne: én <select> pr. domæne efter navn, z2 = Aldrig', navne.join(',') === 'abe.wi24rd.com,wi24rd.com,xyz.wi24rd.com' && sel[2].value === 'fra' && sel[1].value === 'standard' && [...sel[0].options].map(o => o.textContent).join(',') === 'Følg standard,Alvorligt og hold øje,Kun alvorligt,Aldrig', navne.join(',') + ' ' + sel.map(x => x.value).join(','));
  tjek('N pr. domæne: aria-label med domænet', sel[1].getAttribute('aria-label') === 'Notifikationer for wi24rd.com');
  d.querySelector('#indst-niveau input[value=rolig]').click(); await sov(10);
  tjek('N indst: Rolig → notifikation_saet {niveau: rolig, roed: false}, opsætningen følger med', JSON.stringify(gemt) === '{"niveau":"rolig","roed":false}' && valgt('opsaet-niveau') === 'rolig' && d.getElementById('indst-status').textContent === 'Notifikationerne er gemt.', JSON.stringify(gemt));
  d.getElementById('notif-roed').click(); await sov(10);
  tjek('N indst: "Giv besked, når et domæne kræver handling" → {niveau: rolig, roed: true}', JSON.stringify(gemt) === '{"niveau":"rolig","roed":true}', JSON.stringify(gemt));
  sel[1].value = 'roed'; sel[1].dispatchEvent(new s.w.Event('change')); await sov(10);
  tjek('N pr. domæne: valg → notifikation_zone_saet {zone: z1, valg: roed}', JSON.stringify(kald.filter(k => k[0] === 'notifikation_zone_saet').pop()) === '["notifikation_zone_saet",{"zone":"z1","valg":"roed"}]', JSON.stringify(kald.filter(k => k[0] === 'notifikation_zone_saet')));
  const antal = d.querySelectorAll('#pr-domaene-liste select').length, foersteSel = d.querySelector('#pr-domaene-liste select');
  s.emit('hentekoe', { zone: null, tilstand: 'faerdig', zoner_i_alt: 3, zoner_faerdige: 3, doegn_i_alt: 1, doegn_faerdige: 1, zoner_fejl: 0 }); await sov(60);
  tjek('N pr. domæne: tegnes ikke om, når overblikket tegnes igen med samme zoner', d.querySelector('#pr-domaene-liste select') === foersteSel && d.querySelectorAll('#pr-domaene-liste select').length === antal);
  tjek('N indst: ingen style= i Indstillinger', !d.getElementById('indst-dialog').outerHTML.includes('style='));
}
{
  const s = side('#indstillinger', basis({
    overblik: OVERBLIK, siden_sidst: { vis: false, nye: [], raekker: [] },
    notifikation_saet: () => { throw { kode: 'lager' }; }, notifikation_zone_saet: () => { throw { kode: 'lager' }; },
  }));
  await sov(60);
  const { d } = s;
  d.querySelector('#indst-niveau input[value=alt]').click(); await sov(10);
  tjek('N indst: fejl → tilbage til Standard og fejltekst', d.querySelector('#indst-niveau input[value=standard]').checked && d.getElementById('indst-status').className === 'r6-status fejl' && d.getElementById('indst-status').textContent === 'Den lokale database kunne ikke bruges.', d.getElementById('indst-status').textContent);
  const v = d.querySelector('#pr-domaene-liste select'); v.value = 'fra'; v.dispatchEvent(new s.w.Event('change')); await sov(10);
  tjek('N pr. domæne: fejl → valget går tilbage', v.value === 'standard' && d.getElementById('besked-status').className.includes('fejl'));
}
{
  let gemt = null;
  const s = side('', { token_status: { sat: false }, autostart_hent: true, notifikation_saet: a => { gemt = a; return null; } });
  await sov(60);
  const { d } = s;
  tjek('N guiden: forudindstillingen står i trin 4 (Besked), Standard forvalgt (også når notifikation_hent fejler)', d.querySelector('#guide-trin-besked #opsaet-niveau') && d.querySelector('#guide-trin-besked #guide-autostart') && d.querySelector('#opsaet-niveau input[value=standard]').checked && d.getElementById('notif-roed').checked && d.getElementById('opsaet-niveau-p').textContent.startsWith('Hvornår vil du have besked?'));
  tjek('N opsætning: pr. domæne viser "står her, når zonelisten er hentet"', d.querySelector('#pr-domaene-liste td').textContent === 'Domænerne står her, når zonelisten er hentet.');
  d.querySelector('#opsaet-niveau input[value=alt]').click(); await sov(10);
  tjek('N opsætning: Alt → notifikation_saet {niveau: alt, roed: true}; Indstillinger følger med', JSON.stringify(gemt) === '{"niveau":"alt","roed":true}' && d.querySelector('#indst-niveau input[value=alt]').checked, JSON.stringify(gemt));
  const e = side('', { token_status: { sat: false }, autostart_hent: true }, 'en');
  await sov(60);
  tjek('N engelsk: Notifications · hele sætninger · Notify me when a domain needs action · Notifications per domain (sin egen dialog bag klokken i båndet)', e.d.querySelector('[data-t=niveauH]').textContent === 'Notifications' && [...e.d.querySelectorAll('#indst-niveau label')].map(b => b.textContent).join('|') === 'Only when serious, at most once a day|When serious (recommended)|Also when a domain should be watched' && e.d.querySelector('label[for=notif-roed]').textContent === 'Notify me when a domain needs action' && e.d.getElementById('besked-h').textContent === 'Notifications per domain' && e.d.getElementById('giv-besked').textContent === 'Notifications');
  tjek('N note: hvordan de slås fra i Systemindstillinger (da) / System Settings (en)', d.querySelector('[data-t=notifNote]').textContent.includes('Systemindstillinger → Notifikationer → Huginn and Muninn') && e.d.querySelector('[data-t=notifNote]').textContent.includes('System Settings → Notifications → Huginn and Muninn'));
}
{
  const s = side('#vaernet?zone=z1&navn=a.wi24rd.com', { ...MED_TOKEN, kortdata: KORT, vaern_cache: null, koe_prioritet: null, siden_sidst: { vis: false, nye: [], raekker: [] }, siden_sidst_set: null });
  await sov(50);
  s.emit('siden_sidst'); await sov(30);
  tjek('N Angreb: hændelsen siden_sidst skifter til Siden sidst uden at genindlæse (én lytter)', (s.lyttere.siden_sidst || []).length === 1 && s.w.location.hash === '#siden-sidst' && s.w.location.pathname === '/index.html' && synlige(s.d).join() === 'siden-sidst', s.w.location.href);
}

// ── New Notification('x') i webvisningen lykkes ikke ──
// Pluginnets eget init-script (tauri-plugin-notification 2.8.0, src/init-iife.js, som Tauri indsætter i siden) køres i
// jsdom med en model af Tauris ACL: et kald går kun igennem, hvis capabilities/default.json giver rettigheden
// (appens kommandoer: allow-<kommando>; pluginnets: notification:*).
const cap = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
const tilladt = cmd => cmd.startsWith('plugin:notification|') ? cap.permissions.some(p => p.startsWith('notification:')) : cap.permissions.includes('allow-' + cmd.replace(/_/g, '-'));
{
  const iife = fs.readFileSync(process.env.HM_NOTIF_IIFE, 'utf8').replace('__TEMPLATE_windows__', 'false');
  tjek('N sikkerhed: ingen notification:* i capabilities', !JSON.stringify(cap).match(/"notification:/) && cap.permissions.every(p => !p.startsWith('notification')), cap.permissions.join(','));
  const dom = new JSDOM('<!doctype html><p>x</p>', { url: URL0, runScripts: 'outside-only' });
  const w = dom.window, forsoeg = [], lykkedes = [];
  w.__TAURI_INTERNALS__ = { invoke: async (cmd, args) => { forsoeg.push(cmd); if (!tilladt(cmd)) throw `${cmd} not allowed. Permissions associated with this command: notification:allow-notify`; lykkedes.push(cmd); return null; }, transformCallback: () => 0 };
  w.eval(iife);
  // Init-scriptet fanger ikke afvisningen: i webvisningen bliver den en fejl i konsollen, her en uhåndteret rejection.
  const afvist = [], fang = r => afvist.push(String(r));
  process.on('unhandledRejection', fang);
  try { new w.Notification('x'); } catch (e) { afvist.push('kastet: ' + e); }
  await sov(20);
  process.off('unhandledRejection', fang);
  tjek('N sikkerhed: init-scriptet erstatter window.Notification, og new Notification(\'x\') forsøger plugin:notification|notify', typeof w.Notification === 'function' && forsoeg.includes('plugin:notification|notify'), forsoeg.join(','));
  tjek('N sikkerhed: … men kaldet afvises (ingen notification:allow-notify), intet lykkes', !lykkedes.length && !tilladt('plugin:notification|notify') && afvist.some(x => x.startsWith('plugin:notification|notify not allowed')), lykkedes.join(',') + ' / ' + afvist.join(','));
  tjek('N sikkerhed: appens nye kommandoer er tilladt', ['notifikation_hent', 'notifikation_saet', 'notifikation_zone_saet', 'siden_sidst', 'siden_sidst_set'].every(tilladt));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// Ramme, navigation, genveje, hændelser, titel, CSP-model, capabilities, tokens og kontrast.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const MED_SIDEN = { ...MED_TOKEN, hent_nu: { udfald: 'intet_at_hente', faerdige: 0, i_alt: 0 }, valg_hent: ['z1', 'z2'], koe_status: null, siden_sidst: { vis: false, nye: [], raekker: OVERBLIK }, siden_sidst_set: null, kortdata: KORT, vaern_samlet_cache: { domaener: 2, med_tal: 2, valgte: [], vaern: vaernUd() }, vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null, autostart_hent: true, hent_nu: null };

// ── Navigation: sidebjælken, titlen, hjælpeskuffens del ──
{
  const s = side('', MED_SIDEN);
  await sov(60);
  const { d, w } = s;
  tjek('S nav: start på Overblik (tom adresse), aria-current og titel', synlige(d).join() === 'overblik' && d.querySelector('#vis-overblik').getAttribute('aria-current') === 'page' && d.title === 'Overblik · Wi24rd Huginn and Muninn', d.title);
  const forventet = [['siden-sidst', 'Siden sidst · Wi24rd Huginn and Muninn'], ['vaernet', 'Angreb · 2 domæner · Wi24rd Huginn and Muninn'], ['overblik', 'Overblik · Wi24rd Huginn and Muninn']];
  const ud = [];
  for (const [navn, titel] of forventet) {
    d.querySelector(`:is(a, button)[data-visning="${navn}"]`).click(); await sov(40);
    const aktuel = d.querySelector('#baand [aria-current="page"]');
    ud.push([navn, synlige(d).join(), aktuel && aktuel.getAttribute('data-visning'), d.title, [...d.querySelectorAll('#hjaelp .hjaelp-del')].filter(x => !x.hidden).map(x => x.getAttribute('data-hjaelp')).join()]);
    tjek(`S nav: klik på "${navn}" → kun den visning, aria-current, titel og hjælpens del`, synlige(d).join() === navn && aktuel && aktuel.getAttribute('data-visning') === navn && d.title === titel && ud.at(-1)[4] === navn, JSON.stringify(ud.at(-1)));
  }
  tjek('S nav: "Angreb" uden parametre åbner det samlede (#vaernet?samlet=1) første gang', ud[1][1] === 'vaernet' && s.kald.some(k => k[0] === 'vaern_samlet_cache'));
  tjek('S navne: sidebjælken bruger klarsprog (Angreb, ikke Værnet)', d.querySelector('a[data-visning="vaernet"]').textContent.startsWith('Angreb') && !d.getElementById('side').textContent.includes('Værn') && !d.querySelector('.titel').textContent.includes('Værn') && !d.getElementById('baand').textContent.includes('Værn'));
}
// ── Genveje (Windows: keydown; macOS: programmenuen) og hændelsen "visning" ──
{
  const s = side('', MED_SIDEN, 'da', 'windows');
  await sov(60);
  const { d, w, tast, kald, emit } = s;
  const spor = [];
  for (const [key, maal] of [['2', 'siden-sidst'], ['3', 'vaernet'], [',', 'indstillinger'], ['1', 'overblik']]) { tast(key, { ctrlKey: true }); await sov(40); spor.push(synlige(d).join() + (aaben(d, 'indst') ? '+popup' : '')); }
  tjek('S genveje Windows: Ctrl+2/3/1 skifter visning, og Ctrl+, åbner popuppen Indstillinger over den visning, der står (et visningsskift lukker den)', spor.join() === 'siden-sidst,vaernet,vaernet+popup,overblik', spor.join());
  tast('r', { ctrlKey: true }); await sov(20); tast('F5'); await sov(20);
  tjek('S genveje Windows: Ctrl+R og F5 = Hent nu (hent_nu), ikke genindlæsning', kald.filter(k => k[0] === 'hent_nu').length === 2);
  tjek('S genveje: sidebjælken og hjælpen viser "Ctrl+1" på Windows', d.querySelector('#baand a[data-visning="overblik"]').getAttribute('aria-keyshortcuts') === 'Control+1' && d.querySelector('#genveje').textContent.includes('Ctrl+R'));
  emit('visning', 'indstillinger'); await sov(30);
  const a = synlige(d).join() + (aaben(d, 'indst') ? '+popup' : '');
  emit('visning', 'vaernet'); await sov(30);
  emit('visning', 'noget-andet'); await sov(30);
  tjek('S hændelsen "visning" (programmenuen) skifter visning (Indstillinger… åbner popuppen); ukendte navne ignoreres', a === 'overblik+popup' && !aaben(d, 'indst') && synlige(d).join() === 'vaernet' && w.location.hash.startsWith('#vaernet'), a + ' / ' + synlige(d).join());
  d.getElementById('hent-nu').click(); await sov(10);
  tjek('S "Hent nu" i båndet → hent_nu', kald.filter(k => k[0] === 'hent_nu').length === 3);
  const m = side('', MED_SIDEN, 'da', 'macos');
  await sov(60);
  m.tast('2', { ctrlKey: true }); m.tast('2', { metaKey: true }); m.tast('r', { metaKey: true }); await sov(30);
  tjek('S genveje macOS: keydown gør intet (programmenuen har ⌘1–3, ⌘, og ⌘R), sidebjælken viser ⌘1', synlige(m.d).join() === 'overblik' && !m.kald.some(k => k[0] === 'hent_nu') && m.d.querySelector('#baand a[data-visning="overblik"]').getAttribute('aria-keyshortcuts') === 'Meta+1' && m.d.documentElement.getAttribute('data-platform') === 'macos');
}
// ── Lyttere: én pr. hændelse, også efter 10 skift frem og tilbage ──
{
  const s = side('', MED_SIDEN);
  await sov(60);
  const { w, lyttere, online, d } = s, R = w.hmRamme;
  const onlineFoer = online.n, raekkerFoer = R.antalAbonnenter('raekker');
  for (let i = 0; i < 10; i++) {
    R.gaaTil('vaernet', i % 2 ? 'samlet=1' : 'zone=z1&navn=wi24rd.com'); await sov(30);
    R.gaaTil('overblik'); await sov(20);
  }
  tjek('S lyttere: én Tauri-lytter for hentekoe, siden_sidst og visning efter 10 skift', (lyttere.hentekoe || []).length === 1 && (lyttere.siden_sidst || []).length === 1 && (lyttere.visning || []).length === 1, JSON.stringify(Object.fromEntries(Object.entries(lyttere).map(([k, v]) => [k, v.length]))));
  tjek('S lyttere: Angreb afmelder alt ved skift (rammens beskeder og window "online")', R.antalAbonnenter('hentekoe') === 0 && R.antalAbonnenter('raekker') === raekkerFoer && online.n === onlineFoer, `hentekoe ${R.antalAbonnenter('hentekoe')}, raekker ${R.antalAbonnenter('raekker')}/${raekkerFoer}, online ${online.n}/${onlineFoer}`);
  R.gaaTil('vaernet', 'samlet=1'); await sov(60);
  const under = R.antalAbonnenter('hentekoe');
  R.gaaTil('overblik'); await sov(20);
  const n = s.kald.filter(k => k[0] === 'vaern_samlet_cache').length;
  for (let i = 0; i < 3; i++) s.emit('hentekoe', { zone: null, tilstand: 'henter' });
  await sov(3200);
  tjek('S lyttere: et skjult Angreb tegner ikke igen ved hentekoe', under === 1 && s.kald.filter(k => k[0] === 'vaern_samlet_cache').length === n && synlige(d).join() === 'overblik', `under=${under}`);
}
// ── Angreb: domænevælgeren og skift af domæne ──
{
  const s = side('#vaernet?zone=z1&navn=wi24rd.com', MED_SIDEN);
  await sov(80);
  const { d, w, kald } = s, v = zoneVaelger(d);
  tjek('S træet: "Alle domæner (3)" + domænerne efter navn, det viste er valgt', [...v.options].map(o => o.textContent).join('|') === 'Alle domæner (3)|abe.wi24rd.com|wi24rd.com|xyz.wi24rd.com' && v.value === 'z1', [...v.options].map(o => o.textContent).join('|'));
  v.value = 'z2'; v.dispatchEvent(new w.Event('change')); await sov(60);
  tjek('S vælger: skift → #vaernet?zone=z2&navn=xyz.wi24rd.com og nye tal for z2', w.location.hash === '#vaernet?zone=z2&navn=xyz.wi24rd.com' && kald.some(k => k[0] === 'vaern_oversigt' && k[1].zoneId === 'z2') && kald.some(k => k[0] === 'koe_prioritet' && k[1].zone === 'z2') && d.title.startsWith('Angreb · xyz.wi24rd.com'), w.location.hash + ' ' + d.title);
  v.value = 'samlet'; v.dispatchEvent(new w.Event('change')); await sov(60);
  tjek('S vælger: "Samlet" → #vaernet?samlet=1', w.location.hash === '#vaernet?samlet=1' && d.getElementById('vaernet-h').textContent === 'Angreb · 2 domæner');
}
// ── Overblik: domslinjen, rækker med tastatur, hjælpeskuffen ──
{
  const s = side('', { ...MED_SIDEN, overblik: SIDEN_RK, siden_sidst: { vis: false, nye: ['z2'], raekker: SIDEN_RK } });
  await sov(60);
  const { d, w, tast } = s;
  tjek('S domslinje: "1 domæne kræver handling" med domæne, ny, Hvorfor, hold øje, gamle, roligt og ukendt', d.getElementById('dom-h').textContent === '1 domæne kræver handling' && d.getElementById('dom').className === 'dom roed'
    && d.getElementById('dom-p').textContent === 'xyz.wi24rd.com ny 28 angreb i går (snit 23,1) – alle stoppet (20 blokeret, 8 udfordret). Mest et kendt hul i React (25) og browsertjekket (3). Bed din webmand tjekke, at siden er opdateret. wi24rd.com: hold øje. 2 domæner: alt roligt. 1 domæne: tallene er gamle. 1 domæne: ingen tal endnu.', d.getElementById('dom-p').textContent);
  const to = side('', { ...MED_SIDEN, overblik: [raekke('a', 'a.wi24rd.com', 'roed'), raekke('b', 'b.wi24rd.com', 'roed'), raekke('c', 'c.wi24rd.com', 'roed', { gammel: true }), raekke('d', 'd.wi24rd.com', 'gul')] });
  await sov(60);
  tjek('S sidebjælken: tallet ved Siden sidst = domæner, der kræver handling (ikke gamle, ikke Hold øje)', sidenTal(d).textContent === '1' && sidenTal(d).matches('.ant.ant-kraever[aria-hidden="true"]') && sidenTal(d).nextElementSibling.textContent === '1 domæne kræver handling' && Boolean(sidenTal(d))
    && sidenTal(to.d).textContent === '2' && sidenTal(to.d).nextElementSibling.textContent === '2 domæner kræver handling', sidenTal(to.d).textContent);
  d.getElementById('dom-luk').click();
  tjek('S domslinje: × skjuler den', d.getElementById('dom').hidden);
  const tr = d.querySelector('#overblik-raekker tr');
  tr.focus(); tr.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await sov(40);
  const efterEnter = w.location.hash;
  w.hmRamme.gaaTil('overblik'); await sov(30);
  const tr2 = d.querySelectorAll('#overblik-raekker tr')[1];
  tr2.focus(); const mellemrum = new w.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }); tr2.dispatchEvent(mellemrum); await sov(40);
  tjek('S rækker: Enter og mellemrum åbner rækkens Angreb (mellemrum ruller ikke)', efterEnter === '#vaernet?zone=z2&navn=xyz.wi24rd.com' && w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com' && mellemrum.defaultPrevented && tr.tabIndex === 0, efterEnter + ' ' + w.location.hash);
  w.hmRamme.gaaTil('overblik'); await sov(30);
  tjek('S rækker: "Hentet" står som tooltip, chevron har en skjult tekst', d.querySelector('#overblik-raekker tr').title === 'Hentet ' + w.hmSprog.kl(NU_ISO) && d.querySelector('#overblik-raekker td.chev .sr-only').textContent === 'Åbn Angreb for xyz.wi24rd.com');
  d.getElementById('hjaelp-knap').click();
  const aaben = !d.getElementById('hjaelp').hidden && d.getElementById('hjaelp-knap').getAttribute('aria-expanded') === 'true' && [...d.querySelectorAll('#hjaelp .hjaelp-del')].filter(x => !x.hidden).map(x => x.getAttribute('data-hjaelp')).join() === 'overblik';
  tast('Escape');
  tjek('S hjælp: "?" åbner skuffen med Overblikkets forklaring, Esc lukker', aaben && d.getElementById('hjaelp').hidden && d.getElementById('hjaelp-knap').getAttribute('aria-expanded') === 'false');
  const alle = side('', { ...MED_SIDEN, overblik: [raekke('a', 'a.wi24rd.com', 'groen', { angreb_i_gaar: 2, angreb_fordeling: { blokeret: 2 } }), raekke('b', 'b.wi24rd.com', 'groen')] });
  await sov(60);
  tjek('S domslinje: alt roligt → "Intet at gøre" og ingen tal ved Siden sidst', alle.d.getElementById('dom-h').textContent === 'Intet at gøre' && alle.d.getElementById('dom-p').textContent === 'Alt er roligt på 2 domæner i går.' && !sidenTal(alle.d), alle.d.getElementById('dom-p').textContent);
}
// ── Pillen i båndet ──
{
  const s = side('', MED_SIDEN);
  await sov(60);
  s.emit('hentekoe', { zone: 'z1', navn: 'wi24rd.com', doegn_faerdige: 5, doegn_i_alt: 90, zoner_faerdige: 1, zoner_i_alt: 3, zoner_fejl: 0, tilstand: 'henter' });
  const henter = s.d.querySelector('#koe .fodstatus-tekst').textContent, klasse = s.d.getElementById('koe').dataset.status, besked = s.d.getElementById('koe-besked').textContent;
  s.emit('hentekoe', { zone: null, navn: null, doegn_faerdige: 90, doegn_i_alt: 90, zoner_faerdige: 3, zoner_i_alt: 3, zoner_fejl: 0, tilstand: 'faerdig' });
  tjek('S pille: "Henter 1 af 3" med spinner, "Opdateret 08.01" bagefter; ingen linje i indholdet, mens alt går godt', henter === 'Henter 1 af 3' && klasse === 'henter' && besked === '' && s.d.querySelector('#koe .fodstatus-tekst').textContent === 'Opdateret 08.01' && s.d.getElementById('koe-besked').textContent === '', `${henter} / ${klasse} / ${s.d.querySelector('#koe .fodstatus-tekst').textContent}`);
}
// ── Uden token: visningerne er slået fra ──
{
  const s = side('#vaernet?samlet=1', { token_status: { sat: false }, autostart_hent: true });
  await sov(60);
  const { d, w, tast } = s;
  const fra = ['overblik', 'siden-sidst', 'vaernet'].every(v => d.querySelector(`a[data-visning="${v}"]`).getAttribute('aria-disabled') === 'true');
  d.querySelector('a[data-visning="overblik"]').click(); tast('1', { ctrlKey: true }); await sov(30);
  tjek('S uden token: Overblik/Siden sidst/Angreb er slået fra, opsætningen står (titel "Forbind med Cloudflare")', fra && synlige(d).join() === 'opsaetning' && d.title === 'Forbind med Cloudflare · Wi24rd Huginn and Muninn' && !s.kald.some(k => k[0] === 'vaern_samlet_cache'), synlige(d).join() + ' ' + d.title);
  tast(',', { ctrlKey: true }); await sov(30);
  tjek('S uden token: Ctrl+, åbner stadig Indstillinger, og "Hent nu" er skjult', synlige(d).join() === 'opsaetning' && aaben(d, 'indst') && !w.location.hash.includes('indstillinger') && d.getElementById('hent-nu').hidden, synlige(d).join() + ' ' + w.location.hash + ' ' + aabneDialoger(d));
}
// ── Sprog: "dage" og "Afvist", ordlisten ──
{
  const s = side('#vaernet?samlet=1', { ...MED_SIDEN, valg_hent: ['z1'] });
  await sov(80);
  const strenge = [];
  const saml = o => { for (const v of Object.values(o)) { if (typeof v === 'string') strenge.push(v); else if (v && typeof v === 'object') saml(v); } };
  saml(s.w.hmSprog.T);
  const synligTekst = s.d.body.textContent;
  tjek('S sprog: ingen "døgn" (undtagen "hele døgn" om i dag) og ingen "Stoppet" (undtagen "Stoppet ved Edge") i de danske tekster eller i Angreb-visningen, og datovælgerens note siger "Hele dage"', !strenge.some(x => /(?<!Hele |hele )døgn|Stoppet(?! ved Edge)/.test(x)) && !/døgn|Stoppet/.test(synligTekst) && s.w.hmSprog.T.datoNote === 'Hele dage i UTC. Tidspunktet på dagen gemmes ikke.', strenge.filter(x => /døgn|Stoppet(?! ved Edge)/.test(x)).join(' | '));
  const K = s.w.hmSprog.klar;
  tjek('S ordliste: "React RCE" → "et kendt hul i React" (med råd), ukendte navne står som de er', K('React RCE').tekst === 'et kendt hul i React' && K('React RCE').raad.startsWith('Bed din webmand') && K('Egen regel').tekst === 'Egen regel' && K('Egen regel').raad === '' && K('SQLi - Comment').tekst === 'forsøg på at snige databasekommandoer ind');
  const e = side('', MED_SIDEN, 'en');
  await sov(40);
  tjek('S ordliste engelsk og statusord: Act/Watch/Calm/Unknown', e.w.hmSprog.klar('React RCE').tekst === 'a known hole in React' && JSON.stringify(e.w.hmSprog.T.status) === '{"roed":"Act","gul":"Watch","groen":"Calm","graa":"Unknown"}');
}
// ── Statisk HTML, CSS og CSP-model ──
{
  const html = ui('index.html');
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]);
  tjek('S CSP: ingen inline-scripts (hvert <script> har src og defer) og ingen style= i index.html', scripts.length === 19 && scripts.every(t => / src="assets\/(kit2\/)?[a-z-]+\.js"/.test(t) && (/ defer/.test(t) || /assets\/(gamle-valg|kit2\/tema)\.js/.test(t))) && !/<script\b[^>]*>[^<]+<\/script>/.test(html) && !/\sstyle=/.test(html) && !/\son[a-z]+=/.test(html), scripts.join(' '));
  const nye = ['gamle-valg.js', 'ramme.js', 'vg-tegn.js', 'velkomst.js', 'visning-vaernet.js', 'visning-overblik.js', 'visning-siden.js', 'visning-indstillinger.js', 'sprog.js', 'genforsoeg.js'].map(f => [f, udenKommentarer(ui('assets/' + f))]);
  tjek('S nyt UI: ingen innerHTML og ingen style-attributter i ramme og visninger', nye.every(([, k]) => !/innerHTML|setAttribute\(\s*'style'|\.style\./.test(k)), nye.filter(([, k]) => /innerHTML|\.style\./.test(k)).map(([f]) => f).join());
  const alleUi = ['index.html', ...fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => f.endsWith('.js')).map(f => 'assets/' + f)].map(f => [f, udenKommentarer(ui(f))]);
  const inline = /\bstyle\s*=|setAttribute\(\s*['"`]style|\.style\b|cssText|<style/;
  tjek(`S CSP: ingen inline-style i ${alleUi.length} filer i ui/`, alleUi.length >= 15 && alleUi.every(([, k]) => !inline.test(k)), alleUi.filter(([, k]) => inline.test(k)).map(([f]) => f).join());
  const css = ['app.css', 'vagt.css'].map(f => [f, ui('assets/' + f)]);
  tjek('S CSS: kun CSS-variabler, ingen farvekoder uden for kittets tokens', css.every(([, k]) => !/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(k.replace(/\/\*[\s\S]*?\*\//g, ''))), css.map(([f, k]) => f + ':' + (k.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) || []).slice(0, 3).join(',')).join(' '));
  const alleCss = css.map(([, k]) => udenKommentarer(k)).join('\n');
  const rester = ['.side-hoved', '.etiket', '.sek ', '.sek-in', '.hm-top', '.hm-logo', '.hm-sprog', '.hm-tilbage', '.hm-ravne-baggrund', '.hm-om', '.vg-eksempel', '.r12-', '.hero', '.gutter', '.praemis'];
  tjek('S CSS: resterne fra Q1 er væk (site.css, maskinrum.css, .side-hoved*, .etiket, .sek, .hm-top …, .vg-eksempel)', !fs.existsSync(path.join(repo, 'ui', 'assets', 'site.css')) && !fs.existsSync(path.join(repo, 'ui', 'assets', 'maskinrum.css')) && !fs.existsSync(path.join(repo, 'ui', 'vaernet.html')) && rester.every(r => !alleCss.includes(r)), rester.filter(r => alleCss.includes(r)).join());
  const crawlere = ['vg-legende-inde', 'vg-gaest-l', 'vg-kat', 'vg-prik', 'vg-gaester', 'vg-gaest', 'vg-firma', 'vg-kat-chip', 'vg-gaest-n', 'vg-maerker', 'vg-filer', 'vg-maskinfil', 'vg-tom', 'vg-matrix', 'vg-flueben', 'vg-streg', 'vg-to', 'vg-navne', 'vg-udklaedt', 'vg-statusbar', 'vg-s1', 'vg-s2', 'vg-s3', 'vg-s4', 'vg-s5', 'vg-koder'];
  const vagtCss = udenKommentarer(ui('assets/vagt.css'));
  tjek('S CSS: de 26 Crawlerne-klasser er bevaret i vagt.css', crawlere.length === 26 && crawlere.every(k => new RegExp(`\\.${k}(?![\\w-])`).test(vagtCss)), crawlere.filter(k => !new RegExp(`\\.${k}(?![\\w-])`).test(vagtCss)).join());
  tjek('S CSS: index.html indlæser tokens.css før app.css og vagt.css', /tokens\.css[\s\S]*app\.css[\s\S]*vagt\.css/.test(html) && !/site\.css|maskinrum\.css/.test(html));
}
// ── Vinduet og sikkerhedsporten ──
{
  const konf = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8')), v = konf.app.windows[0];
  const csp = konf.app.security.csp;
  tjek('S vindue: Overlay, skjult titel, trafiklys, minWidth 1100 (visningerne står i båndet); CSP med style-src \'self\'', v.titleBarStyle === 'Overlay' && v.hiddenTitle === true && v.trafficLightPosition && v.minWidth === 1100
    && csp === "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src ipc: http://ipc.localhost; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'", JSON.stringify(v));
  const html = ui('index.html');
  tjek('S vindue: titellinjen er trækbar (data-tauri-drag-region="deep"), og dens knapper er <button> (blokerer trækket); tandhjulet og Om står efter "?"', /<button class="rk" type="button" id="hjaelp-knap"[^\n]*\n\s*<button class="rk" type="button" id="indst-knap" aria-haspopup="dialog"[^\n]*\n\s*<button class="rk" type="button" id="om-knap" aria-haspopup="dialog"/.test(html) && /<header class="titel" data-tauri-drag-region="deep">/.test(html) && /<button class="rk" type="button" id="hist-tilbage"/.test(html) && /<button class="rk" type="button" id="hjaelp-knap"/.test(html) && !/<a class="rk" href="#indstillinger"/.test(html));
  const p = cap.permissions;
  tjek('S capabilities: + core:window:allow-start-dragging, + allow-hent-nu, − core:menu:default, − core:tray:default', p.includes('core:window:allow-start-dragging') && p.includes('allow-hent-nu') && !p.includes('core:menu:default') && !p.some(x => x.startsWith('core:tray') || x.startsWith('core:menu')) && tilladt('hent_nu'), p.join(','));
  tjek('S capabilities: + allow-data-status', p.includes('allow-data-status'));
  tjek('S build.rs: data_status er med i kommandolisten', /"data_status",/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8')));
  tjek('S capabilities: ingen fs, shell, http, opener eller autostart:*', !p.some(x => /^(fs|shell|http|opener|autostart|dialog|clipboard)/.test(x)));
}
// ── V-WIN.1 B1: Windows' egen titellinje (tauri.windows.conf.json), NSIS for brugeren, titelstriben og titellinjens tema ──
{
  const faelles = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  const win = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.windows.conf.json'), 'utf8'));
  const fv = faelles.app.windows[0], wv = (win.app && win.app.windows || [])[0] || {};
  /* Arrays erstattes helt ved fletningen (RFC 7396): Windows-filens vindue skal have alle felter selv. */
  const samme = ['label', 'create', 'title', 'url', 'width', 'height', 'minHeight'];
  tjek('V-WIN.1 tauri.windows.conf.json: ét vindue med samme label, create: false, titel, url og mål som den fælles; minWidth sat og ikke større', win.app.windows.length === 1 && samme.every(k => wv[k] === fv[k]) && wv.create === false && typeof wv.minWidth === 'number' && wv.minWidth <= fv.minWidth, JSON.stringify(wv));
  tjek('V-WIN.1 tauri.windows.conf.json: ingen macOS-felter (titleBarStyle, hiddenTitle, trafficLightPosition) og ingen decorations: false', !['titleBarStyle', 'hiddenTitle', 'trafficLightPosition'].some(k => k in wv) && wv.decorations !== false, JSON.stringify(wv));
  const nsis = ((win.bundle || {}).windows || {}).nsis || {};
  tjek('V-WIN.1 tauri.windows.conf.json: targets ["nsis"], installMode currentUser, intet sprogvalg (engelsk installer)', JSON.stringify(win.bundle.targets) === '["nsis"]' && nsis.installMode === 'currentUser' && !('languages' in nsis) && !nsis.displayLanguageSelector, JSON.stringify(win.bundle));
  tjek('V-WIN.1 tauri.conf.json: publisher Wi24rd (CompanyName i exe og NSIS), og macOS-vinduet er uændret', faelles.bundle.publisher === 'Wi24rd' && fv.titleBarStyle === 'Overlay' && fv.hiddenTitle === true && JSON.stringify(fv.trafficLightPosition) === '{"x":13,"y":17}' && JSON.stringify(faelles.bundle.targets) === '["app"]');
  const appCss = udenKommentarer(ui('assets/app.css')), html = ui('index.html');
  /* Mindstebredden på Windows: vinduets minWidth og .vindue's --vindue-min-bredde skal følges ad (ellers ruller siden vandret);
     den fælles :root og dermed macOS beholder 1100. */
  const minWin = (appCss.match(/:root\[data-platform="windows"\] \{ --vindue-min-bredde: (\d+)px; \}/) || [])[1];
  tjek('V-WIN.1 mindstebredden på Windows: --vindue-min-bredde under :root[data-platform="windows"] er lig minWidth i tauri.windows.conf.json; :root og macOS har stadig 1100', Number(minWin) === wv.minWidth && /:root \{[^}]*--vindue-min-bredde: 1100px;/.test(appCss) && fv.minWidth === 1100 && (appCss.match(/--vindue-min-bredde:/g) || []).length === 2, `${minWin} / ${wv.minWidth}`);
  tjek('V-WIN.1 titelstriben: navnet og "for Cloudflare®" er skjult på Windows (de står i Windows\' titellinje) og vist på macOS; mærket og knapperne bliver', /\[data-platform="windows"\] \.titel b, \[data-platform="windows"\] \.titel small \{ display: none; \}/.test(appCss) && !/\[data-platform="macos"\][^{]*\.titel (b|small)[^{]*\{[^}]*display: none/.test(appCss) && !/\.titel (\.hm-mrk|\.hoejre|\.rk)[^{]*\{[^}]*display: none/.test(appCss) && /<b>Wi24rd Huginn and Muninn<\/b><small data-t="under">for Cloudflare®<\/small>/.test(html));
  /* Tillæg 1, C1: på Windows følger striben programmets tema. Kittets titellinjefarver (--rail …) peger i striben på tema-tokens,
     og reglen står kun under [data-platform="windows"]; macOS og kittets egen .titel er urørt. */
  const stribe = (appCss.match(/\[data-platform="windows"\] \.titel \{([^}]*)\}/) || [, ''])[1];
  const peger = Object.fromEntries([...stribe.matchAll(/(--[a-z-]+): var\((--[a-z-]+)\)/g)].map(m => [m[1], m[2]]));
  const RAIL = ['--rail', '--rail-text', '--rail-strong', '--rail-active', '--accent-on-rail'];
  tjek('V-WIN.1 C1 striben følger temaet på Windows: de fem titellinjefarver peger på tema-tokens, uden farvekoder; reglen står kun under [data-platform="windows"]', RAIL.every(n => peger[n] && !peger[n].startsWith('--rail') && peger[n] !== '--accent-on-rail') && !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(stribe) && [...appCss.matchAll(/([^{}]*)\{[^}]*--rail(?:-[a-z]+)?:/g)].every(m => m[1].trim() === '[data-platform="windows"] .titel') && !/--accent-on-rail:/.test(appCss.replace(/\[data-platform="windows"\] \.titel \{[^}]*\}/, '')), JSON.stringify(peger));
  /* Kontrasten i striben måles på kittets værdier i begge temaer: tekst mindst 4,5:1, mærke og ring mindst 3:1. */
  const tokCss = ui('assets/kit2/tokens.css');
  const tok = re => Object.fromEntries([...((tokCss.match(re) || [, ''])[1]).matchAll(/(--[a-z0-9-]+):\s*(#[0-9A-Fa-f]{6});/g)].map(m => [m[1], m[2]]));
  const lysTok = tok(/:root \{\s*color-scheme: light;([^}]*)\}/), moerkTok = { ...lysTok, ...tok(/:root\[data-tema="moerk"\] \{([^}]*)\}/) };
  const lumi = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const kontrast = (a, b) => { const [x, y] = [lumi(a), lumi(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const maal = t => { const f = n => t[peger[n]]; return { tekst: kontrast(f('--rail-text'), f('--rail')), hover: kontrast(f('--rail-strong'), f('--rail-active')), fokus: kontrast(f('--rail-strong'), f('--rail')), maerke: kontrast(f('--accent-on-rail'), f('--rail')), ring: kontrast(f('--rail-text'), f('--rail-active')) }; };
  const km = { lys: maal(lysTok), moerk: maal(moerkTok) };
  tjek('V-WIN.1 C1 kontrast i striben på Windows (lys og mørk): knappernes tekst og ikoner ≥ 4,5:1, også ved hover og åben; mærke, fokusring og ring ≥ 3:1', Object.values(km).every(m => m.tekst >= 4.5 && m.hover >= 4.5 && m.fokus >= 3 && m.maerke >= 3 && m.ring >= 3), JSON.stringify(km, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
  /* Rammen melder temavalget til Rust (hændelsen vindue-tema) ved start og ved hvert skift, kun på Windows. */
  const medEmit = platform => { const sendt = []; const s = side('#overblik', B2(), 'da', platform, null, (w, scripts, koer) => { w.__TAURI__.event.emit = async (navn, data) => { sendt.push([navn, data]); }; scripts.forEach(koer); }); return { s, sendt }; };
  const pw = medEmit('windows'), pm = medEmit('macos');
  await sov(30);
  const start = pw.sendt.slice();
  pw.s.w.Tema.saet('moerk'); pw.s.w.Tema.saet('lys');
  tjek('V-WIN.1 titellinjens tema: Windows melder vindue-tema med Kit 2\'s valg ved start og ved hvert skift; macOS melder intet', start.length === 1 && start[0][0] === 'vindue-tema' && start[0][1] === 'system' && JSON.stringify(pw.sendt.slice(1)) === '[["vindue-tema","moerk"],["vindue-tema","lys"]]' && pm.sendt.length === 0, JSON.stringify(pw.sendt) + ' / ' + JSON.stringify(pm.sendt));
  pw.s.w.close(); pm.s.w.close(); /* de to sider bruges ikke mere: deres ure skal ikke forsinke de tidsafhængige tjek længere nede */
  const lib = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  tjek('V-WIN.1 titellinjens tema i Rust: kun på Windows, lytter på vindue-tema og sætter vinduets tema; ingen ny kommando eller rettighed', /#\[cfg\(windows\)\]\s*fn vindue_tema_lyt/.test(lib) && /#\[cfg\(windows\)\]\s*vindue_tema_lyt\(app\.handle\(\)\);/.test(lib) && /app\.listen\("vindue-tema"/.test(lib) && /set_theme\(vindue_tema\(&valg\)\)/.test(lib) && !/"vindue_tema"/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8')) && !cap.permissions.some(x => /set-theme/.test(x)));
  /* Kit-kopierne må aldrig få ændret linjeskift (kittets README): -text for alt i ui/assets/kit2 undtagen PAKKE.json. */
  const ga = fs.readFileSync(path.join(repo, '.gitattributes'), 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('#'));
  tjek('V-WIN.1 .gitattributes: kit-kopierne er -text (PAKKE.json undtaget), og intet andet er sat', JSON.stringify(ga) === '["ui/assets/kit2/** -text","ui/assets/kit2/PAKKE.json !text"]', JSON.stringify(ga));
}
// ── Tokens: Wi24rd UI Kit 2 er eneste kilde (V-KIT2.1 B2e); kontrasten måles på kittets værdier ──
{
  const rgba = c => { if (c.startsWith('#')) return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)).concat(1); const m = c.match(/rgba?\(([^)]+)\)/)[1].split(',').map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  /* Kopierne er som pakken, app.css og vagt.css bruger kittets navne direkte (broen og Kit 1.0 er væk), og kontrasten måles
     på det, der vises. Kittets krav: tekst ≥ 4,5:1; mærker, serier og UI ≥ 3:1; nabotrin på skalaen ≥ 1,3:1. */
  const kt = await import(pathToFileURL(path.join(repo, 'tools', 'kit2-tjek.mjs')).href), kr = kt.tjek();
  tjek(`Kit 2: kopierne i ui/assets/kit2 er byte for byte som pakken (${kr.version}, ${kr.antal} filer)`, kr.fejl.length === 0 && /^2\.\d+\.\d+$/.test(kr.version || '') && kr.antal >= 14, kr.fejl.join(' · '));
  const kitCss = ui('assets/kit2/tokens.css'), html = ui('index.html'), appCss = ui('assets/app.css'), vagtCss = ui('assets/vagt.css');
  const vars = t => Object.fromEntries([...t.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
  const blokke = re => [...kitCss.matchAll(re)].map(m => m[1]).join('\n');
  const kitLys = vars(blokke(/(?:^|\n):root \{([^}]*)\}/g)), kit = { lys: kitLys, moerk: { ...kitLys, ...vars(blokke(/(?:^|\n):root\[data-tema="moerk"\] \{([^}]*)\}/g)) } };
  const systemMoerk = vars((kitCss.match(/@media \(prefers-color-scheme: dark\) \{\s*:root\[data-tema="system"\] \{([^}]*)\}/) || [, ''])[1]);
  tjek('Kit 2 tokens: mørk ved data-tema="moerk" og ved data-tema="system" har de samme værdier, og 2.1.0-farverne er med', Object.keys(systemMoerk).length > 20 && Object.entries(systemMoerk).every(([k, v]) => kit.moerk[k] === v) && ['--ok', '--ok-soft', '--ok-mark', '--warn-mark', '--danger-mark', '--info-mark', '--none-mark', '--data-1', '--data-axis', '--data-grid', '--data-label', '--seq-1', '--seq-5', '--map-sea', '--map-land', '--map-border', '--map-ring', '--map-arc'].every(n => kit.lys[n] && kit.moerk[n]));
  tjek('Kit 2 indlæsning: kit2/tokens.css → kit2/kit.css → app.css → vagt.css; kit.js efter sprog.js og før ramme.js; sprogmotor.js indlæses ikke', /<link rel="stylesheet" href="assets\/kit2\/tokens\.css">\s*<link rel="stylesheet" href="assets\/kit2\/kit\.css">\s*<link rel="stylesheet" href="assets\/app\.css">\s*<link rel="stylesheet" href="assets\/vagt\.css">/.test(html) && (html.match(/rel="stylesheet"/g) || []).length === 4 && /<script src="assets\/sprog\.js" defer><\/script>\s*<script src="assets\/kit2\/kit\.js" defer><\/script>[\s\S]*<script src="assets\/ramme\.js" defer>/.test(html) && !/sprogmotor/.test(html));
  // B2e: Kit 1.0, broen og Outfit er væk, og ingen af de gamle navne står tilbage i ui/.
  const vaek = ['ui/assets/tokens.css', 'ui/assets/kit2-bro.css', 'ui/assets/fonts', 'design/wi24rd-tokens.json', 'design/build-tokens.mjs', 'design/out'].filter(f => fs.existsSync(path.join(repo, f)));
  const uiFiler = ['index.html', ...fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => /\.(js|css)$/.test(f)).map(f => 'assets/' + f)];
  const GAMLE = /--(?:color-(?!overlay-)|status-|board-|kort-|chart-http-|band-|sidebar-|nav-selected-|primary-fill|help-width|font-body|font-display|control-radius|raw-)[a-z0-9-]*/g;
  const gamle = uiFiler.flatMap(f => (udenKommentarer(ui(f)).match(GAMLE) || []).map(n => f + ':' + n));
  tjek('B2e: Kit 1.0 er væk (tokens.css, broen, Outfit, design/wi24rd-tokens.json, build-tokens.mjs, XAML), og ingen af dets variabelnavne bruges i ui/', vaek.length === 0 && gamle.length === 0, [...vaek, ...new Set(gamle)].slice(0, 12).join(' '));
  tjek('B2e: skrifterne er kittets (Inter, JetBrains Mono); ingen @font-face og ingen Outfit i programmets egen CSS', !/@font-face|Outfit/i.test(appCss + vagtCss) && /font-family: var\(--font-sans\)/.test(appCss) && /@font-face \{ font-family: "Inter"/.test(ui('assets/kit2/kit.css')) && /@font-face \{ font-family: "JetBrains Mono"/.test(ui('assets/kit2/kit.css')));
  const egne = vars((udenKommentarer(appCss).match(/(?:^|\n):root \{([^}]*)\}/) || [, ''])[1]);
  tjek('B2e: programmets egne mål står ét sted (app.css :root), uden farvekoder: kontrolhøjde 36, tekst 12–28 px, fokusring 2 px', egne['--control-height'] === '36px' && egne['--font-size-xs'] === '12px' && egne['--font-size-lg'] === '15px' && egne['--font-size-display'] === '28px' && egne['--focus-ring-width'] === '2px' && egne['--titel-trafiklys'] === '78px' && Object.keys(egne).every(n => !kit.lys[n]) && !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(Object.values(egne).join()), Object.keys(egne).filter(n => kit.lys[n]).join());
  tjek('macOS i fuld skærm: titellinjen holder ikke plads til vinduesknapperne (data-fuldskaerm fra vinduets is_fullscreen), og mærket står til venstre', /\[data-platform="macos"\]\[data-fuldskaerm\] \.titel \{ padding-left: var\(--space-3\); \}/.test(appCss) && /invoke\('plugin:window\|is_fullscreen', \{ label: 'main' \}\)/.test(ui('assets/ramme.js')) && /toggleAttribute\('data-fuldskaerm', f === true\)/.test(ui('assets/ramme.js')) && cap.permissions.includes('core:window:default'));
  const lokale = new Set([...(appCss + vagtCss).matchAll(/(--[a-z0-9-]+)\s*:/g)].map(m => m[1]));
  const brugt = [...new Set([...(udenKommentarer(appCss) + udenKommentarer(vagtCss)).matchAll(/var\((--[a-z0-9-]+)/g)].map(m => m[1]))];
  /* --w og --f (vagt.css, .vg-kat/.vg-prik/.vg-gaest) har aldrig været defineret noget sted; kendt rest fra før Kit 2. */
  const udef = brugt.filter(n => !kit.lys[n] && !lokale.has(n) && !['--w', '--f'].includes(n));
  tjek(`Kit 2: hver variabel, app.css og vagt.css bruger, er kittets eller programmets egen (${brugt.length} brugt)`, udef.length === 0 && brugt.length >= 40, udef.join());
  const farve = (tema, u) => {
    u = u.trim();
    let m = u.match(/^var\((--[a-z0-9-]+)\)$/);
    if (m) return farve(tema, kit[tema][m[1]]);
    m = u.match(/^color-mix\(in srgb, (.+?) (\d+)%, (.+)\)$/);
    if (m) { const a = farve(tema, m[1]), p = m[2] / 100; if (m[3] === 'transparent') return [a[0], a[1], a[2], a[3] * p]; const b = farve(tema, m[3]); return [0, 1, 2].map(i => a[i] * p + b[i] * (1 - p)).concat(1); }
    return rgba(u);
  };
  const v = n => n.startsWith('--') ? `var(${n})` : n;
  const k2 = (tema, fg, bg, under = '--surface') => { let B = farve(tema, v(bg)); if (B[3] < 1) B = over(B, farve(tema, v(under))); let F = farve(tema, v(fg)); if (F[3] < 1) F = over(F, B); const a = lum(F), b = lum(B); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const BESOEG_HOVER = 'color-mix(in srgb, var(--info-mark) 78%, var(--text))';
  const FLADER = ['--bg', '--surface', '--surface-raised'], STATUS = ['danger', 'warn', 'ok'];
  const par = [
    ...['--text', '--text-muted', '--accent'].flatMap(f => [...FLADER, '--accent-soft'].map(b => [f, b, 4.5])),
    ...['--text', '--text-muted'].flatMap(f => STATUS.map(st => [f, `--${st}-soft`, 4.5])),
    ['--text-disabled', '--surface', 4.5],
    ['--on-accent', '--accent', 4.5], ['--on-accent', '--danger', 4.5],
    ...STATUS.flatMap(st => [`--${st}-soft`, ...FLADER].map(b => [`--${st}`, b, 4.5])),
    ...['--info', '--accent', '--danger', '--border-strong'].map(f => [f, '--surface', 3]), ['--info', '--bg', 3],
    ...['danger', 'warn', 'ok', 'none', 'info'].flatMap(st => FLADER.map(b => [`--${st}-mark`, b, 3])),
    ['--data-label', '--surface', 4.5], ['--data-label', '--surface-raised', 4.5], ['--surface', '--info', 4.5],
    ...[BESOEG_HOVER, '--data-axis'].flatMap(f => ['--surface', '--surface-raised'].map(b => [f, b, 3])),
    ...['--map-ring', '--danger-mark'].flatMap(f => ['--map-land', '--map-sea'].map(b => [f, b, 3])),
    ...[1, 2, 3, 4].map(n => [`--seq-${n + 1}`, `--seq-${n}`, 1.3]),
  ];
  const kitFejl = [], under7 = [], antal = { lys: 0, moerk: 0 };
  for (const tema of ['lys', 'moerk']) for (const [fg, bg, min] of par) {
    const k = k2(tema, fg, bg);
    antal[tema]++;
    if (!(k >= min)) kitFejl.push(`${tema} ${fg}/${bg} ${k.toFixed(2)} < ${min}`);
    else if (min === 4.5 && k < 7) under7.push(`${tema} ${fg}/${bg} ${k.toFixed(1)}`);
  }
  console.log(`     Kit 2, tekstpar under 7:1 (${under7.length}): ` + under7.join(' · '));
  tjek(`Kit 2 kontrast: det, der vises, i lys og mørk (${antal.lys}+${antal.moerk} par; tekst ≥ 4,5:1, mærker og UI ≥ 3:1, skalaens nabotrin ≥ 1,3:1)`, kitFejl.length === 0 && antal.lys >= 60 && antal.moerk >= 60, kitFejl.join(' · '));
  const [r, , b] = farve('lys', 'var(--info-mark)'), [r2, , b2] = farve('moerk', 'var(--info-mark)');
  tjek('Kit 2: Besøgendes søjler er blå (info-mark), angreb er danger-mark, og hover er en anden blå, i begge temaer', b > r + 100 && b2 > r2 + 100 && /\.vg-soejle\.besoeg-soejle \{ fill: var\(--info-mark\); \}/.test(vagtCss) && vagtCss.includes(`.besoeg-soejle { fill: ${BESOEG_HOVER};`) && /\.vg-soejle \{[^}]*fill: var\(--danger-mark\)/.test(vagtCss), (vagtCss.match(/\.vg-soejle \{[^}]*\}/) || [''])[0]);
  tjek('V-BUNDT P4 ringen, forklaringen og hover bruger kortets egne farver (kittets --map-ring; hover er fladen)', /\.vg-land \{ fill: color-mix\(in srgb, var\(--map-ring\) 18%, transparent\); stroke: var\(--map-ring\); \}/.test(vagtCss) && /\.vg-leg-land \{[^}]*var\(--map-ring\)/.test(vagtCss) && /\.vg-fyld\[data-dyk\]:hover[^{]*\{ stroke: var\(--surface\)/.test(vagtCss));
  tjek('Kit 2 kortet: hav, land, grænse og de fem trin er kittets (--map-*, --seq-1 … 5), og buerne er angreb (danger-mark)', ['--map-sea', '--map-land', '--map-border', '--seq-1', '--seq-2', '--seq-3', '--seq-4', '--seq-5'].every(n => vagtCss.includes(`var(${n})`)), ['--map-sea', '--map-land', '--map-border', '--seq-1', '--seq-5'].filter(n => !vagtCss.includes(`var(${n})`)).join());
  const medFarve = fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => /\.(js|css)$/.test(f)).filter(f => /#[0-9a-fA-F]{3,8}\b(?![\w-])|\brgba?\(|\bhsla?\(/.test(ui('assets/' + f).replace(/&#\d+;/g, '')));
  tjek('S tokens: ingen farvekoder i JS og CSS uden for kittet', medFarve.length === 0, medFarve.join());
  tjek('S tavle følger temaet: ingen fast color-scheme i vagt.css, ingen bølgemaske i app.css', !/color-scheme/.test(udenKommentarer(vagtCss)) && !/wave|boelge|bølge/i.test(udenKommentarer(appCss)));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// "Hvad gør jeg?" (handlingsguide), Hvorfor-teksten (fletning, egne regler, første gang), domslinjen.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const s = side('', { ...MED_SIDEN, overblik: SIDEN_RK, siden_sidst: { vis: false, nye: [], raekker: SIDEN_RK } });
  await sov(60);
  const { d, w } = s;
  d.getElementById('dom-hjaelp').click();
  const guideTitel = d.getElementById('hjaelp-h').textContent, guideTekst = d.getElementById('hjaelp-guide').textContent;
  const guideSynlig = !d.getElementById('hjaelp').hidden && !d.getElementById('hjaelp-guide').hidden && d.getElementById('hjaelp-generelt').hidden;
  const kort = [...d.querySelectorAll('#hjaelp-guide .g-kort')];
  tjek('F2 guide: ét kort pr. Handl/Hold øje-domæne, Handl først (gamle tal ikke med)', kort.map(k => k.dataset.zone).join() === 'z2,z1' && kort[0]?.querySelector('h3 .chip.danger') && kort[1]?.querySelector('h3 .chip.warn'), kort.map(k => k.dataset.zone).join());
  const afsnit = kort.flatMap(k => [...k.querySelectorAll('.g-afsnit')]);
  tjek('F2 guide: hver top-kategori har "Rammer det dig?" og trin; med spørgsmål også "Hvis ja" og "Hvis nej"', afsnit.length === 3 && afsnit.map(a => a.dataset.kategori).join() === 'react,browsertjek,react'
    && afsnit.every(a => a.querySelector('.g-spoerg b')?.textContent === 'Rammer det dig?' && a.querySelectorAll('.g-trin li').length >= 1)
    && afsnit.filter(a => a.dataset.kategori === 'react').every(a => a.querySelector('.g-trin-h')?.textContent === 'Hvis ja, gør dette:' && a.querySelector('.g-nej b')?.textContent === 'Hvis nej:' && a.querySelector('.g-spoerg')?.textContent.includes('React eller Next.js'))
    && afsnit[1]?.querySelector('.g-trin-h')?.textContent === 'Gør dette:' && !afsnit[1]?.querySelector('.g-nej'), afsnit.map(a => a.dataset.kategori + ':' + a.querySelector('.g-trin-h')?.textContent).join(' | '));
  tjek('F2 guide: "Hvad skete der" med Hvorfor-tallene, og "Cloudflare stoppede alle N" til sidst', kort[0]?.querySelector('.g-hvad')?.textContent === 'Hvad skete der: 28 angreb i går (snit 23,1) – alle stoppet (20 blokeret, 8 udfordret).' && kort[0]?.querySelector('.g-slut')?.textContent === 'Cloudflare stoppede alle 28.', kort[0]?.querySelector('.g-hvad')?.textContent);
  tjek('F2 guide: ingen links ud af programmet (ingen href, ingen http-adresser)', !d.querySelector('#hjaelp-guide a, #hjaelp-guide [href]') && !/https?:\/\//.test(d.getElementById('hjaelp-guide').innerHTML) && d.querySelectorAll('#hjaelp-guide button:not([data-dyk])').length === 4 && d.querySelectorAll('#hjaelp-guide button.g-cve').length === 2);
  d.getElementById('hjaelp-knap').click();
  tjek('F2 "Hvad gør jeg?" ≠ "?": guiden og den generelle hjælp har forskellig titel og forskelligt indhold', guideSynlig && guideTitel === 'Hvad gør jeg?' && d.getElementById('hjaelp-h').textContent === 'Hjælp'
    && !d.getElementById('hjaelp').hidden && d.getElementById('hjaelp-guide').hidden && !d.getElementById('hjaelp-generelt').hidden && !d.getElementById('hjaelp-generelt').textContent.includes('Rammer det dig?') && guideTekst.includes('Rammer det dig?'));
  s.tast('Escape');
  const r1 = [...d.querySelectorAll('#overblik-raekker tr')].find(t => t.dataset.zone === 'z1');
  r1.querySelector('.hv-guide').click(); await sov(20);
  const k1 = [...d.querySelectorAll('#hjaelp-guide .g-kort')];
  tjek('F2 det lille link i en Hold øje-række åbner guiden for netop det domæne (rækken åbner ikke Angreb)', k1.length === 1 && k1[0]?.dataset.zone === 'z1' && !d.getElementById('hjaelp').hidden && w.location.hash !== '#vaernet?zone=z1&navn=wi24rd.com' && synlige(d).join() === 'overblik'
    && !d.querySelector('#overblik-raekker tr[data-zone="n1"] .hv-guide'), k1.map(k => k.dataset.zone).join());
  // Domslinjen: kun Hold øje → gul overskrift; alt roligt → "Intet at gøre" + "Hvorfor er alt roligt?".
  const gul = side('', { ...MED_SIDEN, overblik: [raekke('a', 'a.wi24rd.com', 'gul', { angreb_i_gaar: 20, angreb_snit: 5, angreb_fordeling: { blokeret: 20 } }), raekke('b', 'b.wi24rd.com', 'groen')] });
  const ro = side('', { ...MED_SIDEN, overblik: [raekke('a', 'a.wi24rd.com', 'groen', { i_gaar: 900, angreb_i_gaar: 2, angreb_fordeling: { blokeret: 2 } }), raekke('b', 'b.wi24rd.com', 'groen', { i_gaar: 335 })] });
  await sov(60);
  tjek('F2 domslinje: Handl = rød "kræver handling"; kun Hold øje = gul "1 domæne skal holdes øje med"; alt roligt = grøn "Intet at gøre"', d.getElementById('dom').className === 'dom roed' && d.getElementById('dom-h').textContent === '1 domæne kræver handling'
    && gul.d.getElementById('dom').className === 'dom gul' && gul.d.getElementById('dom-h').textContent === '1 domæne skal holdes øje med' && gul.d.getElementById('dom-hjaelp').textContent === 'Hvad gør jeg? →'
    && ro.d.getElementById('dom').className === 'dom groen' && ro.d.getElementById('dom-h').textContent === 'Intet at gøre', gul.d.getElementById('dom-h').textContent + ' / ' + ro.d.getElementById('dom-h').textContent);
  ro.d.getElementById('dom-hjaelp').click();
  tjek('F2 alt roligt: knappen hedder "Hvorfor er alt roligt?" og forklarer, at det er normalt', ro.d.getElementById('dom-hjaelp').textContent === 'Hvorfor er alt roligt? →' && ro.d.getElementById('hjaelp-h').textContent === 'Hvorfor er alt roligt?'
    && ro.d.querySelector('#hjaelp-guide .g-roligt')?.textContent === 'Cloudflare afviste 1.235 forsøg i går på 2 domæner, og ingen af dem var usædvanlige.' && ro.d.getElementById('hjaelp-guide').textContent.includes('Det er normalt'), ro.d.getElementById('hjaelp-guide').textContent);
}
{
  const rk = [
    raekke('w', 'abe.wi24rd.com', 'gul', { angreb_i_gaar: 24, angreb_snit: 5, angreb_i_gaar_top: [{ navn: 'Wordpress', n: 12, egen: false }, { navn: 'React RCE (CVE-2025-55182)', n: 9, egen: false }, { navn: 'Wordpress Remote Code Execution (CVE-2026-63030)', n: 3, egen: false }], angreb_fordeling: { blokeret: 24 } }),
    raekke('e', 'web.wi24rd.com', 'groen', { angreb_i_gaar: 3, angreb_snit: 0, angreb_i_gaar_top: [{ navn: 'min-regel: max 100 kald pr. minut pr. IP (20 pr. 10 s)', n: 2, egen: true }, { navn: 'SQLi - x', n: 1, egen: false }], angreb_fordeling: { blokeret: 3 } }),
  ];
  const s = side('', { ...MED_SIDEN, overblik: rk });
  await sov(60);
  const hv0 = s.d.querySelectorAll('#overblik-raekker .hv-tekst')[0], hv1 = s.d.querySelectorAll('#overblik-raekker .hv-tekst')[1];
  tjek('F2 Hvorfor: samme klarsprogstekst lægges sammen (WordPress 12 + 3 → 15), sorteret efter summen', hv0.textContent === '24 angreb i går (snit 5) – alle stoppet. Mest angreb på WordPress (15) og et kendt hul i React (9). Bed din webmand tjekke, at WordPress og plugins er opdateret.', hv0.textContent);
  tjek('F2 Hvorfor: egen regel med kort navn, hele beskrivelsen kun i title', hv1.textContent.includes('din egen regel »min-regel« (2)') && !hv1.textContent.includes('max 60') && hv1.closest('td').querySelector('.hv-tekst').title.includes('2 min-regel: max 100 kald pr. minut pr. IP (20 pr. 10 s)')
    && s.w.hmSprog.kortEgen('En meget lang regel uden kolon og tankestreg') === 'En meget lang regel ude…' && s.w.hmSprog.kortEgen('Bloker admin – kun fra kontoret') === 'Bloker admin' && s.w.hmSprog.kortEgen('abcdefghijklmnopqrstuvwxyz') === 'abcdefghijklmnopqrstuvw…' && s.w.hmSprog.kortEgen('abcdefghijklmnopqrstuvwx') === 'abcdefghijklmnopqrstuvwx', hv1.textContent);
  tjek('F2 Hvorfor: "(første gang)" i stedet for "(snit 0)"', hv1.textContent.startsWith('3 angreb i går (første gang) – alle stoppet.') && !s.d.getElementById('overblik-raekker').textContent.includes('snit 0'), hv1.textContent);
  // Ordlisten i sprog.js og i notify.rs (notifikationerne) er den samme, post for post; handlingsbogen dækker hver kategori.
  const rs = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'notify.rs'), 'utf8');
  const blok = rs.slice(rs.indexOf('pub const ORDLISTE'), rs.indexOf('];', rs.indexOf('pub const ORDLISTE')));
  const ustreng = x => x.replace(/\\(.)/g, '$1');
  const rust = [...blok.matchAll(/\(\s*"([a-z0-9]+)",\s*"((?:[^"\\]|\\.)*)",\s*"([^"]*)",\s*"([^"]*)",\s*"([^"]*)",\s*"([^"]*)",?\s*\)/g)].map(m => [m[1], ustreng(m[2]), m[3], m[4], m[5], m[6]]);
  const js = s.w.hmSprog.ordliste;
  tjek('F2 ordlisten er ens i sprog.js og notify.rs (id, mønster, da, en, råd), og handlingsbogen har en post pr. kategori + egen + andet', rust.length === 9 && JSON.stringify(rust) === JSON.stringify(js)
    && [...new Set(js.map(o => o[0])), 'egen', 'andet'].every(id => s.w.hmSprog.bogIds.includes(id)), rust.length + ' / ' + js.length + ' ' + JSON.stringify(rust.find((r, i) => JSON.stringify(r) !== JSON.stringify(js[i]))));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// CVE-numre som knapper (aabn_cve → cve.org i browseren) og "Se de N angreb" (vis=angreb-i-gaar).
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const I_GAAR = '2026-11-02', I_FORGAARS = '2026-11-01';
const sen = (t, regel, cve) => ({ t, regel, cve, land: 'US', sti: '/', colo: 'EWR', metode: 'POST' });
const SEN_IDAG = [sen('2026-11-03T05:00:00Z', 'React - RCE - CVE:CVE-2025-55182', 'CVE-2025-55182'), sen('2026-11-03T04:00:00Z', 'Egen regel uden CVE', null)];
const dagAngreb = (dag, angreb, seneste, regler = []) => ({ dag, angreb, seneste, regler });
const medDage = dageListe => vaernUd({ seneste: SEN_IDAG, angreb_dage: dageListe,
  regler: [vaernUd().regler[0], { navn: 'Wordpress - Broken Access Control', produkt: 'Wordpress', type: 'Broken Access Control', cve: null, n7: 3, n30: 9, foerst: '2026-10-07', sidst: '2026-11-01', stier: [], lande: [] }] });
const F3_SVAR = (v, overblik = OVERBLIK) => ({ ...MED_TOKEN, overblik, kortdata: KORT, vaern_cache: v, vaern_oversigt: v, koe_prioritet: null, aabn_cve: null, siden_sidst: { vis: false, nye: [], raekker: overblik }, valg_hent: [], koe_status: null });
{
  const v = medDage([dagAngreb(I_GAAR, 2, [sen(`${I_GAAR}T23:00:00Z`, 'React - RCE - CVE:CVE-2025-55182', 'CVE-2025-55182'), sen(`${I_GAAR}T20:00:00Z`, 'PHP - Code Injection', null)]), dagAngreb(I_FORGAARS, 0, [])]);
  const s = side('#vaernet?zone=z1&navn=wi24rd.com', F3_SVAR(v));
  await sov(80);
  const { d, kald } = s;
  const celler = [...d.querySelectorAll('#vg-seneste tbody tr')].map(tr => tr.children[1]);
  const knap = celler[0].querySelector('button.vg-cve-knap');
  knap?.click(); await sov(10);
  tjek('F3 CVE i "De seneste": knap med title/aria-label, kalder aabn_cve med netop id\'et; regel uden CVE er tekst', knap?.textContent === 'CVE-2025-55182' && knap?.getAttribute('aria-label') === 'Åbn CVE-2025-55182 på cve.org (åbner din browser)' && knap?.title === knap?.getAttribute('aria-label')
    && JSON.stringify(kald.filter(k => k[0] === 'aabn_cve')) === '[["aabn_cve",{"id":"CVE-2025-55182"}]]' && !celler[1].querySelector('.vg-cve-knap') && celler[1].querySelector('button[data-dyk]') && celler[1].textContent === 'Egen regel uden CVE', celler.map(c => c.innerHTML).join(' | '));
  const kortKnap = d.querySelector('#vg-regler .vg-cve button.vg-cve-knap');
  kortKnap?.click(); await sov(10);
  tjek('F3 CVE på regelkortet: knap, der kalder aabn_cve; regelkort uden CVE har ingen knap', kortKnap?.textContent === 'CVE-2025-55182' && kald.filter(k => k[0] === 'aabn_cve').length === 2 && [...d.querySelectorAll('#vg-regler .vg-regel')][1].querySelectorAll('.vg-cve-knap').length === 0);
  tjek('F3 ingen <a href="http…"> i appen (statisk HTML, tegnet Angreb, scripts)', !d.querySelector('a[href^="http"], [href^="http"]') && !/href="https?:/.test(ui('index.html')) && ['ramme.js', 'visning-overblik.js', 'visning-siden.js', 'visning-vaernet.js', 'visning-indstillinger.js'].every(f => !/href[^\n]{0,40}https?:\/\//.test(ui('assets/' + f))));
  tjek('F3 hjælpen ("?") siger, at et klik på et CVE-nummer åbner cve.org i browseren', d.querySelector('#hjaelp-generelt [data-t=hjCve]').textContent.startsWith('Et klik på et CVE-nummer (fx CVE-2025-55182) åbner CVE’ens side på cve.org i din browser'));
}
{
  // Guiden: "Læs om CVE-… ↗", linkteksten med tallet, og adressen med vis=angreb-i-gaar.
  const rk = [SIDEN_RK[0], raekke('e', 'en.wi24rd.com', 'gul', { angreb_i_gaar: 1, angreb_snit: 0, angreb_fordeling: { blokeret: 1 }, angreb_i_gaar_top: [{ navn: 'Wordpress', n: 1, egen: false }] }), raekke('n', 'nat.wi24rd.com', 'gul', { opdateres: true, angreb_i_gaar: 5, angreb_snit: 1, angreb_fordeling: { blokeret: 5 } })];
  const s = side('', F3_SVAR(medDage([]), rk));
  await sov(60);
  const { d, w, kald } = s;
  d.getElementById('dom-hjaelp').click();
  const kort = [...d.querySelectorAll('#hjaelp-guide .g-kort')], cve = kort[0].querySelector('.g-afsnit button.g-cve');
  cve.click(); await sov(10);
  tjek('F3 guiden: "Læs om CVE-2025-55182 ↗" under kategorien kalder aabn_cve; kategorier uden CVE har ingen', cve.textContent === 'Læs om CVE-2025-55182 ↗' && cve.getAttribute('aria-label') === 'Åbn CVE-2025-55182 på cve.org (åbner din browser)'
    && JSON.stringify(kald.filter(k => k[0] === 'aabn_cve').pop()) === '["aabn_cve",{"id":"CVE-2025-55182"}]' && !kort[1].querySelector('.g-cve'), cve.textContent);
  tjek('F3 linkteksten: "Se de 28 angreb fra i går →", ental "Se angrebet fra i går →", om natten "fra i forgårs"', kort.map(k => k.querySelector('.g-se').textContent).join(' | ') === 'Se de 28 angreb fra i går → | Se angrebet fra i går → | Se de 5 angreb fra i forgårs →', kort.map(k => k.querySelector('.g-se')?.textContent).join(' | '));
  kort[0].querySelector('.g-se').click(); await sov(40);
  tjek('F3 linket åbner statusdagen med Kun angreb på samme side og lukker guiden', w.location.hash === '#vaernet?zone=z2&navn=xyz.wi24rd.com&dag=2026-11-02&slags=angreb&vis=seneste' && d.getElementById('hjaelp').hidden && synlige(d).join() === 'vaernet', w.location.hash);
}
{
  // vis=angreb-i-gaar er en gammel adresse: den bliver til dagen med Kun angreb, og resten står som på siden.
  const dyk = () => dykSvar({ enkelte: [sen(`${I_GAAR}T23:00:00Z`, 'React - RCE - CVE:CVE-2025-55182', 'CVE-2025-55182')] }), v = medDage([]);
  const s = side('#vaernet?zone=z1&navn=wi24rd.com&vis=angreb-i-gaar', { ...F3_SVAR(v), dyk });
  await sov(80);
  const { d, w } = s, q = new URLSearchParams(w.location.hash.split('?')[1]);
  tjek('F3 gammel adresse: vis=angreb-i-gaar bliver til dag og Kun angreb, som chip og valg', q.get('vis') === 'seneste' && q.get('slags') === 'angreb' && JSON.stringify(sidsteDyk(s).periode) === JSON.stringify({ dag: q.get('dag') }) && sidsteDyk(s).slags === 'angreb' && d.querySelectorAll('#dyk-filtre .dyk-filter').length === 1 && d.querySelector('.dyk-slags .cb:not([hidden])[aria-pressed="true"]')?.textContent.startsWith('Kun angreb'), w.location.hash);
  d.querySelector('#dyk-nulstil').click(); await sov(80);
  tjek('F3 Nulstil fjerner dagen og Kun angreb uden genindlæsning', w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com' && !d.querySelector('#dyk-filtre .dyk-filter') && w.location.pathname === '/index.html', w.location.hash);
  const nat = side('#overblik', { ...F3_SVAR(v, [raekke('n', 'nat.wi24rd.com', 'gul', { opdateres: true, angreb_i_gaar: 1, status_dag: I_FORGAARS })]), dyk });
  await sov(80);
  nat.w.location.hash = '#vaernet?zone=n&navn=nat.wi24rd.com&vis=angreb-i-gaar'; await sov(80);
  tjek('F3 om natten: statusdagen er i forgårs (som Overblikket)', nat.w.location.hash === `#vaernet?zone=n&navn=nat.wi24rd.com&vis=seneste&dag=${I_FORGAARS}&slags=angreb`, nat.w.location.hash);
}
{
  // Ærlig tekst: cachen har kun 12 enkelte angreb for dagen (højst 12 hændelser pr. dag gemmes); ingen opfundne rækker.
  const tolv = Array.from({ length: 12 }, (_, i) => sen(`${I_GAAR}T${String(23 - i).padStart(2, '0')}:00:00Z`, 'React - RCE - CVE:CVE-2025-55182', 'CVE-2025-55182'));
  const adr = `#vaernet?zone=z1&navn=wi24rd.com&dag=${I_GAAR}&slags=angreb`;
  const a = side(adr, { ...F3_SVAR(medDage([])), dyk: dykSvar({ enkelte: tolv, enkelte_info: { vist: 12, i_alt: 30, side: 1, sider: 1, loft: false } }) });
  await sov(80);
  tjek('F3 afkortet liste: "Viser 12 af 30 angreb", 12 rækker', a.d.querySelector('#vg-seneste .vg-intro')?.textContent === 'Viser 12 af 30 angreb.' && a.d.querySelectorAll('#vg-seneste tbody tr').length === 12, a.d.querySelector('#vg-seneste')?.textContent.slice(0, 100));
  const b = side(adr, { ...F3_SVAR(medDage([])), dyk: dykSvar({ enkelte: [], regler: [dykSvar().regler[0]] }) });
  await sov(80);
  const regler = [...b.d.querySelectorAll('#vg-regler .vg-regel h3')].map(h => h.textContent);
  tjek('F3 ingen enkelte angreb gemt: "De seneste" står ikke, og reglerne bag dagens angreb gør', !b.d.getElementById('vg-seneste') && regler.length === 1 && new URLSearchParams(b.d.querySelector('#vg-regler .vg-regel-aabn').dataset.dyk).get('regel') === REACT, regler.join());
}

// ── Indstillinger-siden ──
{
  const s = side('#indstillinger', B2()), { d, w, kald } = s;
  await sov(60);
  const grupper = [...d.querySelectorAll('.indst > .kasse > .kasse-top > h2')].map(h => h.textContent);
  tjek('Indstillinger, popuppens syv grupper i rækkefølge: Udseende og sprog, Dato og land, Start, Notifikationer, Forbindelse, Data, Første start (Domæner og Om er egne dialoger)', grupper.join() === 'Udseende og sprog,Dato og land,Start,Notifikationer,Forbindelse,Data,Første start' && d.querySelector('#indst-dialog .modal-fod #indst-luk')?.textContent === 'Luk' && d.querySelector('#indst-dialog #guide-igen')?.textContent === 'Vis guiden igen', grupper.join());
  const generelt = [...d.querySelectorAll('.indst > .kasse')].slice(0, 3).map(k => [...k.querySelectorAll('.raekke')].map(r => r.querySelector('.etik').firstChild.textContent).join('|'));
  tjek('Indstillinger, de tre første grupper: Udseende, Sprog og Tekststørrelse · Datoformat og Land · Start ved login', generelt.join(' · ') === 'Udseende|Sprog|Tekststørrelse · Datoformat|Land · Start ved login', generelt.join(' · '));
  tjek('Indstillinger, ingen <details> ud over trinene til API Token, og "token" står kun som "API Token" og Cloudflares egne ord i Indstillinger (da)', !d.querySelector('#indst-dialog details:not(.token-trin)') && !/token/i.test(d.getElementById('indst-dialog').textContent.replace(/API Token(et)?|Create (Custom )?Token|Token name|Token expiration/g, '')), d.getElementById('indst-dialog').textContent.match(/.{20}token.{20}/i)?.[0]);
  tjek('Indstillinger, pr. domæne er en rigtig tabel: domæne · vælger', d.querySelectorAll('#pr-domaene-liste tr').length === 3 && d.querySelector('#pr-domaene-liste tr th').textContent === 'abe.wi24rd.com' && d.querySelector('#pr-domaene-liste tr td select'));
  tjek('Indstillinger, noten om Systemindstillinger står i Notifikationer', d.querySelector('.indst [data-t=notifSystem]').textContent.includes('Systemindstillinger → Notifikationer'));

  // Udseende
  const tema = v => d.querySelector(`input[name=tema][value=${v}]`), html = d.documentElement;
  tjek('Indstillinger, Udseende: System er forvalgt, og <html data-tema="system">', tema('system').checked && html.getAttribute('data-tema') === 'system' && !html.hasAttribute('data-theme'));
  tema('moerk').click();
  tjek('Indstillinger, Udseende: Mørk sætter data-tema straks og huskes', html.getAttribute('data-tema') === 'moerk' && w.localStorage.getItem('hm-tema') === 'moerk', html.outerHTML.slice(0, 80));
  tema('lys').click();
  tjek('Indstillinger, Udseende: Lys sætter data-tema=lys', html.getAttribute('data-tema') === 'lys' && w.localStorage.getItem('hm-tema') === 'lys');
  tema('system').click();
  tjek('Indstillinger, Udseende: System sætter data-tema=system', html.getAttribute('data-tema') === 'system' && w.localStorage.getItem('hm-tema') === 'system');
  const husket = side('#indstillinger', B2(), 'da', 'windows', x => x.localStorage.setItem('hm-tema', 'moerk'));
  await sov(40);
  tjek('Indstillinger, Udseende: valget gælder ved næste start (før siden tegnes) og står i segmentet', husket.d.documentElement.getAttribute('data-tema') === 'moerk' && husket.d.querySelector('input[name=tema][value=moerk]').checked);
  // V-KIT2.1 B1: et valg gemt før Kit 2 (light/dark) oversættes én gang, før kittets tema.js læser det.
  for (const [gammelt, nyt] of [['dark', 'moerk'], ['light', 'lys']]) {
    const g = side('#indstillinger', B2(), 'da', 'windows', x => x.localStorage.setItem('hm-tema', gammelt));
    await sov(40);
    tjek(`Kit 2 tema: gemt "${gammelt}" bliver til "${nyt}" (lager, <html data-tema> og segmentet)`, g.w.localStorage.getItem('hm-tema') === nyt && g.d.documentElement.getAttribute('data-tema') === nyt && g.d.querySelector(`input[name=tema][value=${nyt}]`).checked, g.w.localStorage.getItem('hm-tema'));
  }
  {
    const g = side('#indstillinger', B2(), 'da', 'windows', x => x.localStorage.setItem('hm-tema', 'noget-andet'));
    await sov(40);
    tjek('Kit 2 tema: et ukendt gemt valg giver System', g.d.documentElement.getAttribute('data-tema') === 'system' && g.d.querySelector('input[name=tema][value=system]').checked);
    g.w.Tema.saet('moerk');
    tjek('Kit 2 tema: Tema.saet uden om Indstillinger flytter også segmentet (hændelsen hm-tema)', g.d.querySelector('input[name=tema][value=moerk]').checked && typeof g.w.hmTema === 'undefined');
  }

  // Notifikationsradioerne
  for (const v of ['rolig', 'alt', 'standard']) {
    d.querySelector(`#indst-niveau input[value=${v}]`).click(); await sov(5);
    const g = kald.filter(k => k[0] === 'notifikation_saet').pop();
    tjek(`Indstillinger, radioen ${v} gemmer niveau ${v}`, g && g[1].niveau === v && g[1].roed === true, JSON.stringify(g));
  }

  // Forbindelse
  const chip = d.getElementById('forb-chip');
  tjek('Indstillinger, status: Forbundet · 3 domæner (grøn)', chip.querySelector('.ord').textContent === 'Forbundet · 3 domæner' && chip.classList.contains('chip-knap') && chip.classList.contains('ok'), chip.outerHTML);
  s.emit('hentekoe', { zone: null, zoner_i_alt: 3, zoner_faerdige: 0, doegn_i_alt: 1, doegn_faerdige: 0, zoner_fejl: 0, tilstand: 'fejl', fejl: { kode: 'afvist', status: 403 } });
  tjek('Indstillinger, status: køens fejlkode afvist → Afvist (rød)', chip.querySelector('.ord').textContent === 'Afvist' && chip.classList.contains('danger'), chip.outerHTML);
  s.emit('hentekoe', { zone: null, zoner_i_alt: 3, zoner_faerdige: 3, doegn_i_alt: 1, doegn_faerdige: 1, zoner_fejl: 0, tilstand: 'faerdig' });
  const form = d.getElementById('skift-form'), knap = d.getElementById('skift-noegle'), felt = d.getElementById('skift-felt');
  tjek('Indstillinger, Skift nøgle: feltet er foldet sammen', form.hidden && knap.getAttribute('aria-expanded') === 'false');
  knap.click();
  tjek('Indstillinger, Skift nøgle: folder feltet ud i kortet og giver det fokus', !form.hidden && knap.getAttribute('aria-expanded') === 'true' && d.activeElement === felt && form.closest('.kasse') && felt.type === 'password');
  felt.value = 'hemmelig';
  d.getElementById('skift-annuller').click();
  tjek('Indstillinger, Skift nøgle: Annullér folder sammen, tømmer feltet og kalder intet', form.hidden && felt.value === '' && !kald.some(k => k[0] === 'forbindelse_skift') && d.activeElement === knap);
  knap.click(); felt.value = 'ny-noegle';
  form.dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true })); await sov(40);
  tjek('Indstillinger, Skift nøgle: Gem kalder forbindelse_skift på forbindelse 1, tømmer feltet og folder sammen', JSON.stringify(kald.filter(k => k[0] === 'forbindelse_skift').pop()) === '["forbindelse_skift",{"id":1,"token":"ny-noegle"}]' && felt.value === '' && form.hidden && d.getElementById('skift-status').textContent === 'API Tokenet er gyldigt og gemt i nøgleringen.', d.getElementById('skift-status').textContent);

  // Glem nøglen
  const dialog = d.getElementById('glem-dialog');
  d.getElementById('glem').click();
  tjek('Indstillinger, Glem nøglen: bekræftelse i en dialog med den aftalte tekst', dialog.hasAttribute('open') && dialog.textContent.includes('Glem API Tokenet?') && d.getElementById('glem-p').textContent === 'Programmet holder op med at hente, og dine valg pr. domæne slettes. Historikken bliver.' && !kald.some(k => k[0] === 'forbindelse_glem'));
  d.getElementById('glem-nej').click(); await sov(10);
  tjek('Indstillinger, Glem nøglen: Annullér lukker og kalder intet', !dialog.hasAttribute('open') && !kald.some(k => k[0] === 'forbindelse_glem'));

  // Data
  tjek('Indstillinger, Data: størrelse, periode og "N af M" fra data_status', d.getElementById('data-stoerrelse').textContent === '2,4 MB' && d.getElementById('data-historik').textContent === '4. okt. – 2. nov. 2026' && d.getElementById('data-domaener').textContent === '2 af 3', [d.getElementById('data-stoerrelse').textContent, d.getElementById('data-historik').textContent, d.getElementById('data-domaener').textContent].join(' | '));
  tjek('Indstillinger, Data: noten siger "computer" uden for macOS', d.getElementById('data-hist-note').textContent === 'Programmet gemmer al historik på din computer og sletter intet af sig selv.');
  d.getElementById('data-hent').click(); await sov(5);
  tjek('Indstillinger, Data: "Hent nu" er sekundær og kalder hent_nu', !d.getElementById('data-hent').classList.contains('primary') && kald.some(k => k[0] === 'hent_nu'));

  // Om
  const om = d.querySelector('.om');
  tjek('Indstillinger, Om: version fra getVersion, ingen eksterne links', d.getElementById('om-version').textContent === 'Version 9.8.7' && !om.querySelector('a, [href]:not(use)') && !/https?:/.test(om.textContent), om.textContent);
  tjek('Indstillinger, Om: navn, "for Cloudflare®" for sig, linjen, skrifter/kortdata og varemærket på ét sprog', d.querySelector('#om-dialog .velkomst-navn').textContent === 'Wi24rdHuginn and Muninnfor Cloudflare®' && d.querySelector('#om-dialog .velkomst-wi em').textContent === '24' && d.querySelector('#om-dialog .velkomst-cf').textContent === 'for Cloudflare®'
    && om.textContent.includes('Apache-2.0-licens · Ingen telemetri · Intet sendes til Wi24rd') && om.textContent.includes('Inter og JetBrains Mono') && om.textContent.includes('Natural Earth') && om.textContent.includes('Cloudflare® er et registreret varemærke tilhørende Cloudflare, Inc. Wi24rd Huginn and Muninn er ikke tilknyttet Cloudflare, Inc.') && !/registered trademark/.test(om.textContent), om.textContent);
  tjek('Indstillinger, ingen style= i Indstillinger', !d.getElementById('indst-dialog').outerHTML.includes('style='));
  d.getElementById('glem').click(); d.getElementById('glem-ja').click(); await sov(30);
  tjek('Indstillinger, Glem nøglen: Glem kalder forbindelse_glem(1), dialogen lukker', !dialog.hasAttribute('open') && JSON.stringify(kald.filter(k => k[0] === 'forbindelse_glem')) === '[["forbindelse_glem",{"id":1}]]');
}
{
  const s = side('#indstillinger', B2({ token_status: { sat: false }, zones_cache: { zoner: [], hentet: null }, data_status: { bytes: 900, foerste: null, sidste: null, domaener: 0 } }), 'en', 'macos');
  await sov(50);
  const { d } = s, c = d.getElementById('forb-chip');
  tjek('Indstillinger, engelsk uden API Token: "No API Token", ingen anden "token", Glem skjult, Hent slået fra', c.querySelector('.ord').textContent === 'No API Token' && c.classList.contains('none') && !/token/i.test(d.getElementById('indst-dialog').textContent.replace(/API Token(et)?|Create (Custom )?Token|Token name|Token expiration/g, '')) && d.getElementById('glem').hidden && d.getElementById('data-hent').disabled, c.outerHTML);
  tjek('Indstillinger, engelsk: grupperne og trademarket på engelsk', [...d.querySelectorAll('.indst > .kasse > .kasse-top > h2')].map(h => h.textContent).join() === 'Appearance and language,Date and country,Start-up,Notifications,Connection,Data,First start' && d.getElementById('indst-luk').textContent === 'Close' && d.getElementById('om-h').textContent === 'About Huginn and Muninn' && d.querySelector('.om').textContent.includes('Cloudflare® is a registered trademark of Cloudflare, Inc. Wi24rd Huginn and Muninn is not affiliated with Cloudflare, Inc.'));
  tjek('Indstillinger, tom database: "1 kB", "None yet", macOS-noterne', d.getElementById('data-stoerrelse').textContent === '1 kB' && d.getElementById('data-historik').textContent === 'None yet' && d.getElementById('data-hist-note').textContent === 'The program keeps all history on your Mac and deletes nothing by itself.' && d.getElementById('forb-note').textContent === 'The API Token is in the macOS Keychain.', d.getElementById('data-stoerrelse').textContent);
  const fejl = side('#indstillinger', B2({ data_status: () => { throw { kode: 'lager' }; } }));
  await sov(40);
  tjek('Indstillinger, data_status fejler: streger, ingen falske tal', fejl.d.getElementById('data-stoerrelse').textContent === '–' && fejl.d.getElementById('data-domaener').textContent === '–');
  const flere = side('#indstillinger', B2({ data_status: { bytes: 2000000, foerste: '2025-12-30', sidste: '2026-01-02', domaener: 7 } }));
  await sov(40);
  tjek('Indstillinger, Data: flere domæner i historikken end på zonelisten → kun tallet; periode over årsskifte', flere.d.getElementById('data-domaener').textContent === '7' && flere.d.getElementById('data-historik').textContent === '30. dec. 2025 – 2. jan. 2026', flere.d.getElementById('data-historik').textContent);
  // "API Token" er ordet. "token" står ikke på anden måde (kun Cloudflares "Custom Token" og adressen).
  const strenge = (w, o, sti = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[sti + k, v]] : v && typeof v === 'object' ? strenge(w, v, sti + k + '.') : []));
  for (const sp of ['da', 'en']) {
    const x = side('', B2(), sp); await sov(5);
    const alle = strenge(x.w, x.w.hmSprog.T), med = alle.filter(([, v]) => /token/i.test(v.replace(/API Token(?:s|et)?|Create (?:Custom )?Token|Custom Token|Token name|Token expiration|api-tokens/g, ''))).map(([k]) => k);
    tjek(`Indstillinger, ${sp}: "token" står kun som API Token, Custom Token og Cloudflares adresse`, alle.filter(([, v]) => v.includes('API Token')).length > 15 && med.length === 0, med.join());
  }
}
// ── Programmenuens Om ──
{
  const sc = [];
  const s = side('#overblik', B2(), 'da', 'macos');
  await sov(50);
  const { d, w, emit } = s;
  emit('visning', 'om'); await sov(30);
  const foerOm = w.location.hash, trinOm = w.history.length;
  tjek('Om i programmenuen: åbner dialogen Om over visningen; adressen og historikken er urørt, og popuppen Indstillinger åbner ikke', aabneDialoger(d) === 'om-dialog' && w.location.hash === foerOm && w.history.length === trinOm && d.getElementById('om-h').textContent === 'Om Huginn and Muninn', aabneDialoger(d) + ' ' + w.location.hash);
  d.getElementById('om-luk').click(); await sov(10);
  const lukket = aabneDialoger(d);
  d.getElementById('om-knap').click(); await sov(10);
  tjek('Om-knappen i titellinjen åbner samme dialog, og Luk lukker den', lukket === '' && aabneDialoger(d) === 'om-dialog' && d.getElementById('om-knap').getAttribute('aria-label') === 'Om Huginn and Muninn' && d.getElementById('om-knap').title === 'Om Huginn and Muninn', lukket + ' / ' + aabneDialoger(d));
  const u = side('', B2({ token_status: { sat: false } }), 'da', 'macos');
  await sov(40);
  u.emit('visning', 'om'); await sov(30);
  tjek('Om i programmenuen virker også uden API Token', aabneDialoger(u.d) === 'om-dialog' && synlige(u.d).join() === 'opsaetning', aabneDialoger(u.d));
}
// ── Ugetallets farve ──
{
  const s = side('#overblik', B2({ overblik: [raekke('a', 'alfa.wi24rd.com', 'groen', { angreb_uge: 412, angreb_ugen_foer: 28, aendring: 1371, sidst_hentet: NU_ISO }), raekke('b', 'wi24rd.com', 'groen', { angreb_uge: 102, angreb_ugen_foer: 68, aendring: 50, sidst_hentet: NU_ISO }), raekke('c', 'c.wi24rd.com', 'groen', { angreb_uge: 10, angreb_ugen_foer: 60, aendring: -83, sidst_hentet: NU_ISO })] }));
  await sov(50);
  const { d, w } = s, f = w.hmRamme.ugeKlasse;
  const tal = [[412, 28, 'op'], [102, 68, ''], [121, 68, ''], [11, 9, ''], [3, 0, ''], [110, 126, ''], [10, 60, 'ned'], [20, 0, 'op'], [19, 0, ''], [0, 20, 'ned'], [0, 19, ''], [136, 68, 'op'], [34, 68, 'ned'], [0, 0, '']];
  const forkert = tal.filter(([a, b, v]) => f(a, b) !== v).map(([a, b]) => `${a}/${b}=${f(a, b)}`);
  tjek('Ugetal, ren funktion: rød kun ved ≥ 2× og ≥ 20, grøn kun ved ≤ ½ og ≥ 20 (14 tal)', forkert.length === 0, forkert.join());
  const rows = [...d.querySelectorAll('#overblik-raekker tr')], uge = r => celler(r)[5];
  tjek('Ugetal, tabellen: 412/28 rød, 102/68 neutral (procenten i title), 10/60 grøn', uge(rows[0]).querySelector('.op') && !uge(rows[1]).querySelector('.op, .ned') && uge(rows[1]).querySelector('.uge-celle').title === '+50 % mod ugen før' && uge(rows[2]).querySelector('.ned'), uge(rows[1]).outerHTML);
}
// ── Domænevælgeren i båndet ──
{
  const s = side('#overblik', B2()), { d, w, emit } = s;
  await sov(60);
  const vaelger = zoneVaelger(d), bånd = bandZone(d);
  tjek('Domænetræ, står alene i navigationsruden (visningerne står i båndet), ikke i titellinjen, båndet eller titelrækken', Boolean(d.getElementById('trae').closest('nav#side')) && !d.querySelector('nav#side [data-visning]') && !d.querySelector('.titel #trae, #baand #trae, .titelrad #trae') && !d.getElementById('vg-zone'));
  tjek('Domænetræ, står også på Overblik (træet er en del af skallen)', !bånd.hidden && d.querySelectorAll('#trae .tr').length === 4);
  d.querySelector('#overblik-raekker tr').click(); await sov(60);
  tjek('Domænevælger, synlig i Angreb; titlen viser domænet', !bånd.hidden && d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && vaelger.value === 'z1', d.getElementById('vaernet-h').textContent);
  tjek('Domænetræ, indholdet: "Alle domæner" med antal + domænerne', [...vaelger.options].map(o => o.textContent).join() === 'Alle domæner (3),abe.wi24rd.com,wi24rd.com,xyz.wi24rd.com', [...vaelger.options].map(o => o.textContent).join());
  const laengde = w.history.length;
  vaelger.value = 'z2'; vaelger.dispatchEvent(new w.Event('change')); await sov(60);
  tjek('Domænevælger, valg skifter domæne og laver ét trin', w.location.hash === '#vaernet?zone=z2&navn=xyz.wi24rd.com' && d.getElementById('vaernet-h').textContent === 'Angreb · xyz.wi24rd.com' && w.history.length === laengde + 1, w.location.hash + ' ' + w.history.length);
  emit('hentekoe', { zone: 'z3', navn: 'abe.wi24rd.com', doegn_faerdige: 1, doegn_i_alt: 9, zoner_faerdige: 0, zoner_i_alt: 3, zoner_fejl: 0, tilstand: 'henter' }); await sov(30);
  emit('hentekoe', { zone: null, doegn_faerdige: 9, doegn_i_alt: 9, zoner_faerdige: 3, zoner_i_alt: 3, zoner_fejl: 0, tilstand: 'faerdig' }); await sov(30);
  tjek('Tilbage og frem, hentekøens opdateringer laver aldrig et trin', w.history.length === laengde + 1 && w.location.hash === '#vaernet?zone=z2&navn=xyz.wi24rd.com');
  d.querySelector('#indst-knap').click(); await sov(30);
  tjek('Domænetræ, står også bag popuppen Indstillinger (popuppen skifter ikke visning)', !bånd.hidden && aabneDialoger(d) === 'indst-dialog' && w.location.hash === '#vaernet?zone=z2&navn=xyz.wi24rd.com', aabneDialoger(d));
  d.getElementById('indst-luk').click();
  const html = ui('index.html'), css = udenKommentarer(ui('assets/app.css'));
  tjek('Domænevælger, flag pr. visning: domaener: true kun på Angreb', /R\.registrer\('vaernet', \{\s*domaener: true/.test(ui('assets/visning-vaernet.js')) && /\.domaener\)/.test(ui('assets/ramme.js')) && !/domaener: true/.test(ui('assets/visning-overblik.js') + ui('assets/visning-siden.js') + ui('assets/visning-indstillinger.js')));
  tjek('Skallen: de gamle vælgere og båndet er væk (ingen <select id="vg-zone">/"vg-land", ingen .band*, .bknap eller .side i index.html og app.css)', !/vg-zone|vg-land|class="band|band-vaelger|band-boelge|bknap/.test(html) && !/\.band\b|\.band-|\.bknap|\.krop\b|\.side \{/.test(css));
}
// ── Skallen (Wi24rd UI Kit 2, V-KIT2.1 B3) ──
{
  const s = side('#overblik', B2()), { d, w } = s;
  await sov(60);
  const q = x => d.querySelector(x);
  tjek('Skallen: titellinje, bånd, navigationsrude, arbejdsflade med fodlinje og sidepanel står som kittets AppShell; intet window.Sprog', Boolean(q('.vindue > header.titel') && q('.vindue > #baand.cmd.enkel') && q('.vindue > .midte > nav#side.nav') && q('.vindue > .midte > .arb > main#indhold.flade') && q('.vindue > .midte > .arb > footer.fodl') && q('.vindue > .midte > aside#hjaelp.sidepanel')) && !w.Sprog && Boolean(w.Kit));
  tjek('Skallen: de otte visninger (V-DRIFT.1: Drift sidst) er båndets faner (kittets som: faner) i fast rækkefølge, og ingen står til højre (Indstillinger er tandhjulet i titellinjen, med Om ved siden af); ingen gruppe Visninger, Hjælp eller Program i båndet, og Hent nu står forrest', [...d.querySelectorAll('#baand a.vk')].map(a => a.dataset.visning).join() === 'overblik,siden-sidst,vaernet,robotter,login,land,besoegende,drift' && q('#baand').classList.contains('med-faner') && d.querySelectorAll('#baand .cmd-faner a.vfane').length === 8 && !q('#baand .cmd-faner .hoejre a') && !q('#baand [data-visning="indstillinger"]') && q('#baand .grp:first-child .cap').textContent === 'Data' && q('#baand .grp:first-child #hent-nu') !== null && ![...d.querySelectorAll('#baand .grp .cap')].some(c => ['Visninger', 'Hjælp', 'Program'].includes(c.textContent)) && !q('#skift') && !q('.vfaner, .skift') && q('header.titel').nextElementSibling.id === 'baand' && q('.titel .hoejre > button#hjaelp-knap + button#indst-knap.rk + button#om-knap.rk') !== null && q('#indst-knap').getAttribute('aria-label') === 'Indstillinger' && q('#baand a.vk[aria-current="page"]').dataset.visning === 'overblik', [...d.querySelectorAll('#baand a.vk')].map(a => a.dataset.visning).join());
  tjek('Skallen: båndet er uden faner med Hent nu som eneste primære kommando; landegruppen er skjult uden for Land', !q('#baand .tabs') && d.querySelectorAll('#baand .cb.pri').length === 1 && q('#baand .cb.pri').id === 'hent-nu' && q('#band-land').hidden && q('#baand').getAttribute('role') === 'group' && q('#baand').getAttribute('aria-label') === 'Kommandoer', q('#baand').getAttribute('aria-label'));
  { /* V-FANER.1: båndet under fanerne viser kun fanens egne grupper (Jans skitse 2026-11-13); Hent nu står forrest i alle. */
    const grp = [...d.querySelectorAll('#baand .grupper > .grp')], cap = g => g.querySelector('.cap').textContent;
    const forV = v => grp.filter(g => (g.dataset.kun || '').split(' ').includes(v)).map(g => cap(g) + ':' + (g.querySelector('.kn.baand-valg') ? g.querySelector('.kn').id : [...g.querySelectorAll('.cb, .baand-plads')].map(x => x.id).join('+'))).join(' | ');
    const facit = { overblik: 'Vis:samlet | Domæner:vaelg-dom | Besked:giv-besked', 'siden-sidst': 'Vis:siden-skjul', vaernet: 'Periode:dyk-periode | Vis:dyk-slags | Filtre:dyk-nulstil | Teknologi:ret-tek | Egne datoer:dyk-datoer', robotter: 'Periode:robotter-periode | Vis:robot-angreb | Egne datoer:robotter-datoer', login: 'Periode:login-periode | Stier:login-ret-knap | Egne datoer:login-datoer', land: 'Vis:land-faner | Periode:land-mod', besoegende: 'Periode:besoegende-periode | Egne datoer:besoegende-datoer', drift: 'Periode:drift-periode | Egne datoer:drift-datoer', teknologi: 'Teknologi:tek-tilbage+tek-nulstil-alle' };
    const galt = Object.keys(facit).filter(v => forV(v) !== facit[v]);
    tjek('V-FANER.1 hver fane har sine egne grupper i båndet, i skitsens rækkefølge (Egne datoer sidst), og Periode og Vis er store knapper (.cb), ikke segmentknapper', galt.length === 0 && !d.querySelector('#baand .seg') && d.querySelectorAll('#baand .baand-valg > .cb').length === 22, galt.map(v => v + ': ' + forV(v)).join(' || '));
    const synlige2 = () => grp.filter(g => !g.hidden).map(cap).join();
    tjek('V-FANER.1 på Overblik står kun Data, Vis, Domæner og Besked i båndet, og Hent nu er første gruppe i alle faner', synlige2() === 'Data,Vis,Domæner,Besked' && grp[0].querySelector('#hent-nu.pri') && !grp[0].dataset.kun, synlige2());
    tjek('V-FANER.1 det, der flyttede op, står ikke længere nede i visningerne', !d.querySelector('main #samlet, main #siden-skjul, main #dyk-periode, main #robotter-periode, main #login-periode, main #land-faner, main .land-mod-valg, main .dato-raekke, main .dyk-nulstil, main .seg[data-navn$="periode"]') && !/id="(samlet|siden-skjul|dyk-periode|robotter-periode|login-periode|land-faner)"/.test(ui('index.html')));
    tjek('V-FANER.1 Vejledning står i titellinjen med synlig tekst og kalder aabn_vejledning; ingen vejledningsknap i båndet', q('.titel .hoejre > button#baand-vejledning.rk > span[data-t="vejledningKort"]') !== null && !q('#baand #baand-vejledning') && /\$\('baand-vejledning'\)\.addEventListener\('click', \(\) => aabnVejledning\(\)\)/.test(ui('assets/ramme.js')));
  }
  tjek('Skallen: nøglerne fra kit.js udfyldes (aria-label på træet, visningsskiftet og hjælpens lukkeknap, placeholder i landevælgerens søgefelt)', q('#trae').getAttribute('aria-label') === 'Vælg domæne' && q('#baand').getAttribute('aria-label') === 'Kommandoer' && q('#baand .vlg-soeg input').getAttribute('placeholder') === 'Søg' && q('#hjaelp-luk').getAttribute('aria-label') === 'Luk hjælpen');
  tjek('Skallen: træet har ét valg, og fodlinjen siger antal domæner og "Kun på denne maskine"', d.querySelectorAll('#trae .tr.on').length === 1 && q('#fod-antal').textContent === '3 domæner' && q('#fod-lokalt').textContent === 'Kun på denne maskine' && q('#fod-lokalt svg') !== null, q('#fod-antal').textContent);
  [...d.querySelectorAll('#trae .tr')].find(b => b.dataset.punkt === 'z2').click(); await sov(60);
  tjek('Skallen: et domæne i træet på Overblik åbner domænets Angreb, og træet følger adressen', w.location.hash.startsWith('#vaernet?') && new URLSearchParams(w.location.hash.split('?')[1]).get('zone') === 'z2' && q('#trae .tr.on').dataset.punkt === 'z2' && d.querySelectorAll('#trae .tr.on').length === 1 && q('#baand a.vk[aria-current="page"]').dataset.visning === 'vaernet', w.location.hash);
  q('#hjaelp-knap').click(); await sov(30);
  tjek('Skallen: hjælpen er kittets sidepanel og ligger over arbejdsfladen (overlaeg), så arbejdsfladen ikke bliver smallere', !q('#hjaelp').hidden && q('#hjaelp').classList.contains('over') && q('#hjaelp').getAttribute('role') === 'complementary' && q('#hjaelp-knap').getAttribute('aria-expanded') === 'true' && q('#hjaelp .sp-indhold #hjaelp-generelt') !== null);
  const land = side('#land', B2()); await sov(90);
  tjek('Skallen: på Land står landevælgeren (Kit.vaelger) i båndet, ikke i titellinjen eller i et område, der ruller', !land.d.querySelector('#band-land').hidden && Boolean(land.d.querySelector('#baand #band-land .vlg')) && !land.d.querySelector('.flade .vlg, .titel .vlg'));
}
// ── Tilbage og frem ──
{
  const s = side('#overblik', B2()), { d, w, emit, tast } = s;
  await sov(60);
  const hoved = d.getElementById('indhold'), tb = d.getElementById('hist-tilbage'), fr = d.getElementById('hist-frem'), rul = t => { hoved.scrollTop = t; };
  tjek('Tilbage og frem, ved start: ‹ og › er deaktiveret, tooltip med genvejen (Windows)', tb.disabled && fr.disabled && tb.title === 'Tilbage (Alt+←)' && fr.title === 'Frem (Alt+→)' && tb.getAttribute('aria-label') === 'Tilbage', tb.title);
  tjek('Tilbage og frem, ‹ › står i titellinjen til højre som kittets .rk-knapper, før Vejledning og Hjælp; efter dem tandhjulet (Indstillinger) og Om som de sidste', tb.matches('.titel .hoejre > .rk') && fr.matches('.titel .hoejre > .rk') && tb.nextElementSibling === fr && fr.nextElementSibling.id === 'baand-vejledning' && fr.nextElementSibling.matches('button.rk') && fr.nextElementSibling.textContent === 'Vejledning' && fr.nextElementSibling.nextElementSibling.id === 'hjaelp-knap' && d.getElementById('hjaelp-knap').nextElementSibling.id === 'indst-knap' && d.getElementById('indst-knap').matches('button.rk[aria-haspopup="dialog"][aria-expanded="false"]') && d.getElementById('indst-knap').nextElementSibling.id === 'om-knap' && d.getElementById('om-knap').matches('button.rk[aria-haspopup="dialog"]') && d.getElementById('om-knap').nextElementSibling === null);
  rul(300);
  d.querySelector('#overblik-raekker tr').click(); await sov(60);
  tjek('Tilbage og frem, nyt trin: Angreb for z1, ‹ aktiv, › deaktiveret, rullet til toppen', w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com' && !tb.disabled && fr.disabled && hoved.scrollTop === 0, `${hoved.scrollTop}`);
  rul(500);
  const v = zoneVaelger(d); v.value = 'z2'; v.dispatchEvent(new w.Event('change')); await sov(60);
  rul(120);
  tb.click(); await sov(60);
  tjek('Tilbage og frem, ‹: tilbage til z1 med domæne, vælger og rulleposition 500', w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com' && v.value === 'z1' && d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && hoved.scrollTop === 500 && !fr.disabled, `${w.location.hash} ${v.value} ${hoved.scrollTop}`);
  tb.click(); await sov(60);
  tjek('Tilbage og frem, ‹: tilbage til Overblik og rulleposition 300; ‹ deaktiveret i enden', synlige(d).join() === 'overblik' && hoved.scrollTop === 300 && tb.disabled && !fr.disabled, `${synlige(d)} ${hoved.scrollTop}`);
  tast('ArrowRight', { altKey: true }); await sov(60);
  tjek('Tilbage og frem, Alt+→ (Windows): frem til z1', w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com' && hoved.scrollTop === 500, w.location.hash);
  fr.click(); await sov(60);
  tjek('Tilbage og frem, ›: frem til z2 med rulleposition 120; › deaktiveret i enden', v.value === 'z2' && hoved.scrollTop === 120 && fr.disabled && !tb.disabled, `${v.value} ${hoved.scrollTop}`);
  fr.click(); await sov(30);
  tjek('Tilbage og frem, › i enden gør intet', v.value === 'z2');
  tast('ArrowLeft', { altKey: true }); await sov(60);
  tjek('Tilbage og frem, Alt+←: tilbage', v.value === 'z1', v.value);
  tb.click(); await sov(60); // trin 0 af 2: frem kan nå to trin
  d.querySelector('a[data-visning=siden-sidst]').click(); await sov(60);
  tjek('Tilbage og frem, et nyt skift to trin før enden rydder frem', synlige(d).join() === 'siden-sidst' && w.history.state?.hmTrin === 1 && fr.disabled && !tb.disabled && hoved.scrollTop === 0, JSON.stringify(w.history.state));
  d.querySelector('a[data-visning=siden-sidst]').click(); await sov(30);
  tjek('Tilbage og frem, et klik på den aktuelle visning er intet trin (trinets nummer står)', w.history.state?.hmTrin === 1 && fr.disabled, JSON.stringify(w.history.state));
  // Filter som trin
  d.querySelector('a[data-visning=overblik]').click(); await sov(30);
  w.hmRamme.gaaTil('vaernet', new URLSearchParams({ zone: 'z1', navn: 'wi24rd.com', vis: 'angreb-i-gaar' })); await sov(60);
  w.hmRamme.gaaTil('vaernet', new URLSearchParams({ zone: 'z1', navn: 'wi24rd.com' })); await sov(60);
  tb.click(); await sov(60);
  tjek('Tilbage og frem, filteret er et trin: tilbage giver dagen med Kun angreb igen', /^#vaernet\?zone=z1&navn=wi24rd\.com&vis=seneste&dag=[0-9-]+&slags=angreb$/.test(w.location.hash), w.location.hash);
  // Tekstfelt
  const felt = d.getElementById('skift-felt');
  d.getElementById('skift-form').hidden = false; felt.focus();
  const foer = w.location.hash;
  tast('ArrowLeft', { altKey: true }); await sov(40);
  tjek('Tilbage og frem, Alt+← gør intet, når fokus står i et tekstfelt', w.location.hash === foer && d.activeElement === felt, w.location.hash);
  emit('historik', 'tilbage'); await sov(40);
  tjek('Tilbage og frem, hændelsen historik gør intet, når fokus står i et tekstfelt', w.location.hash === foer);
  felt.blur(); d.getElementById('skift-form').hidden = true;
  d.getElementById('glem-dialog').setAttribute('open', '');
  tast('ArrowLeft', { altKey: true }); await sov(40);
  tjek('Tilbage og frem, ikke mens en dialog er åben', w.location.hash === foer);
  d.getElementById('glem-dialog').removeAttribute('open');
}
{
  const s = side('#overblik', B2(), 'da', 'macos'), { d, w, emit, tast } = s;
  await sov(60);
  d.querySelector('#overblik-raekker tr').click(); await sov(60);
  tjek('Tilbage og frem, macOS: tooltip med ⌘[ og ⌘]', d.getElementById('hist-tilbage').title === 'Tilbage (⌘[)' && d.getElementById('hist-frem').title === 'Frem (⌘])');
  tjek('Tilbage og frem, Genveje i hjælpen nævner tilbage og frem', d.getElementById('genveje').textContent.includes('⌘[Tilbage') && d.getElementById('genveje').textContent.includes('⌘]Frem'), d.getElementById('genveje').textContent);
  emit('historik', 'tilbage'); await sov(50);
  tjek('Tilbage og frem, Vis → Tilbage (hændelsen historik) går et trin tilbage', synlige(d).join() === 'overblik', synlige(d).join());
  emit('historik', 'frem'); await sov(50);
  tjek('Tilbage og frem, Vis → Frem går et trin frem', synlige(d).join() === 'vaernet', synlige(d).join());
  tast('ArrowLeft', { metaKey: true }); await sov(50);
  tjek('Tilbage og frem, ⌘← går tilbage', synlige(d).join() === 'overblik', synlige(d).join());
  tast('ArrowRight', { metaKey: true }); await sov(50);
  tjek('Tilbage og frem, ⌘→ går frem', synlige(d).join() === 'vaernet', synlige(d).join());
  tast('ArrowLeft', { altKey: true }); await sov(50);
  tjek('Tilbage og frem, Alt+← gør intet på macOS (flytter et ord i et tekstfelt)', synlige(d).join() === 'vaernet', synlige(d).join());
  const felt = d.getElementById('token');
  d.getElementById('visning-opsaetning').hidden = false; felt.focus();
  tast('ArrowLeft', { metaKey: true }); await sov(50);
  tjek('Tilbage og frem, ⌘← i et tekstfelt: ingen navigation, standardhandlingen står', synlige(d).includes('vaernet') && d.activeElement === felt, synlige(d).join());
}
{
  // Sprogskift genindlæser siden: history.state og sessionStorage overlever, rammen i hukommelsen gør ikke.
  const s = side('#indstillinger', B2(), 'da', 'windows', w => {
    w.history.replaceState({ hmTrin: 2 }, '');
    w.sessionStorage.setItem('hm-historik', JSON.stringify({ maks: 4, rul: { 2: 210 } }));
  });
  await sov(60);
  const { d, w } = s;
  tjek('Tilbage og frem, genindlæsning: trinet, frem og rullepositionen er bevaret', w.history.state?.hmTrin === 2 && !d.getElementById('hist-tilbage').disabled && !d.getElementById('hist-frem').disabled && d.getElementById('indhold').scrollTop === 210, `${JSON.stringify(w.history.state)} ${d.getElementById('indhold').scrollTop}`);
  const a = side('#overblik', B2()); await sov(50);
  a.d.querySelector('#vis-siden-sidst').click(); await sov(30);
  a.d.getElementById('indhold').scrollTop = 77;
  a.w.dispatchEvent(new a.w.Event('pagehide'));
  const gemt = JSON.parse(a.w.sessionStorage.getItem('hm-historik'));
  tjek('Tilbage og frem, pagehide gemmer maks og rullepositionerne', gemt.maks === 1 && gemt.rul[1] === 77, JSON.stringify(gemt));
}
{
  // Opsætningen: første trin bliver trin 0; nøglen gemmes uden at lave trin.
  let sat = false;
  const s = side('', B2({ token_status: () => ({ sat }), forbindelse_tilfoej: () => { sat = true; return null; } })), { d, w } = s;
  await sov(50);
  tjek('Tilbage og frem, opsætning: adressen får en visning, trin 0, ‹ › deaktiveret', w.location.hash === '#overblik' && w.history.state?.hmTrin === 0 && d.getElementById('hist-tilbage').disabled && synlige(d).join() === 'opsaetning', w.location.hash);
  const laengde = w.history.length;
  d.getElementById('token').value = 'x';
  d.getElementById('token-form').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true })); await sov(60);
  tjek('Tilbage og frem, opsætning → Overblik er intet trin', synlige(d).join() === 'overblik' && w.history.length === laengde && d.getElementById('hist-tilbage').disabled, synlige(d).join());
  d.querySelector('a[data-visning=overblik]').click(); await sov(30);
  tjek('Tilbage og frem, klik på Overblik ved start er intet trin', w.history.length === laengde && d.getElementById('hist-tilbage').disabled);
}
{
  // Filterchippen ruller til listen, men ikke når trinet genbesøges: dér gendannes rullepositionen.
  const v = medDage([dagAngreb(I_GAAR, 1, [sen(`${I_GAAR}T23:00:00Z`, 'PHP - Code Injection', null)]), dagAngreb(I_FORGAARS, 0, [])]);
  const s = side('#overblik', { ...F3_SVAR(v), notifikation_hent: { niveau: 'standard', roed: true, zoner: {} } }), { d, w } = s;
  await sov(60);
  const rulTil = { n: 0 }, filter = new URLSearchParams({ zone: 'z1', navn: 'wi24rd.com', vis: 'angreb-i-gaar' });
  w.Element.prototype.scrollIntoView = () => { rulTil.n++; };
  w.hmRamme.gaaTil('vaernet', filter); await sov(80);
  const foerste = rulTil.n;
  w.hmRamme.gaaTil('overblik'); await sov(40);
  d.getElementById('hist-tilbage').click(); await sov(80);
  tjek('Tilbage og frem, filteret: ruller til listen første gang, ikke ved tilbage (chippen er der begge gange)', foerste > 0 && rulTil.n === foerste && d.querySelector('#dyk-filtre .dyk-filter'), `${foerste} ${rulTil.n}`);
}
{
  // Går man videre, mens rullepositionen gendannes (indholdet er endnu for kort), må den gemte position ikke overskrives.
  const s = side('#overblik', B2()), { d, w } = s;
  await sov(60);
  const hoved = d.getElementById('indhold'), tb = d.getElementById('hist-tilbage'), fr = d.getElementById('hist-frem');
  hoved.scrollTop = 300;
  d.querySelector('#vis-siden-sidst').click(); await sov(30);
  tb.click(); await sov(30);
  hoved.scrollTop = 5;
  fr.click(); await sov(30);
  tb.click(); await sov(30);
  tjek('Tilbage og frem, gendannelsen i gang: den gemte rulleposition overskrives ikke', hoved.scrollTop === 300, String(hoved.scrollTop));
}
// ── Kortets farver ──
{
  tjek('Kortfarver, søjlerne bruger samme angrebsfarve som kortet (kittets danger-mark)', /\.vg-soejle \{ fill: var\(--danger-mark\); \}/.test(ui('assets/vagt.css')));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// Tekststørrelse, etiketter og flertal, nulstil historik, Edge, kortet og README.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const fjernCssKommentarer = k => k.replace(/\/\*[\s\S]*?\*\//g, '');
const appCss = fjernCssKommentarer(ui('assets/app.css')), vagtCss = fjernCssKommentarer(ui('assets/vagt.css')), alCss = appCss + '\n' + vagtCss;
/* [selektor, krop] for hver regel (også inde i @media). */
const regler = k => [...k.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
// ── P1: tekstskalaen ──
{
  const css = (udenKommentarer(ui('assets/app.css')).match(/(?:^|\n):root \{([^}]*)\}/) || [, ''])[1];
  const px = k => parseFloat((css.match(new RegExp(`--${k}: ([\\d.]+)`)) || [])[1]);
  const n = { font: { size: Object.fromEntries(['xs', 'sm', 'md', 'lg', 'xl', 'title', 'display'].map(k => [k, px('font-size-' + k)])), 'line-height': px('font-line-height') }, control: { height: px('control-height') } };
  tjek('P1 Normal: 15 brødtekst, 14 tabeller, 13 noter, 12 chips, 16 overskrifter, 22 sidetitel, 36 kontroller, linjehøjde 1,5', n.font.size.lg === 15 && n.font.size.md === 14 && n.font.size.sm === 13 && n.font.size.xs === 12 && n.font.size.xl === 16 && n.font.size.title === 22 && n.control.height === 36 && n.font['line-height'] === 1.5, JSON.stringify(n));
  const trin = ['xs', 'sm', 'md', 'lg', 'xl', 'title', 'display'], kitCss = ui('assets/kit2/kit.css');
  tjek('P1 én skala i CSS (Normal): hele skalaen i stigende orden og aldrig under 12 px', trin.every((k, i) => n.font.size[k] >= 12 && (i === 0 || n.font.size[k] >= n.font.size[trin[i - 1]])), JSON.stringify(n.font.size));
  tjek('P1 målene er faste (app.css :root), intet data-density', (ui('assets/app.css').match(/--font-size-lg:/g) || []).length === 1 && !/data-density|comfortable/.test(ui('assets/app.css') + ui('assets/vagt.css')));
  tjek('P1 tekststørrelsen er kittets: zoom på roden ved data-tekst (lille .9, stor 1.125), og kittet deler vinduets mål med trinnet', /:root\[data-tekst="lille"\] \{ zoom: \.9; \}/.test(kitCss) && /:root\[data-tekst="stor"\] \{ zoom: 1\.125; \}/.test(kitCss) && /:root\[data-tekst="stor"\] \.vindue \{ height: calc\(100vh \/ 1\.125\)/.test(kitCss));
  const vMaal = regler(alCss).filter(([s, k]) => /\d(vh|vw)\b/.test(k)), uden = vMaal.filter(([s]) => !s.includes('data-tekst')).map(([s]) => s);
  tjek('P1 hvert mål i vh/vw i app.css/vagt.css har en regel pr. trin, der deler med kittets zoom', uden.length === 3 && uden.every(s => [['lille', '.9'], ['stor', '1.125']].every(([t, z]) => vMaal.some(([s2, k]) => s2 === `:root[data-tekst="${t}"] ${s}` && k.includes(`/ ${z})`)))), uden.join(' | '));
  tjek('P1 intet i programmet kender den gamle skala (data-density, hmTekst, tekst.js)', !fs.existsSync(path.join(repo, 'ui', 'assets', 'tekst.js')) && ['index.html', ...fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => /\.(js|css)$/.test(f)).map(f => 'assets/' + f)].every(f => !/data-density|hmTekst|tekst\.js/.test(ui(f))));
  /* V-KIT2.1 B2b: knapper, chips, kontakter, afkrydsning, radiogrupper, valglister og segmentknap er kittets. */
  const uiKode = ['index.html', ...fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => /\.(js|css)$/.test(f)).map(f => 'assets/' + f)].map(f => [f, udenKommentarer(fjernCssKommentarer(ui(f)))]);
  const gamle = /class="knap\b|'knap\b[^']*'|(?<![\w$\])])\.knap\b(?![(-])|primaer|chip-(roed|gul|groen|graa)|\bkontakt'|class="kontakt|input\.kontakt|hm-valgmulighed|class="segment|'segment'|\.segment\b(?!\()|radiol\b|input\.boks|'boks'/;
  tjek('B2b intet i ui/ bruger programmets gamle knapper, chips, kontakter, segmenter, radiolister eller afkrydsninger', uiKode.every(([, k]) => !gamle.test(k)), uiKode.filter(([, k]) => gamle.test(k)).map(([f, k]) => f + ': ' + gamle.exec(k)[0]).join(' | '));
  const ix = ui('index.html');
  tjek('B2b index.html: knapper er .btn (21; dialogernes og guidens bygger kittet, og Angreb for alle og Til overblikket står i båndet; V-KONTI.1: Omdøb… og Tilføj API Token…; V-OPDAT.1: Søg efter opdatering og Åbn udgivelsen), kontakter .tilfra (4, med Start ved login i guiden), radioer .afk-boks i .valgsaet (12), og hver <select> står i .vliste (3)', (ix.match(/<button class="btn( primary| danger)?"/g) || []).length === 21 && (ix.match(/<input class="tilfra" type="checkbox" role="switch"/g) || []).length === 4 && (ix.match(/<label class="afk"><input class="afk-boks" type="radio"/g) || []).length === 12 && (ix.match(/class="valgsaet/g) || []).length === 4 && (ix.match(/<select/g) || []).length === 3 && (ix.match(/<span class="vliste"><select/g) || []).length === 3);
  const kitKode = ui('assets/kit2/kit.css');
  tjek('B2b kittets klasser findes i kit.css, og app.css tegner dem ikke om', ['.btn {', '.btn.primary', '.btn.danger', '.chip.ok', '.chip.warn', '.chip.danger', '.chip.none', '.tilfra {', '.afk-boks {', '.valgsaet {', '.vliste select {', '.seg {', '.seg-v {'].every(s => kitKode.includes(s)) && !/(^|\n)\.(chip|tilfra|afk|afk-boks|valgsaet|vliste|seg|seg-v)\b[^{\n]*\{/.test(appCss) && !/\.btn\b/.test(appCss) && /\.btn \{[^}]*white-space: nowrap/.test(kitKode));
  /* V-KIT2.1 B2d: sideskiftet og de små tomme tilstande er kittets. Tabellerne venter på kittet (K36). */
  tjek('B2d intet i ui/ bygger sit eget sideskift, og de tomme tilstande i afsnit er kittets', uiKode.every(([, k]) => !/dyk-side-knap|dyk-side-nr|dyk-sider|className: '(email-tom|cf-tom|tek-tomt)'/.test(k)) && /window\.Kit\.sideskift\(/.test(ui('assets/visning-vaernet.js')) && /window\.Kit\.tomTilstand\(\{ tekst, lille: true \}\)/.test(ui('assets/vg-tegn.js')));
  tjek('B2d (kittet er pakke 2.8.0) ingen visning bygger selv en <table> til tal: Overblik og læsetabellerne er Kit.tabel', uiKode.every(([f, k]) => !/el\('table', \{ className: 'vg-tabel|<table class="tabel"|class="tabel-rul"/.test(k)) && /raekkeHandling: 'aabn', layout: 'auto', fastFoerste: true/.test(ui('assets/visning-overblik.js')) && /raekkeHandling: 'ingen', layout: 'auto'/.test(ui('assets/vg-tegn.js')) && ui('assets/kit2/VERSION').trim() === '2.8.0');
  /* Pakke 2.5.0: HAM's midlertidige tilføjelser (K22–K26, K28, K32–K35) er væk. */
  tjek('2.5.0 intet i ui/ har programmets egen pille, valgte flise, flise med to mål, filter med × eller tal ved Siden sidst', uiKode.every(([, k]) => !/\.pille\b|pille-bar|koe-kort|koe-tekst|koe-fremskridt|vg-hoved|dyk-flise-to|dyk-flise-aabn|dyk-filter-x|siden-tal|traeStille|KIT-ØNSKE K(2[2-6]|28|3[2-5])/.test(k)), uiKode.filter(([, k]) => /\.pille\b|vg-hoved|dyk-flise-to|siden-tal|traeStille/.test(k)).map(([f]) => f).join());
  tjek('2.5.0 kittets dele er i brug: fodstatus, segment uden valg, flise med valgt/under/indhold, filterchip med vedFjern, saetPunkt og saetPunkter', /Kit\.fodstatus\(/.test(ui('assets/ramme.js')) && /skift\.saetPunkt\(/.test(ui('assets/ramme.js')) && /trae\.saetPunkter\(/.test(ui('assets/ramme.js')) && /kunBrugerValg: true/.test(ui('assets/ramme.js')) && /valgt: valgt < 0 \? null/.test(ui('assets/vg-tegn.js')) && /vedFjern:/.test(ui('assets/vg-tegn.js')) && /valgt: aktiv \|\| undefined/.test(ui('assets/vg-tegn.js')) && /statusflise\(\{ tekst: '', indhold:/.test(ui('assets/visning-vaernet.js')) && ix.includes('class="mrk-maske hm-mrk"') && (ix.match(/<svg class="kasse-ikon"/g) || []).length === 4);
  /* V-KIT2.1 B2c: dialoger, kasser, fliser og filterchips er kittets. */
  const gamleC = /<dialog|class="kort"|'vg-flise\b|\.vg-flise\b(?!r)|class="dialog|\.dialog\b(?!\()|dialog-knapper|showModal/;
  tjek('B2c intet i ui/ bruger programmets gamle dialoger, kort eller fliser', uiKode.every(([, k]) => !gamleC.test(k)), uiKode.filter(([, k]) => gamleC.test(k)).map(([f, k]) => f + ': ' + gamleC.exec(k)[0]).join(' | '));
  tjek('B2c index.html: popuppens syv grupper er kasser i fast rækkefølge med overskriften i hovedet og navn fra den (aria-labelledby)', [...ix.matchAll(/<section class="kasse" aria-labelledby="(indst-[a-z]+)"><div class="kasse-top">(?:<svg class="kasse-ikon" [^>]*>.*?<\/svg>)?<h2 id="\1">/g)].map(m => m[1]).join() === 'indst-generelt,indst-dato,indst-start,indst-notif,indst-forbindelse,indst-data,indst-foerste' && (ix.match(/<div class="kasse-indhold fyld">/g) || []).length === 7);
  {
    const s = side('#indstillinger', B2()), { d } = s;
    await sov(50);
    const g = d.getElementById('glem-dialog'), n = d.getElementById('nulstil-dialog');
    tjek('B2c dialogerne er kittets (.modal) med de kendte id\'er, navn og beskrivelse', [g, n].every(x => x && x.tagName === 'DIALOG' && x.className === 'modal' && x.parentElement === d.body) && g.getAttribute('aria-labelledby') === 'glem-h' && g.getAttribute('aria-describedby') === 'glem-p' && d.getElementById('glem-h').textContent === 'Glem API Tokenet?' && d.getElementById('glem-ja').classList.contains('danger') && d.getElementById('glem-ja').parentElement.className === 'modal-fod' && !d.getElementById('bekraeft-dialog'), g && g.outerHTML.slice(0, 160));
    d.getElementById('glem').focus(); d.getElementById('glem').click();
    const aaben = g.hasAttribute('open'), fokus = d.activeElement.id;
    g.dispatchEvent(new s.w.Event('cancel')); g.close(); await sov(10);
    tjek('B2c Glem: dialogen åbner med fokus på Annullér, Esc lukker uden at glemme, og fokus går tilbage til knappen', aaben && fokus === 'glem-nej' && !g.hasAttribute('open') && !s.kald.some(k => k[0] === 'forbindelse_glem') && d.activeElement.id === 'glem', fokus + ' → ' + d.activeElement.id);
    const svar = s.w.hmRamme.bekraeft('Er du sikker?');
    const b = d.getElementById('bekraeft-dialog'), stod = b && b.hasAttribute('open') && d.getElementById('bekraeft-p').textContent === 'Er du sikker?';
    b.dispatchEvent(new s.w.Event('cancel')); b.close();
    tjek('B2c R.bekraeft: bygger kittets dialog ved første brug, og Esc svarer nej', stod && b.className === 'modal' && await svar === false && !b.hasAttribute('open'));
  }
  const faste = alCss.match(/font-size:\s*[\d.]+px|\bfont:[^;}]*?[\d.]+px/g) || [];
  tjek('P1 ingen faste px-skriftstørrelser i app.css/vagt.css (font-size og font:)', faste.length === 0, faste.join(' | '));
  const brugte = [...new Set(alCss.match(/--font-size[\w-]*|--title-size/g))], mangler = brugte.filter(v => !css.includes(v + ':'));
  tjek('P1 alle tekstvariabler i CSS er programmets egne mål i app.css (ingen rester af --title-size)', mangler.length === 0 && brugte.length >= 7, mangler.join());
  const forbudt = /td\.hv|\.hm-siden small|\.dom p|\.dialog p|\.hjaelp |\.g-|\.guide|\.vg-metode|\.vg-flise b|\.vg-graa b|\.vg-tom b|\.vg-regel-n b|\.vg-l-n|\.felt-mono|\.tabel td|\.titelrad \.under/;
  const muted = regler(alCss).filter(([s, k]) => k.includes('--text-muted') && forbudt.test(s)).map(([s]) => s);
  tjek('P1 --text-muted bruges ikke til tal, "Hvorfor", guiden eller dialogerne', muted.length === 0, muted.join(' | '));
  tjek('P1 "Hvorfor" står i --text', /\.tabel td\.hv \{[^}]*color: var\(--text\);/.test(appCss) && /\.hm-siden small \{[^}]*color: var\(--text\);/.test(appCss) && /\.dom p \{[^}]*color: var\(--text\);/.test(appCss));
  tjek('P1 tabellen er kittets, og brødteksten følger lg', /\.tabel td\.hv \{/.test(appCss) && /body \{[^}]*font-size: var\(--font-size-lg\)/.test(appCss));
  tjek('P1 ved smalt vindue: tabellen ruller i sin ramme, og båndets navn kan forkortes', /\.tabel-rul \{[^}]*overflow-x: auto/.test(ui('assets/kit2/kit.css')) && /\.titel b \{[^}]*text-overflow: ellipsis/.test(appCss));
  const konf = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  tjek('P1 visningernes knapper er kittets båndknapper (.cb), og programmet sætter ingen fast højde på dem', /\.cb \{[^}]*height: 54px/.test(ui('assets/kit2/kit.css')) && !/\.cb \{[^}]*height/.test(appCss) && !/\.nav a \{/.test(appCss));
  tjek('P1 <code> kommer aldrig under skalaens mindste trin (.9em af 13 px ville give 11,7 px ved Lille)', !/font-size: *\.\d+em/.test(alCss) && (alCss.match(/font-size: max\(\.9em, var\(--font-size-xs\)\)/g) || []).length === 2);
  tjek('P1 ingen WebView-zoom', !JSON.stringify(konf).includes('zoomHotkeysEnabled'));
}
// ── P1: Indstillinger → Tekststørrelse og genvejene ──
{
  const s = side('#indstillinger', B2()), { d, w, tast, emit } = s, html = d.documentElement;
  await sov(50);
  const v = x => d.querySelector(`input[name=tekst][value=${x}]`);
  const tk = h => h.getAttribute('data-tekst') || 'normal'; // kittet sætter ingen attribut ved Normal
  tjek('P1 standard: ingen data-tekst (Normal), Normal valgt, segmentet hedder Lille/Normal/Stor', !html.hasAttribute('data-tekst') && !html.hasAttribute('data-density') && w.Tekst.valg === 'normal' && w.hmTekst === undefined && v('normal').checked && [...d.querySelectorAll('#tekst label')].map(l => l.textContent).join() === 'Lille,Normal,Stor' && d.getElementById('tekst').getAttribute('role') === 'radiogroup', html.outerHTML.slice(0, 90));
  v('stor').click();
  tjek('P1 Stor sætter data-tekst=stor og gemmes i hm-tekst', tk(html) === 'stor' && w.localStorage.getItem('hm-tekst') === 'stor');
  v('lille').click();
  tjek('P1 Lille sætter data-tekst=lille', tk(html) === 'lille' && w.localStorage.getItem('hm-tekst') === 'lille');
  const husket = side('#indstillinger', B2(), 'da', 'windows', x => x.localStorage.setItem('hm-tekst', 'stor'));
  const straks = tk(husket.d.documentElement);
  await sov(40);
  tjek('P1 valget gælder ved næste start (før siden tegnes) og står i segmentet', straks === 'stor' && husket.d.querySelector('input[name=tekst][value=stor]').checked);
  const ugyldig = side('#indstillinger', B2(), 'da', 'windows', x => x.localStorage.setItem('hm-tekst', 'kaempe'));
  tjek('P1 en ugyldig gemt værdi giver Normal', tk(ugyldig.d.documentElement) === 'normal' && !ugyldig.d.documentElement.hasAttribute('data-tekst'));
  const gl = x => { const g = side('#indstillinger', B2(), 'da', 'windows', y => y.localStorage.setItem('hm-tekst', x)); return [g.d.documentElement.getAttribute('data-tekst'), g.w.localStorage.getItem('hm-tekst'), g.w.Tekst.valg].join(); };
  tjek('P1 et valg gemt før Kit 2 oversættes én gang ved start (compact → lille, large → stor), før siden tegnes', gl('compact') === 'lille,lille,lille' && gl('large') === 'stor,stor,stor' && gl('lille') === 'lille,lille,lille', [gl('compact'), gl('large')].join(' '));
  tjek('P1 gamle-valg.js og kittets tema.js står uden defer før de andre scripts (ingen blink), gamle-valg.js først', /<script src="assets\/gamle-valg\.js"><\/script>\s*<script src="assets\/kit2\/tema\.js"><\/script>\s*<script src="assets\/sprog\.js" defer>/.test(ui('index.html')) && /<html lang="da" data-tema="system" data-kit-praefiks="hm">/.test(ui('index.html')));
  v('normal').click();
  const spor = [], tryk = (key, x) => { const e = new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...x }); d.dispatchEvent(e); spor.push(tk(html)); return e; };
  const e1 = tryk('+', { ctrlKey: true });
  tryk('+', { ctrlKey: true }); tryk('-', { ctrlKey: true }); tryk('-', { ctrlKey: true }); tryk('-', { ctrlKey: true }); tryk('0', { ctrlKey: true }); tryk('=', { ctrlKey: true });
  tjek('P1 Ctrl++ Ctrl+− Ctrl+0 og Ctrl+= skifter trin, stopper i enderne og forhindrer standardhandlingen', spor.join() === 'stor,stor,normal,lille,lille,normal,stor' && e1.defaultPrevented, spor.join());
  tjek('P1 tastaturet gemmer valget, og segmentet følger med', w.localStorage.getItem('hm-tekst') === 'stor' && v('stor').checked);
  tast('0', { ctrlKey: true, altKey: true }); tast('0');
  tjek('P1 Ctrl+Alt+0 og et rent 0 gør intet', tk(html) === 'stor');
  tjek('P1 Genveje i hjælpen nævner tekststørrelsen', ['Ctrl++Større tekst', 'Ctrl+−Mindre tekst', 'Ctrl+0Normal tekst'].every(x => d.getElementById('genveje').textContent.includes(x)), d.getElementById('genveje').textContent);
  emit('tekst', 'normal');
  const a = tk(html);
  emit('tekst', 'mindre');
  const b = tk(html);
  emit('tekst', 'stoerre');
  tjek('P1 hændelsen tekst (programmenuen) skifter trin', a === 'normal' && b === 'lille' && tk(html) === 'normal', `${a} ${b}`);
  const m = side('#overblik', B2(), 'da', 'macos');
  await sov(40);
  m.tast('+', { metaKey: true });
  const ma = tk(m.d.documentElement);
  m.tast('0', { ctrlKey: true });
  tjek('P1 macOS: ⌘+ skifter (⌘ også i Genveje), Ctrl+0 gør intet', ma === 'stor' && tk(m.d.documentElement) === 'stor' && m.d.getElementById('genveje').textContent.includes('⌘+Større tekst'), ma);
  m.tast('-', { metaKey: true }); m.tast('-', { metaKey: true });
  const mb = tk(m.d.documentElement);
  m.tast('0', { metaKey: true });
  tjek('P1 macOS: ⌘− går ned til Lille, ⌘0 tilbage til Normal', mb === 'lille' && tk(m.d.documentElement) === 'normal' && m.w.localStorage.getItem('hm-tekst') === 'normal', mb);
  const rs = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'programmenu.rs'), 'utf8');
  tjek('P1 programmenuen har Større, Mindre og Normal tekst', ['"Større tekst"', '"Mindre tekst"', '"Normal tekst"', 'punkt(TEKST_STOERRE', 'punkt(TEKST_MINDRE', 'punkt(TEKST_NORMAL'].every(x => rs.includes(x)));
}
// ── P2: etiketterne og flertallet ──
{
  const fra = sp => { const s = side('#indstillinger', B2({ notifikation_hent: { niveau: 'standard', roed: true, zoner: { z2: 'alt', z3: 'roed' } } }), sp); return s; };
  const da = fra('da'), en = fra('en');
  await sov(50);
  const valg = s => [...s.d.querySelector('#pr-domaene-liste select').options];
  tjek('P2 vælgeren pr. domæne på dansk', valg(da).map(o => o.textContent).join('|') === 'Følg standard|Alvorligt og hold øje|Kun alvorligt|Aldrig', valg(da).map(o => o.textContent).join('|'));
  tjek('P2 vælgeren pr. domæne på engelsk', valg(en).map(o => o.textContent).join('|') === 'Follow default|Serious and watch|Serious only|Never', valg(en).map(o => o.textContent).join('|'));
  tjek('P2 Rusts værdier er uændrede (standard, alt, roed, fra)', valg(da).map(o => o.value).join() === 'standard,alt,roed,fra' && [...da.d.querySelectorAll('#pr-domaene-liste select')].map(x => x.value).join() === 'roed,standard,alt', [...da.d.querySelectorAll('#pr-domaene-liste select')].map(x => x.value).join());
  for (const [navn, s] of [['da', da], ['en', en]]) {
    const { w, d } = s, T = w.hmSprog.T;
    const nogler = Object.keys(T), fl = nogler.filter(k => k.endsWith('__fl')), erklaeret = new Set(fl.map(k => k.slice(0, -4)));
    const billede = () => [...d.querySelectorAll('[data-t]')].map(e => [e.getAttribute('data-t'), e.textContent]);
    w.hmSprog.saetDomaene('3 domæner', false);
    const ental = billede();
    w.hmSprog.saetDomaene('3 domæner', true);
    const flere = billede();
    const forskel = ental.filter(([k, t], i) => t !== flere[i][1]).map(([k]) => k);
    tjek(`P2 ${navn}: flertalsnøglerne er netop lead, m1 og m2, og hver har en entalsnøgle`, fl.join() === 'lead__fl,m1__fl,m2__fl' && [...erklaeret].every(k => k in T), fl.join());
    tjek(`P2 ${navn}: med flertal sand har hver data-t-node samme tekst, medmindre den er erklæret som flertal (${ental.length} noder)`, ental.length > 100 && forskel.every(k => erklaeret.has(k)) && [...erklaeret].every(k => forskel.includes(k)), forskel.join());
    tjek(`P2 ${navn}: "Glem nøglen…" er stadig en knap med sin egen tekst`, d.getElementById('glem').textContent === T.glem && T.glem.length < 20 && d.getElementById('glem-p').textContent === T.glemP, d.getElementById('glem').textContent);
  }
  tjek('P2 sprog.js: flertal ved suffiks, ikke ved "P"', !/k \+ 'P'/.test(ui('assets/sprog.js')));
  tjek('P2 rækken: kontrollerne ombrydes, etiketten fylder mindst 40 %', /\.raekke \{[^}]*flex-wrap: wrap/.test(appCss) && /\.raekke \.etik \{[^}]*flex: 1 1 40%;[^}]*min-width: 40%/.test(appCss) && /\.raekke-knapper \{[^}]*flex-wrap: wrap/.test(appCss) && da.d.getElementById('glem').parentElement.className === 'raekke-knapper' && da.d.getElementById('skift-noegle').parentElement.className === 'raekke-knapper');
}
// ── P3: Nulstil historik ──
const dagFor = n => new Date(urNu() - n * 864e5).toISOString().slice(0, 10);
{
  const tab = (fra, graense, dage) => ({ fra, graense, dage }), TOM = { sikkerhed: null, trafik: null };
  let data = { bytes: 2412000, foerste: '2026-10-04', sidste: '2026-11-05', domaener: 2, nulstil: { sikkerhed: tab('2026-10-04', '2026-10-06', 2), trafik: null } };
  const s = side('#indstillinger', B2({ data_status: () => data, nulstil_historik: null })), { d, kald, w } = s;
  await sov(50);
  const knap = d.getElementById('nulstil'), dialog = d.getElementById('nulstil-dialog'), p = d.getElementById('nulstil-p');
  const dataKort = d.querySelector('.indst > .kasse[aria-labelledby="indst-data"]'), rk = [...dataKort.querySelectorAll('.raekke')].at(-1);
  tjek('Nulstil: rækken siger, hvad der er væk for altid', rk.contains(knap) && knap.classList.contains('danger') && knap.textContent === 'Nulstil historik…' && rk.textContent.includes('Sletter alle tal på din computer og henter dem forfra. Cloudflare har kun sikkerhedshændelser for den seneste måned og trafiktal for det seneste år — alt ældre er væk for altid.') && knap.getAttribute('aria-describedby') === 'nulstil-note', rk.textContent);
  knap.click(); await sov(10);
  tjek('Nulstil: dialogen siger det med konkrete datoer, og intet slettes endnu', dialog.hasAttribute('open') && d.getElementById('nulstil-h').textContent === 'Nulstil historikken?' && p.textContent === 'Du har sikkerhedstal fra 4. oktober. Efter nulstilling kan kun tal fra 6. oktober hentes igen. 2 dage forsvinder for altid.' && !kald.some(k => k[0] === 'nulstil_historik'), p.textContent);
  tjek('Nulstil: knappen er rød og hedder "Slet og hent forfra"; Annullér har fokus', d.getElementById('nulstil-nej').textContent === 'Annullér' && d.getElementById('nulstil-ja').textContent === 'Slet og hent forfra' && d.getElementById('nulstil-ja').classList.contains('danger') && d.activeElement === d.getElementById('nulstil-nej'), d.activeElement.id);
  d.getElementById('nulstil-nej').click(); await sov(10);
  tjek('P3 Annullér lukker og kalder intet', !dialog.hasAttribute('open') && !kald.some(k => k[0] === 'nulstil_historik'));
  data = { ...data, nulstil: { sikkerhed: tab('2026-10-05', '2026-10-06', 1), trafik: tab('2025-11-01', '2025-11-06', 5) } };
  knap.click(); await sov(10);
  tjek('Nulstil: ental, og trafikken har sin egen sætning med året', p.textContent === 'Du har sikkerhedstal fra 5. oktober. Efter nulstilling kan kun tal fra 6. oktober hentes igen. 1 dag forsvinder for altid. Du har trafiktal fra 1. november 2025. Efter nulstilling kan kun tal fra 6. november 2025 hentes igen. 5 dage forsvinder for altid.', p.textContent);
  d.getElementById('nulstil-nej').click();
  data = { ...data, nulstil: { sikkerhed: tab('2026-10-06', '2026-10-06', 0), trafik: tab('2026-03-05', '2025-11-06', 0) } };
  knap.click(); await sov(10);
  tjek('P3 intet ældre end grænsen: "Alt kan hentes igen fra Cloudflare."', p.textContent === 'Alt kan hentes igen fra Cloudflare.', p.textContent);
  d.getElementById('nulstil-nej').click();
  data = { bytes: 900, foerste: null, sidste: null, domaener: 0, nulstil: TOM };
  knap.click(); await sov(10);
  tjek('P3 ingen historik: intet tab', p.textContent === 'Alt kan hentes igen fra Cloudflare.', p.textContent);
  const foerOverblik = kald.filter(k => k[0] === 'overblik').length;
  d.getElementById('nulstil-ja').click(); await sov(30);
  tjek('P3 Nulstil kalder nulstil_historik én gang, lukker og melder det', !dialog.hasAttribute('open') && kald.filter(k => k[0] === 'nulstil_historik').length === 1 && d.getElementById('indst-status').textContent === 'Historikken er nulstillet. Programmet henter tallene forfra.' && d.getElementById('indst-status').classList.contains('ok'), d.getElementById('indst-status').textContent);
  tjek('P3 overblikket og Data tegnes igen', kald.filter(k => k[0] === 'overblik').length === foerOverblik + 1 && d.getElementById('data-historik').textContent === 'Ingen endnu', d.getElementById('data-historik').textContent);
  knap.click(); await sov(10);
  d.querySelector('a[data-visning=overblik]').click(); await sov(30);
  tjek('P3 et skift af visning lukker dialogen', !dialog.hasAttribute('open'));
}
{
  const fejl = side('#indstillinger', B2({ data_status: () => { throw { kode: 'lager' }; }, nulstil_historik: () => { throw { kode: 'lager' }; } }));
  await sov(50);
  const { d } = fejl;
  d.getElementById('nulstil').click(); await sov(10);
  tjek('P3 kan ældste dag ikke læses: tabet nævnes for en sikkerheds skyld', d.getElementById('nulstil-p').textContent === 'Det, der er ældre end det, Cloudflare stadig har, forsvinder for altid.', d.getElementById('nulstil-p').textContent);
  d.getElementById('nulstil-ja').click(); await sov(20);
  tjek('P3 en fejl fra Rust vises som fejl', d.getElementById('indst-status').className === 'r6-status fejl' && d.getElementById('indst-status').textContent === 'Den lokale database kunne ikke bruges.', d.getElementById('indst-status').textContent);
  const u = side('#indstillinger', B2({ token_status: { sat: false } }));
  await sov(40);
  tjek('P3 uden API Token er knappen slået fra (intet kan hentes igen)', u.d.getElementById('nulstil').disabled);
  const e = side('#indstillinger', B2({ data_status: { bytes: 1, foerste: '2026-10-04', sidste: '2026-11-05', domaener: 1, nulstil: { sikkerhed: { fra: '2026-10-05', graense: '2026-10-06', dage: 1 }, trafik: null } }, nulstil_historik: null }), 'en');
  await sov(40);
  e.d.getElementById('nulstil').click(); await sov(10);
  tjek('Nulstil engelsk: knap, overskrift, ental og tab', e.d.getElementById('nulstil').textContent === 'Reset history…' && e.d.getElementById('nulstil-h').textContent === 'Reset the history?' && e.d.getElementById('nulstil-p').textContent === 'You have security figures from 5 October. After a reset, only figures from 6 October can be fetched again. 1 day is lost for good.' && e.d.getElementById('nulstil-ja').textContent === 'Delete and fetch again', e.d.getElementById('nulstil-p').textContent);
  tjek('P3 sikkerhedsporten: allow-nulstil-historik i capabilities, nulstil_historik i build.rs og i handleren', tilladt('nulstil_historik') && /"nulstil_historik",/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8')) && /generate_handler!\[[^\]]*\bnulstil_historik\b/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'lib.rs'), 'utf8')));
  const lib = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'lib.rs'), 'utf8'), krop = lib.slice(lib.indexOf('async fn nulstil_historik'), lib.indexOf('/// Start ved login'));
  tjek('P3 Rust: stop, slet, vent på løkken, start igen (i den rækkefølge)', ['koe.stop()', '.nulstil_historik()', 'koe.slut().await', 'start_koe(&app)'].map(x => krop.indexOf(x)).every((v, i, a) => v >= 0 && (i === 0 || v > a[i - 1])), krop);
}
// ── P4: Edge ──
{
  const s = side('#vaernet?zone=z1&navn=wi24rd.com', { ...MED_SIDEN }), e = side('#vaernet?zone=z1&navn=wi24rd.com', { ...MED_SIDEN }, 'en');
  await sov(100);
  const blok = x => x.d.querySelector('#vg-dage');
  tjek('P4 diagrammet: "Edge · 7 dage" og undertitlen', blok(s).querySelector('h2').textContent === 'Edge · 7 dage' && blok(s).querySelector('.vg-intro').textContent === 'Første forsvarslinje: Cloudflares edge, som al trafik møder, før den når din server. Afviste forespørgsler pr. dag (UTC).', blok(s).textContent.slice(0, 160));
  tjek('P4 engelsk: "Edge · 7 days" og undertitlen', blok(e).querySelector('h2').textContent === 'Edge · 7 days' && blok(e).querySelector('.vg-intro').textContent === 'First line of defence: Cloudflare’s edge, which all traffic meets before it reaches your server. Refused requests per day (UTC).', blok(e).textContent.slice(0, 160));
  tjek('P4 kortets beskrivelse nævner datacentret i Cloudflares edge', s.d.getElementById('vagt').textContent.includes('til det datacenter i Cloudflares edge, der stoppede det.') && e.d.getElementById('vagt').textContent.includes('to the data centre in Cloudflare’s edge that stopped it.'));
  const hj = s.d.querySelector('.hjaelp-del[data-hjaelp=vaernet]'), hje = e.d.querySelector('.hjaelp-del[data-hjaelp=vaernet]');
  const edge = hj.querySelector('[data-t=edgeP]').textContent, edgeE = hje.querySelector('[data-t=edgeP]').textContent;
  tjek('P4 "?": afsnittet "Edge – første forsvarslinje" med anycast og forbeholdene', hj.querySelector('[data-t=edgeH]').textContent === 'Edge – første forsvarslinje' && ['netværk af datacentre', 'anycast', 'nærmest angriberen', 'orange sky', 'serverens egen IP-adresse', 'kun tager imod trafik fra Cloudflare'].every(x => edge.includes(x)), edge);
  tjek('P4 "?" på engelsk', hje.querySelector('[data-t=edgeH]').textContent === 'Edge – first line of defence' && ['network of data centres', 'anycast', 'nearest the attacker', 'orange cloud', 'own IP address', 'only accepts traffic from Cloudflare'].every(x => edgeE.includes(x)), edgeE);
  const filer = ['ui/assets/sprog.js', 'ui/index.html', 'README.md', 'README.da.md', ...fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => /^visning-.*\.js$/.test(f)).map(f => 'ui/assets/' + f)];
  const fund = filer.filter(f => /\b(ved )?porten\b|\bkanten\b|\bthe gate\b/i.test(fs.readFileSync(path.join(repo, f), 'utf8')));
  tjek(`P4 ingen "porten", "ved porten", "kanten" eller "the gate" (${filer.length} filer)`, fund.length === 0 && filer.length === 14, fund.join());
}
// ── P5: kortet ──
{
  const s = side('#vaernet?zone=z1&navn=wi24rd.com', { ...MED_SIDEN }), e = side('#vaernet?zone=z1&navn=wi24rd.com', { ...MED_SIDEN }, 'en');
  await sov(100);
  const leg = x => [...x.d.querySelectorAll('.vg-legende li')].map(l => l.textContent);
  tjek('P5 legenden forklarer ◆ i en ring', leg(s).at(-1) === '◆ i en ring = stoppet i samme land, som angrebet kom fra' && leg(s).length === 5, leg(s).join(' | '));
  tjek('P5 legenden på engelsk', leg(e).at(-1) === '◆ inside a ring = stopped in the country the attack came from', leg(e).join(' | '));
  const svg = s.d.querySelector('svg.vg-kort');
  tjek('P5 hele kortet: ingen <title>, men role=group (mærkerne kan åbnes) og aria-label med samme tekst', ![...svg.children].some(c => c.tagName.toLowerCase() === 'title') && svg.getAttribute('role') === 'group' && svg.getAttribute('aria-label').startsWith('Verdenskort over afviste angreb · 7 dage') && !svg.hasAttribute('aria-labelledby'), svg.outerHTML.slice(0, 200));
  tjek('P5 beskrivelsen står stadig i <desc>, og aria-describedby peger på den', svg.getAttribute('aria-describedby') === 'vg-kort-d' && svg.querySelector('desc#vg-kort-d').textContent.startsWith('Flest kom fra'));
  tjek('P5 lande og datacentre med tal beholder deres <title>', /: 80 afvist$/.test(svg.querySelector('circle.vg-land title')?.textContent) && /: 80 afvist$/.test(svg.querySelector('path.vg-colo title')?.textContent), svg.querySelector('circle.vg-land')?.outerHTML);
}

// ── ──
const DYK = x => ({ ...MED_TOKEN, kortdata: KORT, koe_status: null, valg_hent: ['z1', 'z2'], siden_sidst: { vis: false, nye: [], raekker: [] }, dyk: a => dykSvar({ regel: a.filtre.some(f => f.dim === 'regel') ? REGEL_HOVED : null, regler: a.filtre.some(f => f.dim === 'regel') ? [] : dykSvar().regler }), ...(x && x.vaern_cache ? { dyk: dykFraVaern(x.vaern_cache) } : x && x.vaern_samlet_cache && x.vaern_samlet_cache.vaern ? { dyk: dykFraVaern(x.vaern_samlet_cache.vaern) } : {}), ...x });
/* land_saet husker landet, som Rust gør; land_visning svarer med det land, der spørges om. med_tal: som standard har alle lande tal (testene fra før V-BESOEG.2);
   F7-testene giver deres egen liste. */
const ALLE_LANDE = Object.keys(KORT.verden.lande).filter(k => /^[A-Z]{2}$/.test(k));
const LANDV = x => {
  const st = { land: 'DK', forslag: null, med_tal: ALLE_LANDE, ...(x && x.land_hent) };
  return { ...MED_TOKEN, kortdata: KORT, valg_hent: ['z1'], koe_status: null, koe_prioritet: null, land_saet: a => { st.land = a.kode; return null; }, land_visning: a => ({ ...LAND_UD, kode: a.kode }), radar_opdater: null, aabn_radar: null, ...x, land_hent: () => ({ ...st }) };
};
/* Et domæne, Cloudflare ikke kunne nå, et med et trafikspring og et rødt, hvor 52x ikke sænker status. */
const B2B_SERVER = { dag: '2026-11-02', fejl: 40, svar: 120, procent: 33 };
const B2B_TRAFIK = [{ dag: '2026-10-27', n: 350000, median: 2000, stoppet: 67 }, { dag: '2026-10-28', n: 1000, median: 2000, stoppet: 1 }];
const B2B_OVERBLIK = [
  raekke('r1', 'roed.wi24rd.com', 'roed', { angreb_i_gaar: 30, angreb_snit: 2, angreb_i_gaar_top: [{ navn: 'Wordpress', n: 30 }], angreb_fordeling: { blokeret: 30, udfordret: 0, labyrint: 0, andet: 0 }, server: B2B_SERVER, sidst_hentet: NU_ISO }),
  raekke('s1', 'nede.wi24rd.com', 'gul', { server: B2B_SERVER, forstyrrelse: { land: 'DK', netvaerk: 'Fjord Net' }, sidst_hentet: NU_ISO }),
  raekke('t1', 'trafik.wi24rd.com', 'gul', { trafik: { dag: '2026-11-02', n: 350000, median: 2000, stoppet: 67 }, angreb_status: 'groen', sidst_hentet: NU_ISO }),
];
const w0 = x => x.w;
const tidszone = z => w2 => w2.eval(`Intl.DateTimeFormat.prototype.resolvedOptions = function () { return { timeZone: ${JSON.stringify(z)} }; };`);
const dykQ = (x = {}) => new URLSearchParams({ zone: 'z1', navn: 'wi24rd.com', ...x }).toString();
const VIS = { robotter: ROBOT_UD, login: LOGIN_UD, login_stier: LOGIN_STIER, login_sti_saet: null };
const ROBOT_DYK = dykSvar({ regler: [], top: { regel: [], land: [], netvaerk: [], sti: [{ v: '/', n: 40 }], colo: [], metode: [], handling: [], robot: [{ v: 'GPTBot', n: 30 }, { v: 'Googlebot', n: 10 }], status: [{ v: '200', n: 40 }] }, antal: { regel: 0, land: 0, netvaerk: 0, sti: 1, colo: 0, metode: 0, handling: 0, robot: 2, status: 1 }, fordeling: { blokeret: 0, udfordret: 0, labyrint: 0, andet: 0, faelder: 0 }, buer: [], enkelte: [], domaener: [], slags: { angreb: 0, rutine: 0 } });

// Adresseprøven: værdierne går uændret gennem gaaTil og laesHash.
{
  const s = side('#overblik', DYK());
  await sov(40);
  const R = s.w.hmRamme, vaerdier = ['/wp-config%2ephp', '/sid%20file.php', 'AT&T Services, Inc.', 'a&b=c', 'C++ regel', '/%ff', '100% blokeret', '/æøå', 'min-regel: max 100 kald pr. minut pr. IP (20 pr. 10 s)', REACT];
  const ud = [];
  for (const v of vaerdier) { R.gaaTil('dyk', new URLSearchParams({ zone: 'z1', navn: 'a.wi24rd.com', sti: v })); await sov(15); ud.push(R.tilstand.params.get('sti')); }
  tjek('D adresseprøven: 10 af 10 værdier uændrede gennem adressen', JSON.stringify(ud) === JSON.stringify(vaerdier), JSON.stringify(ud));
  tjek('D adressen: stien når Rust uændret', sidsteDyk(s).filtre[0].vaerdi === REACT && s.w.location.hash.startsWith('#vaernet?'));
  const k = s.kald.filter(x => x[0] === 'dyk').find(x => x[1].filtre[0].vaerdi === '/wp-config%2ephp');
  tjek('D adressen: /wp-config%2ephp bliver ikke til /wp-config.php', Boolean(k));
}

// Regel-dyk
{
  const s = side('#dyk?' + dykQ({ regel: REACT }), DYK());
  await sov(90);
  const { d, w, kald } = s, q = sel => d.querySelector('#visning-vaernet ' + sel) || d.querySelector('#baand ' + sel), alle = sel => [...d.querySelectorAll('#visning-vaernet ' + sel), ...d.querySelectorAll('#baand ' + sel)];
  tjek('D regel: dyk kaldes med omfang, filter og 30 dage', JSON.stringify(sidsteDyk(s)) === JSON.stringify({ omfang: { zone: 'z1' }, filtre: [{ dim: 'regel', vaerdi: REACT }], periode: 'd30', slags: null }), JSON.stringify(sidsteDyk(s)));
  tjek('D regel: overskriften er Angreb med domænet, og reglen står i klarsprog som chip', d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && d.querySelector('#dyk-filtre .dyk-filter').textContent === 'Et kendt hul i React' && d.title.startsWith('Angreb · wi24rd.com'), d.title);
  tjek('D regel: sidebjælken markerer Angreb', d.querySelector('a[data-visning="vaernet"]').getAttribute('aria-current') === 'page');
  tjek('D regel: hovedet har mærke, CVE-knap, typetekst, Cloudflares navn og guiden', q('.dyk-hoved .vg-produkt').textContent === 'React' && q('.dyk-hoved .vg-cve-knap').textContent === 'CVE-2025-55182 ↗' && q('.dyk-type').textContent.startsWith('Fjernkørsel af kode') && q('.dyk-navn code').textContent === REACT && q('.dyk-guide .g-spoerg').textContent.includes('React eller Next.js'));
  q('.dyk-hoved .vg-cve-knap').click(); await sov(10);
  tjek('D regel: CVE-knappen kalder aabn_cve og bliver i visningen', JSON.stringify(kald.filter(k => k[0] === 'aabn_cve').pop()) === '["aabn_cve",{"id":"CVE-2025-55182"}]' && w.location.hash.startsWith('#vaernet?'));
  tjek('D regel: ingen Alt/Kun angreb-vælger (J4)', d.getElementById('dyk-slags').closest('.grp').hidden && !d.querySelector('#dyk-slags .cb:not([hidden])'));
  const fl = alle('.sflise').map(f => f.textContent);
  tjek('D fliser: i går med i dag hidtil, 7 dage, 30 dage (aktiv), først og sidst set', fl[2] === 'Afvist på 30 dage198hele dage til og med i går' && fl[1] === 'Afvist på 7 dage57' && fl[0] === 'Afvist i går6i dag hidtil: 2' && fl[3].includes('5. oktober') && q('.sflise[aria-current] .sflise-tal').textContent === '198', fl.join(' | '));
  tjek('D fordeling: klikbare tal og siderne med fælde-links på egen linje', q('.vg-fordeling').textContent.includes('190 blokeret') && q('.vg-faelder').textContent.endsWith('21 sider blev leveret med skjulte fælde-links til robotter') && new URLSearchParams(q('.vg-faelder button').dataset.dyk).get('handling') === 'faelder');
  tjek('D lister: seks lister uden regel-listen (filtrets egen dimension)', alle('.dyk-lister h3').map(h => h.textContent).join() === 'Lande,Netværk,Stier,Datacentre,Metoder,Handling', alle('.dyk-lister h3').map(h => h.textContent).join());
  tjek('D lister: top 5 fremme, resten bag "Vis top 20 (8)"', alle('.dyk-lister > div')[0].querySelectorAll(':scope > ol li').length === 5 && q('.dyk-flere summary').textContent === 'Vis top 20 (8)' && q('.dyk-flere').querySelectorAll('li').length === 3);
  const lande = alle('.dyk-lister > div')[0].textContent;
  tjek('D T1 og XX i klarsprog', lande.includes('Tor-netværket') && lande.includes('Ukendt land') && !lande.includes('T1') && !lande.includes('XX'), lande);
  tjek('D fremmed tekst står som tekst, ingen HTML', !q('.dyk-lister b:not(.x)') && alle('.vg-l-navn').some(e => e.textContent === '<b>Fed</b> net'));
  tjek('D stien står renset som <code>', alle('code.vg-l-navn').some(e => e.textContent === '/wp-config%2ephp'));
  tjek('D andre domæner: overskrift og tal', alle('.vg-blok h2').some(h => h.textContent === 'Samme regel på dine andre domæner') && q('.dyk-andre .vg-l-n').textContent === '92');
  tjek('D de seneste: tabel uden regelkolonne ved regel-filter', [...q('#vg-seneste .vg-tabel thead').querySelectorAll('th')].map(t => t.textContent).join() === 'Tidspunkt (UTC, hel time),Land,Sti,Datacenter,Metode');
  { const tb = q('#vg-seneste table'), rul = tb && tb.parentElement;
    tjek('B2d De seneste: kittets tabel uden rækkevalg (ingen rolle, intet Tab-stop på rækkerne) i kittets rulleramme med navn', tb && tb.className === 'tabel uden-valg layout-auto vg-tabel' && !tb.hasAttribute('role') && [...tb.tBodies[0].rows].every(r => !r.hasAttribute('tabindex') && !r.hasAttribute('aria-selected')) && rul.className === 'tabel-rul vg-tabel-rul' && rul.getAttribute('aria-label') === 'De seneste, der blev afvist' && tb.tBodies[0].querySelector('td button[data-dyk]'), tb && tb.outerHTML.slice(0, 200));
  }
  tjek('D ingen style= og ingen <text> i dyk', !d.getElementById('visning-vaernet').outerHTML.includes('style=') && !q('svg text'));
  const svgs = [...d.querySelectorAll('#visning-vaernet svg:not(.fchip-x)')]; // filterchippens × er et ikon, ikke en tegning
  tjek('D tegninger: ét Tab-stop pr. tegning, role=group', svgs.length === 2 && svgs.every(x => x.querySelectorAll('[tabindex="0"]').length === 1 && x.getAttribute('role') === 'group'), svgs.map(x => x.querySelectorAll('[tabindex="0"]').length).join());
  tjek('D søjler: strækkes, og aksens tekst står som HTML', q('svg.dyk-soejler').getAttribute('preserveAspectRatio') === 'none' && q('.dyk-y-top').textContent === '29' && alle('.dyk-x b').length === 5, q('.dyk-y-top').textContent);
  const hvid = alle('.dyk-soejle').length;
  tjek('D søjler: én flade pr. dag; dage med 0 og uhentede kan ikke åbnes', hvid === 30 && alle('.dyk-soejle[data-dyk]').length === dykDage.filter(x => x.n).length && alle('.dyk-uhentet').length === 1 && !q('.dyk-uhentet[data-dyk]') && q('.dyk-uhentet title').textContent === '7. oktober: ingen data — Huginn var slukket', `${alle('.dyk-soejle[data-dyk]').length}`);
  // Tastatur: piletaster flytter Tab-stoppet, Enter åbner.
  const sv = q('svg.dyk-soejler'), start = sv.querySelector('[tabindex="0"]');
  start.focus();
  start.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  const ny = d.activeElement;
  tjek('D tastatur: pil flytter fokus og det ene Tab-stop', ny !== start && sv.querySelectorAll('[tabindex="0"]').length === 1 && ny.getAttribute('tabindex') === '0' && start.getAttribute('tabindex') === '-1');
  const adr = w.location.hash;
  ny.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await sov(40);
  tjek('D tastatur: Enter åbner dagen', w.location.hash !== adr && new URLSearchParams(w.location.hash.slice(5)).has('dag') && sidsteDyk(s).periode.dag, w.location.hash);
}

// Kæde, chips, tilbage/frem
{
  const s = side('#dyk?' + dykQ({ regel: REACT }), DYK());
  await sov(90);
  const { d, w } = s, q = sel => d.querySelector('#visning-vaernet ' + sel) || d.querySelector('#baand ' + sel), hoved = d.getElementById('indhold');
  hoved.scrollTop = 120;
  [...d.querySelectorAll('.dyk-l')].find(b => b.textContent.startsWith('Polen')).click(); await sov(60);
  tjek('D kæde: land lægges oveni reglen', JSON.stringify(sidsteDyk(s).filtre) === JSON.stringify([{ dim: 'regel', vaerdi: REACT }, { dim: 'land', vaerdi: 'PL' }]), JSON.stringify(sidsteDyk(s).filtre));
  tjek('D kæde: chips for regel og Polen; listen for land er væk', [...q('.dyk-filtre').querySelectorAll('.dyk-filter')].map(l => l.firstChild.textContent).join(' › ') === 'Et kendt hul i React › Polen' && ![...d.querySelectorAll('#visning-vaernet .dyk-lister h3')].some(h => h.textContent === 'Lande') && d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com', q('.dyk-filtre').textContent);
  const fjern = [...d.querySelectorAll('.dyk-filter')];
  tjek('D chip: × fjerner netop det filter', fjern.length === 2 && new URLSearchParams(fjern[0].dataset.dyk).get('land') === 'PL' && !new URLSearchParams(fjern[0].dataset.dyk).has('regel') && fjern[0].getAttribute('aria-label') === 'Fjern filtret Et kendt hul i React');
  w.history.back(); await sov(120);
  tjek('D tilbage: samme filtre og rulleposition', JSON.stringify(sidsteDyk(s).filtre) === JSON.stringify([{ dim: 'regel', vaerdi: REACT }]) && hoved.scrollTop === 120, `${hoved.scrollTop}`);
  w.history.forward(); await sov(120);
  tjek('D frem: kæden igen', sidsteDyk(s).filtre.length === 2);
  q('.dyk-nulstil').click(); await sov(60);
  tjek('D knappen går til domænets Angreb', w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com', w.location.hash);
}

// Land-dyk, slags, periode, domæneskift, hele historikken
{
  const s = side('#dyk?' + dykQ({ land: 'PL' }), DYK());
  await sov(90);
  const { d, w } = s, q = sel => d.querySelector('#visning-vaernet ' + sel) || d.querySelector('#baand ' + sel), alle = sel => [...d.querySelectorAll('#visning-vaernet ' + sel), ...d.querySelectorAll('#baand ' + sel)];
  tjek('D land: overskrift, ingen hovedkort, vælgeren med tal', d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && !q('.dyk-hoved') && alle('.dyk-slags .cb:not([hidden])').map(l => l.textContent).join() === 'Alt,Kun angreb (150),Kun rutine (48)', alle('.dyk-slags .cb:not([hidden])').map(l => l.textContent).join());
  tjek('D land: regelkortene erstatter listen, og listen for land er væk', !alle('.dyk-lister h3').some(h => ['Regler', 'Lande'].includes(h.textContent)) && alle('.vg-regel').length === 2);
  const slag = alle('.dyk-slags .cb:not([hidden])')[1];
  slag.click(); await sov(60);
  tjek('D slags: Kun angreb sendes til Rust, er ét trin i adressen, og fokus bliver på valget', sidsteDyk(s).slags === 'angreb' && w.location.hash.includes('slags=angreb') && d.activeElement === alle('.dyk-slags .cb:not([hidden])')[1], w.location.hash);
  const p7 = d.querySelectorAll('#dyk-periode .cb:not([hidden])')[0];
  p7.click(); await sov(60);
  tjek('D periode: 7 dage med samme filter og slags', sidsteDyk(s).periode === 'd7' && sidsteDyk(s).slags === 'angreb' && sidsteDyk(s).filtre[0].vaerdi === 'PL' && q('.sflise[aria-current] .sflise-tal').textContent === '57', JSON.stringify(sidsteDyk(s)));
  d.querySelector('#dyk-periode .cb:not([hidden]):nth-child(3)').click(); await sov(60);
  tjek('D periode: hele historikken får sin egen flise', sidsteDyk(s).periode === 'alt' && q('.sflise[aria-current]').textContent.includes('Angreb i hele historikken'));
  const v = zoneVaelger(d);
  tjek('D vælgeren: i båndet, viser domænet', !bandZone(d).hidden && v.value === 'z1', v.value);
  v.value = 'z2'; v.dispatchEvent(new w.Event('change')); await sov(60);
  tjek('D vælgeren: domæneskift beholder filter, slags og periode', JSON.stringify(sidsteDyk(s).omfang) === '{"zone":"z2"}' && sidsteDyk(s).filtre[0].vaerdi === 'PL' && sidsteDyk(s).slags === 'angreb' && sidsteDyk(s).periode === 'alt' && d.getElementById('vaernet-h').textContent.includes('xyz.wi24rd.com'), JSON.stringify(sidsteDyk(s)));
  v.value = 'samlet'; v.dispatchEvent(new w.Event('change')); await sov(60);
  tjek('D vælgeren: Samlet = de valgte zoner', JSON.stringify(sidsteDyk(s).omfang) === '{"zoner":["z1","z2"]}' && w.location.hash.includes('samlet=1') && !w.location.hash.includes('zone=') && d.getElementById('vaernet-h').textContent === 'Angreb · 2 domæner', JSON.stringify(sidsteDyk(s).omfang));
  s.emit('hentekoe', { zone: 'z1', tilstand: 'henter' });
  const n = s.kald.filter(k => k[0] === 'dyk').length;
  await sov(3100);
  tjek('D hentekoe: tegnes igen, højst hvert 3. sekund', s.kald.filter(k => k[0] === 'dyk').length === n + 1);
  s.w.hmRamme.gaaTil('overblik'); await sov(30);
  tjek('D skjult: afmelder alt', s.w.hmRamme.antalAbonnenter('hentekoe') === 0);
}

// Dag, tomt svar, fejl, sti-kategori, netværk, forsøg og engelsk
{
  const dag = side('#dyk?' + dykQ({ regel: REACT, dag: '2026-11-03' }), DYK());
  await sov(90);
  const q = sel => dag.d.querySelector('#visning-vaernet ' + sel);
  tjek('D dag: ingen søjler, de seneste sidst, ingen periode valgt, dagen som chip', !q('.dyk-soejler') && [...dag.d.querySelectorAll('#visning-vaernet .vg-blok h2')].at(-1).textContent === 'De seneste, der blev afvist' && JSON.stringify(sidsteDyk(dag).periode) === '{"dag":"2026-11-03"}' && ![...dag.d.querySelectorAll('#dyk-periode .cb:not([hidden])')].some(i => i.getAttribute('aria-pressed') === 'true') && [...dag.d.querySelectorAll('.dyk-filter')].at(-1)?.textContent === '3. november', q('.dyk-filtre').textContent);
  const tom = side('#dyk?' + dykQ({ land: 'IS' }), DYK({ dyk: () => dykSvar({ sum: 0, noegletal: { i_gaar: 0, i_dag_hidtil: 0, hele7: 0, hele30: 0, alt: 0 }, foerst: null, sidst: null, domaener: [], enkelte: [], top: { regel: [], land: [], netvaerk: [], sti: [], colo: [], metode: [], handling: [] }, buer: [], fordeling: { blokeret: 0, udfordret: 0, labyrint: 0, andet: 0, faelder: 0 } }) }));
  await sov(90);
  tjek('D tomt: besked, ingen tegninger, og 0 er ikke klikbart', tom.d.querySelector('.dyk-tom').textContent === 'Ingen tal i perioden.' && !tom.d.querySelector('#visning-vaernet svg:not(.fchip-x)') && !tom.d.querySelector('#vagt [data-dyk]'), tom.d.getElementById('vagt').innerHTML.slice(0, 200));
  const fejl = side('#dyk?' + dykQ({ regel: 'x' }), DYK({ dyk: () => { throw { kode: 'ugyldigt_filter' }; } }));
  await sov(90);
  tjek('D fejl: fejlkoden på dansk', fejl.d.querySelector('#vagt .vg-advarsel').textContent === 'Filteret i adressen kan ikke bruges.');
  const kat = side('#dyk?' + dykQ({ sti: '[wordpress]' }), DYK());
  await sov(90);
  tjek('D sti: kategoriens forklaring', kat.d.querySelector('.dyk-note').textContent === 'Login- og adminsider på WordPress.');
  const net = side('#dyk?' + dykQ({ netvaerk: 'AT&T Services, Inc.' }), DYK());
  await sov(90);
  tjek('D netværk: navnet som overskrift og noten om nummeret', net.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && net.d.querySelector('.dyk-note').textContent.startsWith('Kun netværkets navn'));
  const fs2 = side('#dyk?' + dykQ({ forsoeg: 'wordpress' }), DYK());
  await sov(90);
  tjek('D forsøg: kategorien, kun stier, ingen kort og ingen vælger', fs2.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && fs2.d.querySelector('#dyk-filtre .dyk-filter').textContent === 'WordPress' && [...fs2.d.querySelectorAll('.dyk-lister h3')].map(h => h.textContent).join() === 'Stier' && !fs2.d.querySelector('svg.vg-kort') && fs2.d.getElementById('dyk-slags').closest('.grp').hidden && fs2.d.querySelector('.sflise[aria-current]').textContent.includes('Hændelser på 30 dage'), fs2.d.getElementById('vaernet-h').textContent);
  const faelder = side('#dyk?' + dykQ({ regel: 'linkMaze', handling: 'faelder' }), DYK({ dyk: () => dykSvar({ regel: { navn: 'linkMaze', produkt: '', type: '', cve: null, art: 'rutine' } }) }));
  await sov(90);
  tjek('D rutine: klarsprog, grå top, ingen CVE, rutinens råd, og fælde-links hedder ikke "Afvist"', faelder.d.querySelector('#dyk-filtre .dyk-filter').textContent.startsWith('Labyrinten (falske sider til robotter)') && faelder.d.querySelector('.dyk-hoved.dyk-rutine .vg-produkt').textContent === 'Rutine' && !faelder.d.querySelector('.dyk-hoved .vg-cve-knap') && faelder.d.querySelector('.dyk-guide .g-spoerg').textContent.includes('Cloudflares rutine') && faelder.d.querySelector('.sflise[aria-current]').textContent.includes('Hændelser på 30 dage'), faelder.d.getElementById('vaernet-h').textContent);
  const egen = side('#dyk?' + dykQ({ regel: 'min-regel: max 100 kald' }), DYK({ dyk: () => dykSvar({ regel: { navn: 'min-regel: max 100 kald', produkt: 'min-regel: max 100 kald', type: '', cve: null, art: 'egen' } }) }));
  await sov(90);
  tjek('D egen regel: overskrift og bogens afsnit', egen.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && egen.d.querySelector('.dyk-guide .g-spoerg').textContent.includes('Det er din egen regel'), egen.d.getElementById('vaernet-h').textContent);
  const uden = side('#dyk?' + dykQ(), DYK());
  await sov(90);
  tjek('D kun periode: "Angreb på domænet", alle lister', uden.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && uden.d.querySelectorAll('.dyk-lister h3').length === 6);
  const en = side('#dyk?' + dykQ({ regel: REACT }), DYK(), 'en');
  await sov(90);
  tjek('D engelsk: tekster og fælde-linjen', en.d.getElementById('vaernet-h').textContent === 'Attacks · wi24rd.com' && en.d.querySelector('.vg-faelder').textContent.endsWith('21 pages were served with hidden trap links for robots') && en.d.querySelector('.sflise[aria-current]').textContent.startsWith('Refused in 30 days198'), en.d.getElementById('vaernet-h').textContent);
  const lands = en.d.querySelector('.dyk-lister').textContent;
  tjek('D engelsk: T1 og XX', lands.includes('The Tor network') && lands.includes('Unknown country'), lands);
  const en1 = side('#dyk?' + dykQ(), DYK({ dyk: () => dykSvar({ fordeling: { blokeret: 1, udfordret: 0, labyrint: 0, andet: 0, faelder: 1 } }) }));
  await sov(90);
  tjek('D fælde-linjen i ental', en1.d.querySelector('.vg-faelder').textContent.endsWith('1 side blev leveret med skjulte fælde-links til robotter'), en1.d.querySelector('.vg-faelder').textContent);
  const stop = side('#dyk?samlet=1', DYK({ valg_hent: [] }));
  await sov(90);
  tjek('D samlet uden valg: velkomsten', stop.d.querySelector('#vagt .velkomst-situation').textContent.startsWith('Du har ikke valgt nogen domæner endnu'));
}

// Angreb: regelkortene (Q6c, J7, J9) og listerne
{
  const kort = [
    kortRegel({ navn: 'botFight', produkt: '', type: '', cve: null, n7: 1, n30: 1, foerst: '2026-10-05', sidst: '2026-11-02', stier: [], lande: [] }, { art: 'rutine', h7: 40, h30: 500 }),
    kortRegel({ navn: REACT, produkt: 'React', type: 'RCE', cve: 'CVE-2025-55182', n7: 20, n30: 161, foerst: '2026-10-05', sidst: '2026-11-02', stier: [{ sti: '/', n: 80 }], lande: [{ kode: 'T1', n: 80 }] }, { h7: 57, h30: 158 }),
    kortRegel({ navn: 'min-regel: max 100 kald pr. minut pr. IP (20 pr. 10 s)', produkt: 'min-regel: max 100 kald pr. minut pr. IP (20 pr. 10 s)', type: '', cve: null, n7: 1, n30: 2, foerst: '2026-10-05', sidst: '2026-11-02', stier: [], lande: [] }, { art: 'egen', h7: 1, h30: 2 }),
    kortRegel({ navn: 'linkMaze', produkt: '', type: '', cve: null, n7: 1, n30: 900, foerst: '2026-10-05', sidst: '2026-11-02', stier: [], lande: [] }, { art: 'rutine', h7: 1, h30: 7, faelder30: 900 }),
    kortRegel({ navn: 'Browser Integrity Check', produkt: '', type: 'bic', cve: null, n7: 1, n30: 1, foerst: '2026-10-05', sidst: '2026-11-02', stier: [], lande: [] }, { art: 'rutine' }),
  ];
  const fd = { d30: { blokeret: 10, udfordret: 20, labyrint: 7, andet: 2, faelder: 6021 }, i_gaar: { blokeret: 1, udfordret: 2, labyrint: 0, andet: 0, faelder: 1 } };
  const data = vaernUd({ h_regler: kort, fordeling: fd, dage: [{ dag: '2026-11-04', n: 999999, alle: 1 }], lande: [{ kode: 'DK', n: 999999 }], h_lande: [{ kode: 'PL', n: 67 }, { kode: 'T1', n: 13 }, { kode: 'XX', n: 2 }], h_netvaerk: [{ navn: 'AT&T Services, Inc.', n: 60 }], h_colos: [{ kode: 'WAW', n: 67 }], h_dage: dage.map(x => ({ ...x, n: x.n + 1 })) });
  const s = side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: data, vaern_oversigt: data, koe_prioritet: null, dyk: dykFraVaern(data) }));
  await sov(120);
  const { d, w } = s, k = [...d.querySelectorAll('#vg-regler .vg-regel')], tekst = i => k[i].textContent;
  tjek('Q6c rutine: mærket Rutine, klarsprog, grå top', k[0].classList.contains('vg-rutine') && k[0].querySelector('.vg-produkt').textContent === 'Rutine' && k[0].querySelector('h3').textContent === 'Bot Fight Mode (kendte bot-mønstre)' && !tekst(0).includes('botFight'), tekst(0));
  tjek('Q6c browsertjekket i klarsprog (J7)', k[4].querySelector('h3').textContent === 'Browsertjekket (lignede ikke en rigtig browser)' && k[4].classList.contains('vg-rutine'));
  tjek('Q6c angreb: mærke + CVE-knap, typetekst, ingen <code>-undertitel, ingen rutine-klasse', k[1].querySelector('.vg-produkt').textContent === 'React' && k[1].querySelector('.vg-cve-knap').textContent === 'CVE-2025-55182' && k[1].querySelector('h3').textContent.startsWith('Fjernkørsel af kode') && !tekst(1).includes('CVE:CVE-') && !k[1].classList.contains('vg-rutine'), tekst(1));
  tjek('Q6c egen regel: mærket "Din egen regel »min-regel«" og beskrivelsen én gang', k[2].querySelector('.vg-produkt').textContent === 'Din egen regel »min-regel«' && tekst(2).split('max 100 kald').length === 2, tekst(2));
  tjek('J1 regelkortet viser de hele tal (158, ikke 161)', k[1].querySelector('.vg-regel-n b').textContent === '158' && !tekst(1).includes('161'), tekst(1));
  tjek('J9 Labyrinten: "lokket ind" og "fælde-links sat ind"', k[3].querySelector('.vg-regel-n').textContent === '7 lokket ind900 fælde-links sat ind', k[3].querySelector('.vg-regel-n').textContent);
  tjek('Q6c noten siger Cloudflare, ikke Værnet', d.querySelector('#vg-regler .vg-note').textContent.includes('Cloudflare stoppede det alligevel') && !d.getElementById('vagt').textContent.includes('Værnet'));
  tjek('J9 fælde-linjen står for sig i "I går" og perioden', [...d.querySelectorAll('.vg-faelder')].map(x => x.textContent).join(' | ') === 'I går: 1 side blev leveret med skjulte fælde-links til robotter | 7 dage: 6.021 sider blev leveret med skjulte fælde-links til robotter', [...d.querySelectorAll('.vg-faelder')].map(x => x.textContent).join(' | '));
  tjek('J9 "heraf" uden fælde-links; andet står som ikke afvist', d.querySelector('.vg-fordeling').textContent.includes('7 dage: heraf 10 blokeret · 20 udfordret · 7 lokket ind i labyrinten · og 2 andet, som ikke tæller som afvist'), d.querySelector('.vg-fordeling').textContent);
  const lister = [...d.querySelectorAll('.vg-tre > div')];
  tjek('J1 lister og søjler bruger de hele felter (h_*), ikke W\'s', lister[0].textContent.includes('Polen') && !lister[0].textContent.includes('Danmark') && d.querySelector('.vg-tavle-top b').textContent === String(dage.reduce((a, x) => a + x.n + 1, 0)) && !d.getElementById('vg-dage').textContent.includes('999'), d.querySelector('.vg-tavle-top').textContent);
  tjek('T1 og XX i Angreb', lister[0].textContent.includes('Tor-netværket') && lister[0].textContent.includes('Ukendt land'), lister[0].textContent);
  tjek('Angreb: <text> er væk fra kort og søjler, og tekst står som HTML', !d.querySelector('#vagt svg text') && d.querySelector('#vagt .dyk-etiket') && d.querySelector('#vagt .dyk-y-top'));
  tjek('Angreb: etiketten sidder via en klasse med en regel, ikke via style=', [...w.hmTegn.ark.cssRules].some(r => r.selectorText === '.' + [...d.querySelector('#vagt .dyk-etiket').classList].find(c => c.startsWith('vg-t'))) && !d.querySelector('.vg-kortramme').innerHTML.includes('style='));
  const b = [...d.querySelectorAll('.vg-tre .dyk-l')];
  tjek('Lande, Netværk, Afvist i er knapper med aria-label', b.length === 5 && b[0].getAttribute('aria-label') === 'Polen: 67. Åbn.' && b.every(x => x.dataset.dyk), b.map(x => x.getAttribute('aria-label')).join());
  b[3].click(); await sov(60);
  tjek('Netværk åbner dyk (AT&T overlever adressen)', sidsteDyk(s).filtre[0].dim === 'netvaerk' && sidsteDyk(s).filtre[0].vaerdi === 'AT&T Services, Inc.' && synlige(d).join() === 'vaernet', JSON.stringify(sidsteDyk(s)));
  w.history.back(); await sov(120);
  [...d.querySelectorAll('.vg-regel-aabn')][1].click(); await sov(60);
  tjek('Regelkortet åbner regel-dyk', sidsteDyk(s).filtre[0].vaerdi === REACT && d.querySelector('#dyk-filtre .dyk-filter').textContent === 'Et kendt hul i React');
  w.history.back(); await sov(120);
  const cve = d.querySelector('#vg-regler .vg-cve-knap'), foer = w.location.hash;
  cve.click(); await sov(20);
  tjek('CVE i kortet åbner cve.org og ikke dyk', w.location.hash === foer && s.kald.some(x => x[0] === 'aabn_cve'));
  const samlet = side('#vaernet?samlet=1', DYK({ vaern_samlet_cache: { domaener: 2, med_tal: 2, valgte: [], vaern: data } }));
  await sov(120);
  tjek('Samlet Angreb: listerne åbner samlet dyk', samlet.d.querySelector('.vg-tre .dyk-l').dataset.dyk === 'samlet=1&land=PL&periode=7', samlet.d.querySelector('.vg-tre .dyk-l').dataset.dyk);
}

// Klikbarhedseftersynet: Overblik, Siden sidst, Angreb, dyk og Indstillinger, tegnet.
{
  const K_VAERN = vaernUd({ forsoeg: { i7: 12, kategorier: [{ id: 'wordpress', n: 12, stier: [{ sti: '/wp-login.php', n: 12 }] }] }, h_lande: [{ kode: 'US', n: 80 }, { kode: 'T1', n: 3 }], h_colos: [{ kode: 'EWR', n: 80 }, { kode: 'UDI', n: 1 }] });
  const css = ['app.css', 'vagt.css'].map(f => udenKommentarer(ui('assets/' + f))).join('\n').replace(/@media[^{]+\{/g, '');
  const regler = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
  const delt = v => v.split(/,(?![^(]*\))/).map(x => x.trim()).filter(Boolean);
  const pointer = regler.filter(([, k]) => /cursor:\s*pointer/.test(k)).flatMap(([v]) => delt(v));
  /* Knapper og segmentknapper er kittets, så deres hover-regler står i kit.css. */
  const kitRegler = [...udenKommentarer(ui('assets/kit2/kit.css')).replace(/@media[^{]+\{/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => m[1].trim());
  const hover = regler.flatMap(([v]) => delt(v)).filter(v => v.includes(':hover')), kitHover = kitRegler.flatMap(v => delt(v)).filter(v => v.includes(':hover') && /\.(btn|seg-v|fchip|sflise|fodstatus)/.test(v));
  const ren = v => v.replace(/:(hover|focus-visible|active|focus)\b/g, '').replace(/::[a-z-]+/g, '').replace(/:not\(:disabled\)/g, '').replace(/:not\(\.[a-z]+\)/g, '').replace(/:root/g, 'html');
  const visninger = [
    ['dyk', side('#dyk?' + dykQ({ regel: REACT }), DYK())],
    ['dyk land', side('#dyk?' + dykQ({ land: 'PL' }), DYK())],
    ['Angreb', side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: K_VAERN, vaern_oversigt: K_VAERN, koe_prioritet: null }))],
    ['Overblik', side('#overblik', DYK())],
    ['Siden sidst', side('#siden-sidst', DYK({ siden_sidst: { vis: false, nye: [], raekker: OVERBLIK }, siden_sidst_set: null }))],
    ['Indstillinger', side('#indstillinger', DYK({ data_status: { bytes: 8e6, foerste: '2026-10-04', sidste: '2026-11-03', domaener: 3 }, zones_cache: { zoner: OVERBLIK, hentet: NU_ISO }, domaener_hent: OVERBLIK.map((r, i) => ({ id: r.id, navn: r.navn, til: i > 0 })), ...VIS }))],
    ['Overblik, intet valgt', side('#overblik', DYK({ overblik: [], domaener_hent: OVERBLIK.map(r => ({ id: r.id, navn: r.navn, til: false })) }))],
    ['Overblik med nye domæner', side('#overblik', DYK({ domaener_hent: [{ id: 'x', navn: 'x.wi24rd.com', til: false, ny: true }, { id: 'y', navn: 'y.wi24rd.com', til: false, ny: true }, ...OVERBLIK.map(r => ({ id: r.id, navn: r.navn, til: true, ny: false }))] }))],
    ['Overblik med fravalgte', side('#overblik', DYK({ domaener_hent: [{ id: 'x', navn: 'x.wi24rd.com', til: false }, ...OVERBLIK.map(r => ({ id: r.id, navn: r.navn, til: true }))] }))],
    ['Robotter', side('#robotter?zone=z1&navn=wi24rd.com', DYK(VIS))],
    ['Login', side('#login?zone=z1&navn=wi24rd.com', DYK(VIS))],
    ['dyk robot', side('#dyk?' + dykQ({ robot: 'alle' }), DYK({ dyk: () => ROBOT_DYK }))],
    ['Land', side('#land?kode=DK', LANDV())],
    ['Verden', side('#land?kode=DK&fane=verden', LANDV())],
    ['Overblik med server og trafik', side('#overblik', DYK({ overblik: B2B_OVERBLIK }))],
    ['Angreb med trafik', side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: { ...K_VAERN, trafik: B2B_TRAFIK }, vaern_oversigt: { ...K_VAERN, trafik: B2B_TRAFIK }, koe_prioritet: null }))],
    ['trafik-dyk', side('#dyk?' + dykQ({ dag: '2026-11-02', trafik: '1' }), DYK({ trafik_dag: B2C_TRAFIK }))],
    ['Angreb med teknologi og huller', side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: { ...K_VAERN, uhentet: [K_VAERN.h_dage[0].dag] }, vaern_oversigt: { ...K_VAERN, uhentet: [K_VAERN.h_dage[0].dag] }, koe_prioritet: null, teknologi_hent: B2C_TEK }))],
    ['Verden med forstyrrelser', side('#land?kode=DK&fane=verden', LANDV({ land_visning: a => ({ ...LAND_UD, kode: a.kode, udfald_verden: B2C_VERDEN, udfald_verden_hentet: true }) }))],
    ['Overblik med huller og spørgsmål', side('#overblik', DYK({ overblik: [raekke('s1', 'spoerg.wi24rd.com', 'gul', { angreb_i_gaar: 47, angreb_snit: 3, angreb_i_gaar_top: [{ navn: 'Wordpress', n: 47, tek: 'wordpress' }], angreb_fordeling: { blokeret: 47, udfordret: 0, labyrint: 0, andet: 0 }, tek_spoerg: 'wordpress', angreb_status: 'gul', sidst_hentet: NU_ISO })], huller: B2C_HULLER }))],
  ];
  await sov(130);
  const ER_KONTROL = 'button, a, input, select, summary, label, tr[tabindex], [data-dyk], [data-gaa], [data-rul]';
  const kontrol = e => e.matches(ER_KONTROL) || e.closest(ER_KONTROL) || e.querySelector('[data-dyk], [data-gaa]');
  for (const [navn, s] of visninger) {
    const { d, w } = s, m = [...d.querySelectorAll('section:not([hidden]) [data-dyk], section:not([hidden]) [data-gaa], section:not([hidden]) [data-rul]')];
    // .dyk-hit er kun en større klikflade: fokus og navn har mærket selv, og fladen er skjult for skærmlæsere.
    const flader = m.filter(e => e.matches('.dyk-hit')), maerker = m.filter(e => !e.matches('.dyk-hit'));
    const utilgaengelig = maerker.filter(e => !(e.matches('button, a, input') || e.hasAttribute('tabindex')));
    tjek(`K ${navn}: hvert klikbart element har fokus (${maerker.length})`, maerker.length > 0 && !utilgaengelig.length, utilgaengelig.slice(0, 3).map(e => e.outerHTML.slice(0, 100)).join(' '));
    const udenNavn = m.filter(e => !/\S.*\S/.test(e.getAttribute('aria-label') || ''));
    tjek(`K ${navn}: hvert klikbart element har aria-label med målet`, !udenNavn.length, udenNavn.slice(0, 3).map(e => e.outerHTML.slice(0, 120)).join(' '));
    const forladte = flader.filter(e => e.getAttribute('aria-hidden') !== 'true' || !maerker.some(x => x.getAttribute('data-dyk') === e.getAttribute('data-dyk') && x.getAttribute('aria-label') === e.getAttribute('aria-label')));
    tjek(`K ${navn}: hver klikflade hører til et mærke med samme mål og er skjult for skærmlæsere (${flader.length})`, !forladte.length, forladte.slice(0, 2).map(e => e.outerHTML.slice(0, 120)).join(' '));
    /* Hele-fladen-hover står som `.kort:has(.knap:hover)`: den gælder knappen inde i parentesen. */
    const hoverMaal = v => ((/:has\((.+?):hover\)/.exec(v) || [])[1] || ren(v.split(':hover')[0])).replace(/^[>+~]\s*/, '');
    /* En klikflade er usynlig, også under musen: den tæller kun, hvis den lyser sit eget mærke op. */
    const lyserMaerke = e => {
      if (!e.matches('.dyk-hit:not(.vg-fyld)')) return false;
      const slags = e.matches('.dyk-hit-bue') ? '.vg-bue:not(.dyk-hit)' : '.vg-land, .vg-colo', maerke = [...e.closest('svg').querySelectorAll(slags)].find(x => x.getAttribute('data-dyk') === e.getAttribute('data-dyk')), H = e.ownerDocument.defaultView.Event;
      e.dispatchEvent(new H('pointerenter'));
      const ja = !!maerke?.classList.contains('vg-over');
      e.dispatchEvent(new H('pointerleave'));
      return ja && !maerke.classList.contains('vg-over');
    };
    const udenHover = m.filter(e => !lyserMaerke(e) && ![...hover, ...kitHover].some(v => { try { return e.matches(hoverMaal(v)); } catch (x) { return false; } }));
    /* En stor flade får aldrig understregning. Stor = rummer et blokindhold (tal og tekst i fliser, kort og hele-rækken-lister). */
    const understreg = [...fjernCssKommentarer(ui('assets/app.css') + ui('assets/vagt.css')).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(x => [x[1].trim(), x[2]]).filter(([sel, krop]) => sel.includes(':hover') && /text-decoration:\s*underline/.test(krop)).flatMap(([sel]) => sel.split(',')).map(x => x.trim());
    const store = m.filter(e => !e.matches('.link') && (e.matches('.dyk-flise, .sflise-maal, .vg-regel-aabn, .dyk-l, .gruppe-kort, .hm-siden-aabn') || e.querySelector('b, div, ol, ul, p, h3, h4')));
    const streget = store.filter(e => understreg.some(v => { try { return e.matches(v.split(':hover')[0]); } catch (x) { return false; } }));
    tjek(`K ${navn}: ingen understregning ved hover på store mål (${store.length})`, !streget.length, streget.slice(0, 3).map(e => e.outerHTML.slice(0, 100)).join(' '));
    tjek(`K ${navn}: hvert klikbart element har en hover-regel`, !udenHover.length, udenHover.slice(0, 3).map(e => e.outerHTML.slice(0, 100)).join(' '));
    const uden = m.filter(e => !pointer.some(v => { try { return e.matches(ren(v)); } catch (x) { return false; } }));
    tjek(`K ${navn}: hvert klikbart element rammes af cursor: pointer`, !uden.length, uden.slice(0, 3).map(e => e.outerHTML.slice(0, 100)).join(' '));
    const falsk = [], ukendt = [];
    for (const v of [...new Set([...pointer, ...hover])]) {
      let ramt;
      try { ramt = [...d.querySelectorAll(ren(v))]; } catch (x) { ukendt.push(v); continue; }
      for (const e of ramt) if (!kontrol(e)) falsk.push(`${v} → ${e.tagName}.${e.getAttribute('class')}`);
    }
    tjek(`K ${navn}: ingen falsk klikbarhed (pointer eller hover uden handling)`, !falsk.length, [...new Set(falsk)].slice(0, 4).join(' | '));
    tjek(`K ${navn}: alle selektorer kunne prøves`, ukendt.filter(v => !v.includes(':has')).length === 0, ukendt.join(' | '));
    tjek(`K ${navn}: ingen <text> i SVG`, !d.querySelector('section:not([hidden]) svg text'));
    const q = m.filter(e => e.hasAttribute('data-dyk') || e.hasAttribute('data-gaa'));
    let forkert = 0;
    for (const e of q.filter(x => x.hasAttribute('data-dyk'))) { const f = new URLSearchParams(e.getAttribute('data-dyk')); if (!f.has('zone') && !f.has('samlet')) forkert++; }
    tjek(`K ${navn}: hvert mål har omfanget med`, forkert === 0 && m.length > 0, String(forkert));
    // Handling: hvert element klikkes (ikke-knapper også med Enter og mellemrum), og adressen skal blive #dyk?… med præcis det mål.
    const galt = [];
    for (const e of q) {
      const maal = e.hasAttribute('data-dyk') ? '#vaernet?' + fraDyk(e.getAttribute('data-dyk')) : '#' + e.getAttribute('data-gaa');
      for (const hvordan of e.matches('button') ? ['klik'] : ['klik', 'Enter', ' ']) {
        w.location.hash = '#x-' + Math.random().toString(36).slice(2);
        await sov(0);
        if (hvordan === 'klik') e.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
        else e.dispatchEvent(new w.KeyboardEvent('keydown', { key: hvordan, bubbles: true, cancelable: true }));
        /* V-INDST.1: et mål under Indstillinger åbner en dialog over visningen og ændrer ikke adressen. */
        if (maal.startsWith('#indstillinger')) { if (w.location.hash.includes('indstillinger') || !d.querySelector('dialog[open]')) galt.push(`${hvordan}: ${maal} åbnede ${aabneDialoger(d) || 'ingen dialog'} (${w.location.hash})`); w.hmIndst.lukAlle(); }
        else if (w.location.hash !== maal) galt.push(`${hvordan}: ${w.location.hash} ≠ ${maal}`);
      }
      if (galt.length > 3) break;
    }
    tjek(`K ${navn}: hvert element åbner sit mål (${q.length})`, !galt.length, galt.slice(0, 2).join(' | '));
  }
}

// Ordene, noterne og resterne (Q6b, Q6c)
{
  const s = side('#overblik', DYK(), 'da', 'macos'), e = side('#overblik', DYK(), 'en', 'macos');
  await sov(60);
  const strenge = o => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(strenge) : []);
  const ord = x => strenge(x.w.hmSprog.T).filter(t => /værn|defences/i.test(t.replace(/first line of defence/gi, '')));
  tjek('Q6c ingen "værn" eller "defences" i teksterne ("first line of defence" er tilladt)', !ord(s).length && !ord(e).length, [...ord(s), ...ord(e)].slice(0, 2).join(' | '));
  tjek('Q6c ingen "Værnet stoppede" eller "The defences" i Angreb', !/Værnet stoppede|The defences/.test(udenKommentarer(ui('assets/visning-vaernet.js'))));
  const { d, w } = s, R = w.hmRamme, Sp = w.hmSprog;
  tjek('Q6b note: macOS-noterne står med data-t', d.getElementById('forb-note').textContent === 'API Tokenet ligger i macOS Nøglering.' && d.getElementById('data-hist-note').textContent === 'Programmet gemmer al historik på din Mac og sletter intet af sig selv.');
  Sp.saetDomaene('a.wi24rd.com', false);
  tjek('Q6b anvend(): saetDomaene skriver ikke noterne tilbage', d.getElementById('forb-note').textContent === 'API Tokenet ligger i macOS Nøglering.' && d.getElementById('data-hist-note').textContent.includes('din Mac'), d.getElementById('forb-note').textContent);
  d.getElementById('dom-hjaelp').click();
  const h = d.getElementById('hjaelp-h').textContent, knap = d.getElementById('dom-hjaelp').textContent;
  Sp.saetDomaene('b.wi24rd.com', true);
  tjek('Q6b anvend(): guidens titel og knappen bliver', d.getElementById('hjaelp-h').textContent === h && h !== 'Hjælp' && d.getElementById('dom-hjaelp').textContent === knap, d.getElementById('hjaelp-h').textContent);
  R.hjaelp(false);
  R.hjaelp(true);
  const ro = side('#overblik', DYK({ overblik: [raekke('a', 'a.wi24rd.com', 'groen', { sidst_hentet: NU_ISO })] }));
  await sov(60);
  ro.w.hmSprog.saetDomaene('a.wi24rd.com', false);
  tjek('Q6b anvend(): "Hvorfor er alt roligt?" bliver stående', ro.d.getElementById('dom-hjaelp').textContent === 'Hvorfor er alt roligt? →', ro.d.getElementById('dom-hjaelp').textContent);
  tjek('Q6b hjælpen får sin egen titel igen', d.getElementById('hjaelp-h').textContent === 'Hjælp');
  tjek('Q6b "af sig selv": m3 og dataHistNote på begge sprog', Sp.T.m3.includes('Intet slettes af sig selv') && e.w.hmSprog.T.m3.includes('Nothing is deleted by itself') && Sp.T.dataHistNote.endsWith('sletter intet af sig selv.') && e.w.hmSprog.T.dataHistNote.endsWith('deletes nothing by itself.'));
  tjek('J7 rutinen står uden for ordlisten, og bogen har en post', !Sp.ordliste.some(o => /bot fight|linkmaze/i.test(o.join())) && Sp.bogIds.includes('rutine') && Sp.rutineNavn('linkMaze') === 'Labyrinten (falske sider til robotter)' && e.w.hmSprog.rutineNavn('botFight') === 'Bot Fight Mode (known bot patterns)');
  tjek('J9 Overblikkets fodnote siger, at fælde-links ikke tæller', Sp.T.fodnote.includes('fælde-links') && e.w.hmSprog.T.fodnote.includes('trap links'));
  tjek('S sikkerhedsporten: dyk er tilladt og står i build.rs', cap.permissions.includes('allow-dyk') && /"dyk",/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8')));
}

// ── Alt med data bag er klikbart ──
const qs = e => new URLSearchParams(e.getAttribute('data-dyk'));
const klik = async (s, e, ms = 40) => { e.dispatchEvent(new s.w.MouseEvent('click', { bubbles: true, cancelable: true })); await sov(ms); };

// Overblik: tallene, Hvorfor, domslinjen og rækkens tomme del.
{
  const nat = raekke('z4', 'nat.wi24rd.com', 'gul', { opdateres: true, i_gaar_dag: '2026-11-02', status_dag: '2026-11-01', uge_fra: '2026-10-26', ugen_foer_fra: '2026-10-19', ugen_foer_til: '2026-10-25', i_gaar: 5, hele7: 9, hele30: 0, angreb_i_gaar: 4, angreb_uge: 7, angreb_ugen_foer: 0, sidst_hentet: NU_ISO,
    angreb_i_gaar_top: [{ navn: 'Wordpress', n: 4, regler: ['Wordpress - A', 'Wordpress - B'] }], angreb_fordeling: { blokeret: 4 } });
  const rk = [raekke('z1', 'wi24rd.com', 'roed', { i_gaar: 1260, hele7: 3408, hele30: 8200, angreb_i_gaar: 30, angreb_snit: 12.4, sidst_hentet: NU_ISO, angreb_uge: 45, angreb_ugen_foer: 36,
    angreb_i_gaar_top: [{ navn: 'React RCE (CVE-2025-55182)', n: 30, regler: [REACT] }], angreb_fordeling: { blokeret: 30 } }), nat, OVERBLIK[2]];
  const s = side('#overblik', DYK({ overblik: rk })), { d, w } = s;
  await sov(80);
  const rows = [...d.querySelectorAll('#overblik-raekker tr')], knapper = r => [...r.querySelectorAll('.tal-knap')];
  tjek('Klik, Overblik: fem tal er knapper', knapper(rows[0]).length === 5, String(knapper(rows[0]).length));
  const m = knapper(rows[0]).map(qs);
  tjek('Klik, Overblik: Afvist i går åbner dagen', m[0].get('dag') === '2026-11-02' && m[0].get('zone') === 'z1' && m[0].get('navn') === 'wi24rd.com' && !m[0].has('slags'), m[0].toString());
  tjek('Klik, Overblik: 7 dage og 30 dage åbner perioden', m[1].get('periode') === '7' && !m[2].has('periode') && !m[2].has('dag'), m[1] + ' ' + m[2]);
  tjek('Klik, Overblik: Angreb denne uge = statusugen, kun angreb', m[3].get('fra') === '2026-10-27' && m[3].get('til') === '2026-11-02' && m[3].get('slags') === 'angreb', m[3].toString());
  tjek('Klik, Overblik: Sidste uge = ugen før, kun angreb', m[4].get('fra') === '2026-10-20' && m[4].get('til') === '2026-10-26' && m[4].get('slags') === 'angreb', m[4].toString());
  const n = knapper(rows[1]).map(qs);
  tjek('Klik, Overblik om natten: ugen følger statusdøgnet, Afvist i går gør ikke', n[0].get('dag') === '2026-11-02' && n[2].get('til') === '2026-11-01' && n[2].get('fra') === '2026-10-26', n.join(' | '));
  tjek('Klik, Overblik: et tal med 0 er ikke en knap', knapper(rows[1]).length === 3 && celler(rows[1])[4].textContent === '0' && !celler(rows[1])[4].querySelector('button') && !celler(rows[1])[6].querySelector('button'), celler(rows[1]).map(c => c.textContent).join('|'));
  tjek('Klik, Overblik: grå række har ingen knapper', !rows[2].querySelector('[data-dyk]') && celler(rows[2]).slice(2, 7).every(c => c.textContent === '–'));
  tjek('Ét klikmål: Hvorfor-teksten som helhed er ikke et mål', !rows[0].querySelector('.hv-tekst [data-dyk]') && !rows[0].querySelector('.hv-knap'));
  tjek('Klik, Overblik: Hvorfor uden tal er tekst', !rows[2].querySelector('td.hv button'));
  tjek('Klik, Overblik: aria-label siger domæne, tal og handling', knapper(rows[0])[0].getAttribute('aria-label') === 'wi24rd.com, afvist i går: 1.260. Åbn.', knapper(rows[0])[0].getAttribute('aria-label'));
  tjek('Overblik-tabel: streger: en skillelinje før hver gruppe (kittets .kol-skille), hver talkolonne .tal-kol med fast bredde (.kol-s), også i overskriften', [...d.querySelectorAll('#overblik-tabel thead tr:last-child th')].every(t => t.matches('.tal-kol.kol-s.r')) && [...d.querySelectorAll('#overblik-tabel thead tr:last-child th.kol-skille')].length === 2 && celler(rows[0]).slice(2, 7).every(c => c.matches('.tal-kol.kol-s.r')) && celler(rows[0]).filter(c => c.matches('.kol-skille')).length === 2);
  tjek('Overblik-tabel: grupperne spænder over 3 og 2 kolonner', [...d.querySelectorAll('#overblik-tabel th.kolgruppe')].map(t => t.colSpan + t.getAttribute('scope')).join() === '3colgroup,2colgroup' && d.querySelectorAll('#overblik-tabel colgroup').length === 6 && d.querySelectorAll('#overblik-tabel col.kol-s').length === 5);
  const css = udenKommentarer(ui('assets/app.css'));
  { const led = [() => d.getElementById('overblik-tabel').className === 'tabel layout-auto fast-foerste', () => d.getElementById('overblik-tabel').getAttribute('role') === 'grid', () => d.getElementById('overblik-rul').className === 'tabel-rul', () => d.querySelector('#overblik-tabel caption.skjult-tekst').textContent === 'Dine domæner med tal fra den lokale cache', () => rows.every(r => !r.hasAttribute('aria-selected')), () => rows.filter(r => r.tabIndex === 0).length === 1, () => !/\.tabel (th|td|thead th|\.sep)[ ,{]|\.tabel \{|\.tabel-rul/.test(css), () => /\.tabel \.kol-skille \{ border-left: 2px solid var\(--border-strong\)/.test(ui('assets/kit2/kit.css'))].map(f => { try { return Boolean(f()); } catch (e) { return false; } }); tjek('Overblik-tabel: er kittets (rækker, der åbner; layout auto; fast første kolonne; rulleramme), og app.css tegner ikke tabellen om', led.every(Boolean), led.map((x, i) => (x ? '' : i)).filter(x => x !== '').join()); }
  // Fokus bliver på tallet, når tabellen tegnes om.
  knapper(rows[0])[3].focus();
  w.hmRamme.udsend('raekker', rk);
  tjek('Klik, Overblik: fokus bliver på tallet, når køen tegner om', d.activeElement.dataset.fokus === 'uge' && d.activeElement.closest('tr').dataset.zone === 'z1', d.activeElement.outerHTML.slice(0, 90));
  const ny = [...d.querySelectorAll('#overblik-raekker tr')];
  await klik(s, knapper(ny[0])[3]);
  tjek('Klik, Overblik: tallet åbner dyk, ikke Angreb', synlige(d).join() === 'vaernet' && sidsteDyk(s).slags === 'angreb' && sidsteDyk(s).periode.spaend.fra === '2026-10-27', synlige(d).join() + ' ' + JSON.stringify(sidsteDyk(s)));
  w.history.back(); await sov(120);
  tjek('Klik, Overblik: tallet er ét trin, så tilbage er Overblik, ikke Angreb', w.location.hash === '#overblik' && synlige(d).join() === 'overblik', w.location.hash);
  const row = d.querySelector('#overblik-raekker tr');
  await klik(s, row.querySelector('th'));
  tjek('Klik, Overblik: rækkens tomme del åbner stadig Angreb', synlige(d).join() === 'vaernet' && w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com', w.location.hash);
  w.history.back(); await sov(120);
  const dom = d.querySelector('#dom-p [data-gaa]');
  tjek('Klik, domslinjen: domænenavnet er en knap med mål', dom && dom.textContent === 'wi24rd.com' && dom.getAttribute('aria-label') === 'Åbn Angreb for wi24rd.com', dom && dom.outerHTML.slice(0, 120));
  await klik(s, dom.querySelector('strong'));
  tjek('Klik, domslinjen: åbner domænets Angreb', w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com', w.location.hash);
  w.history.back(); await sov(120);
  // Guiden: overskriften er et mål, og skuffen lukker.
  d.getElementById('dom-hjaelp').click(); await sov(20);
  const h4 = [...d.querySelectorAll('#hjaelp-guide h4 [data-dyk]')];
  tjek('Klik, guiden: én regel åbner reglen, flere regler dagens angreb', qs(h4[0]).get('regel') === REACT && !qs(h4[0]).has('dag') && qs(h4[1]).get('dag') === '2026-11-01' && qs(h4[1]).get('slags') === 'angreb' && !qs(h4[1]).has('regel'), h4.map(x => x.getAttribute('data-dyk')).join(' | '));
  await klik(s, h4[0]);
  tjek('Klik, guiden: et klik lukker skuffen og åbner dyk', d.getElementById('hjaelp').hidden && synlige(d).join() === 'vaernet', synlige(d).join());
  // Køpillen.
  s.emit('hentekoe', { zone: 'z1', navn: 'wi24rd.com', doegn_faerdige: 1, doegn_i_alt: 9, zoner_faerdige: 0, zoner_i_alt: 3, zoner_fejl: 0, tilstand: 'henter' });
  const pille = d.querySelector('#koe .fodstatus-maal');
  tjek('Klik, køpillen: en knap til Overblik, og status står uden for knappen', pille.tagName === 'BUTTON' && pille.getAttribute('aria-labelledby').split(' ').map(id => d.getElementById(id).textContent).join(' ').endsWith('Åbn Overblik.') && !pille.querySelector('[role=status]') && d.querySelector('#koe > [role=status]').textContent.startsWith('Henter') && koeTekst(d).textContent.startsWith('Henter'), pille.outerHTML.slice(0, 140));
  await klik(s, pille);
  tjek('Klik, køpillen: åbner Overblik', w.location.hash === '#overblik' && synlige(d).join() === 'overblik', w.location.hash);
}

// Siden sidst: kortet, chippen og samlelinjerne.
{
  const rk = [{ ...OVERBLIK[0], status: 'roed' }, OVERBLIK[1], OVERBLIK[2]];
  const s = side('#siden-sidst', DYK({ overblik: rk, siden_sidst: { vis: false, nye: [], raekker: rk }, siden_sidst_set: null })), { d, w } = s;
  await sov(100);
  const aabn = d.querySelector('.hm-siden-aabn');
  tjek('Klik, Siden sidst: kortets knap åbner domænets Angreb', aabn && aabn.getAttribute('data-gaa') === 'vaernet?zone=z1&navn=wi24rd.com' && aabn.getAttribute('aria-label') === 'Åbn Angreb for wi24rd.com', aabn && aabn.outerHTML.slice(0, 120));
  tjek('Klik, Siden sidst: tooltippen med CVE-numre flyttes med op på knappen', aabn.title === `wi24rd.com · ${d.querySelector('.hm-siden small').title}` && aabn.title.includes('CVE-2025-55182'), aabn.title);
  const chip = d.querySelector('.hm-siden .chip-knap');
  tjek('Klik, Siden sidst: chippen er en knap med mål', chip && chip.getAttribute('aria-label').includes('Hvad gør jeg?'), chip && chip.outerHTML.slice(0, 120));
  chip.click(); await sov(20);
  tjek('Klik, Siden sidst: chippen åbner guiden for domænet', !d.getElementById('hjaelp').hidden && d.querySelector('#hjaelp-guide .g-kort').dataset.zone === 'z1' && synlige(d).join() === 'siden-sidst');
  w.hmRamme.hjaelp(false);
  const linjer = [...d.querySelectorAll('.hm-siden-linje')];
  tjek('Klik, Siden sidst: samlelinjerne går til Overblik', linjer.length === 2 && linjer.every(l => l.getAttribute('data-gaa') === 'overblik'), linjer.map(l => l.textContent).join(' | '));
  await klik(s, linjer[0]);
  tjek('Klik, Siden sidst: samlelinjen åbner Overblik', w.location.hash === '#overblik', w.location.hash);
}

// Angreb: alt med data bag.
{
  const kat = [{ id: 'wordpress', n: 12, stier: [{ sti: '/wp-login.php', n: 9 }, { sti: '[hemmeligheder]', n: 3 }] }];
  const kort = [
    kortRegel({ navn: REACT, produkt: 'React', type: 'RCE', cve: 'CVE-2025-55182', n7: 6, n30: 40, foerst: '2026-10-05', sidst: '2026-11-02', stier: [{ sti: '/wp-config%2ephp', n: 3 }], lande: [{ kode: 'PL', n: 30 }, { kode: 'T1', n: 2 }] }),
    kortRegel({ navn: 'Ny regel', produkt: '', type: '', cve: null, n7: 0, n30: 0, foerst: '2026-11-03', sidst: '2026-11-03', stier: [], lande: [] }, { idag: 3, h7: 0, h30: 0 }),
  ];
  const landene = Array.from({ length: 44 }, (_, i) => ({ kode: ['PL', 'US', 'DE', 'NL', 'SG', 'FR', 'GB', 'SE', 'NO', 'FI', 'DK', 'ES', 'IT', 'BR', 'IN', 'JP', 'CN', 'RU', 'UA', 'RO', 'BG', 'TR', 'ZA', 'NG', 'EG', 'AU', 'NZ', 'CA', 'MX', 'AR', 'CL', 'CO', 'ID', 'TH', 'VN', 'KR', 'PK', 'SA', 'AE', 'IL', 'IE', 'PT', 'AT', 'CH'][i], n: 90 - i }));
  const data = vaernUd({ h_regler: kort, forsoeg: { i7: 999999, kategorier: [] }, h_forsoeg: { i7: 12, kategorier: kat }, fordeling: { d30: { blokeret: 20, udfordret: 0, labyrint: 3, andet: 2, faelder: 7 }, i_gaar: { blokeret: 5, udfordret: 1, labyrint: 0, andet: 0, faelder: 0 } },
    h_lande: [...landene, { kode: 'T1', n: 2 }, { kode: 'XX', n: 1 }], h_colos: [{ kode: 'WAW', n: 60 }, { kode: 'FRA', n: 30 }, { kode: 'UDI', n: 1 }], h_buer: [{ land: 'PL', colo: 'WAW', n: 60 }, { land: 'US', colo: 'FRA', n: 30 }], h_buer_i_alt: 212,
    h_dage: dage.map((x, i) => ({ ...x, n: i === 3 ? 0 : x.n + 1 })) });
  const zone = '#vaernet?zone=z1&navn=wi24rd.com';
  const s = side(zone, DYK({ vaern_cache: data, vaern_oversigt: data, koe_prioritet: null, dyk: dykFraVaern(data) })), { d, w } = s;
  await sov(120);
  const q = sel => d.querySelector('#vagt ' + sel), alle = sel => [...d.querySelectorAll('#vagt ' + sel)];
  const fl = alle('.vg-fliser > *');
  tjek('Klik, Angreb: i går åbner dagen, og "i dag hidtil" har sit eget mål', qs(fl[0].querySelector('.sflise-maal')).get('dag') === '2026-11-03' && fl[0].matches('div.sflise.sflise-to') && qs(fl[0].querySelector('.sflise-under-maal[data-dyk]')).get('dag') === '2026-11-03' && fl[0].querySelector('.sflise-under').textContent === 'i dag hidtil: 58', fl[0].outerHTML.slice(0, 260));
  tjek('Klik, Angreb: 7 og 30 dage åbner perioden', qs(fl[1]).get('periode') === '7' && qs(fl[2]).get('periode') === '30', fl[1].getAttribute('data-dyk'));
  tjek('Klik, Angreb: Snusere ruller til Hvad de ledte efter', fl[3].getAttribute('data-rul') === 'vg-forsoeg' && fl[3].querySelector('.sflise-tal').textContent === '12' && fl[3].getAttribute('aria-label') === 'Snusere, der intet fandt (7 dage): 12. Gå til listen.', fl[3].outerHTML.slice(0, 160));
  await klik(s, fl[3], 10);
  tjek('Klik, Angreb: rulningen flytter fokus til overskriften og er intet trin', d.activeElement.id === 'vg-forsoeg-h' && w.location.hash === zone, d.activeElement.tagName);
  const nul = side(zone, DYK({ vaern_cache: vaernUd({ i_gaar: 0, i_dag_hidtil: 0, hele7: 0, hele30: 0, forsoeg: { i7: 0, kategorier: [] } }), vaern_oversigt: vaernUd({ i_gaar: 0, i_dag_hidtil: 0, hele7: 0, hele30: 0, forsoeg: { i7: 0, kategorier: [] } }), koe_prioritet: null, dyk: dykFraVaern(vaernUd({ i_gaar: 0, i_dag_hidtil: 0, hele7: 0, hele30: 0, forsoeg: { i7: 0, kategorier: [] } })) }));
  await sov(120);
  tjek('Klik, Angreb: fliser med 0 er ikke klikbare', !nul.d.querySelector('.vg-fliser [data-dyk], .vg-fliser [data-rul]'), nul.d.querySelector('.vg-fliser').innerHTML.slice(0, 200));
  const ford = alle('.vg-fordeling [data-dyk]').map(e => [e.textContent, qs(e).get('handling'), qs(e).get('dag')]);
  tjek('Klik, Angreb: "heraf" i går: blokeret og udfordret med dagen; 0 er tekst', JSON.stringify(ford.slice(0, 2)) === '[["5 blokeret","blokeret","2026-11-03"],["1 udfordret","udfordret","2026-11-03"]]' && q('.vg-fordeling li').textContent === 'I går: heraf 5 blokeret · 1 udfordret · 0 lokket ind i labyrinten', JSON.stringify(ford) + q('.vg-fordeling li').textContent);
  tjek('Klik, Angreb: "heraf" 30 dage: uden dag, med andet og fælde-linjen', ford.slice(2).map(x => x[1]).join() === 'blokeret,labyrint,andet,faelder' && ford.slice(2).every(x => !x[2]), JSON.stringify(ford.slice(2)));
  const svg = q('svg.vg-kort'), ringe = [...svg.querySelectorAll('circle.vg-land')], ruder = [...svg.querySelectorAll('path.vg-colo')];
  tjek('Klik, kortet: ét Tab-stop, ringe og ruder åbner land og datacenter', svg.getAttribute('role') === 'group' && svg.querySelectorAll('[tabindex="0"]').length === 1 && qs(ringe[0]).get('land') === 'PL' && qs(ruder[0]).get('colo') === 'WAW' && !d.querySelector('.vg-kortramme').hasAttribute('tabindex'), svg.querySelectorAll('[tabindex="0"]').length + ' ' + d.querySelector('.vg-kortramme').outerHTML.slice(0, 80));
  tjek('Klik, kortet: alle lande med en plads står som mærker, ikke kun top 15', ringe.length === 44, String(ringe.length));
  tjek('Klik, kortet: buen åbner land og datacenter', qs(svg.querySelector('path.vg-bue[data-dyk]')).has('land') && qs(svg.querySelector('path.vg-bue[data-dyk]')).has('colo'));
  const lag = [...svg.children].filter(x => x.tagName === 'g'), iLag = sel => lag.findIndex(g => g.querySelector(sel));
  tjek('Klik, kortet: klikfladerne ligger under alle mærker', iLag('.dyk-hit-bue') < iLag('circle.dyk-hit') && iLag('circle.dyk-hit') < iLag('.vg-bue:not(.dyk-hit)') && iLag('.vg-bue:not(.dyk-hit)') < iLag('.vg-land') && iLag('.vg-land') < iLag('.vg-colo'), JSON.stringify(lag.map(g => g.firstElementChild?.getAttribute('class'))));
  const hit = svg.querySelector('circle.dyk-hit');
  tjek('Klik, kortet: en klikflade er mindst 24 px ved 600 px bredde', 2 * Number(hit.getAttribute('r')) * 600 / 1000 >= 24, hit.getAttribute('r'));
  tjek('Klik, kortet: klikfladen er ingen tastaturstop', !svg.querySelector('.dyk-hit[tabindex]'));
  const leg = alle('.vg-legende li').map(l => l.textContent);
  tjek('Klik, legenden: T1, ukendt og UDI nævnes, og buerne er forklaret', leg.includes('Uden plads på kortet: Tor-netværket, Ukendt land, UDI. De står i listerne.') && leg.includes('Buerne er de 2 største af 212.'), leg.join(' | '));
  const lande = alle('.vg-tre > div')[0];
  tjek('Klik, listen: de første 5 fremme, resten bag "Vis top 20 (46)", T1 med', lande.querySelector('.vg-liste').children.length === 5 && lande.querySelector('.dyk-flere summary').textContent === 'Vis top 20 (46)' && lande.querySelector('.dyk-flere').textContent.includes('Tor-netværket'), lande.querySelector('.dyk-flere summary')?.textContent);
  tjek('Klik, listen: UDI står i Afvist i, selv om den ikke kan stå på kortet', alle('.vg-tre > div')[2].textContent.includes('UDI'));
  lande.querySelector('.dyk-flere').open = true;
  s.w.hmRamme.udsend('hentekoe', {});
  const dyk0 = q('svg.dyk-soejler'), soejler = [...dyk0.querySelectorAll('[data-dyk]')];
  tjek('Klik, søjlerne: dage med tal er mærker, dagen med 0 er ikke, ét Tab-stop', soejler.length === 29 && dyk0.getAttribute('role') === 'group' && dyk0.querySelectorAll('[tabindex="0"]').length === 1 && qs(soejler[0]).get('dag') === dage[0].dag && !d.querySelector('.vg-soejler-rul').hasAttribute('tabindex'), soejler.length + ' ' + dyk0.querySelectorAll('[tabindex="0"]').length);
  const bredde = [...w.hmTegn.ark.cssRules].find(r => r.selectorText === '.' + [...q('.dyk-diagram').classList].find(c => c.startsWith('vg-t')));
  tjek('Klik, søjlerne: mindst 24 px pr. dag (bredden står som regel)', bredde && bredde.cssText.includes('min-width') && /30 \* 24px/.test(bredde.cssText), bredde && bredde.cssText);
  const f0 = dyk0.querySelector('[tabindex="0"]');
  f0.focus();
  f0.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  tjek('Klik, søjlerne: piletaster flytter Tab-stoppet', d.activeElement !== f0 && d.activeElement.getAttribute('tabindex') === '0' && f0.getAttribute('tabindex') === '-1' && dyk0.querySelectorAll('[tabindex="0"]').length === 1);
  const ring = svg.querySelector('[tabindex="0"]');
  ring.focus();
  const besoegt = new Set();
  for (let i = 0; i < 60; i++) { d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); besoegt.add(d.activeElement); }
  tjek('Klik, kortet: piletasterne går gennem mærkerne og aldrig klikfladerne', ![...besoegt].some(e => e.matches('.dyk-hit')) && [...besoegt].some(e => e.matches('.vg-colo')) && [...besoegt].some(e => e.matches('.vg-land')), [...besoegt].filter(e => e.matches('.dyk-hit')).length + ' flader');
  const top = alle('.vg-tavle-top [data-dyk]');
  tjek('Klik, "i alt" er perioden selv og fører ingen steder hen, "flest" åbner den travleste dag', top.length === 1 && qs(top[0]).get('dag') === dage[29].dag && !q('.vg-tavle-top b').closest('[data-dyk]'), top.map(e => e.getAttribute('data-dyk')).join(' | '));
  const tabel = q('.vg-tal table'), rk = [...tabel.querySelectorAll('tbody tr')];
  tjek('Klik, "Vis tallene": dag og tal åbner dagen, 0 er tekst, trafik er tekst', rk.length === 30 && qs(rk[0].querySelector('th [data-dyk]')).get('dag') === dage[29].dag && qs(rk[0].querySelector('td [data-dyk]')).get('dag') === dage[29].dag && !rk[26].querySelector('[data-dyk]') && !rk[0].children[2].querySelector('button'), rk[26].innerHTML.slice(0, 120));
  tjek('Søjler: "Vis tallene": talkolonnerne har streg og fast bredde, også i overskriften', [...tabel.querySelectorAll('thead th.tal-kol')].length === 2 && rk[0].querySelectorAll('td.tal-kol').length === 2 && /\.vg-tabel \.tal-kol \{[^}]*width: calc[^}]*border-left: 1px solid var\(--border\)/.test(udenKommentarer(ui('assets/vagt.css'))));
  const regel = alle('.vg-regel')[0], sti = regel.querySelector('code').closest('[data-dyk]');
  tjek('Klik, regelkortet: stien åbner regel + sti (rå værdi overlever adressen)', qs(sti).get('regel') === REACT && qs(sti).get('sti') === '/wp-config%2ephp', sti.getAttribute('data-dyk'));
  const lk = [...regel.querySelectorAll('.vg-regel-l')][1].querySelectorAll('[data-dyk]');
  tjek('Klik, regelkortet: landene åbner regel + land, T1 i klarsprog', lk.length === 2 && qs(lk[0]).get('land') === 'PL' && qs(lk[0]).get('regel') === REACT && qs(lk[1]).get('land') === 'T1' && lk[1].textContent === 'Tor-netværket', [...lk].map(e => e.textContent).join());
  const nyK = alle('.vg-regel')[1];
  tjek('Klik, regelkort set kun i dag: "i dag hidtil", og kortet åbner dagen i dag', nyK.querySelector('.vg-regel-n span').textContent === 'i dag hidtil: 3' && qs(nyK.querySelector('.vg-regel-aabn')).get('dag') === '2026-11-03' && nyK.querySelector('.vg-regel-aabn').getAttribute('aria-label').endsWith('3 i dag hidtil'), nyK.textContent);
  const fp = alle('.vg-protokol li')[0], fb = fp.querySelector('h3 [data-dyk]');
  tjek('Klik, Hvad de ledte efter: kategorien åbner forsøget på 7 dage', qs(fb).get('forsoeg') === 'wordpress' && qs(fb).get('periode') === '7' && fb.textContent === 'WordPress', fb.getAttribute('data-dyk'));
  const fs = [...fp.querySelectorAll('.vg-p-stier [data-dyk]')];
  tjek('Klik, Hvad de ledte efter: stierne åbner forsøget på 7 dage', fs.length === 2 && qs(fs[0]).get('forsoeg') === '/wp-login.php' && qs(fs[1]).get('forsoeg') === '[hemmeligheder]' && qs(fs[0]).get('periode') === '7', fs.map(e => e.getAttribute('data-dyk')).join(' | '));
  tjek('Klik, Angreb: ingen style= i det tegnede, heller ikke på protokollen', !d.getElementById('vagt').innerHTML.includes('style=') && fp.querySelector('i').className.startsWith('vg-t'), fp.querySelector('i').outerHTML);
  const r0 = q('#vg-seneste tbody tr'), bs = [...r0.querySelectorAll('[data-dyk]')].map(qs);
  tjek('Klik, "De seneste": tid, regel, land, sti, datacenter og metode er mål', bs.length === 6 && bs[0].get('dag') === '2026-11-03' && bs[1].get('regel') === 'R' && bs[2].get('land') === 'US' && bs[3].get('sti') === '/' && bs[4].get('colo') === 'EWR' && bs[5].get('metode') === 'GET', bs.join(' | '));
  const sam = side('#vaernet?samlet=1', DYK({ vaern_samlet_cache: { domaener: 2, med_tal: 2, valgte: [], vaern: data } }));
  await sov(120);
  const dc = sam.d.querySelector('#vg-seneste tbody td [data-gaa]');
  tjek('Klik, "De seneste" samlet: domænet åbner domænets Angreb; ukendt domæne er tekst', dc && dc.getAttribute('data-gaa') === 'vaernet?zone=z1&navn=wi24rd.com' && sam.d.querySelectorAll('#vg-seneste tbody tr')[1].children[1].querySelectorAll('button').length <= 1, (dc && dc.outerHTML.slice(0, 120)) + ' ' + sam.w.location.hash + sam.d.getElementById('vagt').textContent.slice(0, 200));
  tjek('Klik, samlet: målene har samlet=1, og i går-flisen åbner dagen', sam.d.querySelector('.sflise-to .sflise-maal').getAttribute('data-dyk') === 'samlet=1&dag=2026-11-03', sam.d.querySelector('.sflise-to .sflise-maal').getAttribute('data-dyk'));
  tjek('Klik, ingen data-dyk uden værdi og ingen med "undefined"', ![...d.querySelectorAll('#vagt [data-dyk]')].some(e => /undefined|=null/.test(e.getAttribute('data-dyk'))));
}

// Dyk: det nye.
{
  const dag = d => ({ ...d });
  const s = side('#dyk?' + dykQ({ land: 'PL' }), DYK({ dyk: a => dykSvar({ top: { ...dykSvar().top, regel: [{ v: REACT, n: 150, art: 'angreb' }, { v: 'min-regel: max 100 kald pr. minut', n: 4, art: 'egen' }, { v: 'botFight', n: 48, art: 'rutine' }] }, antal: { ...dykSvar().antal, land: 30, colo: 25 }, buer_i_alt: 90, regler: [{ navn: 'min-regel: max 100 kald pr. minut', produkt: '', type: '', cve: null, art: 'egen', h30: 4, h7: 0, idag: 0, faelder30: 0, foerst: '', sidst: '', stier: [], lande: [] }] }) })), { d, w } = s;
  await sov(100);
  const regler = d.querySelector('#vagt .vg-regel');
  tjek('Q3.5 egne regler står med kort navn på regelkortet', regler.querySelector('.vg-produkt').textContent === 'Din egen regel »min-regel«', regler.textContent);
  const hdag = d.querySelector('.sflise-to .sflise-under-maal[data-dyk]');
  tjek('Klik, dyk: "i dag hidtil" åbner dagen i dag', qs(hdag).get('dag') === '2026-11-04' && qs(hdag).get('land') === 'PL', hdag.getAttribute('data-dyk'));
  const legende = [...d.querySelectorAll('.vg-legende li')].map(l => l.textContent);
  tjek('Klik, dyk: legenden siger, hvad kortet ikke viser', legende.some(t => t.startsWith('Uden plads på kortet: Tor-netværket')) && legende.includes('+ 22 lande med få angreb står ikke på kortet.') && legende.includes('+ 23 datacentre med få angreb står ikke på kortet.') && legende.includes('Buerne er de 2 største af 90.'), legende.join(' | '));
  const dato = [...d.querySelectorAll('.dyk-dato')];
  tjek('Q3.7 først og sidst set står hver for sig og kan ombrydes', dato.length === 2 && dato[0].querySelector('span').textContent === 'Først set' && /\.dyk-dato \{[^}]*flex-wrap: wrap/.test(ui('assets/vagt.css')) && /\.dyk-dato \.link \{[^}]*white-space: nowrap/.test(ui('assets/vagt.css')));
  tjek('Klik, dyk: søjlerne ruller i deres egen ramme', d.querySelector('#vagt .vg-soejler-rul .dyk-diagram'));
  const an = side('#dyk?' + dykQ({ fra: '2026-10-27', til: '2026-11-02', slags: 'angreb' }), DYK());
  await sov(80);
  tjek('Q3.4 Kun angreb hedder "Angreb", ikke "Afvist"', an.d.querySelector('.sflise[aria-current]').textContent.startsWith('Angreb 27. oktober – 2. november198'), an.d.querySelector('.sflise[aria-current]').textContent);
  tjek('Q3.4 adressen fra Overblik giver et spænd og kun angreb', sidsteDyk(an).periode.spaend.til === '2026-11-02' && sidsteDyk(an).slags === 'angreb', JSON.stringify(sidsteDyk(an)));
  const sam = side('#overblik', DYK({ dyk: () => dykSvar({ enkelte: [{ t: '2026-11-03T21:00:00Z', regel: REACT, cve: null, land: 'PL', sti: '/', colo: 'WAW', metode: 'POST', domaene: 'wi24rd.com' }, { t: '2026-11-03T20:00:00Z', regel: REACT, cve: null, land: 'PL', sti: '/', colo: 'WAW', metode: 'POST', domaene: 'ukendt.wi24rd.com' }] }) }));
  await sov(80);
  sam.w.hmRamme.gaaTil('dyk', 'samlet=1&land=PL');
  await sov(100);
  const dk = sam.d.querySelector('#vg-seneste table tbody td:nth-child(2) [data-dyk]');
  tjek('Klik, dyk samlet: domænet åbner samme filter på det domæne; ukendt domæne er tekst', dk && qs(dk).get('zone') === 'z1' && qs(dk).get('land') === 'PL' && !qs(dk).has('samlet') && !sam.d.querySelectorAll('#vg-seneste table tbody tr')[1].children[1].querySelector('button'), dk && dk.getAttribute('data-dyk'));
}

// Indstillinger: chippen, Pr. domæne, Historik og Domæner med tal.
{
  const svar = x => DYK({ data_status: { bytes: 8e6, foerste: '2026-10-04', sidste: '2026-11-03', domaener: 3 }, zones_cache: { zoner: OVERBLIK, hentet: NU_ISO }, ...x });
  const s = side('#indstillinger', svar()), { d, w } = s;
  await sov(100);
  const chip = d.getElementById('forb-chip'), hist = d.getElementById('data-historik'), dom = d.getElementById('data-domaener');
  tjek('Klik, Indstillinger: chippen går til Overblik', chip.getAttribute('data-gaa') === 'overblik' && !chip.disabled && chip.getAttribute('aria-label').endsWith('Åbn.'), chip.outerHTML.slice(0, 140));
  tjek('Klik, Indstillinger: Historik åbner det samlede dyk over hele historikken', hist.getAttribute('data-dyk') === 'samlet=1&periode=alt' && !hist.disabled, hist.outerHTML.slice(0, 140));
  tjek('Klik, Indstillinger: Domæner med tal går til Overblik', dom.getAttribute('data-gaa') === 'overblik' && !dom.disabled, dom.outerHTML.slice(0, 140));
  const pd = d.querySelector('#pr-domaene-liste [data-gaa]');
  tjek('Klik, Indstillinger: domænet under Pr. domæne åbner dets Angreb', pd.getAttribute('data-gaa').startsWith('vaernet?zone=') && pd.getAttribute('aria-label').startsWith('Åbn Angreb for'), pd.outerHTML.slice(0, 140));
  w.hmRamme.tilstand.sat = false;
  w.hmRamme.udsend('token', false);
  tjek('Klik, Indstillinger: glemmes nøglen, mister chippen både mål og aria-label', chip.disabled && !chip.hasAttribute('data-gaa') && !chip.hasAttribute('aria-label'), chip.outerHTML.slice(0, 120));
  const tom = side('#indstillinger', svar({ token_status: { sat: false }, data_status: { bytes: 0, foerste: null, sidste: null, domaener: 0 } }));
  await sov(100);
  const c2 = tom.d.getElementById('forb-chip'), h2 = tom.d.getElementById('data-historik'), d2 = tom.d.getElementById('data-domaener');
  tjek('Klik, Indstillinger: uden data er knapperne slået fra og har intet mål', c2.disabled && h2.disabled && d2.disabled && !c2.hasAttribute('data-gaa') && !h2.hasAttribute('data-dyk') && !d2.hasAttribute('data-gaa') && !c2.hasAttribute('aria-label'), c2.outerHTML.slice(0, 120));
  tjek('Klik, CSS: en slået-fra knap har hverken pointer eller hover', /button\.chip-knap:disabled \{ cursor: default; \}/.test(ui('assets/app.css')) && /button\.chip-knap:hover:not\(:disabled\)/.test(ui('assets/app.css')) && /\.felt-knap:hover:not\(:disabled\)/.test(ui('assets/app.css')));
}

// Menulinjen og CSS'en.
{
  const agent = fs.readFileSync(path.join(repo, 'src-tauri/src/agent.rs'), 'utf8'), lib = fs.readFileSync(path.join(repo, 'src-tauri/src/lib.rs'), 'utf8');
  tjek('Klik, menulinjen: statuslinjen er slået til', /MenuItem::with_id\(app, STATUS, &tekst, true,/.test(agent) && /pub const STATUS/.test(agent));
  tjek('Q3.2 "Først set" over hele historikken for ét domæne og for det samlede', (lib.match(/ud\.lister\.med_historik\(&lager\.fw_datoer\(/g) || []).length === 2);
  tjek('Klik, menulinjen: statuslinjen åbner vinduet på Overblik', /agent::STATUS => \{\s*let _ = aabn_vindue\(app\);\s*let _ = app\.emit\("visning", "overblik"\);/.test(lib));
  const app = udenKommentarer(ui('assets/app.css'));
  tjek('Klik, rækker og sidebjælke har pointer; et slået-fra punkt har ikke', /\.tabel tbody tr:not\(\.gruppe\) \{ cursor: pointer; \}/.test(ui('assets/kit2/kit.css')) && /\.cb\[disabled\], \.cb\[aria-disabled="true"\] \{[^}]*cursor: default/.test(ui('assets/kit2/kit.css')));
}

// Logoet.
{
  const png = f => { const b = fs.readFileSync(path.join(repo, f)); return { b, w: b.readUInt32BE(16), h: b.readUInt32BE(20), farve: b[25], n: b.length }; };
  const kilde = png('design/brand/hm-ravne-puls.png');
  tjek('L kilden ligger i design/brand uden mellemrum', kilde.w === 1254 && kilde.h === 1254 && !fs.existsSync(path.join(repo, 'White raven duo heartbeat logo.png')));
  const html = ui('index.html'), app = ui('assets/app.css');
  tjek('L de gamle ravne er væk (ravne.svg, inline-SVG, flise-gradient)', !fs.existsSync(path.join(repo, 'ui/assets/ravne.svg')) && !/id="ravn|#ravne|flise-fyld|flise-felt/.test(html) && !/flise-felt|\.ravne|svg \.gren/.test(app));
  for (const s of [38, 56, 76, 114, 168]) { const p = png(`ui/assets/flise-${s}.png`); tjek(`L flisen ${s} px: kvadratisk RGBA og lille`, p.w === s && p.h === s && p.farve === 6 && p.n < 40000, `${p.w}×${p.h} ${p.n} B`); }
  tjek('L titellinjen: ravnemærket er programmets eget (maske af hm-ravne.png i kittets accent på titellinjen), ingen <img> i titellinjen', /<span class="mrk-maske hm-mrk" aria-hidden="true"><\/span>/.test(html) && !/<header class="titel"[\s\S]*?<img[\s\S]*?<\/header>/.test(html) && /\.titel \.hm-mrk \{[^}]*mask-image: url\(hm-ravne\.png\)/.test(app) && /\.mrk-maske \{[^}]*background: var\(--accent-on-rail\)/.test(ui('assets/kit2/kit.css')));
  const m = png('ui/assets/hm-ravne.png');
  tjek('L masken: gråtone + alfa og lille', m.farve === 4 && m.n < 30000, `${m.farve} ${m.n} B`);
  tjek('L opsætningen: masken med token, både lys og mørk', /\.tom-ravn \{[^}]*background: var\(--text\);[^}]*-webkit-mask: url\(hm-ravne\.png\)[^}]*mask: url\(hm-ravne\.png\)/.test(app));
  const ikon = png('design/brand/hm-app-ikon.png'), m1 = png('src-tauri/icons/menulinje.png'), i512 = png('src-tauri/icons/icon.png');
  tjek('L app-ikonet: 1024-kilde og ikonsæt fra den', ikon.w === 1024 && ikon.h === 1024 && i512.w === 512 && png('src-tauri/icons/32x32.png').w === 32 && png('src-tauri/icons/128x128@2x.png').w === 256);
  tjek('L app-ikonet: macOS-ikonsættet har Apples ti filer (16–512 og @2x), og icon.icns er lavet af det', fs.readdirSync(path.join(repo, 'src-tauri/icons/hm.iconset')).filter(f => /^icon_(16|32|128|256|512)x\1(@2x)?\.png$/.test(f)).length === 10 && png('src-tauri/icons/hm.iconset/icon_512x512@2x.png').w === 1024 && fs.statSync(path.join(repo, 'src-tauri/icons/icon.icns')).size > 50000);
  tjek('L menulinjen: RGBA (include_image!), 36 px høj, beskåret tæt', m1.h === 36 && m1.w <= 50 && m1.farve === 6, `${m1.w}×${m1.h}`);
  tjek('L intet nyt i CSP eller værter', /img-src 'self' data:/.test(fs.readFileSync(path.join(repo, 'src-tauri/tauri.conf.json'), 'utf8')));
}

// ── ──
// Startrækkefølgen: defer-scripts kører ved readyState 'interactive'. Rammen kører før visningerne, som kommer med en forsinkelse.
{
  const forsinket = async (hash, svar, vent, ms) => {
    let faerdig = null, tilstand = 'interactive', aaben = false;
    const foer = w => {
      Object.defineProperty(w.document, 'readyState', { configurable: true, get: () => tilstand });
      // jsdom fyrer sit eget DOMContentLoaded straks; i en browser kommer det først efter det sidste defer-script.
      w.document.addEventListener('DOMContentLoaded', e => { if (!aaben) e.stopImmediatePropagation(); }, true);
    };
    const s = side(hash, svar, 'da', 'windows', foer, (w, scripts, koer) => {
      faerdig = (async () => {
        const i = scripts.indexOf('assets/ramme.js');
        scripts.slice(0, i + 1).forEach(koer);
        for (const x of scripts.slice(i + 1)) { await sov(vent()); koer(x); }
        aaben = true;
        w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
        tilstand = 'complete';
      })();
    });
    await faerdig;
    await sov(ms);
    return s;
  };
  let hele = 0, vist = '';
  for (let i = 0; i < 20; i++) {
    const s = await forsinket('#overblik', DYK(), () => Math.random() * 6, 40), n = s.d.querySelectorAll('#overblik-raekker tr').length, gange = s.kald.filter(k => k[0] === 'token_status').length;
    if (n === 3 && synlige(s.d).join() === 'overblik' && gange === 1) hele++; else vist = `${n} rækker, ${synlige(s.d).join()}, token_status ${gange}`;
  }
  tjek('F1 start: visningerne kommer forsinket efter rammen, og Overblik tegnes alligevel (20 af 20, startet præcis én gang)', hele === 20, `${hele} af 20: ${vist}`);
  const a = await forsinket('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null }), () => 3, 120);
  tjek('F1 start: også Angreb med domænevælgeren', !bandZone(a.d).hidden && a.d.querySelector('#vagt .vg-regel'), a.d.getElementById('vagt').innerHTML.slice(0, 80));
  const k = side('#overblik', DYK(), 'da', 'windows', w => {
    Object.defineProperty(w.document, 'readyState', { configurable: true, get: () => 'complete' });
    w.document.addEventListener('DOMContentLoaded', e => e.stopImmediatePropagation(), true); // det er kommet og gået, før scriptet kører
  });
  await sov(60);
  tjek('F1 start: er siden allerede færdig, starter rammen selv', k.d.querySelectorAll('#overblik-raekker tr').length === 3);
}

// Domænenavne: aldrig brud midt i et ord.
{
  const LANGT = 'et-meget-langt-domaenenavn-eksempel.wi24rd.com', rk = [raekke('z1', 'xray.wi24rd.com', 'roed', { sidst_hentet: NU_ISO, angreb_i_gaar: 3, angreb_fordeling: { blokeret: 3 } }), raekke('z2', LANGT, 'gul', { sidst_hentet: NU_ISO, angreb_i_gaar: 2, angreb_fordeling: { blokeret: 2 } })];
  const svar = x => DYK({ overblik: rk, siden_sidst: { vis: false, nye: [], raekker: rk }, siden_sidst_set: null, zones_cache: { zoner: rk, hentet: NU_ISO }, ...x });
  const css = udenKommentarer(ui('assets/app.css'));
  tjek('F2 CSS: .domaene står på én linje og afskæres med …', /\.domaene \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap/.test(css));
  tjek('F2 CSS: grænsen i Overblik er 24 tegn, og kolonnen har kun plads til navnet', /\.tabel \.domaene \{ max-width: 24ch; \}/.test(css) && /#overblik-tabel tbody th \{ width: 1%;/.test(css));
  tjek('F2 CSS: domænenavne må ikke brydes vilkårligt', !/\.tabel tbody th \{[^}]*overflow-wrap/.test(css) && !/\.hm-siden b \{[^}]*overflow-wrap/.test(css) && /\.dom-navn \{[^}]*white-space: nowrap/.test(css));
  const o = side('#overblik', svar());
  await sov(80);
  const th = [...o.d.querySelectorAll('#overblik-raekker th')], sp = th[1].querySelector('.domaene');
  tjek('F2 Overblik: navnet har fuldt navn i title og står i rækkehovedet', sp.textContent === LANGT && sp.title === LANGT && th[1].getAttribute('scope') === 'row' && th[1].textContent === LANGT, th[1].outerHTML.slice(0, 200));
  o.emit('hentekoe', { zone: 'z2', navn: LANGT, doegn_faerdige: 1, doegn_i_alt: 9, zoner_faerdige: 0, zoner_i_alt: 2, zoner_fejl: 0, tilstand: 'henter' });
  await sov(2100);
  const th2 = [...o.d.querySelectorAll('#overblik-raekker th')][1];
  tjek('F2 Overblik: "henter …" står stadig ved navnet i rækkehovedet', th2.querySelector('.raekke-henter') && th2.getAttribute('scope') === 'row' && th2.textContent === `${LANGT}henter …`, th2.textContent);
  const si = side('#siden-sidst', svar());
  await sov(100);
  const kort = [...si.d.querySelectorAll('.hm-siden-aabn')][1];
  tjek('F2 Siden sidst: navnet er .domaene, knappen har fuldt navn i aria-label og title', kort.querySelector('b.domaene').title === LANGT && kort.getAttribute('aria-label').includes(LANGT) && kort.title.startsWith(LANGT), kort.outerHTML.slice(0, 200));
  const ind = side('#indstillinger', svar({ data_status: { bytes: 1, foerste: '2026-10-04', sidste: '2026-11-03', domaener: 2 } }));
  await sov(100);
  const pd = [...ind.d.querySelectorAll('#pr-domaene-liste [data-gaa]')].find(b => b.textContent === LANGT);
  tjek('F2 Pr. domæne: navnet er .domaene, knappen har fuldt navn i aria-label', pd && pd.querySelector('.domaene').title === LANGT && pd.getAttribute('aria-label').includes(LANGT), pd && pd.outerHTML.slice(0, 200));
  const dy = side('#dyk?' + dykQ({ land: 'PL' }), DYK({ dyk: () => dykSvar({ domaener: [{ zone: 'z2', navn: LANGT, n: 92 }] }) }));
  await sov(100);
  const an = dy.d.querySelector('.dyk-andre .domaene');
  tjek('F2 dyk "andre domæner": navnet er .domaene med fuldt navn', an && an.title === LANGT && an.closest('button').getAttribute('aria-label').includes(LANGT), an && an.outerHTML);
  tjek('F2 dyk: andre lister er ikke domæner', !dy.d.querySelector('.dyk-lister .domaene'));
}

// Stier: brud kun efter "/".
{
  const STI = '/wp-content/plugins/a%2eb/x.php', s = side('#overblik', DYK());
  await sov(60);
  const V = s.w.hmTegn, c = V.sti(STI);
  tjek('F3 V.sti: teksten er uændret, med <wbr> efter hver "/"', c.tagName === 'CODE' && c.textContent === STI && c.querySelectorAll('wbr').length === 4 && [...c.querySelectorAll('.sti-led')].map(n => n.textContent).join('|') === '/|wp-content/|plugins/|a%2eb/|x.php', c.innerHTML);
  tjek('F3 V.sti: sti uden "/" og med slutstreg giver intet <wbr> til sidst', V.sti('[hemmeligheder]').querySelectorAll('wbr').length === 0 && V.sti('/a/').lastChild.tagName !== 'WBR' && V.sti('/').textContent === '/', V.sti('/a/').innerHTML);
  const langt = V.sti('/' + 'a'.repeat(41) + '/b');
  tjek('F3 V.sti: et led over 40 tegn må brydes, de andre står samlet', langt.textContent === '/' + 'a'.repeat(41) + '/b' && langt.querySelectorAll('.sti-led').length === 2 && V.sti('/' + 'a'.repeat(39)).querySelectorAll('.sti-led').length === 2, langt.innerHTML);
  const ond = V.sti('/<b>x</b>/"y"');
  tjek('F3 V.sti: fremmede tegn står som tekst', !ond.querySelector('b') && ond.textContent === '/<b>x</b>/"y"', ond.innerHTML);
  const css = udenKommentarer(ui('assets/vagt.css'));
  tjek('F3 CSS: stier brydes ikke midt i ord', /\.vg code \{[^}]*overflow-wrap: break-word;[^}]*word-break: normal/.test(css) && !/\.vg code \{[^}]*anywhere/.test(css) && /\.sti-led \{ white-space: nowrap; \}/.test(css));
  tjek('F3 CSS: regelkortets stil på overskrifter rammer ikke stiens led', /\.vg-regel-l > span/.test(css));
  const kat = [{ id: 'wordpress', n: 12, stier: [{ sti: STI, n: 9 }] }];
  const data = vaernUd({ h_forsoeg: { i7: 12, kategorier: kat }, h_regler: [kortRegel({ navn: REACT, produkt: 'React', type: 'RCE', cve: null, n7: 1, n30: 2, foerst: '2026-10-05', sidst: '2026-11-02', stier: [{ sti: STI, n: 3 }], lande: [] })], seneste: [{ t: '2026-11-03T05:00:00Z', regel: 'R', cve: null, land: 'US', sti: STI, colo: 'EWR', metode: 'GET' }] });
  const a = side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: data, vaern_oversigt: data, koe_prioritet: null, dyk: dykFraVaern(data) }));
  await sov(120);
  const brud = sel => { const e = a.d.querySelector(sel); return e && e.textContent === STI && e.querySelectorAll('wbr').length === 4; };
  tjek('F3 Angreb: "De seneste" bryder efter "/"', brud('#vg-seneste tbody code'));
  tjek('F3 Angreb: regelkortet bryder efter "/"', brud('.vg-regel-l code'));
  tjek('F3 Angreb: "Hvad de ledte efter" bryder efter "/"', brud('.vg-p-stier code'));
  const dy = side('#dyk?' + dykQ({ land: 'PL' }), DYK({ dyk: () => dykSvar({ top: { ...dykSvar().top, sti: [{ v: STI, n: 4 }] }, enkelte: [{ t: '2026-11-03T21:00:00Z', regel: REACT, cve: null, land: 'PL', sti: STI, colo: 'WAW', metode: 'POST' }] }) }));
  await sov(100);
  const liste = dy.d.querySelector('.dyk-lister code.vg-l-navn'), tabel = dy.d.querySelector('#vagt table code');
  tjek('F3 dyk: listen og "De seneste" bryder efter "/", og filteret er den rå sti', liste.querySelectorAll('wbr').length === 4 && tabel.querySelectorAll('wbr').length === 4 && new URLSearchParams(liste.closest('[data-dyk]').getAttribute('data-dyk')).get('sti') === STI, liste.outerHTML);
}

// ── Robotter og Login ──
{
  const s = side('#robotter?zone=z1&navn=wi24rd.com', DYK(VIS)), en = side('#robotter?zone=z1&navn=wi24rd.com', DYK(VIS), 'en');
  await sov(80);
  const { d } = s, q = x => d.querySelector('#visning-robotter ' + x) || d.querySelector('#baand ' + x), qa = x => [...d.querySelectorAll('#visning-robotter ' + x), ...d.querySelectorAll('#baand ' + x)];
  tjek('V Robotter: visningen står, og kaldet har zonen og 7 dage', synlige(d).join() === 'robotter' && s.kald.some(k => k[0] === 'robotter' && k[1].omfang.zone === 'z1' && k[1].periode === 'd7'));
  const maal = t => { const e = qa('.sflise').find(x => x.textContent.includes(t)); return new URLSearchParams((e && e.dataset.dyk) || ''); };
  tjek('V Robotter: fliserne åbner dyk med samme periode', maal('Besøg fra kendte').get('robot') === 'alle' && maal('Besøg fra kendte').get('periode') === '7' && maal('Udklædte').get('robot') === 'udklaedt' && maal('Stoppet ved Edge').get('robot') === 'stoppet' && maal('Lokket ind').get('robot') === 'labyrint');
  const andel = qa('.sflise').find(x => x.textContent.includes('Andel af al trafik'));
  tjek('V Robotter: andelen er ikke klikbar (ingen rækker bag)', andel.tagName === 'DIV' && !andel.dataset.dyk && andel.querySelector('.sflise-tal').textContent === '7,4 %', andel.outerHTML);
  const kort = qa('.gruppe-kort');
  tjek('V Robotter: syv grupper med note, og hver åbner sin robotgruppe', kort.length === 7 && kort.every(k => k.querySelector('.konsekvens').textContent.length > 10) && new URLSearchParams(kort[0].dataset.dyk).get('robotgruppe') === 'ai-traening', String(kort.length));
  const noter = Object.values(s.w.hmSprog.T.robotGrupper).slice(0, 6).map(g => g[2]);
  tjek('V J1 konsekvensnoterne siger "kan" på dansk og "may" på engelsk', noter.every(t => /\bkan\b/.test(t)) && Object.values(en.w.hmSprog.T.robotGrupper).slice(0, 6).every(g => /\bmay\b/.test(g[2])), noter.join(' | '));
  const lister = qa('.vg-tre .dyk-l').map(b => new URLSearchParams(b.dataset.dyk));
  tjek('V Robotter: lister åbner robot, side og slags', lister.some(p => p.get('robot') === 'Googlebot') && lister.some(p => p.get('robot') === 'alle' && p.get('sti') === '/priser/') && lister.some(p => p.get('robot') === 'stoppet:GPTBot') && lister.some(p => p.get('robot') === 'labyrint:ClaudeBot') && lister.some(p => p.get('robot') === 'udklaedt:Googlebot') && lister.some(p => p.get('robot') === 'uverificeret:FooBot'));
  const tekst = q('.vg-tre').textContent;
  tjek('V Robotter: kategorinavne står i klarsprog', tekst.includes('Verificeret (AI Crawler)') && tekst.includes('Ukendt robot eller browser') && en.d.querySelector('#visning-robotter .vg-tre').textContent.includes('AI assistant in a browser'), tekst.slice(0, 200));
  const T = s.w.hmSprog.T, E = en.w.hmSprog.T, B = id => [s.w.hmSprog.bog(id), en.w.hmSprog.bog(id)];
  tjek('V labyrinten kaldes aldrig blokeret', ![T.robotSlags.labyrint, T.robotLabyrintSub, T.robotLabyrintNote, E.robotSlags.labyrint, E.robotLabyrintSub, E.robotLabyrintNote, ...B('labyrint').flatMap(b => [b.ord, b.alle, ...b.ja])].some(x => /blok|block/i.test(x)));
  tjek('V "blokeret" står heller ikke om det, der blev lokket ind', !/blokeret/i.test(q('.vg-tre').textContent));
  tjek('V Robotter: tre perioder i båndet ved siden af Fra og Til, 7 dage er valgt', d.querySelectorAll('#baand #robotter-periode .cb:not([hidden])').length === 3 && d.querySelectorAll('#baand #robotter-datoer .dato-knap').length === 2 && d.querySelectorAll('#robotter-periode .cb:not([hidden])')[0].getAttribute('aria-pressed') === 'true');
  d.querySelectorAll('#robotter-periode .cb:not([hidden])')[1].click();
  await sov(40);
  tjek('V Robotter: periodevalget er ét trin, og dyk følger med (30 = ingen periode)', s.w.location.hash.includes('periode=30') && s.kald.filter(k => k[0] === 'robotter').pop()[1].periode === 'd30' && !new URLSearchParams(q('.gruppe-kort').dataset.dyk).has('periode'), s.w.location.hash);
  const ingen = side('#robotter?zone=z1&navn=a.wi24rd.com', DYK({ ...VIS, robotter: { ...ROBOT_UD, grupper: [], sider: [], crawlere: { ...ROBOT_UD.crawlere, iAlt: { bots7: 0, bots30: 0, alle7: 0, botNavne: 0, falske7: 0 }, bots: [], falske: [], uverificerede: [] }, stoppet: { ...ROBOT_UD.stoppet, sum: 0, labyrint: 0, robotter: [], labyrint_robotter: [], ikke_tilgaengelig: ['a.wi24rd.com'] } } }));
  await sov(60);
  tjek('V Robotter: 0 er ikke klikbart, og "ikke tilgængelig" står for domænet', !ingen.d.querySelector('#robotter-rod [data-dyk]') && ingen.d.querySelector('#robotter-rod .vg-advarsel:not(.dato-fejl)').textContent.includes('ikke tilgængelig for: a.wi24rd.com') && ingen.d.querySelector('#robotter-rod .dyk-tom').textContent === 'Ingen robotter i perioden.', ingen.d.getElementById('robotter-rod').innerHTML.slice(0, 200));
  const samlet = side('#robotter', DYK(VIS));
  await sov(60);
  tjek('V Robotter uden parametre: de valgte samlet, med domænevælgeren', samlet.kald.some(k => k[0] === 'robotter' && k[1].omfang.zoner) && !bandZone(samlet.d).hidden);
  zoneVaelger(samlet.d).value = 'z1';
  zoneVaelger(samlet.d).dispatchEvent(new samlet.w.Event('change', { bubbles: true }));
  await sov(40);
  tjek('V Robotter: domænevælgeren skifter domæne', samlet.w.location.hash.startsWith('#robotter?zone=z1'), samlet.w.location.hash);
}
{
  const s = side('#login?zone=z1&navn=wi24rd.com', DYK(VIS)), { d, w } = s;
  await sov(80);
  const q = x => d.querySelector('#visning-login ' + x) || d.querySelector('#baand ' + x), qa = x => [...d.querySelectorAll('#visning-login ' + x), ...d.querySelectorAll('#baand ' + x)];
  tjek('V Login: visningen står, og kaldet har zonen og 30 dage', synlige(d).join() === 'login' && s.kald.some(k => k[0] === 'login' && k[1].omfang.zone === 'z1' && k[1].periode === 'd30'));
  const fliser = qa('.sflise');
  tjek('V Login: de tre tal står hver for sig, og ingen flise lægger dem sammen', ['161', '18', '51'].every(n => fliser.some(f => f.querySelector('.sflise-tal').textContent === n)) && !fliser.some(f => f.querySelector('.sflise-tal').textContent === '230') && !q('.vg-fliser').textContent.includes('Forsøg'), q('.vg-fliser').textContent);
  tjek('V Login: 200/302 i klarsprog', fliser.some(f => f.textContent.includes('Svar 200 eller 302') && f.textContent.includes('kan være lykket, kan være en fejlside')));
  const strenge = o => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(strenge) : []);
  const alle = [...strenge(w.hmSprog.T), ...['loginsti', 'naaede'].flatMap(id => strenge(w.hmSprog.bog(id))), ui('assets/visning-login.js')];
  tjek('V ordet "lykkedes" findes aldrig', !alle.some(t => /lykkedes|succeeded|successful/i.test(t)), alle.filter(t => /lykkedes|succeeded|successful/i.test(t)).join(' | ').slice(0, 200));
  tjek('V Login: note om stikprøver og ingen IP-adresser', [...d.querySelectorAll('#login-rod .vg-note')].some(n => n.textContent.includes('IP-adresser') && n.textContent.includes('stikprøver')));
  const serv = fliser.find(f => f.textContent.includes('Nåede din server'));
  tjek('V Login: fliserne bliver i Login med et filter', new URLSearchParams(serv.dataset.gaa.split('?')[1]).get('udfald') === 'server' && serv.dataset.gaa.startsWith('login?zone=z1'), serv.dataset.gaa);
  const svg = q('svg.dyk-soejler'), dage = [...svg.querySelectorAll('[data-gaa]')];
  tjek('V Login: søjlerne er ét Tab-stop', dage.length > 0 && dage.filter(e => e.getAttribute('tabindex') === '0').length === 1 && dage.filter(e => e.getAttribute('tabindex') === '-1').length === dage.length - 1);
  const sidst = dage[dage.length - 1], rect = [...sidst.querySelectorAll('rect:not(.dyk-flade)')];
  tjek('V Login: søjlerne står side om side, aldrig oven på hinanden', rect.length >= 2 && new Set(rect.map(r => r.getAttribute('x'))).size === rect.length, rect.map(r => r.getAttribute('x')).join());
  tjek('V Login: mærket nævner alle tre tal hver for sig', sidst.getAttribute('aria-label').includes('stoppet ved Edge') && sidst.getAttribute('aria-label').includes('fik 404') && sidst.getAttribute('aria-label').includes('nåede din server'), sidst.getAttribute('aria-label'));
  sidst.focus();
  sidst.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  tjek('V Login: piletaster flytter mellem dagene', d.activeElement === dage[dage.length - 2] && dage[dage.length - 2].getAttribute('tabindex') === '0');
  tjek('V Login: en dag åbner #login med dagen', new URLSearchParams(dage[0].dataset.gaa.split('?')[1]).has('dag'), dage[0].dataset.gaa);
  const r = qa('.vg-tabel tbody tr');
  tjek('V Login: en sti med Edge-tal åbner dyk, en uden bliver i Login', new URLSearchParams(r[0].querySelector('.sti-knap').dataset.dyk).get('sti') === '/wp-login.php' && new URLSearchParams(r[0].querySelector('.sti-knap').dataset.dyk).get('metode') === 'POST' && r[1].querySelector('.sti-knap').dataset.gaa.startsWith('login?'), r[1].querySelector('.sti-knap').outerHTML);
  tjek('V Login: et tal på 0 er ikke klikbart', !r[1].children[2].querySelector('button') && r[1].children[2].textContent === '0', r[1].children[2].outerHTML);
  tjek('V Login: tal i tabellen filtrerer på sti og udfald', (p => p.get('sti') === '/wp-login.php' && p.get('udfald') === 'svar')(new URLSearchParams(r[0].children[6].querySelector('button').dataset.gaa.split('?')[1])));
  tjek('V Login: forklaringen lover ikke et login', r[1].querySelector('.forkl').textContent.includes('siger ikke, om nogen kom ind'), r[1].querySelector('.forkl').textContent);
  const lande = qa('.vg-tre .dyk-l').map(b => b.dataset.gaa);
  tjek('V Login: lande og netværk filtrerer i Login, så tallet er det samme', lande.some(x => x.includes('land=PL')) && lande.some(x => x.includes('netvaerk=AS64500')) && lande.some(x => x.includes('metode=POST')), lande.join(' '));
  tjek('V Login: netværk uden navn står som nummer, hver kilde for sig', q('.vg-tre').textContent.includes('Netværk, nåede din server') && q('.vg-tre').textContent.includes('AS64500'));
  const f = side('#login?zone=z1&navn=a.wi24rd.com&udfald=svar&land=PL&dag=2026-11-02', DYK(VIS));
  await sov(70);
  const k = f.kald.filter(x => x[0] === 'login').pop()[1];
  tjek('V Login: filtre og dag sendes til Rust', k.filter.udfald === 'svar' && k.filter.land === 'PL' && k.periode.dag === '2026-11-02', JSON.stringify(k));
  tjek('V Login: 404 står ikke med land, og valgt flise er markeret', ![...f.d.querySelectorAll('#login-rod .sflise')].some(x => x.textContent.includes('Fik 404')) && f.d.querySelector('#login-rod .sflise[aria-current]').textContent.includes('Svar 200'));
  tjek('V Login: et filter kan fjernes, og uden søjler for én dag', Boolean(f.d.querySelector('#login-rod .fchip-fjern .fchip-x')) && !f.d.querySelector('#login-rod svg.dyk-soejler'));
  const ingen = side('#login?zone=z1&navn=a.wi24rd.com', DYK({ ...VIS, login: { ...LOGIN_UD, stier: [], ikke_tilgaengelig: ['a.wi24rd.com'] } }));
  await sov(70);
  const ret = ingen.d.querySelector('#login-rod .login-ret');
  tjek('V Login uden stier: listen står åben med startlisten, og ingen tal står', ret.open && ret.querySelectorAll('.login-valg input').length === 3 && !ingen.d.querySelector('#login-rod .vg-fliser'), ingen.d.getElementById('login-rod').innerHTML.slice(0, 300));
  tjek('V Login: "ikke tilgængelig" står for domænet', ingen.d.querySelector('#login-rod .vg-advarsel:not(.dato-fejl)').textContent.includes('ikke tilgængelig for: a.wi24rd.com'));
  const boks = ret.querySelectorAll('.login-valg input')[1];
  boks.checked = true;
  boks.dispatchEvent(new ingen.w.Event('change', { bubbles: true }));
  await sov(30);
  tjek('V Login: en sti slås til fra visningen', ingen.kald.some(x => x[0] === 'login_sti_saet' && x[1].sti === '/admin/' && x[1].til === true && x[1].zone === 'z1'));
  ret.querySelector('.sti-chip.forslag').click();
  await sov(30);
  tjek('V Login: et forslag tilføjes med ét klik', ingen.kald.some(x => x[0] === 'login_sti_saet' && x[1].sti === '/api/auth/signin' && x[1].til === true));
  const samlet = side('#login?samlet=1', DYK(VIS));
  await sov(70);
  tjek('V Login samlet: stierne rettes pr. domæne', !samlet.d.querySelector('#login-rod .login-ret') && samlet.d.getElementById('login-rod').textContent.includes('vælg et domæne'));
}
{
  const s = side('#dyk?' + dykQ({ robot: 'alle' }), DYK({ dyk: () => ROBOT_DYK })), { d } = s;
  await sov(80);
  const a = sidsteDyk(s), rod = d.getElementById('vagt');
  tjek('V dyk: robot sendes som filter', a.filtre.length === 1 && a.filtre[0].dim === 'robot' && a.filtre[0].vaerdi === 'alle', JSON.stringify(a));
  tjek('V dyk: overskriften og sidebjælken er Robotter', d.getElementById('vaernet-h').textContent === 'Robotter · wi24rd.com' && d.querySelector('#baand a.vk[aria-current="page"]').getAttribute('data-visning') === 'robotter' && d.querySelector('#dyk-filtre .dyk-filter').dataset.gaa === 'robotter?zone=z1&navn=wi24rd.com', d.getElementById('vaernet-h').textContent);
  tjek('V dyk: ingen vælger for slags, ingen fordeling og ordet er besøg', d.getElementById('dyk-slags').closest('.grp').hidden && !rod.querySelector('.vg-fordeling') && rod.querySelector('.vg-fliser').textContent.includes('Besøg'), rod.querySelector('.vg-fliser').textContent.slice(0, 120));
  const robotter = [...rod.querySelectorAll('.dyk-lister .dyk-l')].map(b => new URLSearchParams(b.dataset.dyk));
  tjek('V dyk: listen over robotter erstatter "alle"', robotter.some(p => p.get('robot') === 'GPTBot') && robotter.some(p => p.get('robot') === 'alle' && p.get('sti') === '/'));
  const status = [...rod.querySelectorAll('.dyk-lister h3')].find(h => h.textContent === 'Svar').parentElement;
  tjek('V dyk: svarkoder har intet filter og er ikke klikbare', !status.querySelector('[data-dyk]') && status.textContent.includes('200'));
  const u = side('#dyk?' + dykQ({ robot: 'udklaedt' }), DYK({ dyk: () => ROBOT_DYK }));
  await sov(70);
  tjek('V dyk: blandt de udklædte peger en robot på sin slags', [...u.d.querySelectorAll('.dyk-lister .dyk-l')].some(b => new URLSearchParams(b.dataset.dyk).get('robot') === 'udklaedt:GPTBot'));
  const g = side('#dyk?' + dykQ({ robotgruppe: 'seo' }), DYK({ dyk: () => ROBOT_DYK }));
  await sov(70);
  tjek('V dyk: gruppens navn og note', g.d.querySelector('#dyk-filtre .dyk-filter').textContent === 'SEO-værktøjer' && g.d.getElementById('vagt').textContent.includes('kan de værktøjer miste data'));
  const l = side('#dyk?' + dykQ({ robot: 'labyrint' }), DYK({ dyk: () => ROBOT_DYK }));
  await sov(70);
  tjek('V dyk: labyrinten har sin note og tæller hændelser, ikke besøg', l.d.getElementById('vagt').textContent.includes('Labyrinten stopper ikke robotten') && l.d.querySelector('#vagt .vg-fliser').textContent.includes('Hændelser'));
}
{
  const nye = [{ zone: 'z1', domaene: 'wi24rd.com', robot: 'NyBot', foerst: '2026-11-02' }];
  const s = side('#siden-sidst', DYK({ siden_sidst: { vis: false, nye: [], raekker: OVERBLIK, nye_robotter: nye }, siden_sidst_set: null }));
  await sov(70);
  const li = s.d.querySelector('.hm-siden-robot button');
  tjek('V Siden sidst: en ny AI-robot har sin egen linje, som åbner robotten', li.textContent === 'Ny AI-robot på wi24rd.com: NyBot' && new URLSearchParams(li.dataset.dyk).get('robot') === 'NyBot' && new URLSearchParams(li.dataset.dyk).get('zone') === 'z1', li.outerHTML);
  const ingen = side('#siden-sidst', DYK({ siden_sidst: { vis: false, nye: [], raekker: OVERBLIK }, siden_sidst_set: null }));
  await sov(70);
  tjek('V Siden sidst: ingen ny robot, ingen linje', !ingen.d.querySelector('.hm-siden-robot'));
}
{
  const z = { zones_cache: { zoner: OVERBLIK, hentet: NU_ISO }, data_status: { bytes: 8e6, foerste: '2026-10-04', sidste: '2026-11-03', domaener: 3 } };
  const s = side('#indstillinger?afsnit=login&zone=z2', DYK({ ...VIS, ...z })), { d } = s;
  await sov(90);
  const lq = new URLSearchParams(s.w.location.hash.split('?')[1] || '');
  tjek('V den gamle adresse #indstillinger?afsnit=login&zone=… åbner Login for domænet med "Ret stier" foldet ud (login-stierne står ikke længere under Indstillinger)', s.w.location.hash.startsWith('#login?') && lq.get('zone') === 'z2' && synlige(d).join() === 'login' && aabneDialoger(d) === '' && d.querySelector('#login-rod details.login-ret')?.open === true && s.kald.some(k => k[0] === 'login_stier' && k[1].zone === 'z2') && d.querySelectorAll('#login-rod .login-ret .login-valg input').length === 3 && !d.getElementById('login-domaene') && !d.getElementById('indst-login'), s.w.location.hash + ' ' + aabneDialoger(d));
  const boks = d.querySelector('#login-rod .login-ret .login-valg input');
  boks.checked = false;
  boks.dispatchEvent(new s.w.Event('change', { bubbles: true }));
  await sov(30);
  tjek('V Ret stier fra den gamle adresse: en sti slås fra', s.kald.some(k => k[0] === 'login_sti_saet' && k[1].zone === 'z2' && k[1].sti === '/login' && k[1].til === false), JSON.stringify(s.kald.filter(k => k[0] === 'login_sti_saet')));
}
{
  const s = side('#overblik', DYK(VIS)), { d, w } = s;
  await sov(70);
  const genvej = async n => { s.tast(n, { ctrlKey: true }); await sov(50); return w.location.hash; };
  tjek('V genveje: Ctrl+4 og Ctrl+5 på Windows', (await genvej('4')).startsWith('#robotter') && (await genvej('5')).startsWith('#login'), w.location.hash);
  tjek('V sidebjælken: Robotter og Login står med genvej', ['robotter', 'login'].every(v => d.querySelector(`a[data-visning="${v}"]`).getAttribute('aria-keyshortcuts').startsWith('Control+')));
  s.emit('visning', 'robotter');
  await sov(50);
  tjek('V programmenuen: hændelsen visning åbner Robotter', w.location.hash.startsWith('#robotter'), w.location.hash);
  const titel = side('#login?zone=z1&navn=wi24rd.com', DYK(VIS));
  await sov(60);
  tjek('V titel og hjælp følger visningen', titel.d.title.startsWith('Login · wi24rd.com') && !titel.d.querySelector('.hjaelp-del[data-hjaelp=login]').hidden && titel.d.querySelector('#ord-login dt').textContent === 'Login-sti', titel.d.title);
  const k = side('#robotter?zone=z1&navn=a.wi24rd.com', DYK(VIS));
  await sov(60);
  const foer = k.kald.filter(x => x[0] === 'robotter').length;
  k.emit('ekstra', 'z1');
  await sov(3200);
  tjek('V nye ekstra tal tegner visningen igen', k.kald.filter(x => x[0] === 'robotter').length === foer + 1, String(k.kald.filter(x => x[0] === 'robotter').length - foer));
  const bog = ['robot', 'verificeret', 'udklaedt', 'linkpreview', 'labyrint', 'loginsti', 'naaede'];
  tjek('V BOG: de nye ord findes på begge sprog', bog.every(id => w.hmSprog.bogIds.includes(id) && w.hmSprog.bog(id).ord && w.hmSprog.bog(id).alle));
  for (const f of ['visning-robotter.js', 'visning-login.js']) {
    const kode = udenKommentarer(ui('assets/' + f));
    tjek(`V ${f}: ingen innerHTML og ingen style=`, !/innerHTML|\.style\b|style=/.test(kode));
  }
  const bygge = fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8');
  tjek('V sikkerhedsporten: de nye kommandoer er tilladt og står i build.rs', ['robotter', 'login', 'login_stier', 'login_sti_saet'].every(c => cap.permissions.includes('allow-' + c.replace(/_/g, '-')) && bygge.includes(`"${c}",`)));
  const da = fs.readFileSync(path.join(repo, 'README.da.md'), 'utf8'), enR = fs.readFileSync(path.join(repo, 'README.md'), 'utf8');
  tjek('V begge README: Robotter, Login og Apache-2.0 (V-README.2: fanerne er punkter i Det kan du se)', da.includes('- **Robotter** (⌘4)') && da.includes('- **Login** (⌘5)') && enR.includes('- **Robots** (⌘4)') && enR.includes('- **Login** (⌘5)') && da.includes('Apache-2.0') && enR.includes('Apache-2.0') && !/^MIT —/m.test(da + enR));
  const lic = fs.readFileSync(path.join(repo, 'LICENSE'), 'utf8'), not = fs.readFileSync(path.join(repo, 'NOTICE'), 'utf8');
  /* fast år */ tjek('V licens: Apache-2.0 med copyright-linjen, NOTICE og varemærket', lic.includes('Apache License') && lic.includes('Version 2.0, January 2004') && lic.includes('Copyright [yyyy] [name of copyright owner]') && !lic.includes('Jan Tingsvad') && not.includes('Copyright (c) 2026 Jan Tingsvad') && !lic.includes('MIT License') && not.includes('Cloudflare is a registered trademark of Cloudflare, Inc.'));
  tjek('V licens: package.json og Cargo.toml', JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).license === 'Apache-2.0' && /^license = "Apache-2\.0"$/m.test(fs.readFileSync(path.join(repo, 'src-tauri', 'Cargo.toml'), 'utf8')));
}

// ── Besøgende (V-BESOEG.1) ──
{
  const BES = x => DYK({ besoegende: a => (a.land ? BESOEG_LAND : BESOEG_UD), trafik_dag: B2C_TRAFIK, ...x });
  const DOM = 'zone=z1&navn=wi24rd.com';
  const s = side('#besoegende?' + DOM, BES()), en = side('#besoegende?' + DOM, BES(), 'en', 'macos');
  await sov(80);
  const { d } = s, q = x => d.querySelector('#visning-besoegende ' + x) || d.querySelector('#baand ' + x), qa = x => [...d.querySelectorAll('#visning-besoegende ' + x), ...d.querySelectorAll('#baand ' + x)];
  const sidst = (x, c) => x.kald.filter(k => k[0] === c).pop();
  tjek('BES visningen står, og kaldet har zonen, 7 dage og intet land', synlige(d).join() === 'besoegende' && sidst(s, 'besoegende')[1].omfang.zone === 'z1' && sidst(s, 'besoegende')[1].periode === 'd7' && sidst(s, 'besoegende')[1].land === null, JSON.stringify(sidst(s, 'besoegende')));
  const punkt = x => x.d.querySelector('a[data-visning="besoegende"]');
  tjek('BES menupunktet efter Land lige nu (og før Drift, V-DRIFT.1) med Ctrl+7 (dansk, Windows) og ⌘7 (engelsk, macOS), og det er det aktuelle', [...s.d.querySelectorAll('#baand a.vk')].at(-3).dataset.visning === 'land' && [...s.d.querySelectorAll('#baand a.vk')].at(-2) === punkt(s) && punkt(s).textContent === 'Besøgende' && punkt(s).getAttribute('aria-keyshortcuts') === 'Control+7' && punkt(en).textContent === 'Visitors' && punkt(en).getAttribute('aria-keyshortcuts') === 'Meta+7' && punkt(s).getAttribute('aria-current') === 'page' && punkt(s).matches('.vfane'), punkt(s).textContent + ' / ' + punkt(en).textContent);
  tjek('BES titel og hjælp følger visningen, og Genveje i hjælpen har ⌘7/Ctrl+7', d.title.startsWith('Besøgende · wi24rd.com') && en.d.title.startsWith('Visitors · wi24rd.com') && !d.querySelector('.hjaelp-del[data-hjaelp=besoegende]').hidden && d.querySelector('[data-t=hjBesoeg]').textContent.startsWith('Her ser du') && d.getElementById('genveje').textContent.includes('Ctrl+7Besøgende') && en.d.getElementById('genveje').textContent.includes('⌘7Visitors'), d.title + ' / ' + en.d.getElementById('genveje').textContent);
  const fl = qa('.besoeg-fliser > *'), flise = t => fl.find(x => x.textContent.includes(t));
  tjek('BES fem fliser med tallene og "N af M dage"', fl.length === 5 && flise('i går').querySelector('.sflise-tal').textContent === '412' && flise('på 7 dage').textContent === 'Unikke besøgende på 7 dage2.3806 af 7 dage' && flise('på 30 dage').querySelector('.sflise-under') === null && flise('på et år').textContent === 'Unikke besøgende på et år131.900340 af 365 dage' && flise('Besøg på 30 dage').querySelector('.sflise-tal').textContent === '4.210', fl.map(x => x.textContent).join(' | '));
  const gaa = t => flise(t).dataset.gaa;
  tjek('BES fliserne sætter perioden (i går er dagen), og ingen flise er markeret som valgt (F10: de følger ikke perioden)', gaa('i går') === `besoegende?${DOM}&fra=2026-11-05&til=2026-11-05` && gaa('på 7 dage') === `besoegende?${DOM}` && !fl.some(x => x.hasAttribute('aria-current') || x.classList.contains('vg-hoved')) && gaa('på 30 dage') === `besoegende?${DOM}&periode=30` && gaa('på et år') === `besoegende?${DOM}&periode=aar` && gaa('Besøg på 30 dage') === `besoegende?${DOM}&periode=30` && fl.every(x => x.tagName === 'BUTTON' && x.getAttribute('aria-label')), fl.map(x => x.dataset.gaa).join(' | '));
  const soejler = qa('#besoeg-graf .dyk-soejle'), klik = soejler.filter(g => g.hasAttribute('data-dyk'));
  tjek('BES grafen: 7 dage, hullet er ikke 0 og dagen med 0 er ikke klikbar', soejler.length === 7 && klik.length === 5 && soejler[3].classList.contains('dyk-uhentet') && !soejler[3].hasAttribute('data-dyk') && !soejler[2].hasAttribute('data-dyk') && q('#besoeg-graf h2').textContent === 'Unikke besøgende pr. dag', `${soejler.length} ${klik.length}`);
  tjek('BES grafen: "6 af 7 dage" står under, når der mangler dage', q('#besoeg-graf .hul-note').textContent === 'Grafen dækker 6 af 7 dage. Dage uden tal er ikke 0: de er ikke hentet.', q('#besoeg-graf .hul-note') && q('#besoeg-graf .hul-note').textContent);
  tjek('BES en dag i grafen åbner "Trafik den …" på Angreb', klik.at(-1).dataset.dyk === `${DOM}&dag=2026-11-05&trafik=1` && klik.at(-1).getAttribute('aria-label') === '5. november: 412. Åbn dagen.', klik.at(-1).getAttribute('aria-label'));
  const t1 = q('#besoeg-lande .vg-tabel-rul table'), flere = q('#besoeg-lande details.dyk-flere');
  const rk = [...t1.querySelectorAll('tbody tr')], celler1 = [...rk[0].children].map(c => c.textContent);
  tjek('BES landetabellen: de 10 største med besøg og andel, resten bag "Vis alle 14 lande"', rk.length === 10 && celler1.join('|') === 'Danmark|2.200|53,5 %' && [...t1.querySelectorAll('thead th')].map(x => x.textContent).join() === 'Land,Besøg,Andel' && flere.querySelector('summary').textContent === 'Vis alle 14 lande' && flere.querySelectorAll('tbody tr').length === 4 && !q('#besoeg-lande .vg-note'), celler1.join('|'));
  tjek('BES landetabellen: kun landet er klikbart, tallene er ikke', rk.every(r => r.querySelector('th button[data-gaa]') && !r.querySelector('td button, td [data-gaa], td [data-dyk]')) && rk[0].querySelector('button').dataset.gaa === `besoegende?${DOM}&land=DK` && rk[0].querySelector('button').getAttribute('aria-label') === 'Vis besøg fra Danmark pr. dag (2.200 besøg)');
  tjek('BES noten siger unikke IP-adresser, robotter, VPN og stikprøve, og intet om Samlet for ét domæne', ['unikke IP-adresser', 'robotter tæller med', 'VPN', 'stikprøve', 'én gang pr. dag'].every(x => q('.besoeg-note').textContent.includes(x)) && !q('.besoeg-note').textContent.includes('Alle domæner'), q('.besoeg-note').textContent);
  tjek('BES engelsk: fliser, tabel og note', en.d.querySelector('.besoeg-fliser').textContent.includes('Unique visitors yesterday') && en.d.querySelector('#besoeg-lande h2').textContent === 'Where the visits came from' && en.d.querySelector('#besoeg-lande details summary').textContent === 'Show all 14 countries' && en.d.querySelector('.besoeg-note').textContent.includes('unique IP addresses'));
  tjek('BES periodevælgeren: 7, 30 dage og et år, plus Fra/Til med Nulstil til et år', qa('#besoegende-periode .cb:not([hidden])').map(x => x.textContent).join() === '7 dage,30 dage,Et år' && q('.besoeg-valg .dato-vaelger') && qa('#besoegende-datoer .dato-knap').length === 2 && !q('.dato-vaelger [data-gaa]'));
  /* F10 (V-BESOEG.2 FIX 1): de faste fliser øverst med en lille overskrift, så vælgeren, så "Valgt periode: …" og alt, der følger perioden. */
  const efter = (x, y) => Boolean(x && y && x.compareDocumentPosition(y) & 4);
  tjek('F10 fliserne står før vælgeren med overskriften "De seneste dage", og vælgeren står ikke i titelrækken', q('.besoeg-faste h2')?.textContent === 'De seneste dage' && q('.besoeg-faste .besoeg-fliser') && efter(q('.besoeg-faste'), q('.besoeg-valg')) && efter(q('.besoeg-valg'), q('.besoeg-valgt-h')) && efter(q('.besoeg-valgt-h'), q('#besoeg-graf')) && q('#besoegende-rod')?.firstElementChild === q('.besoeg-faste') && !q('.titelrad .seg'), qa('#besoegende-rod > *').map(x => x.className || x.id).join());
  tjek('F10 overskriften "Valgt periode" med datoerne (da/en)', q('.besoeg-valgt-h')?.tagName === 'H2' && q('.besoeg-valgt-h')?.textContent === 'Valgt periode: 30. okt. – 5. nov. 2026' && en.d.querySelector('#visning-besoegende .besoeg-valgt-h')?.textContent === 'Selected period: 30 Oct – 5 Nov 2026' && en.d.querySelector('#visning-besoegende .besoeg-faste h2')?.textContent === 'The last days', q('.besoeg-valgt-h')?.textContent + ' / ' + en.d.querySelector('#visning-besoegende .besoeg-valgt-h')?.textContent);
  const r30 = qa('#besoegende-periode .cb:not([hidden])')[1];
  r30.click();
  await sov(60);
  tjek('BES 30 dage er ét trin, og kaldet følger med', s.w.location.hash === `#besoegende?${DOM}&periode=30` && sidst(s, 'besoegende')[1].periode === 'd30', s.w.location.hash);
  // Et land som filter: chip med ×, grafen viser besøg fra landet, og × fjerner det igen.
  q('#besoeg-lande tbody tr button').click();
  await sov(60);
  const chip = q('.besoeg-land-chip');
  tjek('BES et klik på et land lægger filtret: kaldet har landet, chip med, og grafen er besøg fra landet', s.w.location.hash === `#besoegende?${DOM}&periode=30&land=DK` && sidst(s, 'besoegende')[1].land === 'DK' && chip && chip.textContent === 'Danmark' && chip.dataset.gaa === `besoegende?${DOM}&periode=30` && chip.getAttribute('aria-label') === 'Fjern filtret Danmark' && q('#besoeg-graf h2').textContent === 'Besøg fra Danmark pr. dag' && qa('#besoeg-graf .dyk-soejle').length === 30, s.w.location.hash);
  chip.click();
  await sov(60);
  tjek('BES × fjerner landet', s.w.location.hash === `#besoegende?${DOM}&periode=30` && !q('.besoeg-land-chip') && sidst(s, 'besoegende')[1].land === null, s.w.location.hash);
  // Et klik på en dag: Trafik den … på Angreb.
  const t = side('#besoegende?' + DOM, BES());
  await sov(80);
  [...t.d.querySelectorAll('#besoeg-graf .dyk-soejle[data-dyk]')].at(-1).dispatchEvent(new t.w.MouseEvent('click', { bubbles: true }));
  await sov(120);
  tjek('BES klik på en dag: Angreb med "Trafik den …" for dagen', t.w.location.hash === `#vaernet?${DOM}&dag=2026-11-05&trafik=1` && synlige(t.d).join() === 'vaernet' && t.kald.some(k => k[0] === 'trafik_dag'), t.w.location.hash);
  // En periode, der når længere tilbage end besøgene: det står over tabellen.
  const aar = side('#besoegende?' + DOM + '&periode=aar', BES({ besoegende: { ...BESOEG_UD, periode: { ...BESOEG_UD.periode, fra: '2025-11-06', dage: 365, med: 340 } } }));
  await sov(80);
  tjek('BES et år: kaldet er hele året, og noten siger, hvorfra besøgene findes', sidst(aar, 'besoegende')[1].periode === 'alt' && aar.d.querySelector('#besoeg-lande .vg-note').textContent === 'Besøg pr. land findes fra 7. oktober. Cloudflare har dem i en måned, og programmet gemmer dagene derfra.', aar.d.querySelector('#besoeg-lande').textContent.slice(0, 200));
  // Ikke tilgængelig: én linje, og resten af siden virker.
  const UDEN_ROBOT_SIDE = { robot30: null, robotter: [], robot_fra: null, ipklasse: null, sider: [], sider_i_alt: 0, sider_404: [], sider_forside: [], side_fra: null };
  const IKKE = { ...BESOEG_UD, ...UDEN_ROBOT_SIDE, lande: [], lande_i_alt: 0, lande_med: 0, besoeg_fra: null, besoeg30: { n: 0, med: 0, dage: 30 }, ikke_tilgaengelig: ['wi24rd.com'] };
  const ik = side('#besoegende?' + DOM, BES({ besoegende: IKKE })), iks = side('#besoegende?samlet=1', BES({ besoegende: { ...IKKE, ikke_tilgaengelig: ['a.wi24rd.com', 'wi24rd.com'] } }));
  await sov(80);
  const ikq = x => ik.d.querySelector('#visning-besoegende ' + x), b30 = [...ik.d.querySelectorAll('.besoeg-fliser > *')].find(x => x.textContent.includes('Besøg på 30 dage'));
  tjek('BES "ikke tilgængelig": én linje, ingen tabel, og fliserne og grafen står', ikq('.besoeg-ikke').textContent === 'Besøg pr. land er ikke tilgængelige for dette domæne hos Cloudflare. Resten af siden virker.' && ik.d.querySelectorAll('.besoeg-ikke').length === 1 && !ikq('#besoeg-lande table') && !ikq('#besoeg-lande .dyk-tom') && ik.d.querySelectorAll('.besoeg-fliser > *').length === 5 && ik.d.querySelectorAll('#besoeg-graf .dyk-soejle').length === 7, ikq('#besoeg-lande').textContent);
  tjek('BES "ikke tilgængelig": flisen for besøg er ikke klikbar og siger det', b30.tagName === 'DIV' && !b30.dataset.gaa && b30.textContent === 'Besøg på 30 dage–Ikke tilgængelig', b30.outerHTML);
  tjek('BES Samlet: kaldet har de valgte, linjen nævner domænerne, og noten siger, at domænerne lægges sammen', sidst(iks, 'besoegende')[1].omfang.zoner.join() === 'z1,z2' && iks.d.querySelector('.besoeg-ikke').textContent === 'Besøg pr. land er ikke tilgængelige hos Cloudflare for a.wi24rd.com, wi24rd.com. Resten af siden virker.' && iks.d.querySelector('.besoeg-note').textContent.includes('Alle domæner lægges sammen') && !bandZone(iks.d).hidden, JSON.stringify(sidst(iks, 'besoegende')));
  // Intet klikbart uden data.
  const TOM = { ...BESOEG_UD, ...UDEN_ROBOT_SIDE, i_gaar: null, d7: { n: 0, med: 0, dage: 7 }, d30: { n: 0, med: 0, dage: 30 }, aar: { n: 0, med: 0, dage: 365 }, besoeg30: { n: 0, med: 0, dage: 30 }, dage: BESOEG_UD.dage.map(x => ({ dag: x.dag, n: null })), periode: { ...BESOEG_UD.periode, med: 0, data_fra: null, data_til: null }, lande: [], lande_i_alt: 0, lande_med: 0, besoeg_fra: null };
  const tom = side('#besoegende?' + DOM, BES({ besoegende: TOM }));
  await sov(80);
  const rod = tom.d.getElementById('besoegende-rod'), maalene = [...rod.querySelectorAll('[data-dyk], [data-gaa], [data-rul]')];
  tjek('BES intet klikbart uden data: fliserne er "–", grafen har ingen mål, og kun Nulstil fører et sted hen', [...rod.querySelectorAll('.besoeg-fliser > *')].every(x => x.tagName === 'DIV' && x.querySelector('.sflise-tal').textContent === '–') && !rod.querySelector('#besoeg-graf [data-dyk], #besoeg-graf [role=link]') && maalene.length === 0 && rod.querySelector('#besoeg-lande .dyk-tom').textContent === 'Besøg pr. land er ikke hentet endnu. De hentes i baggrunden efter de andre tal.', maalene.map(x => x.outerHTML.slice(0, 80)).join(' | '));
  // Genvej, programmenu og resten af rammen.
  const g = side('#overblik', BES()), { w } = g;
  await sov(70);
  g.tast('7', { ctrlKey: true });
  await sov(60);
  tjek('BES Ctrl+7 på Windows åbner Besøgende med det fælles domænevalg', w.location.hash.startsWith('#besoegende?'), w.location.hash);
  g.emit('visning', 'overblik');
  await sov(40);
  g.emit('visning', 'besoegende');
  await sov(60);
  tjek('BES programmenuen: hændelsen visning åbner Besøgende', w.location.hash.startsWith('#besoegende') && synlige(g.d).join() === 'besoegende', w.location.hash);
  const pm = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'programmenu.rs'), 'utf8'), bygge = fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8');
  tjek('BES programmenuen har Besøgende/Visitors med CmdOrCtrl+7 efter Land lige nu', pm.includes('GENVEJ_BESOEG: &str = "CmdOrCtrl+7"') && pm.includes('besoeg: "Besøgende"') && pm.includes('besoeg: "Visitors"') && pm.indexOf('&punkt(BESOEG, t.besoeg, GENVEJ_BESOEG)') > pm.indexOf('&punkt(LAND, t.land, GENVEJ_LAND)'));
  tjek('BES sikkerhedsporten: kommandoen besoegende er tilladt og står i build.rs', cap.permissions.includes('allow-besoegende') && bygge.includes('"besoegende",'));
  const kode = udenKommentarer(ui('assets/visning-besoegende.js'));
  tjek('BES visning-besoegende.js: ingen innerHTML og ingen style=', !/innerHTML|\.style\b|style=/.test(kode));
  const sprogKode = ui('assets/sprog.js'), bes = sprogKode.slice(sprogKode.indexOf('bes: {'), sprogKode.indexOf('ang: {'));
  /* V-BESOEG.2: datovælgerens fælles note siger nu "Hele dage", så den tæller med (ingen undtagelse). */
  const vist = [...d.querySelectorAll('#visning-besoegende *')].filter(x => !x.children.length).map(x => x.textContent).join(' ');
  tjek('BES de nye tekster: intet "døgn" og intet løfte om 100 %', !/døgn|100 %|100%/.test(bes) && !/døgn/.test(vist + d.querySelector('.hjaelp-del[data-hjaelp=besoegende]').textContent) && vist.includes('Unikke besøgende'), vist.match(/.{0,40}døgn.{0,40}/));
}

// ── Besøgende efter live-testen (V-BESOEG.2) ──
{
  const DOM = 'zone=z1&navn=wi24rd.com';
  const valg = a => (a.land ? BESOEG_LAND : a.sti ? BESOEG_SIDE : a.robot ? { ...BESOEG_LAND, land: null, robot: a.robot } : a.periode === 'alt' ? BESOEG_AAR : BESOEG_UD);
  const BES = x => DYK({ besoegende: valg, trafik_dag: B2C_TRAFIK, ...x });
  const sidst = (x, c) => x.kald.filter(k => k[0] === c).pop();
  const fl = (x, t) => [...x.d.querySelectorAll('.besoeg-fliser > *')].find(f => f.textContent.includes(t));

  /* F1: blå søjler, Angreb er stadig rød. */
  const s = side('#besoegende?' + DOM, BES());
  await sov(80);
  const { d } = s, q = x => d.querySelector('#visning-besoegende ' + x) || d.querySelector('#baand ' + x), qa = x => [...d.querySelectorAll('#visning-besoegende ' + x), ...d.querySelectorAll('#baand ' + x)];
  const bars = qa('#besoeg-graf rect.vg-soejle');
  tjek('B2 F1 Besøgendes søjler har den blå klasse (info-mark), og hover er blå uden angrebets lysning', bars.length === 5 && bars.every(b => b.getAttribute('class') === 'vg-soejle besoeg-soejle') && /\.dyk-soejle\[data-gaa\]:hover \.besoeg-soejle, \.dyk-soejle\[data-gaa\]:focus-visible \.besoeg-soejle \{ fill: color-mix\(in srgb, var\(--info-mark\) 78%, var\(--text\)\); filter: none; \}/.test(ui('assets/vagt.css')), bars.map(b => b.getAttribute('class')).join());
  const ang = side('#vaernet?' + DOM + '&periode=30', DYK());
  await sov(80);
  tjek('B2 F1 Angrebs søjler er uændret røde (ingen besoeg-soejle)', ang.d.querySelectorAll('rect.vg-soejle').length > 0 && !ang.d.querySelector('rect.besoeg-soejle'));

  /* F4: robot-linjen og Kendte robotter. */
  tjek('B2 F4 flisen Besøg: "heraf 980 fra kendte robotter (23,3 %)", som ren tekst', fl(s, 'Besøg på 30 dage')?.querySelector('.besoeg-robot-linje')?.textContent === 'heraf 980 fra kendte robotter (23,3 %)' && !fl(s, 'Besøg på 30 dage')?.querySelector('.besoeg-robot-linje [data-gaa], .besoeg-robot-linje button'), fl(s, 'Besøg på 30 dage')?.textContent);
  const rob = q('#besoeg-robotter'), robRk = [...(rob?.querySelectorAll('tbody tr') || [])];
  tjek('B2 F4 Kendte robotter: grupperne med Robotter-visningens navne, besøg og andel, og årets andel fra IP-klasserne med "N af 365 dage"', rob?.querySelector('h2')?.textContent === 'Kendte robotter' && robRk.map(r => r.firstChild.textContent).join() === 'Søgemaskiner,AI-træning,Overvågning,Sociale medier og link-previews' && [...(robRk[0]?.children || [])].map(c => c.textContent).join('|') === 'Søgemaskiner|610|62,2 %' && rob?.querySelector('.besoeg-klasse')?.textContent === '26,1 % af trafikken det seneste år kom fra kendte robotter og scannere. (340 af 365 dage)', rob?.textContent.slice(0, 300));
  tjek('B2 F4 noten siger, at robotter, der udgiver sig for at være browsere, ikke kan ses, og hvilke IP-klasser der tæller', ['udgiver sig for at være en almindelig browser', 'søgemaskiner, overvågning, scannere, Tor og kendte dårlige adresser'].every(x => rob?.querySelector('.besoeg-robot-note')?.textContent.includes(x)));
  tjek('B2 F4 kun gruppen er klikbar i robottabellen; tallene og årets andel er ikke', robRk.every(r => r.querySelector('th button[data-gaa]') && !r.querySelector('td button, td [data-gaa]')) && !rob?.querySelector('.besoeg-klasse [data-gaa], .besoeg-klasse button') && robRk[0]?.querySelector('button')?.getAttribute('aria-label') === 'Vis besøg fra Søgemaskiner pr. dag (610 besøg)');
  robRk[0]?.querySelector('button')?.click?.(); await sov(80);
  tjek('B2 F4 et klik på en gruppe lægger filtret: kaldet har robot, chip med, og grafen er besøg fra gruppen', s.w.location.hash === `#besoegende?${DOM}&robot=soegemaskiner` && sidst(s, 'besoegende')[1].robot === 'soegemaskiner' && sidst(s, 'besoegende')[1].land === null && q('.besoeg-robot-chip')?.textContent === 'Søgemaskiner' && q('#besoeg-graf h2')?.textContent === 'Besøg fra Søgemaskiner pr. dag', s.w.location.hash);
  q('.besoeg-robot-chip')?.click?.(); await sov(80);
  tjek('B2 F4 × fjerner gruppen', s.w.location.hash === `#besoegende?${DOM}` && sidst(s, 'besoegende')[1].robot === null);

  /* F8: Mest besøgte sider og 404. */
  const sid = q('#besoeg-sider'), sidRk = [...sid.querySelectorAll(':scope > .vg-tabel-rul table tbody tr')], flereS = sid.querySelector(':scope > details.dyk-flere');
  tjek('B2 F8 Mest besøgte sider: sti, visninger, besøg udefra og andel; de 10 største fremme, resten bag "Vis alle 14 sider"', sid.querySelector('h2')?.textContent === 'Mest besøgte sider' && sidRk.length === 10 && [...(sidRk[1]?.children || [])].map(c => c.textContent).join('|') === '/produkter|620|410|18,1 %' && [...sid.querySelectorAll('.besoeg-sider thead th')].slice(0, 4).map(x => x.textContent).join() === 'Side,Visninger,Besøg udefra,Andel' && flereS && flereS.querySelector('summary')?.textContent === 'Vis alle 14 sider' && flereS.querySelectorAll('tbody tr').length === 4, sid.textContent.slice(0, 300));
  const s404 = sid.querySelector('.besoeg-404'), rk404 = [...(s404?.querySelectorAll('tbody tr') || [])];
  tjek('B2 F8 Sider, der ikke findes: 404-stierne for sig under listen', s404?.querySelector('h3')?.textContent === 'Sider, der ikke findes' && rk404.map(r => r.firstChild.textContent).join() === '/admin,/wp-login.php,/.env' && !sidRk.some(r => r.textContent.includes('/admin')) && s404?.compareDocumentPosition(sid.querySelector('.besoeg-sider')) & d.defaultView.Node.DOCUMENT_POSITION_PRECEDING);
  /* F12 (V-BESOEG.2 FIX 1): stier, der svarede med sidens almindelige side, i en egen liste under 404-listen. */
  const sF = sid.querySelector('.besoeg-forside'), rkF = [...(sF?.querySelectorAll('tbody tr') || [])];
  tjek('F12 "Svarede med sidens almindelige side": egen liste under 404-listen med undertekst og note om skønnet', sF?.querySelector('h3')?.textContent === 'Svarede med sidens almindelige side' && sF?.querySelector('h3 + .vg-note')?.textContent === 'Siden findes sandsynligvis ikke: sitet svarer med forsiden på adresser, det ikke kender.' && sF?.querySelector('.besoeg-forside-note')?.textContent.startsWith('Et skøn ud fra størrelsen') && rkF.map(r => r.firstChild.textContent).join() === '//crm/.env,/blog/wp-config.php/,/.hg/store/requires' && Boolean(s404?.compareDocumentPosition(sF) & 4), sF?.textContent.slice(0, 200));
  tjek('F12 stierne står ikke i Mest besøgte sider, og de er klikbare som de andre (filter); tallene er ikke', !sidRk.some(r => r.textContent.includes('.env') || r.textContent.includes('wp-config')) && rkF.every(r => r.querySelector('th button[data-gaa]') && !r.querySelector('td button, td [data-gaa]')) && rkF[0]?.querySelector('button')?.dataset.gaa === `besoegende?${DOM}&sti=%2F%2Fcrm%2F.env` && [...sF.querySelectorAll('thead th')].map(x => x.textContent).join() === 'Side,Visninger', rkF[0]?.querySelector('button')?.dataset.gaa);
  tjek('F12 404-teksten lover ikke, at alle forsøg står der', s404?.querySelector('.vg-note')?.textContent === 'Stier, der svarede 404 (ikke fundet), ofte robotter, der prøver kendte adresser. Ikke alle forsøg står her: svarer sitet med sin almindelige side, kommer stien ikke på denne liste.' && !sid.querySelector('.besoeg-uden-forside'), s404?.querySelector('.vg-note')?.textContent);
  {
    const enF = side('#besoegende?' + DOM, BES(), 'en', 'macos');
    await sov(80);
    tjek('F12 engelsk: listen, underteksten og 404-teksten', enF.d.querySelector('#besoeg-sider .besoeg-forside h3')?.textContent === 'Answered with the site’s ordinary page' && enF.d.querySelector('#besoeg-sider .besoeg-forside h3 + .vg-note')?.textContent === 'The page probably does not exist: the site answers with its front page at addresses it does not know.' && enF.d.querySelector('#besoeg-sider .besoeg-404 .vg-note')?.textContent.includes('Not every attempt is here'), enF.d.querySelector('#besoeg-sider .besoeg-forside')?.textContent.slice(0, 160));
    const uf = side('#besoegende?' + DOM, BES({ besoegende: { ...BESOEG_UD, sider_forside: [], sider_uden_forside: true } }));
    await sov(80);
    tjek('F12 uden forsiden i perioden: ingen opdeling, og en linje siger det', !uf.d.querySelector('.besoeg-forside') && uf.d.querySelector('#besoeg-sider .besoeg-uden-forside')?.textContent === 'Forsiden er ikke blandt siderne i perioden, så stier, der svarer med forsiden, kan ikke skilles fra.' && uf.d.querySelectorAll('#besoeg-sider .besoeg-sider tbody tr').length >= 10, uf.d.querySelector('#besoeg-sider')?.textContent.slice(0, 120));
    const kunF = side('#besoegende?' + DOM, BES({ besoegende: { ...BESOEG_UD, sider: [], sider_i_alt: 0, sider_404: [] } }));
    await sov(80);
    tjek('F12 listen står også, når de andre lister er tomme', kunF.d.querySelectorAll('#besoeg-sider .besoeg-forside tbody tr').length === 3 && !kunF.d.querySelector('#besoeg-sider .dyk-tom'));
  }
  tjek('B2 F8 noten: robotter tæller med, og /admin besøges af scannere', sid.querySelector('.besoeg-side-note')?.textContent.includes('Robotter tæller med') && sid.querySelector('.besoeg-side-note')?.textContent.includes('/admin'));
  tjek('B2 F8 kun stien er klikbar; tallene er ikke', [...sidRk, ...rk404].every(r => r.querySelector('th button[data-gaa]') && !r.querySelector('td button, td [data-gaa]')) && sidRk[1]?.querySelector('button')?.getAttribute('aria-label') === 'Vis visninger af /produkter pr. dag (620 visninger)');
  sidRk[1]?.querySelector('button')?.click?.(); await sov(80);
  tjek('B2 F8 et klik på en sti lægger filtret: kaldet har stien, chip med, og grafen er visninger af siden pr. dag', s.w.location.hash === `#besoegende?${DOM}&sti=%2Fprodukter` && sidst(s, 'besoegende')[1].sti === '/produkter' && q('.besoeg-sti-chip')?.textContent === '/produkter' && q('#besoeg-graf h2')?.textContent === 'Visninger af /produkter pr. dag' && qa('#besoeg-graf .dyk-soejle').length === 30, s.w.location.hash);
  tjek('B2 F3 med en sti følger flisen Besøg stien, og de unikke siger "alle sider"', fl(s, 'Besøg på /produkter på 30 dage')?.querySelector('.sflise-tal')?.textContent === '410' && !fl(s, 'Besøg på /produkter')?.querySelector('.besoeg-robot-linje') && fl(s, 'i går')?.querySelector('.besoeg-alle')?.textContent === 'alle sider' && qa('.besoeg-alle').length === 4);
  rk404.length && q('#besoeg-sider .besoeg-404 button') && q('#besoeg-sider .besoeg-404 button')?.click?.(); await sov(80);
  tjek('B2 F8 en 404-sti er også et filter, og der er højst ét filter ad gangen', s.w.location.hash === `#besoegende?${DOM}&sti=%2Fadmin` && !s.w.location.hash.includes('produkter'), s.w.location.hash);

  /* F3: land som filter. */
  const l = side('#besoegende?' + DOM + '&periode=30&land=DK', BES());
  await sov(80);
  tjek('B2 F3 med et land følger flisen Besøg landet ("Besøg fra Danmark på 30 dage"), og de unikke siger "alle lande"', fl(l, 'Besøg fra Danmark på 30 dage')?.querySelector('.sflise-tal')?.textContent === '2.810' && [...l.d.querySelectorAll('.besoeg-alle')].map(x => x.textContent).join() === 'alle lande,alle lande,alle lande,alle lande' && !l.d.querySelector('.besoeg-robot-linje'), l.d.querySelector('.besoeg-fliser')?.textContent);
  l.d.querySelector('#besoeg-sider .besoeg-sider button')?.click?.(); await sov(80);
  tjek('B2 et nyt filter erstatter det gamle (land → sti)', l.w.location.hash === `#besoegende?${DOM}&periode=30&sti=%2F` && sidst(l, 'besoegende')[1].land === null, l.w.location.hash);

  /* F2: et år pr. uge. */
  const a = side('#besoegende?' + DOM + '&periode=aar', BES());
  await sov(80);
  const uger = [...a.d.querySelectorAll('#besoeg-graf .dyk-soejle')], ugeKlik = uger.filter(g => g.hasAttribute('data-gaa'));
  const delvis = BESOEG_AAR.uger.find(u => u.n !== null && u.med < 7 && u.dage === 7), delvisG = uger[BESOEG_AAR.uger.indexOf(delvis)];
  tjek('B2 F2 et år: én søjle pr. uge (mandag–søndag), overskriften siger pr. uge, og ingen dag-links', uger.length === BESOEG_AAR.uger.length && uger.length >= 52 && uger.length <= 54 && a.d.querySelector('#besoeg-graf h2')?.textContent === 'Unikke besøgende pr. uge' && !a.d.querySelector('#besoeg-graf [data-dyk]') && BESOEG_AAR.uger.every(u => new Date(u.dag + 'T00:00:00Z').getUTCDay() === 1), `${uger.length} ${a.d.querySelector('#besoeg-graf h2')?.textContent}`);
  /* F9 (V-BESOEG.2 FIX 1): uger har en smallere mindstebredde (14 px), så et år kan ses på én gang; aksen viser måneder. */
  const minBredde = (x, sel) => { const e = x.d.querySelector(sel), k = e && [...e.classList].find(c => /^vg-t\d+$/.test(c)); return k ? ([...x.w.hmTegn.ark.cssRules].find(r => r.selectorText === '.' + k)?.cssText || '') : ''; };
  const mndForventet = BESOEG_AAR.uger.filter((u, i, x) => i > 0 && u.dag.slice(0, 7) !== x[i - 1].dag.slice(0, 7)).map(u => a.w.hmSprog.maaned(u.dag));
  tjek('F9 et år: mindstebredden er 14 px pr. uge (ikke 24)', minBredde(a, '#besoeg-graf .dyk-diagram').includes(`${BESOEG_AAR.uger.length} * 14px`), minBredde(a, '#besoeg-graf .dyk-diagram'));
  tjek('F9 et år: aksen viser måneder (ved første uge i en ny måned)', [...a.d.querySelectorAll('#besoeg-graf .dyk-x b')].map(b => b.textContent).join() === mndForventet.join() && mndForventet.length >= 11 && mndForventet.includes('jan.'), [...a.d.querySelectorAll('#besoeg-graf .dyk-x b')].map(b => b.textContent).join());
  tjek('B2 F2 værktøjstippet siger "N af 7 dage", når der mangler dage, og ugen uden tal er et hul uden link', delvisG?.querySelector('title')?.textContent === `Ugen fra ${a.w.hmTegn.datoLang(delvis.fra)} til ${a.w.hmTegn.datoLang(delvis.til)}: ${a.w.hmSprog.tal(delvis.n)} (3 af 7 dage)` && uger[0]?.classList.contains('dyk-uhentet') && !uger[0]?.hasAttribute('data-gaa'), delvisG && delvisG?.querySelector('title')?.textContent);
  const ugen = ugeKlik.at(-1), sidsteUge = BESOEG_AAR.uger.at(-1);
  tjek('B2 F2 et klik på en uge sætter perioden til ugen (ikke "Trafik den …")', ugen?.dataset.gaa === `besoegende?${DOM}&fra=${sidsteUge.fra}&til=${sidsteUge.til}` && ugen?.getAttribute('aria-label').startsWith('Ugen fra'), ugen?.dataset.gaa);
  ugen?.dispatchEvent(new a.w.MouseEvent('click', { bubbles: true })); await sov(80);
  tjek('B2 F2 ugen åbnes: kaldet har ugens Fra/Til', sidst(a, 'besoegende')[1].periode.spaend && sidst(a, 'besoegende')[1].periode.spaend.fra === sidsteUge.fra && sidst(a, 'besoegende')[1].periode.spaend.til === sidsteUge.til, JSON.stringify(sidst(a, 'besoegende')[1].periode));
  const tre = side('#besoegende?' + DOM + '&periode=30&land=DK', BES());
  await sov(80);
  tjek('F9 dag-grafen (30 dage) er uændret: 24 px pr. dag og datoer på aksen', minBredde(tre, '#besoeg-graf .dyk-diagram').includes('30 * 24px') && [...tre.d.querySelectorAll('#besoeg-graf .dyk-x b')].every(b => /^\d+\/\d+$/.test(b.textContent)), minBredde(tre, '#besoeg-graf .dyk-diagram'));
  tjek('B2 F2 30 dage er stadig én søjle pr. dag, og en dag åbner "Trafik den …"', tre.d.querySelectorAll('#besoeg-graf .dyk-soejle').length === 30 && !tre.d.querySelector('#besoeg-graf [data-gaa]') && tre.d.querySelectorAll('#besoeg-graf [data-dyk]').length === 30 && tre.d.querySelector('#besoeg-graf h2')?.textContent.endsWith('pr. dag'));

  /* Intet klikbart uden data, og "ikke tilgængelig" / "ikke hentet" for robotter og sider. */
  const TOM2 = { ...BESOEG_UD, robot30: null, robotter: [], robot_fra: null, ipklasse: null, sider: [], sider_i_alt: 0, sider_404: [], sider_forside: [], side_fra: null, robot_ikke: ['wi24rd.com'], side_ikke: [] };
  const t = side('#besoegende?' + DOM, BES({ besoegende: TOM2 })), te = side('#besoegende?samlet=1', BES({ besoegende: { ...TOM2, robot_ikke: ['a.wi24rd.com', 'wi24rd.com'], side_ikke: ['wi24rd.com'] } }));
  await sov(80);
  tjek('B2 robotter ikke tilgængelige og sider ikke hentet: linjerne siger det, og der er intet at klikke på i de to afsnit', t.d.querySelector('.besoeg-robot-ikke')?.textContent === 'Kendte robotter er ikke tilgængelige hos Cloudflare for wi24rd.com. Resten af siden virker.' && t.d.querySelector('#besoeg-sider .dyk-tom')?.textContent.startsWith('De mest besøgte sider er ikke hentet endnu') && !t.d.querySelector('#besoeg-robotter [data-gaa], #besoeg-robotter [data-dyk], #besoeg-sider [data-gaa], #besoeg-sider [data-dyk]') && !t.d.querySelector('.besoeg-klasse'), t.d.querySelector('#besoeg-robotter')?.textContent);
  tjek('B2 Samlet: linjerne nævner domænerne', te.d.querySelector('.besoeg-robot-ikke')?.textContent === 'Kendte robotter er ikke tilgængelige hos Cloudflare for a.wi24rd.com, wi24rd.com. Resten af siden virker.' && te.d.querySelector('.besoeg-side-ikke')?.textContent === 'De mest besøgte sider er ikke tilgængelige hos Cloudflare for wi24rd.com. Resten af siden virker.');

  /* Engelsk. */
  const en = side('#besoegende?' + DOM, BES(), 'en', 'macos');
  await sov(80);
  tjek('B2 engelsk: robot-linjen, Known robots, Most visited pages og Pages that do not exist', en.d.querySelector('.besoeg-robot-linje')?.textContent === 'of which 980 from known robots (23.3 %)' && en.d.querySelector('#besoeg-robotter h2')?.textContent === 'Known robots' && en.d.querySelector('#besoeg-sider h2')?.textContent === 'Most visited pages' && en.d.querySelector('.besoeg-404 h3')?.textContent === 'Pages that do not exist', en.d.querySelector('.besoeg-robot-linje') && en.d.querySelector('.besoeg-robot-linje')?.textContent);
  const kode = udenKommentarer(ui('assets/visning-besoegende.js'));
  tjek('B2 visning-besoegende.js: ingen innerHTML og ingen style=', !/innerHTML|\.style\b|style=/.test(kode));
  const sprogKode = ui('assets/sprog.js'), bes = sprogKode.slice(sprogKode.indexOf('bes: {'), sprogKode.indexOf('ang: {'));
  tjek('B2 de nye tekster: intet "døgn" og intet løfte om 100 %', !/døgn|100 %|100%/.test(bes));
}

// ── F5′: ingen forbindelse efter dvale (V-BESOEG.2) ──
{
  const st = { zone: null, navn: null, doegn_faerdige: 229, doegn_i_alt: 229, zoner_faerdige: 7, zoner_i_alt: 7, zoner_opdateret: 6, tilstand: 'faerdig' };
  for (const [sprog, en, flere, generel] of [
    ['da', 'Ingen forbindelse til Cloudflare, så xyz.wi24rd.com kunne ikke hentes. Prøver igen af sig selv.', 'Ingen forbindelse til Cloudflare, så 2 domæner kunne ikke hentes. Prøver igen af sig selv.', 'fejl i programmet'],
    ['en', 'No connection to Cloudflare, so xyz.wi24rd.com could not be fetched. Trying again by itself.', 'No connection to Cloudflare, so 2 domains could not be fetched. Trying again by itself.', 'error occurred in the program'],
  ]) {
    const s = side('#overblik', { token_status: { sat: true }, zones_cache: { zoner: [], hentet: null }, zones: [], overblik: OVERBLIK, valg_hent: ['z1'], koe_status: null }, sprog);
    await sov(60);
    s.emit('hentekoe', { ...st, zoner_fejl: 1, fejl: { kode: 'forbindelse' }, fejl_navn: 'xyz.wi24rd.com', fortsaetter_kl: '2026-11-03T09:02:00.000Z' }); await sov(20);
    const tekst = koeTekst(s.d).textContent, kort = s.d.querySelector('#koe .fodstatus-tekst')?.textContent;
    tjek(`F5′ ${sprog}: én domæne uden forbindelse: båndet og den gule linje siger det i klart sprog med domænet`, tekst === en && s.d.getElementById('koe-besked')?.textContent === en && s.d.getElementById('koe').dataset.status === 'warn' && kort === (sprog === 'da' ? 'Ingen forbindelse · prøver igen' : 'No connection · trying again') && !tekst.includes(generel), `${kort} | ${tekst}`);
    s.emit('hentekoe', { ...st, zoner_fejl: 2, fejl: { kode: 'forbindelse' }, fejl_navn: 'xyz.wi24rd.com' }); await sov(20);
    tjek(`F5′ ${sprog}: to domæner: antallet i stedet for navnet`, koeTekst(s.d).textContent === flere, koeTekst(s.d).textContent);
    s.emit('hentekoe', { ...st, zoner_fejl: 1, fejl: { kode: 'svar' }, fejl_navn: 'xyz.wi24rd.com' }); await sov(20);
    tjek(`F5′ ${sprog}: en anden fejl bruger stadig den almindelige tekst`, koeTekst(s.d).textContent.includes(sprog === 'da' ? 'kunne ikke hentes: Uventet svar fra Cloudflare.' : 'could not be fetched: Unexpected answer from Cloudflare.'), koeTekst(s.d).textContent);
  }
}

// ── Menulinjen ved netfejl (V-BESOEG.2 FIX 1, sideeffekt 1): samme ord som båndet, kort form. Teksten laves i Rust (agent::menulinje_tekst, testet dér). ──
{
  const agent = fs.readFileSync(path.join(repo, 'src-tauri/src/agent.rs'), 'utf8'), S = side('#overblik', DYK({})).w.hmSprog, E = side('#overblik', DYK({}), 'en').w.hmSprog;
  await sov(40);
  const da = 'Ingen forbindelse til Cloudflare', en = 'No connection to Cloudflare';
  tjek('Menulinjen ved netfejl: "Ingen forbindelse til Cloudflare · prøver igen …" som båndet (da/en), og ikke "1 domæne fejlede"', agent.includes(`"${da} · prøver igen {}"`) && agent.includes(`"${en} · trying again {}"`) && /Fase::Faerdig if s\.zoner_fejl > 0 && s\.fejl == Some\(Fejl::Forbindelse\)/.test(agent) && S.T.koeNet.startsWith(da) && E.T.koeNet.startsWith(en));
}

// ── F7: kun lande med Radar-tal (V-BESOEG.2) ──
{
  const ekstra = { autostart_hent: false, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} }, data_status: { bytes: 1, foerste: null, sidste: null, domaener: 0 } };
  const s = side('#land', LANDV({ land_hent: { land: 'DK', forslag: 'US', med_tal: ['SE', 'DK', 'XX'] }, ...ekstra }));
  await sov(90);
  const valg = id => [...(id === 'vg-land' ? landValg(s.d) : s.d.getElementById(id)).options].map(o => o.value);
  tjek('F7 landevælgeren i båndet viser kun lande med tal (efter navn), plus det tomme valg', valg('vg-land').join() === ',DK,SE', valg('vg-land').join());
  tjek('F7 Indstillinger › Land viser de samme lande', valg('indst-land').join() === ',DK,SE', valg('indst-land').join());
  tjek('F7 "Skift til …" vises ikke for et land uden tal (US)', s.d.getElementById('indst-land-forslag').hidden && !s.d.querySelector('#land-rod .land-valg button'));
  const ingen = side('#land', LANDV({ land_hent: { land: 'TO', forslag: null, med_tal: ['DK'] }, ...ekstra }));
  await sov(90);
  tjek('F7 ingen undtagelser: et gemt land uden tal står ikke i listen', [...landValg(ingen.d).options].map(o => o.value).join() === ',DK');
  const f = side('#land', LANDV({ land_hent: { land: 'DK', forslag: 'SE', med_tal: ['DK', 'SE'] }, ...ekstra }));
  await sov(90);
  tjek('F7 "Skift til Sverige" vises, når Sverige har tal', !f.d.getElementById('indst-land-forslag').hidden && f.d.getElementById('indst-land-forslag')?.textContent === 'Skift til Sverige');
  const h2 = [...s.d.querySelectorAll('#land-rod h2, #land-rod h3')].map(x => x.textContent);
  tjek('F7 overskrifterne siger, at de to afsnit ikke afhænger af landet', h2.includes('Dine domæner og hele verden') && h2.includes('Hvor angreb mod dine domæner kom fra (alle lande)'), h2.join(' | '));
  const en = side('#land', LANDV({ land_hent: { land: 'DK', forslag: null, med_tal: ['DK'] }, ...ekstra }), 'en', 'macos');
  await sov(90);
  const h2e = [...en.d.querySelectorAll('#land-rod h2, #land-rod h3')].map(x => x.textContent);
  tjek('F7 engelsk: "Your domains and the whole world" og "(all countries)"', h2e.includes('Your domains and the whole world') && h2e.includes('Where attacks on your domains came from (all countries)'), h2e.join(' | '));
}

// ── <Land> lige nu og Verden ──
{
  const s = side('#land?kode=DK', LANDV());
  await sov(60);
  const { d, w } = s, rod = d.getElementById('land-rod');
  tjek('L visningen står med landets navn, og kaldene har landet', synlige(d).join() === 'land' && d.getElementById('land-h').textContent === 'Danmark lige nu' && s.kald.some(k => k[0] === 'land_visning' && k[1].kode === 'DK' && k[1].waf === false), d.getElementById('land-h').textContent);
  tjek('L navnet følger landet i titlen og sidebjælken', d.title.startsWith('Danmark lige nu · ') && d.getElementById('nav-land').textContent === 'Danmark lige nu', d.title);
  tjek('L visningen beder om nye tal, når den åbnes', s.kald.some(k => k[0] === 'radar_opdater' && k[1].kode === 'DK'));
  tjek('L landevælgeren står i båndet, og domænevælgeren gør ikke', !d.getElementById('band-land').hidden && d.getElementById('band-land').closest('#baand') && landValg(d).value === 'DK');
  tjek('L to faner, og sidebjælken har ⌘6', [...d.querySelectorAll('#land-faner .cb:not([hidden])')].length === 2 && d.querySelector('#land-faner').textContent === 'DanmarkVerden' && d.querySelector('a[data-visning="land"]').getAttribute('aria-keyshortcuts') === 'Control+6');
  const kurver = [...rod.querySelectorAll('polyline')].map(p => p.getAttribute('class'));
  tjek('L to kurver på én akse, mine og verden', new Set(kurver).size === 2 && kurver.every(k => /vg-k-(mit|verden)/.test(k)) && !rod.textContent.includes('beregnet'), kurver.join());
  tjek('L et hul bryder min kurve', kurver.filter(k => k.includes('vg-k-mit')).length === 2, String(kurver.length));
  const dage = [...rod.querySelectorAll('svg [data-dyk]')];
  tjek('L kurven er ét Tab-stop', dage.length === 23 && dage.filter(e => e.getAttribute('tabindex') === '0').length === 1 && dage.filter(e => e.getAttribute('tabindex') === '-1').length === 22, String(dage.length));
  const q = new URLSearchParams(dage[0].dataset.dyk);
  tjek('L min kurve åbner dagen i dyk for de valgte domæner', q.get('samlet') === '1' && q.get('dag') === landDage[1].dag && q.get('slags') === 'angreb', dage[0].dataset.dyk);
  tjek('L en dag uden angreb og et hul kan ikke åbnes', ![...rod.querySelectorAll('svg g')].filter(g => g.querySelector('title').textContent.includes('mine domæner 0') || g.querySelector('title').textContent.includes('mine domæner –')).some(g => g.hasAttribute('data-dyk')));
  dage[dage.length - 1].focus();
  dage[dage.length - 1].dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  tjek('L piletaster flytter mellem dagene', d.activeElement === dage[dage.length - 2] && dage[dage.length - 2].getAttribute('tabindex') === '0');
  tjek('L andelen som tal, med kilde og mål hver for sig', rod.textContent.includes('Danmark var mål for 0,4 % af angrebene i går.') && rod.textContent.includes('Danmark som mål'), rod.textContent.slice(0, 300));
  tjek('L dag for dag: uden for top 100 står som ord, ikke som 0', [...rod.querySelectorAll('.land-dage li')].map(l => l.textContent).join('|') === '2. november0,4 %|1. novemberikke i top 100', [...rod.querySelectorAll('.land-dage li')].map(l => l.textContent).join('|'));
  tjek('L dag for dag er ikke klikbar', !rod.querySelector('.land-dage button, .land-dage [data-gaa]'));
  const mod = d.getElementById('land-kilde'), kol = [...mod.querySelectorAll('.vg-tre > div')];
  tjek('L sammenligningen: to kolonner side om side, fra målsiden', kol.map(k => k.querySelector('h3').textContent).join('|') === 'De største kilder til angreb mod Danmark|Hvor angreb mod dine domæner kom fra (alle lande)', mod.textContent.slice(0, 200));
  tjek('L sammenligningen: 4 uger er valgt, og landets kolonne har Radars procenter', d.querySelector('#baand #land-mod .cb:not([hidden])[aria-pressed="true"]').textContent === '4 uger' && kol[0].textContent.includes('Tyskland') && kol[0].textContent.includes('30 %'), kol[0].textContent);
  tjek('L sammenligningen: landets kolonne kan ikke klikkes', !kol[0].querySelector('button, [data-dyk], [data-gaa]'));
  const minKnap = kol[1].querySelector('button'), mq = new URLSearchParams(minKnap.dataset.dyk);
  tjek('L sammenligningen: dit land åbner dyk med land og samme periode', mq.get('samlet') === '1' && mq.get('land') === 'US' && mq.get('slags') === 'angreb' && !mq.has('periode'), minKnap.dataset.dyk);
  tjek('L "Særligt hos dig" står kun ved det, Rust har mærket, og i knappens navn', kol[1].querySelectorAll('.vg-saerligt').length === 1 && minKnap.querySelector('.vg-saerligt').textContent === 'Særligt hos dig' && minKnap.getAttribute('aria-label').includes('Særligt hos dig'), kol[1].innerHTML.slice(0, 200));
  tjek('L note om kilde-lande med landets navn', mod.textContent.includes('Angriberens land bestemmes af IP-adressen og kan skyldes VPN eller lejede servere. Det gælder både for Danmark og for dine domæner, så sammenligningen er fair, men landet siger ikke, hvem angriberen er.'));
  tjek('L "Angreb fra <land>" og top-parrene er væk', !rod.textContent.includes('Angreb fra') && !rod.textContent.includes('→') && !('landFraH' in w.hmSprog.T), rod.textContent.slice(0, 200));
  const andelKurve = d.getElementById('land-maal').querySelector('svg');
  tjek('L andelen er en lille kurve, målt andel og aldrig antal', andelKurve === null, 'to punkter, hvoraf ét mangler, giver ingen kurve');
  const uf = [...rod.querySelectorAll('.land-udfald li')];
  tjek('L forstyrrelser: dato, årsag, varighed og netværk i klarsprog', uf.length === 2 && uf[0].textContent === '30. oktober Et kabel blev kappet · 3 timer · ét netværkBerørte netværk: Fjord Net, Bakke Net', uf[0] && uf[0].textContent);
  tjek('L forstyrrelser: ukendt årsag og tom slutdato er ærlige, og intet kan klikkes', uf[1].textContent === '20. oktober Ukendt årsag · ingen slutdato oplyst' && !rod.querySelector('.land-udfald button'), uf[1] && uf[1].textContent);
  tjek('L intet står i ord, når Rust ikke sender ord (små tal)', !rod.querySelector('.dom'));
  const kilde = rod.querySelector('.radar-kilde button');
  tjek('L kilde og licens under tallene', kilde.textContent === 'Kilde: Cloudflare Radar, CC BY-NC 4.0' && kilde.getAttribute('aria-label').includes('browser'));
  kilde.click(); await sov(10);
  tjek('L kilden åbner Radar gennem Rust', s.kald.some(k => k[0] === 'aabn_radar'));
  const foer = s.kald.filter(k => k[0] === 'land_visning').length;
  s.emit('radar');
  await sov(30);
  tjek('L hændelsen radar tegner igen', s.kald.filter(k => k[0] === 'land_visning').length === foer + 1);
  const v = landValg(d);
  v.value = 'SE';
  v.dispatchEvent(new w.Event('change', { bubbles: true }));
  /* V-WIN.1: venter på overskriften (højst 2 s) i stedet for faste 60 ms; på en langsommere maskine (Windows-VM) nåede den ikke. */
  for (let i = 0; i < 100 && d.getElementById('land-h').textContent !== 'Sverige lige nu'; i++) await sov(20);
  tjek('L båndets vælger gemmer landet, og siden står på det uden kode i adressen', s.kald.some(k => k[0] === 'land_saet' && k[1].kode === 'SE') && !w.location.hash.includes('kode=') && d.getElementById('land-h').textContent === 'Sverige lige nu' && d.getElementById('nav-land').textContent === 'Sverige lige nu' && v.value === 'SE', w.location.hash + ' ' + d.getElementById('land-h').textContent);

  const vd = side('#land?kode=DK&fane=verden', LANDV());
  await sov(60);
  const vr = vd.d.getElementById('land-rod'), lister = [...vr.querySelectorAll('.vg-tre > div')];
  tjek('L Verden: mest ramte, flest fra, produkter, robotter og formål', ['Mest ramte lande', 'Flest angreb fra', 'Hvad der stoppede dem'].every((h, i) => lister[i].querySelector('h3').textContent === h) && vr.textContent.includes('Robottrafik') && vr.textContent.includes('38,5 %') && vr.textContent.includes('AI-robotter efter formål') && vr.textContent.includes('Træning'), vr.textContent.slice(0, 200));
  tjek('L Verden: ingen kurve og ingen andel', !vr.querySelector('polyline') && !vd.d.getElementById('land-maal'));
  const b = i => [...lister[i].querySelectorAll('li')];
  tjek('L Verden: et land går til fanen med landet', b(0)[0].querySelector('button').dataset.gaa === 'land?kode=US&afsnit=maal' && b(1)[0].querySelector('button').dataset.gaa === 'land?kode=CN&afsnit=kilde');
  tjek('L Verden: Tor har ingen fane', !b(1)[1].querySelector('button'));
  tjek('L Verden: kun WAF har data bag, de andre produkter er tekst', b(2)[1].querySelector('button').dataset.gaa === 'land?produkt=WAF' && !b(2)[0].querySelector('button'));
  tjek('L Verden: Radars rene procenter er ikke klikbare', [...vr.querySelectorAll('.sflise')].every(f => f.tagName === 'DIV' && !f.querySelector('button')) && ![...vr.querySelectorAll('.vg-blok')][1].querySelector('button[data-gaa], button[data-dyk]'));
  tjek('L Verden: kilde og licens', vr.querySelector('.radar-kilde'));
  tjek('L Verden: ukendte formål står, som de er', vr.textContent.includes('Noget nyt'));

  const wf = side('#land?produkt=WAF', LANDV());
  await sov(60);
  tjek('L WAF: verden er WAF, og filteret kan fjernes', wf.kald.some(k => k[0] === 'land_visning' && k[1].waf === true) && wf.d.getElementById('land-rod').textContent.includes('Verden, WAF') && wf.d.querySelector('#land-rod [data-gaa="land"]'));

  const mn = side('#land?kode=DK', LANDV({ land_visning: { ...LAND_UD, ord: { dag: '2026-11-02', angreb: 40, snit: 10, tendens: 'saerligt_dig' } } }));
  await sov(60);
  tjek('L gul-reglen opfyldt: sætningen står', mn.d.querySelector('#land-rod .dom').textContent.includes('Stigningen er din egen') && mn.d.querySelector('#land-rod .dom').textContent.includes('40 angreb den 2. november (snit 10)'));
  const fg = side('#land?kode=DK', LANDV({ land_visning: { ...LAND_UD, ord: { dag: '2026-11-02', angreb: 40, snit: 10, tendens: 'foelger' } } }));
  await sov(60);
  tjek('L følger: siger kun noget om WAF-angreb, aldrig om en regel', fg.d.querySelector('#land-rod .dom').textContent.includes('følger den globale tendens') && fg.d.querySelector('#land-rod .dom').textContent.includes('WAF-angreb') && !/react|cve|wordpress/i.test(fg.d.querySelector('#land-rod .dom').textContent));
  const ud = side('#land?kode=DK', LANDV({ land_visning: { ...LAND_UD, andel: [{ dag: '2026-11-02', vaerdi: null }] } }));
  await sov(60);
  tjek('L uden for top 100', ud.d.getElementById('land-rod').textContent.includes('Danmark var ikke blandt de 100 mest ramte lande i går.'));
  const ld = side('#land?kode=DK', LANDV({ land_visning: { ...LAND_UD, andel: [{ dag: '2026-10-30', vaerdi: 1.2 }] } }));
  await sov(60);
  tjek('L et ældre døgn står med dato', ld.d.getElementById('land-rod').textContent.includes('Danmark var mål for 1,2 % af angrebene den 30. oktober.'));
  const ft = side('#land?kode=DK', LANDV({ land_visning: { ...LAND_UD, fejl: { kode: 'radar', status: 403 } } }));
  await sov(60);
  const adv = ft.d.querySelector('#land-rod .vg-advarsel');
  tjek('L en Radar-fejl står kun i visningen, og tallene står stadig', adv.textContent.includes('Cloudflare Radar svarer ikke') && adv.textContent.includes('Dine egne tal virker stadig') && ft.d.querySelector('#land-rod polyline') && ft.d.getElementById('koe').hidden, adv.textContent);
  tjek('L ingen "ekstra rettighed": hjælpen siger stadig præcis to rettigheder', !ui('assets/sprog.js').includes('ekstra rettighed') && ft.w.hmSprog.T.tokenAabnNote.includes('de to rettigheder'));
  const tom = side('#land?kode=DK', LANDV({ land_visning: { ...LAND_UD, hentet: null, verden_dag: null, andel: [], par: [], maal: [], kilde: [] } }));
  await sov(60);
  tjek('L første gang: tallene hentes', tom.d.getElementById('land-rod').textContent.includes('hentes') && tom.d.getElementById('land-rod').textContent.includes('Ingen tal for Danmark endnu.'));

  /* Landet første gang */
  const reg = sprog => w2 => Object.defineProperty(w2.navigator, 'language', { value: sprog, configurable: true });
  const f1 = side('#land', LANDV({ land_hent: { land: null, forslag: null } }), 'da', 'windows', reg('da-DK'));
  await sov(70);
  tjek('L første gang: landet kommer fra systemets region og gemmes', f1.kald.some(k => k[0] === 'land_saet' && k[1].kode === 'DK') && f1.kald.some(k => k[0] === 'land_visning' && k[1].kode === 'DK'), JSON.stringify(f1.kald.filter(k => k[0].startsWith('land'))));
  const f2 = side('#land', LANDV({ land_hent: { land: null, forslag: 'SE' } }), 'da', 'windows', reg('da'));
  await sov(70);
  const valgB = f2.d.querySelector('#land-rod .land-valg button');
  tjek('L uden region: brugeren vælger selv, med "Skift til"', !f2.kald.some(k => k[0] === 'land_saet') && !f2.kald.some(k => k[0] === 'land_visning') && valgB && valgB.textContent === 'Skift til Sverige' && f2.d.getElementById('land-rod').textContent.includes('Vælg det land'), f2.d.getElementById('land-rod').textContent);
  valgB.click(); await sov(70);
  tjek('L forslaget gemmer landet og åbner det', f2.kald.some(k => k[0] === 'land_saet' && k[1].kode === 'SE') && f2.d.getElementById('land-h').textContent === 'Sverige lige nu', f2.w.location.hash);
  const f3 = side('#land', LANDV({ land_hent: { land: null, forslag: 'ZZ' } }), 'da', 'windows', reg('es-419'));
  await sov(70);
  tjek('L region som tal og ukendt forslag: vælg selv, aldrig en fejl', !f3.d.querySelector('#land-rod .vg-roed') && !f3.d.querySelector('#land-rod .land-valg') && f3.d.getElementById('land-rod').textContent.includes('Vælg det land'), f3.d.getElementById('land-rod').textContent);
  const f4 = side('#land?kode=ZZ', LANDV({ land_hent: { land: 'XY', forslag: null } }), 'da', 'windows', reg('da'));
  await sov(70);
  tjek('L ukendt kode i adressen og i indstillingen: vælg selv, aldrig en fejl', !f4.d.querySelector('#land-rod .vg-roed') && !f4.kald.some(k => k[0] === 'land_visning') && f4.d.getElementById('land-rod').textContent.includes('Vælg det land'));
  const f5 = side('#land?kode=SE', LANDV());
  await sov(70);
  tjek('L kode i adressen viser landet uden at gemme det', f5.kald.some(k => k[0] === 'land_visning' && k[1].kode === 'SE') && !f5.kald.some(k => k[0] === 'land_saet') && f5.d.getElementById('nav-land').textContent === 'Danmark lige nu');

  /* Indstillinger */
  const ind = side('#indstillinger', LANDV({ land_hent: { land: 'DK', forslag: 'SE' }, autostart_hent: false, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} }, data_status: { bytes: 1, foerste: null, sidste: null, domaener: 0 } }));
  await sov(80);
  const iv = ind.d.getElementById('indst-land'), fk = ind.d.getElementById('indst-land-forslag');
  tjek('L Indstillinger: landet og forslaget', iv.value === 'DK' && !fk.hidden && fk.textContent === 'Skift til Sverige', iv.value);
  iv.value = 'NO';
  iv.dispatchEvent(new ind.w.Event('change', { bubbles: true }));
  await sov(30);
  tjek('L Indstillinger: et skift gemmes', ind.kald.some(k => k[0] === 'land_saet' && k[1].kode === 'NO') && ind.d.getElementById('nav-land').textContent === 'Norge lige nu', ind.d.getElementById('nav-land').textContent);

  /* Ét land overalt */
  const u = side('#land?kode=US', LANDV({ land_hent: { land: 'US', forslag: null }, autostart_hent: false, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} }, data_status: { bytes: 1, foerste: null, sidste: null, domaener: 0 } }));
  await sov(80);
  u.tast(',', { ctrlKey: true });
  await sov(50);
  const ui2 = u.d.getElementById('indst-land');
  ui2.value = 'DK';
  ui2.dispatchEvent(new u.w.Event('change', { bubbles: true }));
  await sov(40);
  u.tast('6', { ctrlKey: true });
  await sov(80);
  const etLand = (x, navn, k) => x.d.getElementById('land-h').textContent === `${navn} lige nu` && x.d.getElementById('nav-land').textContent === `${navn} lige nu` && landValg(x.d).value === k && x.d.querySelector('#land-faner .cb:not([hidden])').textContent === navn && x.d.querySelector('#land-maal h2').textContent === `${navn} som mål` && x.d.querySelector('#land-kilde h3').textContent === `De største kilder til angreb mod ${navn}`;
  tjek('L ét land: skift i Indstillinger → ⌘6: overskrift, vælger, fane, afsnit og sidebjælke siger samme land', etLand(u, 'Danmark', 'DK') && u.w.location.hash === '#land', `${u.w.location.hash} ${u.d.getElementById('land-h').textContent} ${landValg(u.d).value}`);
  u.emit('visning', 'overblik');
  await sov(40);
  u.emit('visning', 'land');
  await sov(80);
  tjek('L ét land: programmenuen åbner også det gemte land', etLand(u, 'Danmark', 'DK') && u.w.location.hash === '#land', u.w.location.hash);
  const aa = side('#land', LANDV());
  await sov(70);
  aa.d.getElementById('indst-land').value = 'NO';
  aa.d.getElementById('indst-land').dispatchEvent(new aa.w.Event('change', { bubbles: true }));
  await sov(80);
  tjek('L ét land: skift, mens #land er åben, slår igennem med det samme', etLand(aa, 'Norge', 'NO'), aa.d.getElementById('land-h').textContent);
  const kig = side('#land?fane=verden', LANDV());
  await sov(70);
  kig.d.querySelector('#land-rod [data-gaa="land?kode=US&afsnit=maal"]').click();
  await sov(80);
  const hjem = kig.d.querySelector('#land-kig button');
  tjek('L kig: et land fra Verden står overalt på siden, men gemmes ikke', kig.d.getElementById('land-h').textContent === 'USA lige nu' && landValg(kig.d).value === 'US' && kig.d.querySelector('#land-faner .cb:not([hidden])').textContent === 'USA' && kig.d.querySelector('#land-maal h2').textContent === 'USA som mål' && !kig.kald.some(k => k[0] === 'land_saet'), kig.d.getElementById('land-h').textContent);
  tjek('L kig: sidebjælken bliver ved det gemte, og overskriften har vejen hjem', kig.d.getElementById('nav-land').textContent === 'Danmark lige nu' && hjem && hjem.textContent === 'Tilbage til Danmark', hjem && hjem.outerHTML);
  kig.tast('6', { ctrlKey: true });
  await sov(80);
  tjek('L kig: ⌘6 går til det gemte land', etLand(kig, 'Danmark', 'DK') && !kig.d.querySelector('#land-kig button'), kig.w.location.hash);
  kig.w.location.hash = '#land?kode=US';
  await sov(80);
  const hjem2 = kig.d.querySelector('#land-kig button');
  if (hjem2) hjem2.click();
  await sov(80);
  tjek('L kig: "Tilbage til" går til det gemte land', hjem2 && etLand(kig, 'Danmark', 'DK'), kig.w.location.hash);
  tjek('L det gemte lands egne links har ingen kode', [...kig.d.querySelectorAll('#land-faner .cb:not([hidden])')].length === 2 && kig.w.location.hash === '#land');

  /* Første valg */
  const sprogEn = reg('en-US');
  const t1 = side('#land', LANDV({ land_hent: { land: null, forslag: null } }), 'da', 'windows', w2 => { sprogEn(w2); tidszone('Europe/Copenhagen')(w2); });
  await sov(70);
  tjek('L første gang: Europe/Copenhagen + en-US → Danmark', t1.kald.some(k => k[0] === 'land_saet' && k[1].kode === 'DK') && !t1.kald.some(k => k[0] === 'land_saet' && k[1].kode === 'US') && t1.d.getElementById('land-h').textContent === 'Danmark lige nu', JSON.stringify(t1.kald.filter(k => k[0] === 'land_saet')));
  const t2 = side('#land', LANDV({ land_hent: { land: null, forslag: null } }), 'da', 'windows', w2 => { reg('sv-SE')(w2); tidszone('Mars/Olympus')(w2); });
  await sov(70);
  tjek('L første gang: ukendt tidszone → sproget', t2.kald.some(k => k[0] === 'land_saet' && k[1].kode === 'SE'));
  const t3 = side('#land', LANDV({ land_hent: { land: null, forslag: null } }), 'da', 'windows', w2 => { reg('da')(w2); tidszone('Etc/UTC')(w2); });
  await sov(70);
  tjek('L første gang: intet → brugeren vælger', !t3.kald.some(k => k[0] === 'land_saet') && t3.d.getElementById('land-rod').textContent.includes('Vælg det land'));
  const t4 = side('#land', LANDV({ land_hent: { land: 'SE', forslag: null } }), 'da', 'windows', tidszone('Europe/Copenhagen'));
  await sov(70);
  tjek('L tidszonen rører ikke et gemt land', !t4.kald.some(k => k[0] === 'land_saet'));
  tjek('L tidszone-tabellen: kilden står i filen, og hver zone har en landekode', KORT.tidszoner._kilde.includes('zone.tab') && KORT.tidszoner._kilde.includes('public domain') && KORT.tidszoner.zoner['Europe/Copenhagen'] === 'DK' && Object.values(KORT.tidszoner.zoner).every(k => /^[A-Z]{2}$/.test(k)) && Object.keys(KORT.tidszoner.zoner).length > 400);
  tjek('L tidszone-tabellen står i tredjepartslisten', fs.readFileSync(path.join(repo, 'THIRD_PARTY_LICENSES.md'), 'utf8').includes('`tidszoner.json`'));

  /* Knappen og fortryd */
  const tb = side('#indstillinger', LANDV({ land_hent: { land: 'DK', forslag: 'US' }, autostart_hent: false, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} }, data_status: { bytes: 1, foerste: null, sidste: null, domaener: 0 } }));
  await sov(80);
  const skiftK = tb.d.getElementById('indst-land-forslag'), tilK = tb.d.getElementById('indst-land-tilbage');
  tjek('L knappen siger, hvad den gør, og "Tilbage til" står ikke endnu', skiftK.textContent === 'Skift til USA' && tilK.hidden);
  skiftK.click();
  await sov(40);
  tjek('L efter et skift står "Tilbage til <tidligere land>"', !tilK.hidden && tilK.textContent === 'Tilbage til Danmark' && skiftK.hidden && tb.d.getElementById('indst-land').value === 'US', tilK.textContent);
  tilK.click();
  await sov(40);
  tjek('L "Tilbage til" gendanner det tidligere land og forsvinder', tb.d.getElementById('indst-land').value === 'DK' && tilK.hidden && !skiftK.hidden && tb.kald.filter(k => k[0] === 'land_saet').pop()[1].kode === 'DK');
  skiftK.click();
  await sov(40);
  tb.tast('1', { ctrlKey: true });
  await sov(50);
  tb.tast(',', { ctrlKey: true });
  await sov(50);
  tjek('L "Tilbage til" står, indtil man forlader Indstillinger', tilK.hidden, tilK.textContent);
  const ingenF = side('#indstillinger', LANDV({ land_hent: { land: 'DK', forslag: null }, autostart_hent: false, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} }, data_status: { bytes: 1, foerste: null, sidste: null, domaener: 0 } }));
  await sov(80);
  tjek('L uden et tydeligt forslag er der ingen knap', ingenF.d.getElementById('indst-land-forslag').hidden && !ingenF.d.getElementById('indst-dialog').textContent.includes('Foreslået'));

  /* Ramme, engelsk, Hvorfor */
  const en = side('#land?kode=DK', LANDV(), 'en');
  await sov(70);
  tjek('L engelsk: navnet følger landet', en.d.getElementById('land-h').textContent === 'Denmark now' && en.d.getElementById('land-rod').textContent.includes('Denmark was the target of 0.4% of the attacks yesterday.') && en.d.querySelector('#land-kilde h3').textContent === 'The largest sources of attacks on Denmark', en.d.getElementById('land-rod').textContent.slice(0, 200));
  const gv = side('', LANDV());
  await sov(70);
  gv.tast('6', { ctrlKey: true });
  await sov(70);
  tjek('L Ctrl+6 på Windows', gv.w.location.hash.startsWith('#land'), gv.w.location.hash);
  gv.tast('1', { ctrlKey: true });
  await sov(40);
  gv.emit('visning', 'land');
  await sov(70);
  tjek('L programmenuen: hændelsen visning åbner landet', gv.w.location.hash.startsWith('#land'), gv.w.location.hash);
  const hv1 = side('', LANDV({ overblik: [{ ...OVERBLIK[0], tendens: 'foelger' }, { ...OVERBLIK[1], tendens: 'saerligt_dig', status: 'gul' }, OVERBLIK[2]] }));
  await sov(70);
  const h = [...hv1.d.querySelectorAll('#overblik-raekker tr')].map(tr => hv(tr).textContent);
  tjek('L Hvorfor: sætningen står før reglerne, så den ikke handler om en regel', h[0].startsWith('30 angreb i går (snit 12,4) – alle stoppet. Følger den globale tendens. Mest et kendt hul i React (20)') && h[1].includes('Verden var normal i går, så stigningen er din egen. Mest '), h.join(' / '));
  tjek('L Hvorfor: status er den samme', hv1.d.querySelector('#overblik-raekker tr .chip .ord').textContent === 'Hold øje');
  const hv2 = side('', LANDV());
  await sov(70);
  tjek('L Hvorfor: uden Radar-tal står der ingen sammenligning', !/tendens|verden var normal/i.test(hv(hv2.d.querySelector('#overblik-raekker tr')).textContent));

  /* Hjælp og tekster */
  const hj = side('#land?kode=DK', LANDV());
  await sov(70);
  tjek('L hjælpen følger visningen med ordene', !hj.d.querySelector('.hjaelp-del[data-hjaelp=land]').hidden && [...hj.d.querySelectorAll('#ord-land dt')].map(x => x.textContent).join() === 'Cloudflare Radar,Indeks,Kilde og mål');
  const ids = ['radar', 'indeks', 'kildemaal', 'tendens'];
  tjek('L BOG: de nye ord findes på begge sprog', ids.every(id => hj.w.hmSprog.bogIds.includes(id) && hj.w.hmSprog.bog(id).alle && en.w.hmSprog.bog(id).alle !== hj.w.hmSprog.bog(id).alle));
  tjek('L slogan: ét sted, på Om og i guidens trin 1', [...hj.d.querySelectorAll('.velkomst .slogan')].length === 2 && hj.d.querySelector('#guide-trin-velkommen .filosofi-slogan').textContent === 'Sikkerhed er ikke noget, man køber. Det er noget, man forstår.' && hj.d.querySelector('#om-dialog .slogan') && en.d.querySelector('#om-dialog .slogan').textContent === "Security isn't something you buy. It's something you understand.");
  const da = fs.readFileSync(path.join(repo, 'README.da.md'), 'utf8'), enR = fs.readFileSync(path.join(repo, 'README.md'), 'utf8');
  tjek('L begge README: slogan under titlen og afsnittet', da.split('\n').slice(0, 5).join().includes('Sikkerhed er ikke noget, man køber.') && enR.split('\n').slice(0, 5).join().includes("Security isn't something you buy.") && da.includes('- **Danmark lige nu** (⌘6') && enR.includes('- **Denmark now** (⌘6'));
  tjek('L licens: egen kode er Apache-2.0, W\'s filer står som før', (t => t.includes('Programmets egen kode er under Apache-2.0-licensen') && !t.includes('egen kode er under MIT') && t.includes('samme ophavsmand, MIT'))(fs.readFileSync(path.join(repo, 'THIRD_PARTY_LICENSES.md'), 'utf8')));
  const kode = udenKommentarer(ui('assets/visning-land.js'));
  tjek('L visning-land.js: ingen innerHTML og ingen style=', !/innerHTML|\.style\b|style=/.test(kode));
  const bygge = fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8');
  tjek('L sikkerhedsporten: de nye kommandoer er tilladt og står i build.rs', ['land_hent', 'land_saet', 'land_visning', 'radar_opdater', 'aabn_radar'].every(c => cap.permissions.includes('allow-' + c.replace(/_/g, '-')) && bygge.includes(`"${c}"`)));
  const konf = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  tjek('L sikkerhedsporten: CSP har ingen nye værter', !/cloudflare|radar/i.test(JSON.stringify(konf.app.security)));
}

// ── Domænerne i Indstillinger (D1–D4) ──
/* domaener_saet husker listen, som Rust gør; overblik og valg_hent svarer kun med dem, der er slået til. */
const DOMV = (fravalgte = [], x) => {
  const st = { fra: new Set(fravalgte), nye: new Set((x && x.nye) || []) }, til = () => OVERBLIK.filter(r => !st.fra.has(r.id));
  return { ...MED_TOKEN, st, kortdata: KORT, koe_status: null, koe_prioritet: null, siden_sidst: { vis: false, nye: [], raekker: [] }, autostart_hent: false, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} }, data_status: { bytes: 1, foerste: null, sidste: null, domaener: 0 }, land_hent: { land: 'DK', forslag: null }, login_stier: { stier: [], forslag: [] },
    domaener_hent: () => OVERBLIK.map(r => ({ id: r.id, navn: r.navn, til: !st.fra.has(r.id), ny: st.nye.has(r.id) })), domaener_saet: a => { st.fra = new Set(OVERBLIK.map(r => r.id).filter(id => !a.valgte.includes(id))); for (const id of a.valgte) st.nye.delete(id); return null; }, domaene_afvis: a => { for (const id of a.zoner) st.nye.delete(id); return null; }, overblik: () => JSON.parse(JSON.stringify(til())), valg_hent: () => til().map(r => r.id), ...x };
};
{
  const s = side('#overblik', DOMV(['z2', 'z3']));
  await sov(70);
  const { d } = s, rk = [...d.querySelectorAll('#overblik-raekker tr')], note = d.getElementById('fravalgt-note');
  tjek('D2 Overblik: et fravalgt domæne står ikke i tabellen', rk.length === 1 && rk[0].textContent.includes('wi24rd.com') && !d.getElementById('overblik-tabel').textContent.includes('xyz.wi24rd.com'));
  tjek('D4 titlen tæller kun dem, der er til', d.getElementById('overblik-antal').textContent === '· 1 domæne', d.getElementById('overblik-antal').textContent);
  tjek('D4 de fravalgte nævnes ét sted, og linjen er klikbar', !note.hidden && note.textContent === '2 domæner er ikke valgt — Vælg domæner' && note.dataset.gaa === 'indstillinger?afsnit=domaener', note.textContent);
  note.click();
  await sov(60);
  tjek('D4 linjen åbner dialogen Domæner over Overblik', synlige(d).join() === 'overblik' && aabneDialoger(d) === 'domaener-dialog' && !s.w.location.hash.includes('indstillinger') && d.querySelector('#domaener-dialog #domaener-liste') !== null, s.w.location.hash + ' ' + aabneDialoger(d));

  const e1 = side('#overblik', DOMV(['z1']), 'en');
  await sov(70);
  tjek('D4 engelsk og ental', e1.d.getElementById('fravalgt-note').textContent === '1 domain is not chosen — Choose domains' && e1.d.getElementById('samlet').textContent === 'Attacks for all');

  const tom = side('#overblik', DOMV(['z1', 'z2', 'z3']));
  await sov(70);
  const boks = tom.d.getElementById('overblik-tom');
  tjek('Tom: intet valgt giver en venlig tekst med en knap', !boks.hidden && boks.textContent.includes('Du har ikke valgt nogen domæner endnu') && boks.textContent.includes('Vælg de domæner, Huginn skal holde øje med. Kun dem hentes og vises.') && boks.querySelector('button')?.textContent === 'Vælg domæner' && boks.querySelector('button')?.dataset.gaa === 'indstillinger?afsnit=domaener');
  tjek('Tom: tabel, fodnote, domslinje og knap er væk', tom.d.getElementById('overblik-rul').hidden && tom.d.getElementById('overblik-note').hidden && tom.d.getElementById('dom').hidden && tom.d.getElementById('samlet').hidden && tom.d.getElementById('fravalgt-note').hidden);
  const ang = side('#vaernet?samlet=1', DOMV(['z1', 'z2', 'z3']));
  await sov(70);
  tjek('Tom: Angreb viser velkomsten med samme tekst og knap', ang.d.getElementById('vagt').textContent.includes('Du har ikke valgt nogen domæner endnu') && ang.d.querySelector('#vagt .velkomst-situation button').dataset.gaa === 'indstillinger?afsnit=domaener', ang.d.getElementById('vagt').textContent);
  for (const [navn, hash, rod] of [['Robotter', '#robotter?samlet=1', 'robotter-rod'], ['Login', '#login?samlet=1', 'login-rod'], ['dyk', '#dyk?samlet=1', 'vagt']]) {
    const x = side(hash, DOMV(['z1', 'z2', 'z3'], VIS));
    await sov(70);
    tjek(`Tom: ${navn} viser velkomsten`, x.d.querySelector(`#${rod} .velkomst-situation`)?.textContent.includes('Du har ikke valgt nogen domæner endnu') && x.d.querySelector(`#${rod} .velkomst-situation button`)?.textContent === 'Vælg domæner', x.d.getElementById(rod).textContent.slice(0, 120));
    tjek(`Tom: ${navn} følger det gemte land`, x.d.getElementById(rod).textContent.includes('hvordan Danmark og verden'), x.d.getElementById(rod).textContent.slice(300, 520));
  }

  /* Væk overalt */
  const v = side('#vaernet?samlet=1', DOMV(['z2']));
  await sov(70);
  tjek('D2 domænevælgeren har ikke det fravalgte', ![...zoneVaelger(v.d).options].some(o => o.value === 'z2') && [...zoneVaelger(v.d).options][0].textContent === 'Alle domæner (2)', [...zoneVaelger(v.d).options].map(o => o.textContent).join());
  tjek('D2 summen spørger kun om dem, der er til', v.kald.some(k => k[0] === 'vaern_samlet_cache' && JSON.stringify(k[1].zoner) === '["z1","z3"]'), JSON.stringify(v.kald.filter(k => k[0] === 'vaern_samlet_cache')));
  const gl = side('#robotter?zone=z2&navn=b.wi24rd.com', DOMV(['z2'], { ...VIS }));
  await sov(90);
  tjek('D2 en gammel adresse til et fravalgt domæne viser det ikke', gl.w.location.hash === '#robotter?samlet=1' && !gl.kald.some(k => k[0] === 'robotter' && k[1].omfang.zone === 'z2' && gl.kald.indexOf(k) > gl.kald.findIndex(x => x[0] === 'domaener_hent')), gl.w.location.hash);
  const gl2 = side('#overblik', DOMV(['z2']));
  await sov(70);
  gl2.w.location.hash = '#dyk?zone=z2&navn=b.wi24rd.com&regel=x';
  await sov(70);
  tjek('D2 en gammel dyk-adresse på et fravalgt domæne går til det samlede Angreb', gl2.w.location.hash === '#vaernet?samlet=1' && synlige(gl2.d).join() === 'vaernet', gl2.w.location.hash);
  tjek('D2 Pr. domæne og Login-stier har ikke det fravalgte', (x => !x.includes('xyz.wi24rd.com'))(gl2.d.getElementById('pr-domaene-liste').textContent));

  /* Indstillinger → Domæner */
  const i = side('#indstillinger?afsnit=domaener', DOMV(['z2']));
  await sov(80);
  const liste = () => [...i.d.querySelectorAll('#domaener-liste tr')], erNavn = (r, n) => r.textContent.includes(n) && !r.textContent.includes('.' + n), kontakt = n => liste().find(r => erNavn(r, n)).querySelector('input');
  tjek('Domæner: alle domæner står, også det fravalgte', liste().length === 3 && kontakt('xyz.wi24rd.com').checked === false && kontakt('wi24rd.com').checked === true);
  const k0 = kontakt('wi24rd.com');
  tjek('Domæner: kontakten er en switch med navn', k0.getAttribute('role') === 'switch' && k0.className === 'tilfra' && k0.getAttribute('aria-label') === 'Vis wi24rd.com i Huginn', k0.outerHTML);
  tjek('Domæner: dialogen Domæner står over Overblik med forklaringen', aabneDialoger(i.d) === 'domaener-dialog' && synlige(i.d).join() === 'overblik' && i.d.getElementById('domaener-h').textContent === 'Domæner' && i.d.querySelector('#domaener-dialog #dom-del').textContent.includes('Vælg de domæner, Huginn skal hente og vise. Et domæne, du fravælger, hentes ikke længere; dets tal bliver liggende.') && i.d.getElementById('domaener-alle-til').textContent === 'Vælg alle' && i.d.getElementById('domaener-alle-fra').textContent === 'Fravælg alle');
  tjek('Domæner: API Tokenet ser N domæner', i.d.getElementById('domaener-ser').textContent === 'API Tokenet ser 3 domæner' && !i.d.getElementById('domaener-ser').hidden, i.d.getElementById('domaener-ser').textContent);
  const navn = n => liste().find(r => erNavn(r, n)).querySelector('th');
  tjek('Domæner: navnet åbner Angreb; et fravalgt domæne er væk, så det kan ikke åbnes', navn('wi24rd.com').querySelector('button').dataset.gaa.startsWith('vaernet?zone=z1') && !navn('xyz.wi24rd.com').querySelector('button'));
  kontakt('xyz.wi24rd.com').click();
  await sov(40);
  const sidst = () => i.kald.filter(k => k[0] === 'domaener_saet').pop()[1].valgte.slice().sort().join();
  tjek('Domæner: et domæne vælges: de valgte gemmes, og rammen henter igen', sidst() === 'z1,z2,z3' && i.w.hmRamme.tilstand.raekker.length === 3 && navn('xyz.wi24rd.com').querySelector('button'), JSON.stringify(i.kald.filter(k => k[0] === 'domaener_saet')));
  kontakt('abe.wi24rd.com').click();
  await sov(40);
  tjek('Domæner: et domæne fravælges', sidst() === 'z1,z2' && i.d.getElementById('domaener-status').textContent === 'Domænerne er gemt.', sidst());
  i.d.getElementById('domaener-alle-til').click();
  await sov(40);
  tjek('Domæner: "Vælg alle"', sidst() === 'z1,z2,z3' && i.w.hmRamme.tilstand.uvalgt.size === 0 && i.d.getElementById('domaener-alle-til').disabled);
  i.d.getElementById('domaener-alle-fra').click();
  await sov(40);
  tjek('Domæner: "Fravælg alle" uden dialog', sidst() === '' && i.w.hmRamme.tilstand.uvalgt.size === 3 && i.d.getElementById('domaener-alle-fra').disabled && !i.d.getElementById('domaener-alle-til').disabled && !i.d.getElementById('bekraeft-dialog') && aabneDialoger(i.d) === 'domaener-dialog', sidst());
  i.tast('1', { ctrlKey: true });
  await sov(50);
  tjek('Domæner: "Fravælg alle" giver tom-tilstanden', !i.d.getElementById('overblik-tom').hidden && i.d.getElementById('overblik-rul').hidden);
  const eneste = side('#indstillinger?afsnit=domaener', DOMV(['z2', 'z3']));
  await sov(80);
  [...eneste.d.querySelectorAll('#domaener-liste input')].find(x => x.checked).click();
  await sov(30);
  tjek('Domæner: det sidste domæne kan fravælges uden dialog', eneste.kald.filter(k => k[0] === 'domaener_saet').pop()[1].valgte.length === 0);
  const ufejl = side('#indstillinger?afsnit=domaener', DOMV([], { domaener_saet: () => { throw { kode: 'lager' }; } }));
  await sov(80);
  const uk = ufejl.d.querySelector('#domaener-liste input');
  uk.click();
  await sov(30);
  tjek('Domæner: en fejl vises, og kontakten går tilbage', ufejl.d.getElementById('domaener-status').textContent.includes('database') && ufejl.d.querySelector('#domaener-liste input').checked);
  tjek('Sikkerhedsporten: valg_gem er væk, de nye kommandoer er tilladt', !cap.permissions.includes('allow-valg-gem') && ['domaener_hent', 'domaener_saet', 'domaene_afvis'].every(c => cap.permissions.includes('allow-' + c.replace(/_/g, '-')) && fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8').includes(`"${c}"`)) && !/valg_gem/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8')));
  const glemt = side('#indstillinger', DOMV(['z2'], { token_status: { sat: false } }));
  await sov(60);
  tjek('Uden nøgle: ingen domæner og ingen fravalgte', glemt.w.hmRamme.tilstand.uvalgt.size === 0 && glemt.d.getElementById('domaener-liste').textContent.includes('Domænerne står her'));
  const nat = side('', DOMV([], { overblik: [{ ...OVERBLIK[0], tendens: 'saerligt_dig', opdateres: true }] }));
  await sov(70);
  tjek('Natten: om natten står "i forgårs"', hv(nat.d.querySelector('#overblik-raekker tr')).textContent.includes('Verden var normal i forgårs, så stigningen er din egen.'));
  /* T3: nye domæner */
  const n1 = side('#overblik', DOMV(['z3'], { nye: ['z3'] }));
  await sov(70);
  const linje = n1.d.getElementById('nye-domaener'), lk = () => [...linje.querySelectorAll('button')];
  tjek('T3 ét nyt domæne: linjen står over tabellen', !linje.hidden && linje.textContent === '1 nyt domæne på din Cloudflare-konto: abe.wi24rd.com — Vælg · Ikke nu' && Boolean(linje.compareDocumentPosition(n1.d.getElementById('overblik-rul')) & 4), linje.textContent);
  tjek('T3 knapperne siger, hvad de gør', lk()[0].getAttribute('aria-label') === 'Vælg abe.wi24rd.com' && lk()[1].getAttribute('aria-label') === 'Ikke nu: abe.wi24rd.com', lk().map(b => b.getAttribute('aria-label')).join());
  tjek('T3 et nyt domæne er ikke med i tabellen', ![...n1.d.querySelectorAll('#overblik-raekker tr')].some(r => r.textContent.includes('abe.wi24rd.com')));
  lk()[0].click();
  await sov(40);
  tjek('T3 "Vælg" tilføjer domænet til de valgte, og linjen forsvinder', n1.kald.filter(k => k[0] === 'domaener_saet').pop()?.[1].valgte.slice().sort().join() === 'z1,z2,z3' && linje.hidden && n1.w.hmRamme.tilstand.raekker.length === 3, JSON.stringify(n1.kald.filter(k => k[0] === 'domaener_saet')));
  const n2 = side('#overblik', DOMV(['z3'], { nye: ['z3'] }));
  await sov(70);
  const l2 = n2.d.getElementById('nye-domaener');
  l2.querySelectorAll('button')[1].click();
  await sov(40);
  tjek('T3 "Ikke nu" huskes for domænet, og linjen forsvinder', JSON.stringify(n2.kald.filter(k => k[0] === 'domaene_afvis').pop()?.[1].zoner) === '["z3"]' && l2.hidden && !n2.kald.some(k => k[0] === 'domaener_saet'));
  const n3 = side('#overblik', DOMV(['z2', 'z3'], { nye: ['z2', 'z3'] }));
  await sov(70);
  const l3 = n3.d.getElementById('nye-domaener'), b3 = [...l3.querySelectorAll('button')];
  tjek('T3 flere: antal og "Se dem" til Indstillinger', l3.textContent === '2 nye domæner på din Cloudflare-konto — Se dem · Ikke nu' && b3[0].dataset.gaa === 'indstillinger?afsnit=domaener', l3.textContent);
  b3[1].click();
  await sov(40);
  tjek('T3 flere: "Ikke nu" gælder dem alle', n3.kald.filter(k => k[0] === 'domaene_afvis').pop()?.[1].zoner.slice().sort().join() === 'z2,z3' && l3.hidden);
  const n4 = side('#indstillinger', DOMV(['z3'], { nye: ['z3'] }));
  await sov(80);
  tjek('T3 Indstillinger mærker det nye domæne', [...n4.d.querySelectorAll('#domaener-liste tr')].find(r => r.textContent.includes('abe.wi24rd.com')).querySelector('.ny')?.textContent === 'ny');
  const n5 = side('#overblik', DOMV(['z3'], { nye: ['z3'] }), 'en');
  await sov(70);
  tjek('T3 engelsk', n5.d.getElementById('nye-domaener').textContent === '1 new domain on your Cloudflare account: abe.wi24rd.com — Choose · Not now', n5.d.getElementById('nye-domaener').textContent);
  const n6 = side('#overblik', DOMV());
  await sov(70);
  tjek('T3 ingen nye: ingen linje', n6.d.getElementById('nye-domaener').hidden);
  tjek('Natten: de gamle ord er væk', !/verden er flad|world is flat/i.test(ui('assets/sprog.js') + fs.readFileSync(path.join(repo, 'README.md'), 'utf8') + fs.readFileSync(path.join(repo, 'README.da.md'), 'utf8')));
  tjek('README: Domæner på begge sprog (V-INDST.1: knappen Vælg domæner, ikke den gamle sti)', (d => d.includes('**Vælg domæner**') && !d.includes('Indstillinger → Domæner'))(fs.readFileSync(path.join(repo, 'README.da.md'), 'utf8')) && (e => e.includes('**Choose domains**') && !e.includes('Settings → Domains'))(fs.readFileSync(path.join(repo, 'README.md'), 'utf8')));
}

// ── Velkomsten ──
{
  const fælles = v => [...v.children].filter(e => !e.matches('.velkomst-situation')).map(e => e.textContent).join('|');
  const s = side('#overblik', DOMV(['z1', 'z2', 'z3'], { land_hent: { land: 'DK', forslag: null } }));
  await sov(90);
  const { d, w } = s, steder = ['opsaetning-punkter', 'intet-valgt', 'om'].map(x => d.querySelector(`[data-velkomst="${x}"] .velkomst`));
  tjek('W velkomsten findes de tre steder: guidens trin 1, Overblik uden valgte domæner og dialogen Om', steder.every(Boolean) && d.querySelector('#guide-dialog #guide-trin-velkommen .velkomst') === steder[0] && d.querySelector('#visning-overblik .velkomst') === steder[1] && d.querySelector('#om-dialog .velkomst') === steder[2] && !d.querySelector('#visning-opsaetning .velkomst, #indst-dialog .velkomst'));
  tjek('W samme indhold i Om og intet valgt', fælles(steder[1]) === fælles(steder[2]), fælles(steder[1]).slice(0, 200));
  tjek('W samme punkter alle tre steder', new Set(steder.map(x => x.querySelector('.velkomst-punkter').textContent)).size === 1);
  const v = steder[2], punkter = [...v.querySelectorAll('.velkomst-punkter li')];
  tjek('W navnet: Wi24rd med 24 for sig, Huginn and Muninn, for Cloudflare®', v.querySelector('.velkomst-wi').textContent === 'Wi24rd' && v.querySelector('.velkomst-wi em').textContent === '24' && v.querySelector('.velkomst-hm').textContent === 'Huginn and Muninn');
  tjek('W "for Cloudflare®" med lille f, på begge sprog', v.querySelector('.velkomst-cf').textContent === 'for Cloudflare®' && w.hmSprog.T.under === 'for Cloudflare®');
  tjek('W ingen tekst i et billede: ravnene er en tom maske uden <img>', !v.querySelector('img') && v.querySelector('.tom-ravn').textContent === '' && v.querySelector('.tom-ravn').getAttribute('aria-hidden') === 'true');
  tjek('W sloganet og overskriften', v.querySelector('.slogan').textContent === w.hmSprog.T.slogan && v.querySelector('.velkomst-h').textContent === 'Det her kan du forvente');
  const form = e => e.querySelector('path, rect, circle').outerHTML;
  const kilder = ['skjold', null, 'hm-overblik', 'hm-siden', 'laas']; // fanerne har ingen ikoner (V-FANER.1): ikonerne er kittets og programmets egne
  const klokke = [...d.querySelectorAll('#indst-dialog h2')].find(h => h.textContent === 'Notifikationer').previousElementSibling;
  const ikoner = kilder.map((q, i) => (i === 1 ? klokke : w.Kit.ikon(q)));
  tjek('W fem punkter med skjold, klokke, gitter, ur og lås (kittets og programmets ikoner, klokken fra Indstillinger)', punkter.length === 5 && punkter.every((p, i) => p.querySelector('svg.ik') && form(p.querySelector('svg')) === form(ikoner[i])), String(punkter.length));
  tjek('W punkt 1 bruger programmets egne statusnavne', punkter[0].textContent === 'Huginn holder øje med sikkerheden på alle dine Cloudflare-domæner: angreb, robotter og login-forsøg, samlet på én skærm med en dom i klart sprog: Roligt, Hold øje eller Handl.', punkter[0].textContent);
  tjek('W punkt 2 ordret', punkter[1].textContent === 'Du får besked, når det betyder noget: notifikationer fra din egen computer, når et domæne kræver handling — du bestemmer hvornår.', punkter[1].textContent);
  tjek('W punkt 3 har det gemte land', punkter[2].textContent === 'Dyk ned i det, der skete: klik på et tal og se reglerne, landene, netværkene, stierne og robotterne bag — og hvordan Danmark og verden har det.', punkter[2].textContent);
  tjek('W punkt 4 og 5 ordret', punkter[3].textContent === 'Muninn husker: tallene gemmes på din computer, også efter Cloudflares måned.' && punkter[4].textContent === 'Kun læse, ingen telemetri: programmet kan ikke ændre noget i Cloudflare, og intet sendes til Wi24rd.', punkter[3].textContent);
  tjek('W landet står alle tre steder', steder.every(x => x.textContent.includes('hvordan Danmark og verden')));
  w.hmVelkomst.land('Norge');
  tjek('W et nyt land slår igennem alle tre steder', steder.every(x => x.textContent.includes('hvordan Norge og verden')));
  w.hmVelkomst.land(null);
  tjek('W uden land: "dit land"', steder.every(x => x.textContent.includes('hvordan dit land og verden')) && !steder[0].textContent.includes('{'));
  tjek('W Om har ingen knap', !steder[2].querySelector('button') && d.getElementById('om-version') && d.querySelector('.om').textContent.includes('Cloudflare, Inc.'));
  const knap = steder[1].querySelector('button');
  tjek('W intet valgt: teksten og "Vælg domæner"', steder[1].querySelector('.velkomst-situation')?.textContent.includes('Du har ikke valgt nogen domæner endnu') && knap?.textContent === 'Vælg domæner' && knap?.dataset.gaa === 'indstillinger?afsnit=domaener' && knap?.getAttribute('aria-label') === 'Vælg domæner');
  const ops = d.getElementById('visning-opsaetning'), g1 = d.getElementById('guide-trin-velkommen'), foer = (x, y) => Boolean(x.compareDocumentPosition(y) & 4);
  const top = g1.querySelector('.velkomst-kompakt'), felt = d.getElementById('token-form'), fil = g1.querySelector('.filosofi');
  tjek('W guidens trin 1: logo og navn, punkterne og filosofien i den rækkefølge; formularen og vejledningen står i trin 2, og intet af det står i arbejdsfladen', top && foer(top, steder[0]) && foer(steder[0], fil) && top?.querySelector('.tom-ravn') && top?.querySelector('.velkomst-cf').textContent === 'for Cloudflare®' && felt.closest('#guide-trin-token') && d.querySelector('#guide-trin-token .hm-hjaelp') && !g1.querySelector('input, form') && !d.querySelector('main form, main .hm-hjaelp, main .filosofi'));
  tjek('W opsætningen: ingen knap i velkomsten', !steder[0].querySelector('button') && !top?.querySelector('button') && !fil.querySelector('button'));
  tjek('W opsætningen: h1 er første overskrift (den tomme tilstand er h2 under den), og navnet er ikke en overskrift', ops.querySelector('h1, h2, h3') === d.getElementById('opsaetning-h') && ops.querySelector('#opsaet-tom h2.tomt-h')?.textContent === 'Der er ikke gemt et API Token' && !top?.querySelector('h1, h2, h3') && top?.querySelector('.velkomst-navn').tagName === 'P');
  tjek('W guidens trin 1: sloganet står én gang, i filosofien', g1.textContent.split(w.hmSprog.T.slogan).length === 2 && fil.querySelector('.filosofi-slogan').textContent === w.hmSprog.T.slogan && !g1.querySelector('.slogan'));
  tjek('W filosofien står kun i guidens trin 1', d.querySelectorAll('.filosofi').length === 1 && !d.getElementById('om-dialog').textContent.includes('filosofi') && !d.getElementById('indst-dialog').textContent.includes('filosofi') && !d.getElementById('visning-overblik').textContent.includes('filosofi'));
  tjek('W Om og intet valgt har sloganet under navnet', steder.slice(1).every(x => x.querySelector('.velkomst-navn + .slogan')));
  tjek('W filosofien ordret på dansk', [...fil.children].map(e => e.textContent).join('|') === 'Wi24rd — vores filosofi|Sikkerhed er ikke noget, man køber. Det er noget, man forstår.|Vi mener, at cybersikkerhed skal være tilgængelig for alle – ikke kun for store virksomheder med dyre værktøjer og egne sikkerhedsteams.|Ingen falske løfter. Ingen unødig kompleksitet. Bare praktiske værktøjer, klare indsigter og den viden, der skal til for at træffe bedre sikkerhedsbeslutninger.|Lavet til at styrke dig. Ikke til at gøre dig afhængig.', [...fil.children].map(e => e.textContent).join('|'));
  tjek('W filosofien: versalerne er CSS, ikke tekst', /\.filosofi-h \{[^}]*text-transform: uppercase/.test(ui('assets/app.css')) && fil.querySelector('h2').textContent !== fil.querySelector('h2').textContent.toUpperCase());
  tjek('W guiden: fokus står på trinets overskrift, når et trin åbner (ikke i feltet), og rammen flytter ikke fokus til feltet', /const h = \$\('guide-h'\);\s*if \(h && guideDialog\.aaben\) h\.focus\(\);/.test(ui('assets/visning-indstillinger.js')) && !/\$\('token'\)\.focus/.test(ui('assets/ramme.js')));
  const en = side('#overblik', DOMV(['z1', 'z2', 'z3'], { land_hent: { land: null, forslag: null } }), 'en', 'windows', w2 => Object.defineProperty(w2.navigator, 'language', { value: 'en', configurable: true }));
  await sov(90);
  const ev = en.d.querySelector('[data-velkomst="om"] .velkomst'), ep = [...ev.querySelectorAll('.velkomst-punkter li')];
  tjek('W engelsk: overskrift, statusnavne og "your country"', ev.querySelector('.velkomst-h').textContent === 'What to expect' && ep[0].textContent === 'Huginn watches the security of all your Cloudflare domains: attacks, robots and login attempts, on one screen with a plain-language verdict: Calm, Watch or Act.' && ep[2].textContent === 'Dig into what happened: click a number to see the rules, countries, networks, paths and robots behind it — and how your country and the world are doing.', ep[2].textContent);
  tjek('W engelsk: de andre punkter ordret', ep[1].textContent === 'You are told when it matters: notifications from your own computer when a domain needs action — you decide when.' && ep[3].textContent === "Muninn remembers: the numbers are kept on your computer, beyond Cloudflare's month." && ep[4].textContent === 'Read-only, no telemetry: the program cannot change anything in Cloudflare, and nothing is sent to Wi24rd.', ep[3].textContent);
  tjek('W engelsk: intet valgt', en.d.querySelector('#overblik-tom .velkomst-situation').textContent.includes("You haven't chosen any domains yet") && en.d.querySelector('#overblik-tom .velkomst-situation').textContent.includes('Choose the domains Huginn should watch. Only those are fetched and shown.') && en.d.querySelector('#overblik-tom button').textContent === 'Choose domains');
  tjek('W filosofien ordret på engelsk', [...en.d.querySelector('.filosofi').children].map(e => e.textContent).join('|') === "Wi24rd — our philosophy|Security isn't something you buy. It's something you understand.|We believe cybersecurity should be accessible to everyone — not just enterprises with expensive tools and dedicated security teams.|No false promises. No unnecessary complexity. Just practical tools, clear insights, and the knowledge to make better security decisions.|Built to empower. Not to create dependency.", en.d.querySelector('.filosofi').textContent);
  tjek('W engelsk: "for Cloudflare®" med lille f', ev.querySelector('.velkomst-cf').textContent === 'for Cloudflare®');
  tjek('W tokens: 24 og navnet bruger --accent, intet nyt farvetoken', /\.velkomst-wi em \{[^}]*color: var\(--accent\)/.test(ui('assets/app.css')) && /\.velkomst-hm \{[^}]*color: var\(--accent\)/.test(ui('assets/app.css')) && !/cyan/i.test(udenKommentarer(ui('assets/app.css'))));
  tjek('W velkomst.js: ingen innerHTML og ingen style=', !/innerHTML|\.style\b|style=/.test(udenKommentarer(ui('assets/velkomst.js'))));
  tjek('W ravnene i målbilledet er kilden, og ingen ny billedfil', fs.existsSync(path.join(repo, 'design/brand/hm-logo-transparent.png')) && !fs.readdirSync(path.join(repo, 'ui/assets')).some(f => /logo/i.test(f)));
}

// ── Intet i et kort står nærmere end 16 px fra kanten (målt i en rigtig browser; jsdom har ingen layout) ──
{
  const CHROME = [process.env.HM_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => f && fs.existsSync(f));
  if (!CHROME) console.log('SPRUNGET OVER M margen: Chrome findes ikke (sæt HM_CHROME)');
  else {
    const mappe = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-margen-'));
    fs.cpSync(path.join(repo, 'ui'), path.join(mappe, 'ui'), { recursive: true });
    const zoner = [{ id: 'z1', navn: 'eksempel.wi24rd.com' }, { id: 'z2', navn: 'et-meget-langt-domaenenavn-som-skal-kunne-staa-her.wi24rd.com' }];
    const svar = {
      token_status: { sat: true }, zones_cache: { zoner, hentet: NU_ISO }, zones: zoner, overblik: OVERBLIK, valg_hent: ['z1'], koe_status: null, domaener_hent: zoner.map((z, i) => ({ ...z, til: i === 0 })), autostart_hent: true, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} },
      data_status: { bytes: 8e6, foerste: '2026-10-04', sidste: '2026-11-03', domaener: 3 }, siden_sidst: { vis: false, nye: [], raekker: [] }, land_hent: { land: 'DK', forslag: 'US' },
      kortdata: { verden: { lande: { DK: [0, 0], US: [0, 0], VC: [0, 0] }, colo: {}, net: {}, land: '' }, colo: {}, tidszoner: { zoner: {} } },
      login_stier: { stier: [{ sti: '/wp-login.php', til: true, start: true }, { sti: '/wp-admin/', til: false, start: true }, { sti: '/administrator/', til: false, start: true }, { sti: '/user/login', til: false, start: true }, { sti: '/min/egen/meget/lange/login/sti/som/skal/kunne/brydes/uden/at/noget/stikker/ud.php', til: true, start: false }], forslag: ['/api/auth/signin', '/en/meget/lang/sti/til/noget/der/ligner/et/login/og/fylder/hele/raekken/og/lidt/til.php', '/signup', '/register', '/konto/log-ind'] },
    };
    const maal = `setTimeout(() => { const ud = [], ind = 16 - .5; const trinNr = /[?&]trin=(\\d)/.exec(location.hash); if (trinNr) for (let i = 1; i < Number(trinNr[1]); i++) document.getElementById('guide-naeste').click();
      /* V-INDST.1: står en dialog åben (popuppen, Domæner, Om eller guiden), er det den, der måles. */
      const dlg = document.querySelector('dialog[open]'), rulEl = dlg && (dlg.querySelector('#guide .indhold') || dlg.querySelector('.modal-indhold'));
      for (const k of (dlg ? dlg.querySelectorAll('.kasse, .velkomst, .dom-del') : document.querySelectorAll('section:not([hidden]) .kasse, section:not([hidden]) .velkomst'))) { const r = k.getBoundingClientRect(); if (!r.width) continue;
      for (const e of k.querySelectorAll('*')) { if (e.closest('table, .sr-only, dialog:not([open])') || e.hidden) continue; const kontrol = e.matches('input, select, button, textarea, summary'), tekst = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
        if (!kontrol && !tekst.length) continue; /* Teksten selv, ikke boksen: en boks med padding må gerne gå ud til kanten. */
        const felter = kontrol ? [e.getBoundingClientRect()] : tekst.flatMap(n => { const g = document.createRange(); g.selectNodeContents(n); return [...g.getClientRects()]; });
        for (const b of felter) { if (!b.width || !b.height) continue; const v = b.left - r.left, h = r.right - b.right; if (v < ind || h < ind) ud.push([e.tagName, e.className, e.id, Math.round(v), Math.round(h)].join(' ')); } } }
      const sek = dlg || document.querySelector('section:not([hidden])'), v = sek.querySelector('.velkomst-navn'), st = q => getComputedStyle(sek.querySelector(q)); let bag = v, bg = 'rgba(0, 0, 0, 0)';
      while (bag && bg === 'rgba(0, 0, 0, 0)') { bg = getComputedStyle(bag).backgroundColor; bag = bag.parentElement; }
      const velkomst = v && { hm: parseFloat(st('.velkomst-hm').fontSize), cf: parseFloat(st('.velkomst-cf').fontSize), wi: parseFloat(st('.velkomst-wi').fontSize), h: parseFloat(st('.velkomst-h').fontSize), f24: st('.velkomst-wi em').color, hmFarve: st('.velkomst-hm').color, bg };
      const felt = document.getElementById('token'), fr = felt.getBoundingClientRect(), hoved = document.getElementById('indhold');
      const segmenter = [...sek.querySelectorAll('.seg, #tema, #tekst'), ...document.querySelectorAll('#baand .grp:not([hidden]):not([data-mere-tom]) .baand-valg')].map(g => { const r = g.getBoundingClientRect(), k = [...g.querySelectorAll('.seg-v, .afk, .cb:not([hidden]):not([data-i-mere])')]; return { id: g.id, v: r.left, h: r.right, b: r.width, hoejde: r.height, linjer: new Set(k.map(x => Math.round(x.getBoundingClientRect().top))).size, knapper: k.map(x => x.getBoundingClientRect().width), afkortet: k.filter(x => x.scrollWidth > x.clientWidth).length }; });
      const nl = document.getElementById('nav-land'), nf = parseFloat(getComputedStyle(nl).fontSize);
      const nav = { tekst: nl.textContent, title: nl.title, linjer: nl.getBoundingClientRect().height < nf * 2, afskaaret: nl.scrollWidth > nl.clientWidth, ellipse: getComputedStyle(nl).textOverflow };
      const nl2 = document.getElementById('nye-domaener'), nyLinje = nl2 && !nl2.hidden ? { over: [...document.querySelectorAll('body *')].filter(e => !e.closest('.tabel-rul') && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map(e => e.tagName + '.' + e.className + '#' + e.id), bredde: document.documentElement.scrollWidth, inde: innerWidth, h: Math.max(...[...nl2.querySelectorAll('*')].map(x => x.getBoundingClientRect().right)), plads: nl2.getBoundingClientRect().right } : null;
      const felter = { top: fr.top, bund: fr.bottom, hoejde: fr.height, vindue: innerHeight, rul: (rulEl || hoved).scrollTop, synlig: fr.width > 0 };
      const dr = dlg && dlg.getBoundingClientRect(), df = dlg && dlg.querySelector('.modal-fod, .fod'), dlgBoks = dlg ? { id: dlg.id, top: dr.top, bund: dr.bottom, v: dr.left, h: dr.right, vh: innerHeight, vw: innerWidth, ruller: rulEl.scrollHeight > rulEl.clientHeight + 1, kanRulle: ['auto', 'scroll'].includes(getComputedStyle(rulEl).overflowY), fod: df ? df.getBoundingClientRect().bottom : null, trin: dlg.querySelectorAll('.trin li').length } : null;
      const sl = document.getElementById('server-linje'), serverOver = Boolean(sl && !sl.hidden && [...sl.querySelectorAll('*'), sl].some(e => e.getBoundingClientRect().right > innerWidth + 1));
      const hv = [...document.querySelectorAll('#overblik-raekker .hv-tekst')].map(e => ({ linjer: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)), mere: Boolean(e.nextElementSibling && e.nextElementSibling.classList.contains('hv-mere')) }));
      let kal = null; const kb = document.querySelector('.dato-knap'); if (location.hash.includes('kal=1') && kb) { kb.click(); const b = document.querySelector('.kal').getBoundingClientRect(); kal = { v: b.left, h: b.right, bund: b.bottom, vindue: innerWidth, dage: document.querySelectorAll('.kal-dag').length, vandret: document.documentElement.scrollWidth > innerWidth }; }
      const tb = document.getElementById('teknologi-rod'), tr = document.querySelector('.tek-rul'), rTh = document.querySelector('.tek-gitter tbody th'), hTh = document.querySelector('.tek-gitter thead th:nth-child(2)');
      const tabel = tr && rTh ? { boks: tr.clientWidth, indhold: tr.scrollWidth, ude: tr.getBoundingClientRect().right > tb.getBoundingClientRect().right + 1, foerste: getComputedStyle(rTh).position, top: getComputedStyle(hTh).position, radio: Math.min(...[...document.querySelectorAll('.tek-radio label')].map(l => l.getBoundingClientRect().width)) } : null;
      if (tr && tabel) { tr.scrollLeft = 80; tabel.rul = tr.scrollLeft; tabel.fast = Math.abs(rTh.getBoundingClientRect().left - tr.getBoundingClientRect().left) <= 2; }
      const ov = document.getElementById('overblik-rul'), overblik = ov && !ov.hidden && document.querySelector('#overblik-raekker th') ? { boks: ov.clientWidth, indhold: ov.scrollWidth, foerste: getComputedStyle(document.querySelector('#overblik-raekker th')).position } : null;
      if (overblik) { const h = document.querySelector('.hovedomr'); overblik.fladen = h.scrollWidth <= h.clientWidth; ov.scrollLeft = 80; overblik.fast = Math.abs(document.querySelector('#overblik-raekker th').getBoundingClientRect().left - ov.getBoundingClientRect().left) <= 2; }
      const bGraf = document.getElementById('besoeg-graf'), hv2 = document.getElementById('indhold'), besoeg = bGraf ? { soejler: bGraf.querySelectorAll('.dyk-soejle').length, indhold: bGraf.scrollWidth, boks: bGraf.clientWidth, diagram: Math.round(bGraf.querySelector('.dyk-diagram').getBoundingClientRect().width), hovedIndhold: hv2.scrollWidth, hovedBoks: hv2.clientWidth, maaneder: bGraf.querySelectorAll('.dyk-x b').length } : null;
      document.body.textContent = 'MAALT:' + JSON.stringify({ tabel, overblik, besoeg, hv, kal, velkomst, felter, segmenter, nav, nyLinje, serverOver, n: (dlg || document).querySelectorAll(dlg ? '.kasse *, .dom-del *' : 'section:not([hidden]) .kasse *').length, dlgBoks, domaener: document.querySelectorAll('#domaener-liste input').length, vandret: document.documentElement.scrollWidth > innerWidth, ud }) + ':SLUT'; }, 1500);`;
    const koer = (bredde, tekst, tema = 'light', hash = '#indstillinger', ekstra = {}, { sprog = 'da', hoejde = 1400 } = {}) => {
      const stub = `<script>localStorage.setItem('hm-sprog',${JSON.stringify(sprog)});localStorage.setItem('hm-tekst',${JSON.stringify(tekst)});localStorage.setItem('hm-tema',${JSON.stringify(tema)});window.__HM_PLATFORM__='macos';const SVAR=${JSON.stringify({ ...svar, ...ekstra })};window.__TAURI__={core:{invoke:async(c,a)=>{const k=c==='dyk'&&a.filtre.some(f=>f.dim==='regel')?'dyk_regel':${BES_NOEGLE};return k in SVAR?JSON.parse(JSON.stringify(SVAR[k])):null}},event:{listen:async()=>()=>{}},app:{getVersion:async()=>'9.8.7'}};</script>`;
      const html = ui('index.html').replace('<script src="assets/gamle-valg.js"></script>', UR_STUB + stub + '<script src="assets/gamle-valg.js"></script>').replace('</body>', `<script>addEventListener('load',()=>{${maal}});</script></body>`);
      const navn = `${bredde}-${hoejde}-${tekst}-${tema}-${sprog}-${hash.length}-${JSON.stringify(ekstra).length}`, fil = path.join(mappe, 'ui', `maal-${navn}.html`);
      fs.writeFileSync(fil, html);
      const p = spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(mappe, 'p-' + navn)}`, `--window-size=${bredde},${hoejde}`, '--virtual-time-budget=6000', '--dump-dom', pathToFileURL(fil).href + hash], { encoding: 'utf8', timeout: 60000 });
      const m = /MAALT:(.*):SLUT/s.exec(p.stdout || '');
      return m ? JSON.parse(m[1].replace(/&amp;/g, '&')) : null;
    };
    for (const [bredde, tekst] of [[1200, 'normal'], [1100, 'large']]) {
      const r = koer(bredde, tekst);
      tjek(`M Indstillinger ved ${bredde} px, ${tekst}: popuppen er målt (den gamle adresse åbner den)`, r && r.n > 50 && r.dlgBoks && r.dlgBoks.id === 'indst-dialog', JSON.stringify(r).slice(0, 200));
      const rd = koer(bredde, tekst, 'light', '#indstillinger?afsnit=domaener');
      tjek(`M Domæner ved ${bredde} px, ${tekst}: dialogen er målt med begge domæner, intet står nærmere end 16 px fra kanten (tabeller undtaget), og ingen vandret rullebjælke`, rd && rd.dlgBoks && rd.dlgBoks.id === 'domaener-dialog' && rd.domaener === 2 && !rd.ud.length && !rd.vandret, rd && JSON.stringify(rd.dlgBoks) + ' ' + rd.ud.slice(0, 5).join(' | '));
      tjek(`M Indstillinger ved ${bredde} px, ${tekst}: intet i et kort står nærmere end 16 px fra kanten (tabeller undtaget)`, r && !r.ud.length, r && r.ud.slice(0, 5).join(' | '));
      tjek(`M Indstillinger ved ${bredde} px, ${tekst}: ingen vandret rullebjælke`, r && !r.vandret);
    }
    /* Velkomsten de tre steder, i lys og mørk og ved 1100 px med Stor tekst. */
    const rgb = c => c.match(/[\d.]+/g).map(Number).slice(0, 3), lys = c => { const [r, g, b] = rgb(c).map(v => { const x = v / 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const kontrastTal = (a, b) => { const [x, y] = [lys(a), lys(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
    const alleFra = { domaener_hent: zoner.map(z => ({ ...z, til: false })), overblik: [], valg_hent: [] }, udenNoegle = { token_status: { sat: false } };
    const kontraster = [], hoejder = {};
    for (const [sted, hash, ekstra] of [['Om', '#indstillinger?afsnit=om', {}], ['alle slået fra', '#overblik', alleFra], ['guidens trin 1', '#overblik', udenNoegle]]) {
      for (const [bredde, tekst, tema] of [[1200, 'normal', 'light'], [1200, 'normal', 'dark'], [1100, 'large', 'dark']]) {
        const r = koer(bredde, tekst, tema, hash, ekstra), v = r && r.velkomst, nav = `${sted}, ${bredde} px, ${tekst}, ${tema}`;
        tjek(`W ${nav}: navnet er størst, og "for Cloudflare®" er mindre`, v && v.hm > v.cf && v.hm > v.wi && v.cf < v.hm * .75, JSON.stringify(v));
        (hoejder[`${bredde}-${tekst}`] ||= new Set()).add(v && v.h);
        tjek(`W ${nav}: margen og ingen vandret rullebjælke`, r && !r.ud.length && !r.vandret, r && r.ud.slice(0, 4).join(' | '));
        const k = v ? Math.min(kontrastTal(v.f24, v.bg), kontrastTal(v.hmFarve, v.bg)) : 0;
        kontraster.push(`${tema} ${k.toFixed(2)}`);
        tjek(`W ${nav}: "24" og navnet har kontrast mindst 4,5:1`, k >= 4.5, JSON.stringify(v));
      }
    }
    tjek('W overskriften har samme størrelse alle tre steder', Object.values(hoejder).every(x => x.size === 1), JSON.stringify(Object.values(hoejder).map(x => [...x])));
    /* Feltet uden rul, knapgrupperne og sidebjælken. */
    const felter = [];
    for (const [bredde, hoejde, tema, sprog] of [[1200, 860, 'light', 'da'], [1200, 860, 'dark', 'en'], [1400, 900, 'light', 'da'], [1000, 860, 'light', 'en']]) {
      const r = koer(bredde, 'normal', tema, '#overblik?trin=2', udenNoegle, { sprog, hoejde }), f = r && r.felter;
      felter.push(f && `${bredde}×${hoejde} ${sprog}: ${Math.round(f.top)}–${Math.round(f.bund)}`);
      tjek(`F feltet til API Tokenet (guidens trin 2) er synligt uden rul ved ${bredde} × ${hoejde}, ${tema}, ${sprog}`, f && f.synlig && f.vindue <= hoejde && f.rul === 0 && f.bund < f.vindue && f.top > 0, JSON.stringify(f));
    }
    /* V-INDST.1: hver dialog ligger inden for vinduet ved mindste vindue og Stor tekst, fodlinjen kan ses, og indholdet ruller selv. */
    for (const [navn, hash, ekstra, id, skalRulle] of [['popuppen Indstillinger', '#indstillinger', {}, 'indst-dialog', true], ['Domæner', '#indstillinger?afsnit=domaener', {}, 'domaener-dialog', false], ['Notifikationer pr. domæne', '#indstillinger?afsnit=besked', {}, 'besked-dialog', false], ['Om', '#indstillinger?afsnit=om', {}, 'om-dialog', false], ['guidens trin 1', '#overblik', udenNoegle, 'guide-dialog', true], ['guidens trin 2', '#overblik?trin=2', udenNoegle, 'guide-dialog', false]]) {
      for (const [bredde, hoejde, tekst] of [[1100, 560, 'large'], [1200, 860, 'normal']]) {
        const r = koer(bredde, tekst, 'light', hash, ekstra, { hoejde }), b = r && r.dlgBoks;
        tjek(`V-INDST.1 ${navn} ved ${bredde} × ${hoejde}, ${tekst}: dialogen ligger inden for vinduet med fodlinjen synlig, indholdet kan rulle selv, og der er ingen vandret rullebjælke`, b && b.id === id && b.top >= 0 && b.bund <= b.vh + 1 && b.v >= 0 && b.h <= b.vw + 1 && (b.fod === null || b.fod <= b.vh + 1) && b.kanRulle && (!skalRulle || hoejde > 560 || b.ruller) && !r.vandret, JSON.stringify(b));
      }
    }
    const grupper = [];
    for (const [sprog, tekst, bredde] of [['da', 'normal', 1200], ['en', 'normal', 1200], ['da', 'large', 1200], ['en', 'large', 1200], ['en', 'large', 1100], ['da', 'compact', 1100]]) {
      const r = koer(bredde, tekst, 'light', '#indstillinger', {}, { sprog }), g = r ? r.segmenter : [], [a, b] = g, nav2 = `${sprog}, ${tekst}, ${bredde} px`;
      grupper.push(a && `${nav2}: ${Math.round(a.b)} og ${Math.round(b.b)} px`);
      tjek(`F Udseende og Tekststørrelse er kittets radiogrupper: de tre valg står på én linje, intet afkortet, og grupperne slutter samme sted: ${nav2}`, g.length === 2 && g.every(x => x.knapper.length === 3 && x.linjer === 1 && !x.afkortet) && Math.abs(a.h - b.h) <= 1, JSON.stringify(g));
    }
    const landeSvar = land => ({ land_hent: { land, forslag: null } });
    const kort = koer(1200, 'normal', 'light', '#indstillinger', landeSvar('DK'), { sprog: 'en' }).nav;
    tjek('F sidebjælken: "Denmark now" på én linje ved Normal', kort.tekst === 'Denmark now' && kort.linjer && !kort.afskaaret, JSON.stringify(kort));
    const dk = koer(1200, 'normal', 'light', '#indstillinger', landeSvar('DK'), { sprog: 'da' }).nav;
    tjek('F sidebjælken: "Danmark lige nu" er uændret og på én linje', dk.tekst === 'Danmark lige nu' && dk.linjer && !dk.afskaaret, JSON.stringify(dk));
    const langt = koer(1200, 'normal', 'light', '#indstillinger', landeSvar('VC'), { sprog: 'en' }).nav;
    tjek('F båndet: et langt landenavn afkortes med … (kittets .vk-navn; det fulde navn står i kittets tip)', langt.tekst === 'St. Vincent & Grenadines now' && langt.linjer && langt.afskaaret && langt.ellipse === 'ellipsis', JSON.stringify(langt));
    const stor = koer(1100, 'large', 'light', '#indstillinger', landeSvar('DK'), { sprog: 'da' }).nav;
    tjek('F sidebjælken: ingen ombrydning ved Stor tekst og 1100 px', stor.linjer, JSON.stringify(stor));
    for (const [hash, ekstra, navn] of [['#login?samlet=1', { login: LOGIN_UD, login_stier: LOGIN_STIER, valg_hent: ['z1'] }, 'Login'], ['#robotter?samlet=1', { robotter: ROBOT_UD, valg_hent: ['z1'] }, 'Robotter']]) {
      const r = koer(1100, 'large', 'light', hash, ekstra), g = r ? r.segmenter : [];
      tjek(`F ${navn} ved 1100 px, Stor: segmentknappen står på én linje, intet afkortet, ingen vandret rullebjælke`, g.length >= 1 && g.every(x => x.linjer === 1 && !x.afkortet) && !r.vandret, JSON.stringify(g));
    }
    const nyLang = { domaener_hent: [{ id: 'z1', navn: 'eksempel.wi24rd.com', til: true, ny: false }, { id: 'z2', navn: 'et-meget-langt-domaenenavn-som-skal-kunne-staa-her-uden-at-bryde-noget.wi24rd.com', til: false, ny: true }] };
    for (const [bredde, tekst] of [[1200, 'normal'], [1100, 'large']]) {
      const r = koer(bredde, tekst, 'light', '#overblik', nyLang);
      tjek(`T3 linjen med et langt domænenavn ved ${bredde} px, ${tekst}: intet stikker ud`, r && r.nyLinje && !r.nyLinje.over.length && r.nyLinje.h <= r.nyLinje.plads + 1, JSON.stringify(r && r.nyLinje));
    }
    const dykLang = koer(1100, 'large', 'light', `#dyk?zone=z1&navn=${zoner[1].navn}&regel=${encodeURIComponent(REACT)}&sti=${encodeURIComponent('/en/meget/lang/sti/til/noget/der/ligner/et/login/og/fylder/hele/raekken/og/lidt/til.php')}&dag=2026-11-03`, { dyk: dykSvar({ regel: REGEL_HOVED }) });
    tjek('DK ved 1100 px, Stor: lang overskrift, knap og chips giver ingen vandret rullebjælke', dykLang && !dykLang.velkomst && !dykLang.vandret, JSON.stringify(dykLang).slice(0, 200));
    /* Hvorfor foldes til 3 linjer, og kalenderen holder sig inden for vinduet ved 1100 px og Stor tekst. */
    const langHv = [{ ...OVERBLIK[0], moenster: { slags: 'maalrettet', dag: '2026-11-02', stier: 0, normalt: 0, scanner: false, ny: true, netvaerk: 'Mal AS', procent: 75, verden: true, tek: 'wordpress', foreloebig: true } }, { ...OVERBLIK[1], angreb_i_gaar_top: [] , angreb_i_gaar: 0 }];
    const hvr = koer(1200, 'normal', 'light', '#overblik', { overblik: langHv });
    tjek('Hvorfor: højst 3 linjer ved Normal, og "mere" står kun ved den lange', hvr && hvr.hv.length === 2 && hvr.hv.every(x => x.linjer <= 3) && hvr.hv[0].mere && !hvr.hv[1].mere, JSON.stringify(hvr && hvr.hv));
    const kal = koer(1100, 'large', 'light', '#dyk?zone=z1&navn=eksempel.wi24rd.com&kal=1', { dyk: dykSvar({ periode: { fra: '2026-10-05', til: '2026-11-03', dage: 30, med: 30, data_fra: '2026-10-04', data_til: '2026-11-04', i_dag: '2026-11-05' } }) });
    tjek('Kalender ved 1100 px, Stor: åben, inden for vinduet og uden vandret rullebjælke', kal && kal.kal && kal.kal.dage >= 28 && kal.kal.h <= kal.kal.vindue && kal.kal.v >= 0 && !kal.kal.vandret, JSON.stringify(kal && kal.kal));
    /* Betingede noter står kun, når de er slået til: Start ved login skal være fra, før målingen ser dem. */
    for (const [bredde, tekst] of [[1200, 'normal'], [1100, 'large']]) {
      const r = koer(bredde, tekst, 'light', '#indstillinger', { autostart_hent: false });
      tjek(`Margen ved ${bredde} px, ${tekst}: Start ved login fra: noten og banneret står med margen`, r && !r.ud.length && !r.vandret, r && r.ud.slice(0, 5).join(' | '));
    }
    const langtUdfald = { ...LAND_UD, udfald: [{ ...LAND_UD.udfald[0], netvaerk: Array.from({ length: 12 }, (_, i) => `ET-MEGET-LANGT-NETVAERKSNAVN-FRA-RADAR-${i}`) }] };
    for (const [bredde, tekst] of [[1200, 'normal'], [1100, 'large']]) {
      for (const [navn, hash, ekstra] of [['Land', '#land', { land_visning: langtUdfald }], ['Verden', '#land?fane=verden', { land_visning: LAND_UD }], ['dyk med regelkort', '#dyk?zone=z1&navn=eksempel.wi24rd.com&land=PL', { dyk: dykSvar() }], ['Overblik med server', '#overblik', { overblik: B2B_OVERBLIK }], ['trafik-dyk', '#dyk?zone=z1&navn=eksempel.wi24rd.com&dag=2026-11-02&trafik=1', { trafik_dag: B2C_TRAFIK }], ['Angreb med teknologi', '#vaernet?zone=z1&navn=eksempel.wi24rd.com', { teknologi_hent: B2C_TEK }], ['Robotter med datovælger', '#robotter?zone=z1&navn=eksempel.wi24rd.com', {}], ['Login med datovælger', '#login?zone=z1&navn=eksempel.wi24rd.com', {}]]) {
        const r = koer(bredde, tekst, 'light', hash, ekstra);
        if (navn === 'Overblik med server') tjek(`Land og site, linjen "Din server svarer ikke" ved ${bredde} px, ${tekst}: stikker ikke ud`, r && r.serverOver === false, JSON.stringify(r).slice(0, 160));
        tjek(`Land og site, ${navn} ved ${bredde} px, ${tekst}: ingen vandret rullebjælke`, r && !r.vandret, JSON.stringify(r).slice(0, 160));
      }
    }
    /* F9 (V-BESOEG.2 FIX 1): Et år pr. uge fylder bredden uden vandret rulning ved 1200 px; 30 dage er stadig dag-søjler uden rulning. */
    for (const [periode, n] of [['aar', BESOEG_AAR.uger.length], ['30', 30]]) {
      for (const [tema, sprog] of [['light', 'da'], ['dark', 'en']]) {
        const r = koer(1200, 'normal', tema, `#besoegende?zone=z1&navn=eksempel.wi24rd.com&periode=${periode}`, { besoegende_aar: BESOEG_AAR, besoegende: { ...BESOEG_LAND, land: null }, valg_hent: ['z1'] }, { sprog, hoejde: 860 }), b = r && r.besoeg;
        tjek(`F9 Besøgende ${periode === 'aar' ? 'Et år (uger)' : '30 dage'} ved 1200 px, ${tema}, ${sprog}: hele grafen ses uden vandret rulning (scrollWidth ≤ clientWidth)`, b && b.soejler === n && b.indhold <= b.boks && b.hovedIndhold <= b.hovedBoks && b.diagram <= b.boks && !r.vandret, JSON.stringify(b));
      }
    }
    /* Overblik ved 1100 px og Stor tekst: tabellen ruller i sin boks, og domænet bliver stående. */
    for (const [bredde, tekst, sprog] of [[1100, 'large', 'da'], [1100, 'large', 'en'], [1100, 'normal', 'da'], [1200, 'normal', 'da']]) {
      const r = koer(bredde, tekst, 'light', '#overblik', { valg_hent: ['z1', 'z2', 'z3'] }, { sprog }), o = r && r.overblik, nav2 = `${bredde} px, ${tekst}, ${sprog}`;
      tjek(`Overblik ${nav2}: siden ruller ikke vandret, heller ikke hovedfladen`, r && o && !r.vandret && o.fladen, JSON.stringify(o));
      if (bredde === 1100) tjek(`Overblik ${nav2}: tabellen ruller i boksen med fastlåst domæne`, o && o.indhold > o.boks && o.foerste === 'sticky' && o.fast, JSON.stringify(o));
    }
    /* Knapgruppen står ens i alle rækker, med og uden "Nulstil" og uanset navn og tal. */
    const TEK3 = { linjer: [{ tek: 'php', angreb30: 3, forsoeg30: 40, foerst: '2026-10-05', sidst: '2026-11-02', valg: 'ved_ikke', besked: false, forslag: false }, { tek: 'wordpress', angreb30: 1240, forsoeg30: 3, foerst: '2026-10-05', sidst: '2026-11-02', valg: 'bruger_ikke', besked: false, forslag: false }, { tek: 'react', angreb30: 0, forsoeg30: 0, foerst: null, sidst: null, valg: 'bruger', besked: true, forslag: false }], generiske: [] };
    /* Tabellen ved 1200 og 1100 px, Stor tekst, lys og mørk. */
    const V3 = vaernUd(), alleTil = { domaener_hent: zoner.map(z => ({ ...z, til: true })) };
    const SIDE6 = { domaener: [{ zone: 'z1', navn: 'et-meget-langt-domaenenavn-som-skal-kunne-staa-her.wi24rd.com', valg: { php: ['bruger', true] }, antal: { php: 204 } }, { zone: 'z2', navn: 'b.wi24rd.com', valg: {}, antal: {} }], katalog: ['php', 'wordpress', 'react', 'drupal', 'joomla', 'laravel', 'nextjs', 'magento', 'fortinet', 'ivanti'].map(t => ({ tek: t, navn: t.toUpperCase(), gruppe: 'cms', angreb: 4, set: true, vis: true, ny: false })) };
    for (const [bredde, tekst, tema, sprog] of [[1200, 'normal', 'light', 'da'], [1100, 'large', 'dark', 'en'], [1100, 'large', 'light', 'da']]) {
      const r = koer(bredde, tekst, tema, '#teknologi', { ...alleTil, teknologi_side: SIDE6 }, { sprog }), t = r && r.tabel, nav2 = `${bredde} px, ${tekst}, ${tema}, ${sprog}`;
      tjek(`Teknologi ${nav2}: siden ruller ikke, boksen holder sig inde, og margen`, r && t && !r.vandret && !t.ude && !r.ud.length, JSON.stringify(t) + r?.ud?.slice(0, 3).join(' | '));
      tjek(`Teknologi ${nav2}: fastlåst domæne og overskrift, og klikfladen er mindst 24 px`, t && t.foerste === 'sticky' && t.top === 'sticky' && t.radio >= 24, JSON.stringify(t));
      if (bredde === 1100) tjek(`Teknologi ${nav2}: tabellen ruller i boksen med domænet stående`, t && t.indhold > t.boks && t.rul > 0 && t.fast, JSON.stringify(t));
    }
    /* Vurdering, læk og året ved 1100 px og Stor tekst. */
    const VURD9 = { dag: '2026-11-02', maal_ja: false, foreloebig: false, rekog_ja: false, maal: [{ id: 'netvaerk', ok: true, n: 100, m: 60, navn: 'ET-MEGET-LANGT-NETVAERKSNAVN-FRA-CLOUDFLARE-SOM-SKAL-KUNNE-BRYDES', domaener: [] }, { id: 'net_andre', ok: false, n: 9, m: 30, navn: 'X', domaener: [{ zone: 'z2', navn: 'et-meget-langt-domaenenavn-som-skal-kunne-staa-her.wi24rd.com', n: 9 }] }], rekog: [] };
    for (const [bredde, tekst] of [[1200, 'normal'], [1100, 'large']]) {
      for (const [navn, hash, ekstra] of [['Angreb med Vurdering', '#vaernet?zone=z1&navn=eksempel.wi24rd.com', { vaern_cache: V3, vaern_oversigt: V3, koe_prioritet: null, teknologi_hent: TEK3, vurdering: VURD9 }], ['Login med læk', '#login?zone=z1&navn=eksempel.wi24rd.com', { login: { ...LOGIN_UD, laek: [{ dag: '2026-11-02', sti: '/en/meget/lang/sti/til/noget/der/ligner/et/login/og/fylder/hele/raekken/og/lidt/til.php', n: 3, naaet: 1 }], laek_andet: [], laek_dage: 30 }, login_stier: LOGIN_STIER }]]) {
        const r = koer(bredde, tekst, 'light', hash, ekstra);
        tjek(`Vurdering og læk ${navn} ved ${bredde} px, ${tekst}: ingen vandret rullebjælke`, r && !r.vandret, JSON.stringify(r).slice(0, 160));
      }
    }
    console.log('feltet: ' + felter.join(' · '));
    console.log('grupper: ' + grupper.join(' · '));
    console.log('kontrast 24: ' + [...new Set(kontraster)].join(' · '));
    fs.rmSync(mappe, { recursive: true, force: true });
  }
}

// ── "API Token" er ordet; intet "adgangsnøgle" eller "nøgle" i det, brugeren læser ──
{
  const tekster = k => [...udenKommentarer(k).matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)].map(m => m[1] ?? m[2]);
  const rust = f => { const k = fs.readFileSync(path.join(repo, 'src-tauri', 'src', f), 'utf8'); return tekster(k.split('#[cfg(test)]')[0]); };
  const html = ui('index.html').replace(/<[^>]*>/g, '\n').split('\n');
  const FORBUDT = /adgangsnøgl|access key|\bnøgle(n|r|rne)?\b|\bkey\b|\bkeys?…/i, TILLADT = /Arrow keys|adgangskoder og nøgler/;
  for (const [navn, liste] of [['sprog.js', tekster(ui('assets/sprog.js'))], ['index.html', html], ['notify.rs', rust('notify.rs')], ['programmenu.rs', rust('programmenu.rs')], ['agent.rs', rust('agent.rs')]]) {
    const fund = liste.filter(t => FORBUDT.test(t) && !TILLADT.test(t) && !/^[a-z_.-]+$/.test(t));
    tjek(`A ${navn}: ingen "adgangsnøgle", "nøgle", "access key" eller "key…" (${liste.length} tekster)`, liste.length > 5 && fund.length === 0, fund.join(' | '));
  }
  for (const f of ['README.md', 'README.da.md']) tjek(`A ${f}: "API Token" og ingen "adgangsnøgle" eller "access key"`, !/adgangsnøgl|access key/i.test(fs.readFileSync(path.join(repo, f), 'utf8')) && fs.readFileSync(path.join(repo, f), 'utf8').includes('API Token'));
  const s = side('#indstillinger', B2(), 'da', 'macos'), en = side('#indstillinger', B2(), 'en', 'macos');
  await sov(50);
  const t = (x, id) => x.d.getElementById(id).textContent;
  tjek('A Indstillinger → Forbindelse (da)', t(s, 'skift-noegle') === 'Skift API Token…' && t(s, 'glem') === 'Glem API Token…' && t(s, 'forb-note') === 'API Tokenet ligger i macOS Nøglering.' && s.d.querySelector('[data-t="forbNoegle"]').textContent === 'API Token til Cloudflare', t(s, 'glem'));
  tjek('A Indstillinger → Forbindelse (en)', t(en, 'skift-noegle') === 'Change API Token…' && t(en, 'glem') === 'Forget API Token…' && t(en, 'forb-note') === 'The API Token is in the macOS Keychain.' && en.d.querySelector('[data-t="forbNoegle"]').textContent === 'API Token for Cloudflare', t(en, 'glem'));
  const T = s.w.hmSprog.T, E = en.w.hmSprog.T;
  tjek('A hjælpen bruger Cloudflares navne på den nye token-side: Zone › Read og Analytics › Read', [T.tokenTrin[1], E.tokenTrin[1]].every(x => x.includes('Zone › Read') && x.includes('Analytics › Read')) && T.ingenZoner.includes('Zone › Read') && !T.ingenZoner.includes('Zone > Zone'), T.hjaelp2);
  tjek('V-BUNDT P1 tokenTrin følger Cloudflares nye side: Zone › Read og Analytics › Read står, de gamle ord er væk (da, en)', [T, E].every(x => { const alle = x.tokenTrin.join(' '); return x.tokenTrin.length === 7 && alle.includes('Zone › Read') && alle.includes('Analytics › Read') && !alle.includes('Zone Resources') && !alle.includes('Create Custom Token') && !alle.includes('Permissions'); }), T.tokenTrin.join(' | '));
  tjek('V-BUNDT FIX1 F4 fejlteksterne bruger Cloudflares nye ord (da, en)', [T, E].every(x => !x.fejl.mangler_zone.includes('Zone Resources') && x.fejl.mangler_zone.includes('Zone › Read') && x.fejl.mangler_zone.includes('Include · All zones') && x.fejl.mangler_analytics.includes('Analytics › Read') && !x.fejl.mangler_analytics.includes('Zone › Analytics') && x.ingenZoner.includes('Zone › Read')), T.fejl.mangler_zone);
  tjek('V-BUNDT FIX1 F4 manualens fejlfinding citerer teksterne ordret (da, en)', fs.readFileSync(path.join(repo, 'docs', 'manual', 'da', '80-fejlfinding.md'), 'utf8').includes(`**${T.fejl.mangler_zone}**`) && fs.readFileSync(path.join(repo, 'docs', 'manual', 'da', '80-fejlfinding.md'), 'utf8').includes(`**${T.fejl.mangler_analytics}**`) && fs.readFileSync(path.join(repo, 'docs', 'manual', 'en', '80-fejlfinding.md'), 'utf8').includes(`**${E.fejl.mangler_zone}**`) && fs.readFileSync(path.join(repo, 'docs', 'manual', 'en', '80-fejlfinding.md'), 'utf8').includes(`**${E.fejl.mangler_analytics}**`));
  tjek('V-HUL.1 kontakten fortæller om den daglige start (da, en)', T.autostartKort.includes('Huginn starter også selv én gang om dagen og henter, hvis det ikke kører.') && T.autostartNote.includes('Huginn starter også selv én gang om dagen og henter, hvis det ikke kører.') && E.autostartKort.includes('Huginn also starts by itself once a day and fetches if it is not running.') && E.autostartNote.includes('Huginn also starts by itself once a day and fetches if it is not running.'));
  tjek('V-HUL.1 sætningen står under kontakten i Indstillinger (da, en)', t(s, 'autostart-note') === T.autostartKort && t(en, 'autostart-note') === E.autostartKort, t(s, 'autostart-note'));
  tjek('V-HUL.1 afinstallationen nævner den daglige plist med rm-linje (da, en)', ['da', 'en'].every(l => fs.readFileSync(path.join(repo, 'docs', 'manual', l, '90-afinstallation.md'), 'utf8').includes('rm ~/Library/LaunchAgents/com.wi24rd.huginn-muninn.dagligt.plist')));
  tjek('V-BUNDT FIX1 F5 hjælpen til teknologi siger Angreb, ikke dyk (da, en)', !/\bdyk\b/i.test(T.tekP) && !/drill-down/i.test(E.tekP) && T.tekP.includes('i Angreb og på kortet'), T.tekP);
  tjek('V-BUNDT P1 trinene slutter med, at felterne er de samme, hvis man selv starter fra Create Token (da, en)', T.tokenTrinNote.includes('Create Token') && E.tokenTrinNote.includes('Create Token') && s.d.querySelector('.token-trin > p.note')?.textContent === T.tokenTrinNote, s.d.querySelector('.token-trin')?.outerHTML.slice(-160));
}

// ── V-ANGREB.1: én side, periode, alias og afsnit, der følger filtrene ──
{
  const Z = 'zone=z1&navn=wi24rd.com', S0 = { ...svar, siden_sidst: { ...svar.siden_sidst, vis: false }, dyk: dykSvar(), email_oversigt: { mails: 5, fejlet: 0, afsendere: 0, liste: [], hentede_dage: 2, fejl: null }, aabn_vejledning: null };
  const a = side('#vaernet?' + Z, S0);
  await sov(120);
  const { d, w } = a, sektioner = [...d.querySelectorAll('section[data-visning]')].map(x => x.getAttribute('data-visning'));
  tjek('A1 standarden er 7 dage, og 7 dage er valgt', sidsteDyk(a).periode === 'd7' && d.querySelector('#dyk-periode .cb:not([hidden])[aria-pressed="true"]')?.textContent === '7 dage' && d.querySelector('.sflise[aria-current]')?.textContent.includes('Afvist på 7 dage'), JSON.stringify(sidsteDyk(a)));
  tjek('A1 siden har altid datovælger, 7/30 dage og Vis', d.querySelector('#vagt .dato-vaelger') && d.querySelectorAll('#dyk-datoer .dato-knap').length === 2 && d.querySelectorAll('#dyk-periode .cb:not([hidden])').length === 3 && [...d.querySelectorAll('.dyk-slags .cb:not([hidden])')].length === 3);
  tjek('A1 ingen #visning-dyk og intet data-visning="dyk"', !sektioner.includes('dyk') && !d.querySelector('a[data-visning="dyk"]') && !w.hmRamme.tilstand.visning.includes('dyk'), sektioner.join());
  tjek('A1 uden filtre hentes nye tal, og alle afsnit står', a.kald.some(k => k[0] === 'vaern_oversigt') && ['vg-kort', 'vg-dage', 'vg-regler', 'vg-teknologi', 'vg-forsoeg', 'vg-seneste'].every(id => d.getElementById(id)) && d.querySelector('[data-plads="email"] .email-linje') && !d.querySelector('.ang-skjult'), ['vg-kort', 'vg-dage', 'vg-regler', 'vg-teknologi', 'vg-forsoeg', 'vg-seneste'].filter(id => !d.getElementById(id)).join());
  tjek('A1 mails og "Hvad de ledte efter" følger perioden', JSON.stringify(a.kald.filter(k => k[0] === 'email_oversigt').at(-1)[1]) === '{"zone":"z1","fra":"2026-10-05","til":"2026-11-03"}' && [...d.querySelectorAll('.sflise')].some(f => f.textContent.startsWith('Snusere, der intet fandt (7 dage)120')) && d.querySelector('[data-plads="email"]').textContent.includes('7 dage, fra de rapporter'), JSON.stringify(a.kald.filter(k => k[0] === 'email_oversigt').at(-1)));
  const foerHent = a.kald.filter(k => k[0] === 'vaern_oversigt').length, trin = w.history.length, land = d.querySelector('#vagt .dyk-lister .dyk-l');
  tjek('A2 sidens egne links har perioden med', new URLSearchParams(land.dataset.dyk).get('periode') === '7', land.dataset.dyk);
  land.click(); await sov(100);
  tjek('A2 et klik filtrerer på samme side og holder 7 dage', synlige(d).join() === 'vaernet' && w.location.hash === `#vaernet?${Z}&land=PL&periode=7` && sidsteDyk(a).periode === 'd7' && JSON.stringify(sidsteDyk(a).filtre) === '[{"dim":"land","vaerdi":"PL"}]' && w.history.length === trin + 1, w.location.hash);
  tjek('A2 et filter læser kun det gemte', a.kald.filter(k => k[0] === 'vaern_oversigt').length === foerHent);
  tjek('A2 afsnit, filtret ikke gælder, er væk og nævnes i én linje', !d.getElementById('vg-forsoeg') && !d.getElementById('vg-teknologi') && !d.querySelector('[data-plads="email"]') && ['Dit sites teknologi', 'Mails sendt i dit domænes navn', 'Hvad de ledte efter'].every(x => d.querySelector('.ang-skjult')?.textContent.includes(x)) && !d.querySelector('#vagt .vg-blok:empty'), d.querySelector('.ang-skjult')?.textContent);
  d.getElementById('hist-tilbage').click(); await sov(120);
  tjek('A2 tilbage giver siden uden filtre igen', w.location.hash === `#vaernet?${Z}` && !sidsteDyk(a).filtre.length && d.getElementById('dyk-filtre').hidden, w.location.hash);
  const alias = side(`#dyk?${Z}&land=PL`, S0), trafikAlias = side(`#dyk?${Z}&dag=2026-11-02&trafik=1`, S0), mange = side(`#dyk?${Z}&periode=7&regel=x`, S0);
  await sov(120);
  tjek('A3 #dyk uden periode bliver til #vaernet med 30 dage, som dyk viste', alias.w.location.hash === `#vaernet?${Z}&land=PL&periode=30` && sidsteDyk(alias).periode === 'd30' && synlige(alias.d).join() === 'vaernet', alias.w.location.hash);
  tjek('A3 #dyk med periode og trafik beholder parametrene', mange.w.location.hash === `#vaernet?${Z}&periode=7&regel=x` && trafikAlias.w.location.hash === `#vaernet?${Z}&dag=2026-11-02&trafik=1` && trafikAlias.d.getElementById('vg-trafik-dag'), trafikAlias.w.location.hash);
  const ov = side('#overblik', S0);
  await sov(120);
  const antalTrin = ov.w.history.length;
  ov.w.location.hash = `#dyk?${Z}&land=DE`; await sov(120);
  tjek('A3 aliaset er ét trin i historikken, og tilbage virker', ov.w.history.length === antalTrin + 1 && ov.w.location.hash === `#vaernet?${Z}&land=DE&periode=30`, `${ov.w.history.length}/${antalTrin}`);
  ov.d.getElementById('hist-tilbage').click(); await sov(120);
  tjek('A3 tilbage fra aliaset lander, hvor man kom fra', synlige(ov.d).join() === 'overblik', ov.w.location.hash);
  const tal = ov.d.querySelector('#visning-overblik [data-dyk]:not([data-dyk*="dag="]):not([data-dyk*="periode="]):not([data-dyk*="fra="])');
  if (tal) { tal.click(); await sov(120); }
  tjek('A3 data-dyk uden periode fra en anden visning åbner 30 dage, ikke 7', !tal || (ov.w.location.hash.includes('periode=30') && sidsteDyk(ov).periode === 'd30'), ov.w.location.hash);
  const tr = side(`#vaernet?${Z}&dag=2026-11-02&trafik=1`, S0);
  await sov(120);
  const chipT = [...tr.d.querySelectorAll('#dyk-filtre .dyk-filter')];
  const trafikRod = tr.d.getElementById('vagt'), efter = (x, y) => Boolean(x.compareDocumentPosition(y) & tr.w.Node.DOCUMENT_POSITION_FOLLOWING), vis = tr.d.querySelector('#baand #dyk-slags.dyk-slags'), trafikDag = tr.d.getElementById('vg-trafik-dag'), vaelger = trafikRod.querySelector('.dato-vaelger');
  tjek('V-BUNDT FIX1 F3 Vis står i båndet (V-FANER.1), og datovælgerens note står før Trafik den …', Boolean(vis) && vis.closest('#baand') && efter(vaelger, trafikDag) && efter(vaelger, [...trafikRod.children].find(e => e.matches('.vg-fliser'))), [...trafikRod.children].map(e => e.id || e.className).join(' | '));
  const ven = side(`#vaernet?${Z}&land=PL`, S0);
  await sov(120);
  tjek('V-BUNDT FIX1 F3 Vis står samme sted på en almindelig side (båndet)', ven.d.querySelectorAll('#baand #dyk-slags.dyk-slags .cb:not([hidden])').length === 3 && !ven.d.querySelector('#vagt .dyk-slags'));
  tjek('A4 trafikken er et afsnit på samme side med chip, og resten følger dagen', tr.d.querySelector('#vg-trafik-dag h2').textContent === 'Trafik den 2. november' && chipT.map(c => c.firstChild.firstChild.textContent).join() === 'Trafik,2. november' && synlige(tr.d).join() === 'vaernet' && tr.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com', chipT.map(c => c.textContent).join());
  chipT[0].click(); await sov(120);
  tjek('A4 × på Trafik fjerner afsnittet og beholder dagen', !tr.d.getElementById('vg-trafik-dag') && tr.w.location.hash.includes('dag=2026-11-02') && !tr.w.location.hash.includes('trafik'), tr.w.location.hash);
  const kv = side(`#vaernet?${Z}`, { ...S0, koe_status: { tilstand: 'venter_kvote', fortsaetter_kl: '2026-11-06T13:45:00.000Z', zoner_i_alt: 3, zoner_faerdige: 1, doegn_i_alt: 30, doegn_faerdige: 4 } });
  await sov(120);
  const kvB = kv.d.getElementById('koe-besked');
  tjek('V-BUNDT FIX1 IDEA-014 Angreb for én zone viser "fortsætter kl. …", når Cloudflare beder os vente', synlige(kv.d).join() === 'vaernet' && kvB.closest('#indhold') && !kvB.closest('section[data-visning]') && kvB.textContent.includes('fortsætter kl.'), kvB.textContent);
  const vz = side(`#vaernet?${Z}&land=PL&periode=30`, S0);
  await sov(120);
  const v = zoneVaelger(vz.d);
  v.value = 'z2'; v.dispatchEvent(new vz.w.Event('change', { bubbles: true })); await sov(100);
  tjek('A5 domænevælgeren beholder filter og periode', vz.w.location.hash === '#vaernet?zone=z2&navn=xyz.wi24rd.com&land=PL&periode=30', vz.w.location.hash);
  vz.d.querySelector('a[data-visning=vaernet]').click(); await sov(100);
  tjek('A5 sidebjælken åbner Angreb uden filtre, men med domænet og perioden', vz.w.location.hash === '#vaernet?periode=30&zone=z2&navn=xyz.wi24rd.com', vz.w.location.hash);
  tjek('A6 Rust har ingen liste over manualens sider', !/VEJLEDNING_SIDER|side: Option<String>\) -> Svar/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'lib.rs'), 'utf8')));
}

// ── V-BUNDT P2: "Åbn vejledningen" i hjælpen og under Indstillinger → Om ──
{
  const stub = { ...svar, aabn_vejledning: null, siden_sidst: { ...svar.siden_sidst, vis: false } };
  const da = side('#vaernet?zone=z1&navn=wi24rd.com', stub), en = side('#robotter?zone=z1&navn=wi24rd.com', stub, 'en');
  await sov(80);
  const knap = (x, id) => x.d.getElementById(id), sidste = x => x.kald.filter(k => k[0] === 'aabn_vejledning').at(-1)?.[1];
  for (const [x, tekst, label, navn] of [[da, 'Åbn vejledningen', 'Åbn vejledningen i din browser', 'da'], [en, 'Open the guide', 'Open the guide in your browser', 'en']]) {
    tjek(`V-BUNDT P2 knappen findes begge steder som rigtig knap med aria-label (${navn})`, ['hjaelp-vejledning', 'om-vejledning'].every(id => knap(x, id)?.tagName === 'BUTTON' && knap(x, id).type === 'button' && knap(x, id).className === 'btn' && knap(x, id).textContent === tekst && knap(x, id).getAttribute('aria-label') === label), knap(x, 'om-vejledning')?.outerHTML);
  }
  const plads = knap(da, 'hjaelp-vejledning').parentElement, foerstDel = da.d.querySelector('#hjaelp .hjaelp-del');
  tjek('V-BUNDT FIX1 F2 knappen står øverst i hjælpens indhold (lige under sidepanelets overskrift), før guiden og før første afsnit', plads.parentElement.id === 'hjaelp-indhold' && !plads.previousElementSibling && plads.parentElement.parentElement.previousElementSibling === da.d.querySelector('#hjaelp .sp-top') && plads.nextElementSibling === knap(da, 'hjaelp-guide') && Boolean(plads.compareDocumentPosition(foerstDel) & da.w.Node.DOCUMENT_POSITION_FOLLOWING), plads.previousElementSibling?.outerHTML.slice(0, 80));
  tjek('V-BUNDT P2 knappen under Om står ved kildekode-linjen', knap(da, 'om-vejledning').parentElement.previousElementSibling === knap(da, 'om-kilde'));
  knap(da, 'hjaelp-vejledning').click(); knap(en, 'hjaelp-vejledning').click(); await sov(10);
  tjek('V-BUNDT FIX1 F1 i hjælpen sendes kun sproget', JSON.stringify(sidste(da)) === '{"sprog":"da"}' && JSON.stringify(sidste(en)) === '{"sprog":"en"}', JSON.stringify([sidste(da), sidste(en)]));
  knap(da, 'om-vejledning').click(); knap(en, 'om-vejledning').click(); await sov(10);
  tjek('V-BUNDT FIX1 F1 under Om sendes kun sproget', JSON.stringify(sidste(da)) === '{"sprog":"da"}' && JSON.stringify(sidste(en)) === '{"sprog":"en"}', JSON.stringify([sidste(da), sidste(en)]));
  const visninger = [...da.d.querySelectorAll('section[data-visning]')].map(x => x.getAttribute('data-visning')), sendt = [];
  for (const v of visninger) { da.w.hmRamme.tilstand.visning = v; for (const id of ['hjaelp-vejledning', 'om-vejledning']) { knap(da, id).click(); await sov(1); sendt.push(JSON.stringify(sidste(da))); } }
  tjek('V-BUNDT FIX1 F1 begge knapper sender sproget alene i hver visning, uden side-kort', visninger.length >= 8 && sendt.length === 2 * visninger.length && sendt.every(x => x === '{"sprog":"da"}') && !('vejledning' in da.w.hmRamme) && !ui('assets/ramme.js').includes('40-visninger/'), [...new Set(sendt)].join());
  const lib = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'lib.rs'), 'utf8'), cap = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
  tjek('V-BUNDT P2 kommandoen er tilladt og registreret, og adresserne står kun i Rust', cap.permissions.includes('allow-aabn-vejledning') && fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8').includes('"aabn_vejledning"') && /generate_handler![\s\S]*aabn_vejledning/.test(lib) && lib.includes('https://wi24rd.com/dokumentation/huginn-muninn/') && !['ramme.js', 'visning-indstillinger.js', 'sprog.js'].some(f => ui('assets/' + f).includes('wi24rd.com/dokumentation')) && !ui('index.html').includes('wi24rd.com/dokumentation'));
}

// ── Domænevælgeren findes kun, når der er noget at vælge ──
{
  const DATA = x => ({ ...VIS, dyk: dykSvar(), ...x });
  for (const [hash, navn] of [['#vaernet?samlet=1', 'Angreb'], ['#robotter?samlet=1', 'Robotter'], ['#login?samlet=1', 'Login'], ['#dyk?samlet=1', 'dyk']]) {
    const s = side(hash, { ...DOMV(['z1', 'z2', 'z3']), ...DATA() });
    await sov(70);
    const b = bandZone(s.d);
    tjek(`VV ${navn}: intet valgt, vælgeren er skjult (hidden, ikke kun deaktiveret), og der står ingen "Samlet (0)"`, b.hidden, String(b.hidden));
    await s.w.hmRamme.gemValgte(['z1']);
    await sov(70);
    tjek(`VV ${navn}: ét valgt, vælgeren kommer frem uden genindlæsning`, !b.hidden && zoneVaelger(s.d).options[0].textContent === 'Alle domæner (1)', zoneVaelger(s.d).options[0]?.textContent);
    await s.w.hmRamme.gemValgte([]);
    await sov(70);
    tjek(`VV ${navn}: alle fravalgt igen, vælgeren er væk igen`, b.hidden);
  }
  const s = side('#overblik', DOMV());
  await sov(60);
  tjek('VV Overblik har træet som resten af skallen', !bandZone(s.d).hidden);
  s.w.location.hash = '#vaernet?samlet=1';
  await sov(70);
  tjek('VV med valgte domæner er vælgeren der som før', !bandZone(s.d).hidden && zoneVaelger(s.d).options[0].textContent === 'Alle domæner (3)', zoneVaelger(s.d).options[0]?.textContent);
}

// ── Egne login-stier i Indstillinger og under "Ret stier" (samme panel) ──
{
  const stub = () => {
    const st = { egne: ['/min-side'], fuld: false };
    return {
      st, login_stier: () => ({ stier: [{ sti: '/login', til: true, start: true }, { sti: '/admin/', til: false, start: true }, ...st.egne.map(sti => ({ sti, til: true, start: false }))], forslag: [] }),
      login_sti_saet: a => { if (!a.sti.startsWith('/') || /[\s?]/.test(a.sti)) throw { kode: 'ugyldigt_filter' }; if (st.fuld) throw { kode: 'for_mange_stier' }; if (!/^\/(login|admin\/)$/.test(a.sti) && !st.egne.includes(a.sti)) st.egne.push(a.sti); return null; },
      login_sti_fjern: a => { st.egne = st.egne.filter(x => x !== a.sti); return null; },
    };
  };
  const send = (s, felt, v) => { felt.value = v; felt.closest('form').dispatchEvent(new s.w.Event('submit', { bubbles: true, cancelable: true })); };
  const steder = [
    ['Den gamle adresse', '#indstillinger?afsnit=login&zone=z1', async () => { }],
    ['Ret stier', '#login?zone=z1&navn=wi24rd.com', async s => { const r = s.d.querySelector('details.login-ret'); r.open = true; r.dispatchEvent(new s.w.Event('toggle')); await sov(60); }],
  ];
  for (const [sted, hash, aabn] of steder) {
    const x = stub(), s = side(hash, { ...B2(), ...VIS, ...x, ...x.st && {} });
    await sov(70);
    await aabn(s);
    const p = () => s.d.querySelector('.login-panel'), felt = () => p().querySelector('.login-egen input'), status = () => p().querySelector('.r6-status').textContent;
    tjek(`E ${sted}: feltet har overskrift, pladsholder og knap, under afkrydsningsfelterne`, felt()?.placeholder === '/min-login/' && p().querySelector('.login-egen label')?.textContent === 'Tilføj din egen login-sti' && p().querySelector('.login-egen button')?.textContent === 'Tilføj' && p().querySelector('.login-valg')?.nextElementSibling?.classList.contains('login-egen'), p()?.textContent.slice(0, 120));
    const fjernKnapper = () => [...p().querySelectorAll('.login-valg button')];
    tjek(`E ${sted}: kun egne stier har Fjern; startlistens kan kun slås fra`, fjernKnapper().length === 1 && fjernKnapper()[0].textContent === 'Fjern' && fjernKnapper()[0].getAttribute('aria-label') === 'Fjern /min-side' && fjernKnapper()[0].closest('li').textContent.includes('/min-side'));
    send(s, felt(), 'min login');
    await sov(40);
    tjek(`E ${sted}: en ugyldig sti giver klarsprog, og det indtastede bliver stående`, status() === 'Stien skal starte med / og må ikke have mellemrum eller ?' && felt().value === 'min login', status());
    send(s, felt(), '  /min-login/  ');
    await sov(40);
    tjek(`E ${sted}: en gyldig sti gemmes uden mellemrum om sig, står i listen med Fjern, feltet er tomt og har fokus`, s.kald.filter(k => k[0] === 'login_sti_saet').pop()[1].sti === '/min-login/' && s.kald.filter(k => k[0] === 'login_sti_saet').pop()[1].til === true && fjernKnapper().length === 2 && felt().value === '' && s.d.activeElement === felt(), status());
    x.st.fuld = true;
    send(s, felt(), '/nummer-21');
    await sov(40);
    tjek(`E ${sted}: den 21. sti giver klarsprog`, status() === 'Du kan højst have 20 egne login-stier pr. domæne. Fjern en, før du tilføjer en ny.', status());
    fjernKnapper().at(-1).click();
    await sov(40);
    tjek(`E ${sted}: Fjern kalder login_sti_fjern, og stien er væk`, s.kald.filter(k => k[0] === 'login_sti_fjern').pop()?.[1].sti === '/min-login/' && fjernKnapper().length === 1 && !p().querySelector('.login-valg').textContent.includes('/min-login/'), s.kald.filter(k => k[0] === 'login_sti_fjern').pop()?.[1].sti);
  }
  const x = stub(), en = side('#login?zone=z1&navn=wi24rd.com&ret=1', { ...B2(), ...VIS, ...x }, 'en');
  await sov(70);
  const p = en.d.querySelector('.login-panel');
  tjek('E engelsk: Add your own login path, Add, Remove', p.querySelector('.login-egen label').textContent === 'Add your own login path' && p.querySelector('.login-egen button').textContent === 'Add' && p.querySelector('.login-valg button').textContent === 'Remove' && p.querySelector('.login-egen input').placeholder === '/my-login/');
  tjek('E capabilities: login_sti_fjern er med i build.rs og som allow-login-sti-fjern', tilladt('login_sti_fjern') && cap.permissions.includes('allow-login-sti-fjern') && /"login_sti_fjern",/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8')));
  const notify = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'notify.rs'), 'utf8').split('#[cfg(test)]')[0];
  tjek('E notifikationer: notify.rs kender hverken login-stierne eller Login', !/login::|login_sti|STARTLISTE|\.sti\b/.test(notify));
  tjek('E ADGANG_QUERY har samme form: stierne er stadig kun en variabel', /clientRequestPath_in:\$stier/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'adgang.rs'), 'utf8')));
}

// ── Ental og flertal for 0, 1 og 2 på begge sprog ──
{
  const da = side('', B2(), 'da'), en = side('', B2(), 'en');
  await sov(5);
  const S = { da: da.w.hmSprog, en: en.w.hmSprog }, F = sp => S[sp].fmt, T = sp => S[sp].T;
  tjek('Ø flertal: 1 og "1" giver ental, 0, 2, 11 og "1.000" giver flertal', [1, '1'].every(n => S.da.flertal(n, 'a', 'b') === 'a') && [0, 2, 11, '0', '2', '1.000'].every(n => S.da.flertal(n, 'a', 'b') === 'b'));
  tjek('Ø fmt: {n|a|b} vælger efter værdien, ordene må indeholde {n}, ukendte navne bliver stående', S.da.fmt('{n} {n|side|sider}', { n: '1' }) === '1 side' && S.da.fmt('{n|det|alle {n}}.', { n: '3' }) === 'alle 3.' && S.da.fmt('{x|a|b} {y}', {}) === '{x|a|b} {y}');
  const tabel = [
    ['hvAngreb', { s: 'x' }, 'a', ['0 angreb i går (x)', '1 angreb i går (x)', '2 angreb i går (x)'], ['0 attacks yesterday (x)', '1 attack yesterday (x)', '2 attacks yesterday (x)']],
    ['hvAngrebNat', { s: 'x' }, 'a', ['0 angreb i forgårs (x)', '1 angreb i forgårs (x)', '2 angreb i forgårs (x)'], ['0 attacks the day before yesterday (x)', '1 attack the day before yesterday (x)', '2 attacks the day before yesterday (x)']],
    ['hvAlleStoppet', {}, 'a', ['alle stoppet', 'stoppet', 'alle stoppet'], ['all stopped', 'stopped', 'all stopped']],
    ['gAlleStoppet', {}, 'n', ['Cloudflare stoppede alle 0.', 'Cloudflare stoppede det.', 'Cloudflare stoppede alle 2.'], ['Cloudflare stopped all 0.', 'Cloudflare stopped it.', 'Cloudflare stopped all 2.']],
    ['ekstraMangler', {}, 'n', ['De ekstra tal hentes i baggrunden: 0 dage mangler stadig.', 'De ekstra tal hentes i baggrunden: 1 dag mangler stadig.', 'De ekstra tal hentes i baggrunden: 2 dage mangler stadig.'], ['The extra figures are being fetched in the background: 0 days are still missing.', 'The extra figures are being fetched in the background: 1 day is still missing.', 'The extra figures are being fetched in the background: 2 days are still missing.']],
    ['kortFaaLande', {}, 'n', ['+ 0 lande med få angreb står ikke på kortet.', '+ 1 land med få angreb står ikke på kortet.', '+ 2 lande med få angreb står ikke på kortet.'], ['+ 0 countries with few attacks are not on the map.', '+ 1 country with few attacks is not on the map.', '+ 2 countries with few attacks are not on the map.']],
    ['kortFaaColos', {}, 'n', ['+ 0 datacentre med få angreb står ikke på kortet.', '+ 1 datacenter med få angreb står ikke på kortet.', '+ 2 datacentre med få angreb står ikke på kortet.'], ['+ 0 data centres with few attacks are not on the map.', '+ 1 data centre with few attacks is not on the map.', '+ 2 data centres with few attacks are not on the map.']],
    ['faelderSat', {}, 'n', ['0 fælde-links sat ind', '1 fælde-link sat ind', '2 fælde-links sat ind'], ['0 trap links inserted', '1 trap link inserted', '2 trap links inserted']],
    ['kortBuer', { m: '9' }, 'n', ['Buerne er de 0 største af 9.', 'Buen er den største af 9.', 'Buerne er de 2 største af 9.'], ['The arcs are the 0 largest of 9.', 'The arc is the largest of 9.', 'The arcs are the 2 largest of 9.']],
  ];
  for (const [k, v, navn, d, e] of tabel) for (const [sp, forvent] of [['da', d], ['en', e]]) {
    const ud = ['0', '1', '2'].map(n => F(sp)(T(sp)[k], { ...v, [navn]: n }));
    tjek(`Ø ${k} (${sp}): 0, 1 og 2`, ud.join('|') === forvent.join('|'), ud.join(' | '));
  }
  for (const [sp, a, b, c] of [['da', '0 domæner', '1 domæne', '2 domæner'], ['en', '0 domains', '1 domain', '2 domains']]) tjek(`Ø domæner (${sp}): 0, 1 og 2`, T(sp).domaener(0) === a && T(sp).domaener(1) === b && T(sp).domaener(2) === c, T(sp).domaener(1));
  /* Alle tekster med en værdi: sat til 1 må ingen stå i flertal, sat til 0 eller 2 ingen i ental. */
  const strenge = [...new Set(fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => f.endsWith('.js')).flatMap(f => [...udenKommentarer(ui('assets/' + f)).matchAll(/'((?:[^'\\\n]|\\.)*\{\w+(?:\|(?:[^'\\\n]|\\.)*)?\}(?:[^'\\\n]|\\.)*)'/g)].map(m => m[1]).filter(s => !s.includes('`'))))];
  const fyld = (s, n) => S.da.fmt(s, Object.fromEntries([...s.matchAll(/\{(\w+)[|}]/g)].map(m => [m[1], n])));
  const funktioner = sp => Object.values(T(sp)).filter(f => typeof f === 'function' && f.length === 1);
  const ENTAL_EN = /\b1 (?!is\b|was\b|has\b|as\b|findes\b|hentes\b)[a-z-]+s(?![\wæøå])/, ENTAL_DA = /\b1 (domæner|dage|sider|robotter|lande|datacentre|forespørgsler|stier|regler|fælde-links|timer|minutter|nye)\b/, FLERTAL = /\b[02] (attack|domain|day|request|country|page|robot|domæne|dag|side|forespørgsel|datacenter)\b/;
  const med1 = [...strenge.map(s => fyld(s, '1')), ...['da', 'en'].flatMap(sp => funktioner(sp).flatMap(f => [f(1), f('1')]))].map(String), med2 = [...strenge.flatMap(s => [fyld(s, '0'), fyld(s, '2')]), ...['da', 'en'].flatMap(sp => funktioner(sp).flatMap(f => [f(0), f(2)]))].map(String);
  tjek(`Ø alle ${strenge.length} skabeloner og ${funktioner('da').length + funktioner('en').length} funktioner med tal: ingen "1 attacks" og ingen "1 domæner"`, strenge.length > 100 && !med1.some(t => ENTAL_EN.test(t) || ENTAL_DA.test(t)), med1.filter(t => ENTAL_EN.test(t) || ENTAL_DA.test(t)).slice(0, 6).join(' | '));
  tjek('Ø ingen "0 attack" eller "2 domæne"', !med2.some(t => FLERTAL.test(t)), med2.filter(t => FLERTAL.test(t)).slice(0, 6).join(' | '));
  tjek('Ø intet {x|a|b} er tilbage i en udfyldt tekst', ![...med1, ...med2].some(t => /\{\w+\|/.test(t)), [...med1, ...med2].filter(t => /\{\w+\|/.test(t)).slice(0, 4).join(' | '));
  const en1 = raekke('z1', 'web.wi24rd.com', 'gul', { angreb_i_gaar: 1, angreb_snit: 2.9, angreb_fordeling: { blokeret: 1, udfordret: 0, labyrint: 0, andet: 0, faelder: 0 } });
  const s = side('', { ...MED_SIDEN, overblik: [en1], siden_sidst: { vis: false, nye: [], raekker: [en1] } }, 'en');
  await sov(40);
  tjek('Ø Hvorfor siger "1 attack yesterday (average 2.9) – stopped."', hv(s.d.querySelector('#overblik-raekker tr')).textContent.startsWith('1 attack yesterday (average 2.9) – stopped.'), hv(s.d.querySelector('#overblik-raekker tr')).textContent);
}

// ── Gruppen med kommende visninger er væk fra sidebjælken ──
{
  const ORD = new RegExp([['Kommer', 'snart'].join(' '), ['Coming', 'soon'].join(' '), ['Hast', 'ighed'].join(''), `\\b${['Spe', 'ed'].join('')}\\b`].join('|'), 'i');
  const filer = ['ui/index.html', ...fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => /\.(js|css)$/.test(f) && f !== 'tokens.css').map(f => 'ui/assets/' + f), 'src-tauri/src/programmenu.rs', 'src-tauri/src/agent.rs', 'src-tauri/src/lib.rs', 'README.md', 'README.da.md', 'tests/ui/ui-roeg.mjs'];
  const fund = filer.filter(f => ORD.test(fs.readFileSync(path.join(repo, f), 'utf8')));
  tjek(`KS ingen rest i UI, menu, README og tests (${filer.length} filer)`, filer.length > 15 && fund.length === 0, fund.join());
  const s = side('', B2());
  await sov(30);
  tjek('KS båndet har de otte visninger (Indstillinger er tandhjulet i titellinjen), og intet punkt er slået fra', !s.d.getElementById('kommer') && s.d.querySelectorAll('#baand [data-visning]').length === 8 && !s.d.querySelector('#side details') && !/\.kommer|kommerSnart/.test(ui('assets/app.css') + ui('assets/sprog.js')), s.d.querySelectorAll('a[data-visning]').length);
}

// ── Angreb er én side: overskriften, chips og Nulstil ──
{
  const Z = 'zone=z1&navn=wi24rd.com', Q = x => '#vaernet?' + new URLSearchParams(x).toString();
  const FIL = { ...DYK(), dyk: () => dykSvar(), ...VIS, vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null };
  const navne = x => [...x.d.querySelectorAll('#dyk-filtre .dyk-filter')].map(c => c.firstChild.textContent).join();
  for (const [navn, x, da, en] of [
    ['land', { land: 'FR' }, 'Frankrig', 'France'],
    ['regel', { regel: REACT }, 'Et kendt hul i React', 'A known hole in React'],
    ['sti', { sti: '/wp-login.php' }, '/wp-login.php', '/wp-login.php'],
    ['colo', { colo: 'AMS' }, 'Amsterdam (AMS)', 'Amsterdam (AMS)'],
    ['netværk', { netvaerk: 'Google LLC' }, 'Google LLC', 'Google LLC'],
    ['metode', { metode: 'POST' }, 'POST', 'POST'],
    ['dag', { dag: '2026-11-03' }, '3. november', '3 November'],
    ['to filtre', { land: 'FR', metode: 'POST' }, 'Frankrig,POST', 'France,POST'],
    ['intet filter', {}, '', ''],
  ]) {
    const a = side(Q({ zone: 'z1', navn: 'wi24rd.com', ...x }), FIL, 'da'), b = side(Q({ zone: 'z1', navn: 'wi24rd.com', ...x }), FIL, 'en');
    await sov(70);
    tjek(`DK overskriften siger Angreb og domænet, og filtret står som chip, ${navn} (da, en)`, a.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && b.d.getElementById('vaernet-h').textContent === 'Attacks · wi24rd.com' && navne(a) === da && navne(b) === en, `${a.d.getElementById('vaernet-h').textContent} | ${navne(a)} | ${navne(b)}`);
  }
  const s = side('#vaernet?' + Z + '&land=FR&sti=%2Flogin&dag=2026-11-03&slags=angreb', { ...FIL, valg_hent: ['z1', 'z2'] }), { d, w } = s;
  await sov(80);
  const nulstil = () => d.querySelector('#dyk-nulstil'), h = d.getElementById('vaernet-h'), chips = () => [...d.querySelectorAll('#dyk-filtre .dyk-filter')], foer = (a, b) => Boolean(a.compareDocumentPosition(b) & w.Node.DOCUMENT_POSITION_FOLLOWING);
  tjek('DK dyk findes ikke længere som visning: ingen sektion, ingen Udsnit og ingen Hele oversigten', !d.getElementById('visning-dyk') && !d.querySelector('[data-visning="dyk"]') && !d.getElementById('dyk-tilbage') && !d.getElementById('dyk-udsnit') && !/Udsnit|Hele oversigten|Filtered view|All attacks on/.test(ui('index.html') + ui('assets/sprog.js') + ui('assets/visning-vaernet.js')) && !fs.existsSync(path.join(repo, 'ui', 'assets', 'visning-dyk.js')));
  tjek('DK flere filtre: alle som chips under overskriften, ingen brødkrumme', h.textContent === 'Angreb · wi24rd.com' && chips().map(c => c.textContent).join() === 'Frankrig,/login,3. november' && !d.getElementById('dyk-krummer') && !d.querySelector('.dyk-fjern') && foer(h, d.getElementById('dyk-filtre')), chips().map(c => c.textContent).join());
  tjek('DK chips: navn til skærmlæsere og en liste med navn', chips()[2].getAttribute('aria-label') === 'Fjern filtret 3. november' && d.getElementById('dyk-filtre').tagName === 'NAV' && d.getElementById('dyk-filtre').getAttribute('aria-label') === 'Filtre' && d.querySelectorAll('#dyk-filtre li').length === 3);
  const q1 = new URLSearchParams(chips()[0].dataset.dyk), q3 = new URLSearchParams(chips()[2].dataset.dyk);
  tjek('DK chips: × fjerner kun sin dimension og bevarer resten, perioden og slags', !q1.has('land') && q1.get('sti') === '/login' && q1.get('dag') === '2026-11-03' && q1.get('slags') === 'angreb' && q1.get('zone') === 'z1', q1.toString());
  tjek('DK chips: × på dagen fjerner dagen og bevarer filtrene', !q3.has('dag') && q3.get('land') === 'FR' && q3.get('sti') === '/login' && q3.get('slags') === 'angreb', q3.toString());
  tjek('DK Nulstil: en rigtig knap i båndet (gruppen Filtre) med navn og fast mål', nulstil()?.tagName === 'BUTTON' && nulstil().textContent === 'Nulstil' && nulstil().getAttribute('aria-label') === 'Nulstil alle filtre og perioden' && nulstil().dataset.gaa === 'vaernet?zone=z1&navn=wi24rd.com' && nulstil().closest('#baand .grp').querySelector('.cap').textContent === 'Filtre' && nulstil().getAttribute('aria-disabled') !== 'true', nulstil()?.outerHTML);
  tjek('DK chippen er en knap med egen hover og markør', chips().every(c => c.tagName === 'BUTTON') && chips().every(c => c.matches('.fchip.fchip-fjern') && c.querySelector('svg.fchip-x') && c.getAttribute('aria-label').startsWith('Fjern')) && /\.fchip-fjern:hover > span \{ text-decoration: line-through; \}/.test(ui('assets/kit2/kit.css')) && !/\.dyk-filter\b/.test(ui('assets/vagt.css')));
  tjek('DK Tab-rækkefølge: båndets vælgere står før overskriften, fokus er på overskriften, og chips følger', d.activeElement === h && foer(d.querySelector('#dyk-periode .cb:not([hidden])'), h) && foer(h, chips()[0]) && h.getAttribute('tabindex') === '-1', d.activeElement && d.activeElement.outerHTML.slice(0, 80));
  tjek('DK sidebjælken bliver ved Angreb', d.querySelector('#baand a.vk[aria-current="page"]').getAttribute('data-visning') === 'vaernet');
  chips()[1].click(); await sov(60);
  tjek('DK × ét filter: sidste forespørgsel har kun det andet filter', JSON.stringify(sidsteDyk(s).filtre) === JSON.stringify([{ dim: 'land', vaerdi: 'FR' }]) && JSON.stringify(sidsteDyk(s).periode) === '{"dag":"2026-11-03"}' && sidsteDyk(s).slags === 'angreb', JSON.stringify(sidsteDyk(s)));
  const antal = w.history.length;
  nulstil().click(); await sov(60);
  tjek('DK Nulstil fjerner alt på samme side og er ét trin', w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com' && w.history.length === antal + 1 && synlige(d).join() === 'vaernet' && !sidsteDyk(s).filtre.length && sidsteDyk(s).periode === 'd7', `${w.location.hash} ${w.history.length}/${antal}`);
  const en = side('#vaernet?' + Z + '&dag=2026-11-03', FIL, 'en');
  await sov(70);
  const c = en.d.querySelector('#dyk-filtre .dyk-filter');
  tjek('DK engelsk: Nulstil og chip', en.d.querySelector('#dyk-nulstil')?.textContent === 'Reset' && c.getAttribute('aria-label') === 'Remove the filter 3 November', c?.getAttribute('aria-label'));
  tjek('DK den sidste chip fører til siden uden filtre', c.dataset.gaa === 'vaernet?zone=z1&navn=wi24rd.com' && !c.dataset.dyk, c.outerHTML.slice(0, 160));
  c.click(); await sov(60);
  tjek('DK × på den sidste: siden står uden filtre', en.w.location.hash === '#vaernet?zone=z1&navn=wi24rd.com' && synlige(en.d).join() === 'vaernet', en.w.location.hash);
  const ingen = side('#vaernet?' + Z, FIL);
  await sov(70);
  tjek('DK uden filter: ingen chips og ingen Nulstil, men perioden og datovælgeren står', ingen.d.getElementById('dyk-filtre').hidden && ingen.d.querySelector('#dyk-nulstil').getAttribute('aria-disabled') === 'true' && !ingen.d.querySelector('#dyk-nulstil').dataset.gaa && ingen.d.querySelector('#dyk-periode .cb:not([hidden])[aria-pressed="true"]')?.textContent === '7 dage' && ingen.d.querySelector('#vagt .dato-vaelger'));
  const per = side('#vaernet?' + Z + '&land=FR&periode=30&slags=rutine', FIL);
  await sov(70);
  tjek('DK perioden og slags står i vælgerne, ikke i overskriften', per.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && per.d.querySelector('#dyk-periode .cb:not([hidden])[aria-pressed="true"]')?.textContent === '30 dage', per.d.getElementById('vaernet-h').textContent);
  for (const [zoner, sp, h1, reset] of [[['z1', 'z2'], 'da', 'Angreb · 2 domæner', 'Nulstil'], [['z1', 'z2'], 'en', 'Attacks · 2 domains', 'Reset'], [['z1'], 'da', 'Angreb · 1 domæne', 'Nulstil'], [['z1'], 'en', 'Attacks · 1 domain', 'Reset']]) {
    const x = side('#vaernet?samlet=1&land=FR', { ...FIL, valg_hent: zoner }, sp);
    await sov(70);
    const b = x.d.querySelector('.dyk-nulstil');
    tjek(`DK samlet, ${zoner.length} ${sp}: overskrift og Nulstil, og målet er det samlede`, b.textContent === reset && b.dataset.gaa === 'vaernet?samlet=1' && x.d.getElementById('vaernet-h').textContent === h1, `${b.textContent} | ${x.d.getElementById('vaernet-h').textContent}`);
  }
  const rob = side('#vaernet?' + dykQ({ robot: 'alle' }), DYK({ dyk: () => ROBOT_DYK }));
  await sov(80);
  const rb = rob.d.querySelector('#dyk-filtre .dyk-filter');
  tjek('V-BUNDT FIX1 F5 vinduets titel følger overskriften med robotfilter', rob.d.title.startsWith('Robotter · wi24rd.com'), rob.d.title);
  tjek('DK robot: den sidste chip går til Robotter, og overskriften er ikke "Angreb"', rb.dataset.gaa === 'robotter?zone=z1&navn=wi24rd.com' && rob.d.getElementById('vaernet-h').textContent === 'Robotter · wi24rd.com', rb.outerHTML.slice(0, 200) + rob.d.getElementById('vaernet-h').textContent);
}

// ── ──
{
  const MAAL = { slags: 'maalrettet', dag: '2026-11-02', stier: 0, normalt: 0, scanner: false, ny: true, netvaerk: 'Mal AS', procent: 75, verden: true, tek: null, foreloebig: true };
  const rk = (id, navn, x) => ({ ...OVERBLIK[1], id, navn, status: 'groen', ...x });

  /* Del A1: under 3 valgte domæner */
  const lidt = [rk('z1', 'wi24rd.com', { kan_sammenligne: false })], nok = [rk('z1', 'wi24rd.com', { kan_sammenligne: true })];
  const vn = over => side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ overblik: over, vaern_cache: vaernUd(), vaern_oversigt: vaernUd() }));
  const v1 = vn(lidt), v2 = vn(nok), sam = side('#vaernet?samlet=1', DYK({ overblik: lidt, vaern_samlet_cache: { domaener: 1, med_tal: 1, valgte: [], vaern: vaernUd() } }));
  await sov(220);
  tjek('Få domæner: under 3 valgte siger Angreb det én gang', v1.d.querySelectorAll('.moenster-note').length === 1 && v1.d.querySelector('.moenster-note').textContent === 'Huginn kan kun sige »Ligner målrettet«, når du har mindst 3 domæner valgt at sammenligne med.', v1.d.getElementById('vagt').textContent.slice(0, 160));
  tjek('Få domæner: også i det samlede Angreb', sam.d.querySelectorAll('.moenster-note').length === 1);
  tjek('Få domæner: med 3 valgte står forklaringen ikke', !v2.d.querySelector('.moenster-note'));
  const og = side('', DYK({ overblik: lidt }));
  await sov(120);
  og.w.hmRamme.guide(null); await sov(5);
  tjek('Få domæner: guiden siger det én gang', og.d.querySelectorAll('#hjaelp-guide .g-note').length === 1 && og.d.querySelector('#hjaelp-guide .g-note').textContent.includes('mindst 3 domæner'));

  /* Del A2: foreløbig */
  const fo = sp => side('', DYK({ overblik: [rk('z1', 'wi24rd.com', { moenster: MAAL })] }), sp), fd = fo('da'), fe = fo('en');
  await sov(120);
  tjek('Foreløbigt mærke: mærket står med det samme, men foreløbigt', fd.d.querySelector('.moenster-maerke').textContent === 'Ligner målrettet · foreløbig' && fe.d.querySelector('.moenster-maerke').textContent === 'Looks targeted · preliminary', fd.d.querySelector('.moenster-maerke').textContent);
  tjek('Foreløbigt mærke: teksten siger, hvornår det afgøres', fd.w.hmSprog.moensterTekst(MAAL).endsWith('Foreløbig — afgøres, når dagen efter er hentet.') && fe.w.hmSprog.moensterTekst(MAAL).endsWith('Preliminary — decided when the next day is fetched.'));
  tjek('Foreløbigt mærke: afgjort står uden "foreløbig"', !fd.w.hmSprog.moensterTekst({ ...MAAL, foreloebig: false }).includes('Foreløbig'));

  /* V-INDST.1: teknologi står ikke længere under Domæner; vejen er Angreb › Ret teknologier, og "Nulstil for alle domæner" står i båndet på Teknologi (tjekkes dér). */
  const zoner = [{ id: 'z1', navn: 'wi24rd.com', til: true, ny: false }, { id: 'z2', navn: 'xyz.wi24rd.com', til: true, ny: false }, { id: 'z3', navn: 'tom.wi24rd.com', til: true, ny: false }, { id: 'z4', navn: 'fravalgt.wi24rd.com', til: false, ny: false }];
  const ind = side('#indstillinger?afsnit=domaener', DYK({ domaener_hent: zoner, autostart_hent: true, data_status: { bytes: 1, foerste: null, sidste: null, domaener: 0, nulstil: { sikkerhed: null, trafik: null } }, domaener_saet: null }));
  await sov(140);
  tjek('Teknologi: linjen og knappen under Domæner er væk; Angreb › Ret teknologier åbner siden', !ind.d.getElementById('tek-linje') && !ind.d.getElementById('tek-aabn') && !ind.d.getElementById('tek-blok') && !ind.kald.some(k => k[0] === 'teknologi_oversigt') && /id: 'ret-tek', t: 'baandRetTek', ikon: 'rediger', ved: \(\) => gaaTil\('teknologi'\)/.test(ui('assets/ramme.js')));
  tjek('Domænelisten: den lange linje er væk fra domænelisten', !ind.d.querySelector('#domaener-liste .tek-oversigt, #domaener-liste .tek-nulstil') && aabneDialoger(ind.d) === 'domaener-dialog' && ind.d.querySelectorAll('#domaener-dialog #domaener-liste input').length === 4, aabneDialoger(ind.d));

  /* Boksen "Vurdering" */
  const VURD = { dag: '2026-11-05', maal_ja: false, foreloebig: false, rekog_ja: false, maal: [
    { id: 'stigning', ok: true, n: 1800, m: 1.3, navn: null, domaener: [] },
    { id: 'netvaerk', ok: true, n: 100, m: 60, navn: 'Mal Hosting Ltd', domaener: [] },
    { id: 'net_andre', ok: false, n: 900, m: 1800, navn: 'Mal Hosting Ltd', domaener: [{ zone: 'z2', navn: 'web.wi24rd.com', n: 900 }] },
    { id: 'gule', ok: true, n: 1, m: 1, navn: null, domaener: [{ zone: 'z2', navn: 'web.wi24rd.com', n: 0 }] },
    { id: 'valgte', ok: true, n: 4, m: 3, navn: null, domaener: [] },
    { id: 'radar', ok: null, n: 0, m: 1.3, navn: null, domaener: [] },
    { id: 'efter', ok: false, n: 0, m: 0, navn: null, domaener: [{ zone: 'z1', navn: 'nord.wi24rd.com', n: 0 }] },
  ], rekog: [{ id: 'stier', ok: false, n: 12, m: 100, navn: null, domaener: [] }, { id: 'faktor', ok: true, n: 12, m: 6, navn: null, domaener: [] }] };
  const vk = side('#vaernet?zone=z1&navn=nord.wi24rd.com', DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null, teknologi_hent: { linjer: [], generiske: [] }, vurdering: VURD }));
  const vkd = side('#dyk?' + dykQ({ navn: 'nord.wi24rd.com', dag: '2026-11-05' }), DYK({ vurdering: VURD })), vke = side('#dyk?' + dykQ({ dag: '2026-11-05' }), DYK({ vurdering: { ...VURD, maal_ja: true, foreloebig: true } }), 'en');
  const vks = side('#vaernet?samlet=1', DYK({ vaern_samlet_cache: { vaern: vaernUd(), valgte: [], domaener: 1, med_tal: 1 }, vurdering: VURD })), vkp = side('#vaernet?' + dykQ({ land: 'PL', periode: '7' }), DYK({ vurdering: VURD }));
  await sov(260);
  const vb = vk.d.querySelector('.vurdering'), vl = id => vb?.querySelector(`li[data-id="${id}"]`), tegnet = id => vl(id)?.querySelector('.vurd-tegn').textContent;
  tjek('Vurdering: i Angreb for i går, foldet sammen og med spørgsmålet', vb && !vb.open && vb.querySelector('summary').textContent === 'Hvorfor fik dagen (ikke) et mærke?' && vk.kald.some(k => k[0] === 'vurdering' && k[1].zone === 'z1'), vb?.outerHTML.slice(0, 120));
  tjek('Vurdering: ✓ og ✗ følger Rust, og – ved det, der ikke kan vurderes', tegnet('stigning') === '✓' && tegnet('net_andre') === '✗' && tegnet('efter') === '✗' && tegnet('radar') === '–' && tegnet('stier') === '✗' && tegnet('faktor') === '✓', ['stigning', 'net_andre', 'radar'].map(tegnet).join());
  tjek('Vurdering: tegnene siges også i ord', vl('net_andre')?.querySelector('.sr-only').textContent === 'Ikke opfyldt: ' && vl('stigning')?.querySelector('.sr-only').textContent === 'Opfyldt: ' && vl('radar')?.querySelector('.sr-only').textContent === 'Tæller ikke med: ');
  tjek('Vurdering: tallene i klarsprog', vl('stigning')?.textContent.includes('Stigning: 1.800 angreb mod snit 1,3') && vl('netvaerk')?.textContent.includes('Ét netværk står for mindst 60 %: Mal Hosting Ltd 100 %') && vl('net_andre')?.textContent.includes('900 på andre valgte domæner ±1 dag mod 1.800 her') && vl('radar')?.textContent.includes('Radar har ikke tal for dagen'), vb?.textContent);
  tjek('Vurdering: overskrifterne siger udfaldet', [...(vb?.querySelectorAll('h4') || [])].map(h => h.textContent).join() === 'Ligner målrettet: nej,Ligner rekognoscering: nej', vb?.textContent.slice(0, 200));
  const q1 = new URLSearchParams(vl('netvaerk')?.querySelector('[data-dyk]')?.dataset.dyk), q2 = new URLSearchParams(vl('net_andre')?.querySelector('[data-dyk]')?.dataset.dyk), q3 = new URLSearchParams(vl('stigning')?.querySelector('[data-dyk]')?.dataset.dyk);
  tjek('Vurdering: tal med data bag kan åbnes', q1.get('netvaerk') === 'Mal Hosting Ltd' && q1.get('zone') === 'z1' && q2.get('zone') === 'z2' && q2.get('netvaerk') === 'Mal Hosting Ltd' && q3.get('slags') === 'angreb' && vl('valgte')?.querySelector('[data-gaa]')?.dataset.gaa === 'indstillinger?afsnit=domaener', [...q1, ...q2].join());
  tjek('Vurdering: det uden data bag kan ikke klikkes', !vl('radar')?.querySelector('button') && !vb?.querySelector('li[data-id="faktor"] button'));
  const db = vkd.d.querySelector('.vurdering');
  tjek('Vurdering: i dyk for én dag, med dagen', db && vkd.kald.some(k => k[0] === 'vurdering' && k[1].dag === '2026-11-05') && db.textContent.includes('for 5. november'), db?.textContent.slice(0, 200));
  tjek('Vurdering: engelsk, og foreløbig siges', vke.d.querySelector('.vurdering summary')?.textContent === 'Why did the day (not) get a label?' && vke.d.querySelector('.vurdering h4')?.textContent === 'Looks targeted: yes, preliminary — decided when the next day is fetched', vke.d.querySelector('.vurdering')?.textContent.slice(0, 200));
  tjek('Vurdering: ikke i det samlede Angreb og ikke med et filter uden dag', !vks.d.querySelector('.vurdering') && !vkp.d.querySelector('.vurdering'));

  /* Trafikken */
  const tOv = (t, sprog) => side('#overblik', DYK({ overblik: [{ ...OVERBLIK[1], id: 't1', navn: 't.wi24rd.com', status: 'gul', angreb_i_gaar: 0, angreb_i_gaar_top: [], trafik: t }] }), sprog);
  const t1 = tOv({ dag: '2026-11-05', n: 3200, median: 13, stoppet: 1800 }), t2 = tOv({ dag: '2026-11-05', n: 3000, median: 13, stoppet: 1000 }), t3 = tOv({ dag: '2026-11-05', n: 3200, median: 13, stoppet: 1800 }, 'en'), t4 = tOv({ dag: '2026-11-05', n: 2, median: 0, stoppet: 1 });
  await sov(120);
  const hvT3 = x => x.d.querySelector('tr[data-zone="t1"] .hv-tekst')?.textContent || '';
  tjek('Trafiktekst: ≥ 50 %: det meste var angreb, ordret som notify', hvT3(t1) === 'Ingen angreb i går. Usædvanlig meget trafik: 3.200 forespørgsler (normalt 13). Det meste af trafikspringet var angreb, som Cloudflare stoppede. Det var 1.800. De øvrige 1.400 slap igennem og tæller ikke som angreb. Se, hvor trafikken kom fra.', hvT3(t1));
  tjek('Trafiktekst: under 50 %: stoppet som angreb, de øvrige slap igennem', hvT3(t2).includes('Cloudflare stoppede 1.000 som angreb. De øvrige 2.000 slap igennem og tæller ikke som angreb — det kan være et forsøg'), hvT3(t2));
  tjek('Trafiktekst: engelsk ordret som notify', hvT3(t3) === 'No attacks yesterday. Unusually high traffic: 3,200 requests (normally 13). Most of the traffic spike was attacks that Cloudflare stopped. That was 1,800. The other 1,400 got through and do not count as attacks. See where the traffic came from.', hvT3(t3));
  tjek('Trafiktekst: ental', hvT3(t4).includes('Den sidste 1 slap igennem'), hvT3(t4));
  tjek('Trafiktekst: "så de tæller ikke som angreb" er væk', !/så de tæller ikke som angreb|so they do not count/.test(ui('assets/sprog.js') + fs.readFileSync(path.join(repo, 'src-tauri/src/notify.rs'), 'utf8').replace(/assert![^\n]*\n/g, '')));
  const tA = side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: { ...vaernUd(), trafik: [{ dag: '2026-11-05', n: 3200, median: 13, stoppet: 1800 }] }, vaern_oversigt: { ...vaernUd(), trafik: [{ dag: '2026-11-05', n: 3200, median: 13, stoppet: 1800 }] }, koe_prioritet: null }));
  const tD = side('#dyk?' + dykQ({ fra: '2026-11-04', til: '2026-11-05' }), DYK({ dyk: dykSvar({ trafik: { i_alt: 3200, dage: [{ dag: '2026-11-04', n: 1600, median: 13, stoppet: 900 }, { dag: '2026-11-05', n: 1600, median: 13, stoppet: 900 }] } }) }));
  await sov(220);
  tjek('Trafiktekst: Angreb-linjen har også tallet for det, der slap igennem', tA.d.querySelector('.vg-trafik .trafik-maerke')?.textContent === 'Usædvanlig meget trafik den 5. november: 3.200 forespørgsler. Det meste var angreb, som Cloudflare stoppede: 1.800, og 1.400 slap igennem', tA.d.querySelector('.vg-trafik')?.textContent.slice(0, 160));
  tjek('Trafiktekst: dyk-linjen', tD.d.querySelector('.dyk-trafik-linje')?.textContent.includes('Det meste af trafikspringet var angreb, som Cloudflare stoppede. Det var 1.800. De øvrige 1.400 slap igennem'), tD.d.querySelector('.dyk-trafik-linje')?.textContent);

  /* Året */
  const AAR = Array.from({ length: 40 }, (_, i) => ({ dag: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), n: i === 3 ? 0 : 10 + i, hentet: i !== 3 }));
  const aarPeriode = { fra: '2026-01-01', til: '2026-11-02', dage: 306, med: 30, data_fra: '2026-01-01', data_til: '2026-11-02', i_dag: '2026-11-03', sikkerhed_fra: '2026-10-04', trafik_fra: '2026-01-01' };
  const aSvar = dykSvar({ periode: aarPeriode, trafik_serie: AAR, dage: [{ dag: '2026-01-02', n: 0, hentet: false }, { dag: '2026-10-05', n: 4, hentet: true }] });
  const ah = side('#dyk?' + dykQ({ periode: 'alt' }), DYK({ dyk: aSvar })), ahe = side('#dyk?' + dykQ({ periode: 'alt' }), DYK({ dyk: aSvar }), 'en'), a30 = side('#dyk?' + dykQ(), DYK());
  const aOld = side('#dyk?' + dykQ({ dag: '2026-03-01', trafik: '1' }), DYK({ trafik_dag: { dag: '2026-03-01', til: '2026-03-01', i_alt: 900, median: null, stoppet: 0, lande: [{ v: 'DK', n: 800, angreb: 0 }], lande_i_alt: 800, status: [{ v: '200', n: 880 }], status_i_alt: 880, robotter: [], sikkerhed: false, trusler: 12, cachet: 300, server_fejl: 0, ekstra: true } }));
  const aData = side('#indstillinger', DYK({ data_status: { bytes: 1, trafik_fra: '2026-01-01', sikkerhed_fra: '2026-10-04', foerste: '2026-01-01', sidste: '2026-11-03', domaener: 2, nulstil: { sikkerhed: null, trafik: null } }, autostart_hent: true, domaener_hent: [] })), aUden = side('#indstillinger', DYK({ data_status: { bytes: 1, trafik_fra: null, foerste: '2026-10-04', sidste: '2026-11-03', domaener: 2 }, autostart_hent: true, domaener_hent: [] }));
  await sov(260);
  const note = x => x.d.querySelector('.dyk-kun-trafik');
  tjek('Et års trafik: sikkerhedstal over 31 dage står med noten', note(ah)?.textContent === 'Cloudflare gemmer sikkerhedshændelser i en måned — før 4. oktober findes kun trafiktal.' && note(ahe)?.textContent.startsWith('Cloudflare keeps security events for a month'), note(ah)?.textContent);
  tjek('Et års trafik: ingen note inden for sikkerhedstallene', !note(a30));
  const hs = [...ah.d.querySelectorAll('#vagt h2')].map(h => h.textContent), diagrammer = [...ah.d.querySelectorAll('#vagt .vg-soejler-rul svg')];
  tjek('Et års trafik: trafikken har sin egen graf for hele perioden, og angrebene kun, hvor de findes', hs.includes('Forespørgsler dag for dag') && diagrammer.length === 2 && diagrammer[0].querySelectorAll('[data-dyk]').length >= 30, hs.join(' | '));
  const iTrafik = [...diagrammer[0].querySelectorAll('[data-dyk]')].map(x => new URLSearchParams(x.dataset.dyk));
  tjek('Et års trafik: angrebene tegnes kun fra den første dag med sikkerhedstal', diagrammer[1]?.querySelectorAll('.dyk-soejle').length === 1 && new URLSearchParams(diagrammer[1]?.querySelector('[data-dyk]')?.dataset.dyk).get('dag') === '2026-10-05', diagrammer[1]?.querySelectorAll('.dyk-soejle').length);
  tjek('Et års trafik: et hul i trafikken beskylder ikke Huginn', diagrammer[0]?.querySelector('.dyk-uhentet title')?.textContent === '4. januar: ingen tal fra Cloudflare', diagrammer[0]?.querySelector('.dyk-uhentet title')?.textContent);
  tjek('Et års trafik: en dag i trafikgrafen åbner dagens trafik, og et hul er ikke 0', iTrafik.every(q => q.get('trafik') === '1') && !iTrafik.some(q => q.get('dag') === '2026-01-04'), iTrafik.length);
  tjek('Et års trafik: datovælgerens grænse er året', aSvar.periode.data_fra === '2026-01-01' && ah.d.querySelector('.dato-knap'));
  const oldRod = aOld.d.getElementById('vagt');
  tjek('Et års trafik: et gammelt døgn: trusler og cache i stedet for "stoppede", og noten', oldRod.textContent.includes('Trusler (Cloudflares dagstal)') && oldRod.textContent.includes('Fra Cloudflares cache') && !oldRod.querySelector('.vg-fliser').textContent.includes('Cloudflare stoppede') && oldRod.textContent.includes('Dagen er ældre end sikkerhedshændelserne'), oldRod.textContent.slice(0, 200));
  tjek('Et års trafik: Indstillinger → Data', aData.d.getElementById('data-kilder').textContent === 'Trafik fra 1. jan. 2026 · sikkerhedshændelser fra 4. okt. 2026' && !aData.d.getElementById('data-kilder-raekke').hidden && aUden.d.getElementById('data-kilder-raekke').hidden, aData.d.getElementById('data-kilder').textContent);

  /* Lækkede kodeord */
  const LAEK_UD = { ...LOGIN_UD, laek: [{ dag: '2026-11-02', sti: '/login', n: 5, naaet: 2 }, { dag: '2026-11-01', sti: '/wp-login.php', n: 1, naaet: 0 }], laek_andet: [{ v: 'username_leaked', n: 9 }, { v: 'noget_nyt', n: 1 }], laek_dage: 30 };
  const lk = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS, login: LAEK_UD })), lke = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS, login: LAEK_UD }), 'en'), lk0 = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS })), lkv = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS, login: { ...LOGIN_UD, laek_dage: 0 } }));
  await sov(220);
  const lr = lk.d.getElementById('login-rod');
  tjek('Læk i Overblik: "N login-forsøg brugte et kodeord fra et kendt læk"', lr.querySelector('.login-laek-linje')?.textContent === '6 login-forsøg brugte et kodeord fra et kendt læk' && lke.d.querySelector('.login-laek-linje')?.textContent === '6 login attempts used a password from a known leak', lr.querySelector('.login-laek-linje')?.textContent);
  const lt = [...lr.querySelector('.login-laek-linje')?.parentElement.querySelectorAll('tbody tr') || []];
  tjek('Læk i Overblik: pr. dag og sti, med det, der nåede serveren', lt.length === 2 && lt[0].cells[1].textContent === '/login' && lt[0].cells[2].textContent === '5' && lt[0].cells[3].textContent === '2', lt[0]?.textContent);
  tjek('Læk i Overblik: dagen og stien åbner', lt[0]?.cells[0].querySelector('[data-gaa]')?.dataset.gaa.includes('dag=2026-11-02') && lt[0]?.cells[1].querySelector('[data-gaa]')?.dataset.gaa.includes('sti=%2Flogin'), lt[0]?.cells[1].innerHTML.slice(0, 120));
  tjek('Læk i Overblik: forklaringen siger, hvad Cloudflare tjekker, og at intet gemmes', lr.textContent.includes('Et match siger kun, at kodeordet findes i et læk') && lr.textContent.includes('Hverken Cloudflare eller Huginn gemmer kodeordet'));
  tjek('Læk i Overblik: en ukendt værdi står rå', lr.textContent.includes('kun brugernavnet stod i et læk (9), ukendt: noget_nyt (1)'), lr.textContent.slice(0, 80));
  tjek('Læk i Overblik: ingen og ikke hentet', lk0.d.getElementById('login-rod').textContent.includes('Kodeord fra kendte læk: ingen forsøg i perioden.') && lkv.d.getElementById('login-rod').textContent.includes('Tjekket er ikke hentet for perioden endnu.'));

  /* Hvorfor og guiden */
  const med = x => ({ ...OVERBLIK[1], id: 'q1', navn: 'q.wi24rd.com', status: 'roed', angreb_i_gaar: 0, angreb_i_gaar_top: [], ...x });
  const hvOv = (x, sprog) => side('#overblik', DYK({ overblik: [med(x)] }), sprog);
  const h1 = hvOv({ tilstand: [{ slags: 'pause', status: null, kl: null }] }), h2 = hvOv({ tilstand: [{ slags: 'inaktiv', status: 'pending', kl: null }] }), h3 = hvOv({ tilstand: [{ slags: 'phishing', status: null, kl: null }] }), h4 = hvOv({ status: 'gul', tilstand: [{ slags: 'udvikler', status: null, kl: '14.30' }] }), h5 = hvOv({ status: 'gul', laek: { dag: '2026-11-02', n: 1, naaet: 0 } }), h6 = hvOv({ laek: { dag: '2026-11-02', n: 3, naaet: 1 } }), h7 = hvOv({ tilstand: [{ slags: 'pause', status: null, kl: null }] }, 'en');
  await sov(160);
  const hvQ = x => x.d.querySelector('tr[data-zone="q1"] .hv-tekst')?.textContent || '';
  tjek('Domænets tilstand: pause', hvQ(h1).startsWith('Domænet er sat på pause — Cloudflare beskytter det ikke. Ingen angreb i går.'), hvQ(h1));
  tjek('Domænets tilstand: ikke aktiv', hvQ(h2).startsWith('Domænet er ikke aktivt hos Cloudflare (status: pending).'), hvQ(h2));
  tjek('Domænets tilstand: phishing', hvQ(h3).startsWith('Cloudflare mistænker phishing på domænet.'), hvQ(h3));
  tjek('Domænets tilstand: udviklertilstand med tiden', hvQ(h4).startsWith('Udviklertilstand er slået til — cachen er slået fra, til kl. 14.30.'), hvQ(h4));
  tjek('Domænets tilstand: engelsk', hvQ(h7).startsWith('The domain is paused — Cloudflare is not protecting it.'), hvQ(h7));
  tjek('Læk i Overblik: Hvorfor, ordret som notify', hvQ(h5) === 'Ingen angreb i går. 1 login-forsøg brugte et kodeord fra et kendt læk i går.' && hvQ(h6) === 'Ingen angreb i går. 3 login-forsøg brugte et kodeord fra et kendt læk i går, og 1 af dem nåede din server og fik et svar, der kan ligne et login.', hvQ(h6));
  h1.d.querySelector('tr[data-zone="q1"] .hv-guide')?.click(); await sov(20);
  const gk = h1.d.querySelector('.g-kort');
  tjek('Domænets tilstand: guide med Cloudflares ord', gk?.querySelector('[data-kategori="pause"]')?.textContent.includes('Pause Cloudflare'), gk?.textContent.slice(0, 200));
  h6.d.querySelector('tr[data-zone="q1"] .hv-guide')?.click(); await sov(20);
  tjek('Læk i Overblik: guide', h6.d.querySelector('.g-kort [data-kategori="laek"]')?.textContent.includes('rate limiting'));

  const TEK = { linjer: [{ tek: 'wordpress', angreb30: 40, forsoeg30: 0, foerst: '2026-10-05', sidst: '2026-11-02', valg: 'bruger_ikke', besked: false, forslag: false }, { tek: 'php', angreb30: 3, forsoeg30: 0, foerst: '2026-10-05', sidst: '2026-11-02', valg: 'ved_ikke', besked: false, forslag: false }], generiske: [] };
  const tk = side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), teknologi_hent: TEK, teknologi_saet: null, teknologi_nulstil: null }));
  await sov(220);
  const tkSek = tk.d.getElementById('vg-teknologi');
  tjek('Dit sites teknologi: chips for valgene, ingen knapgrupper', [...tkSek.querySelectorAll('.tek-chip')].map(x => x.textContent).join() === 'Bruger ikke: WordPress' && !tkSek.querySelector('input[type="radio"]'), tkSek.textContent);
  const retK = tkSek.querySelector('.tek-ret');
  tjek('Dit sites teknologi: "Ret teknologier" åbner #teknologi med domænet', retK.textContent === 'Ret teknologier →' && retK.dataset.gaa === 'teknologi?zone=z1&navn=wi24rd.com', retK.outerHTML);
  const tom = side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), teknologi_hent: { linjer: [{ ...TEK.linjer[1] }], generiske: [] } }));
  await sov(220);
  tjek('Dit sites teknologi: uden valg: "Du har ikke sagt, hvad sitet bruger."', tom.d.getElementById('vg-teknologi').textContent.includes('Du har ikke sagt, hvad sitet bruger.') && tom.d.querySelector('#vg-teknologi .tek-ret'), tom.d.getElementById('vg-teknologi').textContent);

  const hvr = sp => side('', DYK({ overblik: [rk('z1', 'wi24rd.com', { ikke_brugt: [{ tek: 'wordpress', n: 47 }], angreb_i_gaar: 47 })] }), sp), hd = hvr('da'), he = hvr('en');
  await sov(120);
  const ln = hd.d.querySelector('.hv-tek');
  tjek('Bruger ikke: "som du ikke bruger" er et link til valget', ln && ln.textContent === 'som du ikke bruger' && ln.dataset.gaa.startsWith('teknologi?') && ln.dataset.gaa.includes('zone=z1') && he.d.querySelector('.hv-tek').textContent === 'which you do not use', ln && ln.outerHTML);
  tjek('Bruger ikke: teksten er den samme med linket', hd.d.querySelector('.hv-tekst').textContent.includes('47 angreb på WordPress, som du ikke bruger — ufarlige for dig.'), hd.d.querySelector('.hv-tekst').textContent);
  tjek('Mere: uden mål i webvisningen står "mere" ikke', !hd.d.querySelector('.hv-mere'));

  /* Del B */
  const sv = x => dykSvar({ enkelte: [{ t: '2026-11-03T21:00:00Z', regel: REACT, cve: null, land: 'PL', sti: '/x', colo: 'WAW', metode: 'GET', n: 3 }], enkelte_info: { vist: 120, i_alt: 300, side: 2, sider: 3, loft: true }, ...x });
  const pg = side('#dyk?' + dykQ({ dag: '2026-11-03', side: '2' }), DYK({ dyk: () => sv() }));
  await sov(120);
  const blokS = [...pg.d.querySelectorAll('#vagt .vg-blok')].at(-1), nav = blokS.querySelector('.sideskift');
  tjek('Foreløbigt mærke: "Viser N af M", og det er Huginn, der gemmer 200', blokS.querySelector('.vg-intro')?.textContent === 'Viser 120 af 300 angreb. Huginn gemmer de 200 seneste angreb pr. dag.', blokS.querySelector('.vg-intro')?.textContent);
  tjek('Tidszone: siden sendes til Rust', pg.kald.filter(k => k[0] === 'dyk').at(-1)[1].side === 2);
  tjek('Tidszone: forrige og næste (knapper til side 1 og 3, uden data-dyk: de bytter kun tabellen, F11)', nav?.textContent.includes('Side 2 af 3') && nav?.tagName === 'NAV' && nav.getAttribute('aria-label') === 'Sider' && nav.querySelector('.sideskift-nr').getAttribute('role') === 'status' && [...(nav?.querySelectorAll('.btn[data-side]') || [])].map(b => b.dataset.side + ':' + b.getAttribute('aria-label')).join() === 'forrige:Vis side 1 af 3 af de seneste,naeste:Vis side 3 af 3 af de seneste' && !nav?.querySelector('[data-dyk], [data-gaa]'), nav?.textContent);
  /* F11 (V-BESOEG.2 FIX 1): Forrige/Næste henter kun den nye side og bytter afsnittet ud på stedet. */
  {
    const svS = a => { const n = a.side || 1; return sv({ enkelte: [{ t: `2026-11-03T2${n}:00:00Z`, regel: REACT, cve: null, land: 'PL', sti: `/side${n}`, colo: 'WAW', metode: 'GET', n: 1 }], enkelte_info: { vist: 120, i_alt: 300, side: n, sider: 3, loft: false } }); };
    const ps = side('#dyk?' + dykQ({ dag: '2026-11-03', side: '2' }), DYK({ dyk: svS }));
    await sov(120);
    const vagt = ps.d.getElementById('vagt'), hoved = ps.d.getElementById('indhold'), foerste = vagt.firstElementChild, graf = ps.d.getElementById('vg-seneste')?.previousElementSibling;
    const trin = ps.w.history.state, tilbage = ps.d.getElementById('hist-tilbage').disabled, dykFoer = ps.kald.filter(k => k[0] === 'dyk').length, laengde = ps.w.history.length;
    hoved.scrollTop = 640;
    ps.d.querySelector('#vg-seneste .sideskift [data-side="naeste"]').click();
    await sov(80);
    const sen = () => ps.d.getElementById('vg-seneste'), aktiv = () => ps.d.activeElement;
    tjek('F11 Næste: kun rækkerne skifter (resten af siden er de samme elementer), og kaldet har side 3', vagt.firstElementChild === foerste && sen()?.previousElementSibling === graf && sen()?.querySelector('tbody')?.textContent.includes('/side3') && !sen()?.textContent.includes('/side2') && ps.kald.filter(k => k[0] === 'dyk').length === dykFoer + 1 && ps.kald.filter(k => k[0] === 'dyk').at(-1)[1].side === 3, sen()?.textContent.slice(0, 160));
    tjek('F11 Næste: rullepositionen er uændret', hoved.scrollTop === 640, String(hoved.scrollTop));
    tjek('F11 Næste: side=3 i adressen med replaceState: intet nyt trin i tilbage/frem', new URLSearchParams(ps.w.location.hash.split('?')[1]).get('side') === '3' && ps.w.history.length === laengde && JSON.stringify(ps.w.history.state) === JSON.stringify(trin) && ps.d.getElementById('hist-tilbage').disabled === tilbage, ps.w.location.hash);
    tjek('F11 Næste på sidste side: knappen er slået fra (aria-disabled), fokus bliver på den, og der står "Side 3 af 3"', sen()?.querySelector('[data-side="naeste"]')?.getAttribute('aria-disabled') === 'true' && aktiv()?.dataset.side === 'naeste' && aktiv()?.closest('#vg-seneste') && sen()?.querySelector('.sideskift-nr')?.textContent === 'Side 3 af 3', aktiv()?.outerHTML);
    sen().querySelector('.sideskift [data-side="forrige"]').click();
    await sov(80);
    tjek('F11 Forrige: side 2, fokus bliver på Forrige, og stadig ingen ny tegning', aktiv()?.dataset.side === 'forrige' && sen()?.textContent.includes('/side2') && vagt.firstElementChild === foerste && hoved.scrollTop === 640 && new URLSearchParams(ps.w.location.hash.split('?')[1]).get('side') === '2', aktiv()?.outerHTML);
    sen().querySelector('.sideskift [data-side="forrige"]').click();
    await sov(80);
    tjek('F11 Forrige til første side: side= fjernes fra adressen, Forrige er slået fra, og der står "Side 1 af 3"', !new URLSearchParams(ps.w.location.hash.split('?')[1]).has('side') && aktiv()?.dataset.side === 'forrige' && aktiv()?.getAttribute('aria-disabled') === 'true' && sen()?.querySelector('.sideskift-nr')?.textContent === 'Side 1 af 3' && ps.w.history.length === laengde, ps.w.location.hash);
    const kaldFoer = ps.kald.filter(k => k[0] === 'dyk').length;
    ps.w.hmRamme.route();
    await sov(120);
    tjek('F11 adressen og visningen er enige: samme adresse igen tegner ikke om og henter ikke', vagt.firstElementChild === foerste && ps.kald.filter(k => k[0] === 'dyk').length === kaldFoer && ps.d.getElementById('vg-seneste')?.textContent.includes('/side1'), String(ps.kald.filter(k => k[0] === 'dyk').length - kaldFoer));
  }
  tjek('Tidszone: hændelser med samme nøgle står med ×', blokS.querySelector('tbody td').textContent === '3. nov. 2026 21:00 ×3', blokS.querySelector('tbody td').textContent);
  const nyt = [...pg.d.querySelectorAll('.vg-fordeling [data-dyk]')][0];
  tjek('Tidszone: et nyt filter starter på første side', nyt && !new URLSearchParams(nyt.dataset.dyk).has('side'));
  const en = side('#dyk?' + dykQ({ dag: '2026-11-03' }), DYK({ dyk: () => sv({ enkelte_info: { vist: 1, i_alt: 1, side: 1, sider: 1, loft: false } }) }), 'en');
  await sov(120);
  tjek('Tidszone: engelsk og ental, og ingen sidevælger ved én side', [...en.d.querySelectorAll('#vagt .vg-blok')].at(-1).querySelector('.vg-intro').textContent === 'Showing 1 of 1 attack.' && !en.d.querySelector('.sideskift'));
  const gl = side('#dyk?' + dykQ({ dag: '2026-11-03' }), DYK({ dyk: () => dykSvar({ enkelte_info: null }) }));
  await sov(120);
  tjek('Tidszone: uden gemte angreb er teksten den gamle', [...gl.d.querySelectorAll('#vagt .vg-blok')].at(-1).querySelector('.vg-intro').textContent === gl.w.hmSprog.T.dykSenesteP);
  const rs = fs.readFileSync(path.join(repo, 'src-tauri/src/vaern.rs'), 'utf8'), q = /ANGREB_QUERY: &str = r#"([\s\S]*?)"#/.exec(rs)[1], st = fs.readFileSync(path.join(repo, 'src-tauri/src/store.rs'), 'utf8');
  tjek('Tidszone: ingen IP-adresse eller brugeragent i forespørgsel eller skema', !/clientIP|userAgent/i.test(q) && !/\b(ip|klient_ip|brugeragent)\b/i.test(/SKEMA_11: &str = "([\s\S]*?)";/.exec(st)[1]));

  /* Del C */
  const tz0 = process.env.TZ, ts = side('', DYK({ tidszone_saet: null }));
  await sov(80);
  process.env.TZ = 'Europe/Copenhagen';
  const skift = ts.w.hmRamme.tidsskift(Date.UTC(2026, 9, 1));
  process.env.TZ = 'America/New_York';
  const ny = ts.w.hmRamme.tidsskift(Date.UTC(2026, 9, 1));
  process.env.TZ = tz0;
  tjek('Tidsskift: skiftene til og fra sommertid', JSON.stringify(skift) === JSON.stringify([[Date.UTC(UR_AAR, 9, 1) - 40 * 864e5, 120], [sidsteSoendag(UR_AAR, 9), 60], [sidsteSoendag(UR_AAR + 1, 2), 120], [sidsteSoendag(UR_AAR + 1, 9), 60]].slice(0, skift.length)) && skift.length >= 3, JSON.stringify(skift));
  tjek('Tidsskift: vest for UTC', ny[0][1] === -240 && ny[1][1] === -300, JSON.stringify(ny));
  tjek('Tidsskift: skiftene sendes til Rust ved start', ts.kald.some(k => k[0] === 'tidszone_saet' && Array.isArray(k[1].skift) && k[1].skift.length >= 1));
  const nat = sp => side('#siden-sidst', { ...MED_SIDEN, overblik: [rk('z1', 'a.wi24rd.com', { forgaars: true, angreb_i_gaar: 2, status: 'gul', angreb_fordeling: { blokeret: 2 } })], siden_sidst: { vis: false, nye: [], raekker: [rk('z1', 'a.wi24rd.com', { forgaars: true, angreb_i_gaar: 2, status: 'gul', angreb_fordeling: { blokeret: 2 } })], nye_robotter: [] }, siden_sidst_set: null }, sp), nd = nat('da'), ne = nat('en');
  await sov(120);
  tjek('Tidsskift: Siden sidst siger "i forgårs" efter den lokale dag og UTC én gang', nd.d.getElementById('siden-vist').textContent === 'Status for i forgårs på alle dine domæner. Døgn i UTC, vist i din tid.' && ne.d.getElementById('siden-vist').textContent.endsWith('Days in UTC, shown in your time.'), nd.d.getElementById('siden-vist').textContent);
  tjek('Tidsskift: Hvorfor følger med', nd.d.getElementById('siden-liste').textContent.includes('2 angreb i forgårs') && !nd.d.getElementById('siden-liste').textContent.includes('Opdateres'), nd.d.getElementById('siden-liste').textContent);
  tjek('Rettigheder: nye kommandoer har deres rettighed', ['tidszone-saet', 'teknologi-oversigt', 'teknologi-nulstil'].every(k => ui('../src-tauri/capabilities/default.json').includes(`allow-${k}`)));
}

// ── Dyk, mærkerne og API Token ──
{
  const P30 = { fra: '2026-10-05', til: '2026-11-03', dage: 30, med: 30, data_fra: '2026-10-04', data_til: '2026-11-04', i_dag: '2026-11-04' };
  const titler = x => [...x.d.querySelectorAll('#vagt .vg-blok h2')].map(h => h.textContent);

  /* Rækkefølgen */
  const dy = side('#dyk?' + dykQ({ dag: '2026-11-02' }), DYK({ dyk: () => dykSvar({ periode: { ...P30, fra: '2026-11-02', til: '2026-11-02', dage: 1, med: 1 } }) }));
  const dp = side('#dyk?' + dykQ({ land: 'PL' }), DYK({ dyk: () => dykSvar({ periode: P30 }) }));
  await sov(120);
  const raekke = (x, ...sel) => { const rod = x.d.getElementById('vagt'), alle = [...rod.children]; return sel.map(s => alle.findIndex(e => e.matches(s) || e.querySelector(s))); };
  const stigende = v => v.every(x => x >= 0) && v.every((x, i) => !i || v[i - 1] < x);
  tjek('Dyk-opbygning: dyk er vælgere → fliser → fordeling → kort', stigende(raekke(dp, '.dato-vaelger', '.vg-fliser', '.vg-fordeling', '.dyk-kort')), raekke(dp, '.dato-vaelger', '.vg-fliser', '.vg-fordeling', '.dyk-kort').join());
  tjek('Opbygning: kortet, listerne, søjlerne og regelkortene, og De seneste sidst', stigende(raekke(dp, '.dyk-kort', '.dyk-lister', '.dyk-soejler', '.vg-regler', '#vg-seneste .vg-tabel')), titler(dp).join(' | '));
  tjek('Dyk-opbygning: også for en enkelt dag', stigende(raekke(dy, '.vg-fliser', '.dyk-kort', '.vg-tabel')) && titler(dy).at(-1) === 'De seneste, der blev afvist', titler(dy).join(' | '));
  const tr = side('#dyk?' + dykQ({ dag: '2026-11-02', trafik: '1' }), DYK({ trafik_dag: B2C_TRAFIK }));
  await sov(120);
  tjek('Trafik den …: afsnittet har fliser og lande, lige efter hinanden', tr.d.querySelector('#vg-trafik-dag .vg-fliser ~ .dyk-trafik-lande') && tr.d.querySelector('#vg-trafik-dag h2').textContent === 'Trafik den 2. november' && tr.d.querySelector('.dyk-trafik-lande h3').textContent === tr.w.hmSprog.T.trafikLande);

  /* Kun i dag */
  const NUL = { i_gaar: 0, i_dag_hidtil: 1, hele7: 0, hele30: 0, alt: 0, med7: 7, med30: 30 };
  const kun = sp => side('#dyk?' + dykQ({ robot: 'GoogleOther', periode: 'alt' }), DYK({ dyk: () => dykSvar({ ...ROBOT_DYK, sum: 0, noegletal: NUL, foerst: '2026-11-04', sidst: '2026-11-04', periode: P30, kun_i_dag: { stier: [{ v: '/robots.txt', n: 1 }], lande: [], t: null } }) }), sp);
  const ku = kun('da'), ke = kun('en');
  await sov(120);
  tjek('Kun i dag: boksen siger det ordret og står øverst', ku.d.querySelector('#vagt .vg-bjaelke + .dyk-kun-i-dag') && ku.d.querySelector('.dyk-kun-i-dag p')?.textContent === 'GoogleOther er kun set i dag (1 besøg indtil nu). Hele døgn tælles fra i morgen.', ku.d.querySelector('#vagt').textContent.slice(0, 200));
  tjek('Kun i dag: boksen har dagens tal og et klik til dagen', ku.d.querySelector('.dyk-kun-i-dag')?.textContent.includes('/robots.txt (1)') && new URLSearchParams(ku.d.querySelector('.dyk-kun-i-dag [data-dyk]')?.dataset.dyk).get('dag') === '2026-11-04');
  tjek('Kun i dag: flisen modsiger ikke "Først set"', ku.d.querySelector('.sflise[aria-current]').textContent.includes('0 hele døgn · 1 i dag'), ku.d.querySelector('.sflise[aria-current]').textContent);
  tjek('Kun i dag: engelsk', ke.d.querySelector('.dyk-kun-i-dag p')?.textContent === 'GoogleOther has only been seen today (1 visit so far). Whole days are counted from tomorrow.', ke.d.querySelector('.dyk-kun-i-dag p')?.textContent);
  tjek('Kun i dag: uden tal i dag står boksen ikke', !dp.d.querySelector('.dyk-kun-i-dag'));

  /* Fra og Til følger udsnittet */
  const felter = x => [...x.d.querySelectorAll('.dato-knap')].map(b => b.dataset.dag).join();
  tjek('Fra og Til: en dag står i begge felter', felter(dy) === '2026-11-02,2026-11-02', felter(dy));
  tjek('Fra og Til: ved en fast periode (30 dage) står felterne tomme (V-FANER.1)', felter(dp) === ',' && [...dp.d.querySelectorAll('#dyk-datoer .dato-knap')].every(b => b.textContent === '–'), felter(dp));

  /* Kalenderen: tastatur og skærmlæser */
  const knapFra = dp.d.querySelector('.dato-knap');
  tjek('Kalender: knappen siger felt, og at der skal vælges en dato', knapFra.getAttribute('aria-label') === 'Fra: vælg en dato' && knapFra.getAttribute('aria-expanded') === 'false', knapFra.getAttribute('aria-label'));
  knapFra.click(); await sov(5);
  const kal = dp.d.querySelector('.kal');
  tjek('Kalender: en dialog med fokus på den valgte dag', kal.getAttribute('role') === 'dialog' && knapFra.getAttribute('aria-expanded') === 'true' && dp.d.activeElement.dataset.dag === '2026-10-05' && dp.d.activeElement.getAttribute('aria-label') === '5. okt. 2026', dp.d.activeElement.outerHTML);
  const tast = (key) => dp.d.activeElement.dispatchEvent(new dp.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  tast('ArrowRight'); tjek('Kalender: pil højre er næste dag', dp.d.activeElement.dataset.dag === '2026-10-06');
  tast('ArrowDown'); tjek('Kalender: pil ned er næste uge', dp.d.activeElement.dataset.dag === '2026-10-13');
  tast('Home'); tjek('Kalender: Home er mandag', dp.d.activeElement.dataset.dag === mandag('2026-10-13'));
  tast('PageDown'); tjek('Kalender: PageDown går ikke forbi i dag', dp.d.activeElement.dataset.dag === mandag('2026-10-13'), dp.d.activeElement.dataset.dag);
  tast('PageUp'); tjek('Kalender: PageUp går ikke før første dag med tal', dp.d.activeElement.dataset.dag === mandag('2026-10-13'), dp.d.activeElement.dataset.dag);
  kal.querySelectorAll('.kal-nav')[1].click(); await sov(5);
  tjek('Kalender: dage efter i dag kan ikke vælges', kal.querySelector('[data-dag="2026-11-05"]').disabled && !kal.querySelector('[data-dag="2026-11-04"]').disabled);
  kal.querySelectorAll('.kal-nav')[0].click(); await sov(5); kal.querySelector(`[data-dag="${mandag('2026-10-13')}"]`).focus();
  tast('Escape');
  tjek('Kalender: Esc lukker og giver fokus tilbage', !dp.d.querySelector('.kal') && dp.d.activeElement === knapFra);
  tjek('Kalender: intet <input type="date"> er tilbage', !ui('assets/vg-tegn.js').includes("type: 'date'"));

  /* Forespørgsler i alt og den gule linje */
  const SPRING = { i_alt: 809000, dage: [{ dag: '2026-10-21', n: 410000, median: 1500, stoppet: 19 }, { dag: '2026-10-22', n: 399000, median: 1500, stoppet: 26 }] };
  const tf = side('#dyk?' + dykQ({ fra: '2026-10-21', til: '2026-10-22' }), DYK({ dyk: () => dykSvar({ periode: { ...P30, fra: '2026-10-21', til: '2026-10-22', dage: 2, med: 2 }, slags: { angreb: 45, rutine: 0 }, trafik: SPRING }) }));
  await sov(120);
  const fl = [...tf.d.querySelectorAll('.sflise')].find(x => x.textContent.includes('Forespørgsler i alt'));
  tjek('Forespørgsler i alt: flisen med forholdet', fl && fl.textContent.includes('809.000') && fl.textContent.includes('Angreb: 45 — 1 af hver 17.978'), fl && fl.textContent);
  const gl = tf.d.querySelector('.dyk-trafik-linje');
  tjek('Forespørgsler i alt: den gule linje står øverst', gl && gl.textContent.startsWith('Usædvanlig meget trafik 21.–22. oktober: 809.000 forespørgsler (normalt 1.500 om dagen). Cloudflare stoppede 45 som angreb. De øvrige 808.955 slap igennem og tæller ikke som angreb') && gl.classList.contains('vg-gul') && tf.d.getElementById('vagt').children[1] === gl, gl && gl.textContent);
  const q = new URLSearchParams(gl?.querySelector('[data-dyk]')?.dataset.dyk);
  tjek('Forespørgsler i alt: "Se trafikken" er trafik-dyk for perioden', q.get('trafik') === '1' && q.get('fra') === '2026-10-21' && q.get('til') === '2026-10-22' && gl?.querySelector('[data-dyk]')?.textContent === 'Se trafikken →', q.toString());
  gl?.querySelector('[data-dyk]')?.click(); await sov(10);
  const tp = side('#dyk?' + q, DYK({ trafik_dag: { ...B2C_TRAFIK, dag: '2026-10-21', til: '2026-10-22' } }));
  await sov(120);
  tjek('Forespørgsler i alt: trafik-dyk henter hele perioden', JSON.stringify(tp.kald.filter(k => k[0] === 'trafik_dag').at(-1)?.[1] || {}).includes('"dag":"2026-10-21","til":"2026-10-22"') && tp.d.querySelector('#vg-trafik-dag h2').textContent.includes('21.–22. oktober'), tp.d.querySelector('#vg-trafik-dag h2')?.textContent);
  const filt = side('#dyk?' + dykQ({ land: 'PL' }), DYK({ dyk: () => dykSvar({ periode: P30, trafik: SPRING }) }));
  const ro = side('#dyk?' + dykQ({ robot: 'GPTBot' }), DYK({ dyk: () => ({ ...ROBOT_DYK, sum: 40, periode: P30, trafik: { i_alt: 4000, dage: [] } }) }));
  await sov(120);
  tjek('Forespørgsler i alt: et filter gælder ikke forespørgslerne', !filt.d.querySelector('.dyk-trafik-linje') && !filt.d.getElementById('vagt').textContent.includes('Forespørgsler i alt'));
  tjek('Forespørgsler i alt: robot-dyk viser besøg i alt', ro.d.getElementById('vagt').textContent.includes('Besøg: 40 — 1 af hver 100'), ro.d.getElementById('vagt').textContent.slice(0, 300));

  /* Ét fælles domænevalg */
  const baand = (x) => zoneVaelger(x.d).value;
  const faelles = () => { let gemt = 'samlet'; const zoner = OVERBLIK.map(r => ({ id: r.id, navn: r.navn })); return side('', { ...DYK({}), robotter: ROBOT_UD, login: LOGIN_UD, login_stier: LOGIN_STIER, vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), vaern_samlet_cache: { domaener: 2, med_tal: 2, valgte: [], vaern: vaernUd() }, domaener_hent: zoner.map(z => ({ ...z, til: true, ny: false })), domaene_valg_hent: () => gemt, domaene_valg_saet: a => { gemt = a.valg; return null; } }, 'da', 'windows'); };
  const f = faelles();
  await sov(150);
  const ctrl = k => { f.tast(k, { ctrlKey: true }); };
  ctrl('3'); await sov(100);
  const vz = zoneVaelger(f.d);
  vz.value = 'z1'; vz.dispatchEvent(new f.w.Event('change')); await sov(100);
  tjek('Fælles domænevalg: wi24rd.com valgt i Angreb', baand(f) === 'z1' && f.kald.some(k => k[0] === 'domaene_valg_saet' && k[1].valg === 'z1'), f.w.location.hash);
  ctrl('4'); await sov(100); tjek('Fælles domænevalg: ⌘4 viser wi24rd.com', baand(f) === 'z1' && f.w.location.hash.startsWith('#robotter') && f.w.location.hash.includes('zone=z1'), f.w.location.hash);
  ctrl('5'); await sov(100); tjek('Fælles domænevalg: ⌘5 viser wi24rd.com', baand(f) === 'z1' && f.w.location.hash.startsWith('#login') && f.w.location.hash.includes('zone=z1'), f.w.location.hash);
  ctrl('3'); await sov(100); tjek('Fælles domænevalg: ⌘3 viser wi24rd.com', baand(f) === 'z1' && f.w.location.hash.startsWith('#vaernet') && f.w.location.hash.includes('zone=z1'), f.w.location.hash);
  ctrl('5'); await sov(100);
  vz.value = 'samlet'; vz.dispatchEvent(new f.w.Event('change')); await sov(100);
  ctrl('3'); await sov(100); tjek('Fælles domænevalg: Samlet i Login → ⌘3 viser Samlet', baand(f) === 'samlet' && f.w.location.hash.includes('samlet=1'), f.w.location.hash);
  f.w.hmRamme.gaaTil('dyk', 'zone=z2&navn=xyz.wi24rd.com&land=PL'); await sov(100);
  ctrl('4'); await sov(100); tjek('Fælles domænevalg: et link med zone skifter det fælles valg', baand(f) === 'z2', f.w.location.hash);
  f.w.history.go(-1); await sov(100);
  tjek('Fælles domænevalg: historikken beholder sin egen adresse', f.w.location.hash.startsWith('#vaernet?zone=z2'), f.w.location.hash);
  f.w.hmRamme.tilstand.domaeneValg = 'z-vaek'; ctrl('4'); await sov(100);
  tjek('Fælles domænevalg: et domæne, der er væk, er Samlet', baand(f) === 'samlet' && f.w.location.hash.includes('samlet=1'), f.w.location.hash);

  /* */
  let til = false;
  const au = side('#indstillinger', { ...DYK({ autostart_hent: () => til, autostart_saet: a => { til = a.til; return til; }, data_status: { bytes: 1000, foerste: '2026-08-01', sidste: '2026-11-02', domaener: 2 } }) });
  await sov(100);
  const ban = au.d.getElementById('autostart-banner'), st = au.d.getElementById('indst-status');
  tjek('Start ved login: banneret med knappen står, så snart det er slået fra', !ban.hidden && ban.querySelector('button').textContent === 'Slå Start ved login til');
  const css = ui('assets/app.css');
  tjek('Start ved login: markeringen er rød', /\.autostart-banner \{[^}]*--danger-mark[^}]*--danger-soft/.test(css) && /\.autostart-banner p::before \{[^}]*--danger-mark/.test(css) && !/\.autostart-banner[^{]*\{[^}]*--status-ok/.test(css));
  tjek('Start ved login: noten er kort og står med margen', au.d.getElementById('autostart-hul').textContent === 'Slået fra: der kan komme huller i historikken.' && au.d.getElementById('autostart-hul').classList.contains('kort-note'));
  ban.querySelector('button').click(); await sov(40);
  tjek('Start ved login: knappen slår det til', til && ban.hidden && au.d.getElementById('autostart').checked && au.d.getElementById('autostart-hul').hidden && st.textContent === 'Programmet starter ved login.', st.textContent);

  /* Datoformat: alle tre valg, alle steder */
  const MED_MAERKE = raekke0 => ({ ...raekke0, moenster: { slags: 'rekognoscering', dag: '2026-11-02', stier: 240, normalt: 12, scanner: false, ny: true, netvaerk: null, procent: 0, verden: false, tek: null } });
  const medFormat = (fmtV, hash, sp = 'da', x = {}) => side(hash, DYK({ dyk: () => dykSvar({ periode: P30 }), ...x }), sp, 'windows', w => w.localStorage.setItem('hm-dato', fmtV));
  const fi = medFormat('iso', '#dyk?' + dykQ({ dag: '2026-11-02' })), fs = medFormat('sprog', '#dyk?' + dykQ({ dag: '2026-11-02' })), fe = medFormat('sprog', '#dyk?' + dykQ({ dag: '2026-11-02' }), 'en'), fy = medFormat('system', '#dyk?' + dykQ({ dag: '2026-11-02' }));
  await sov(120);
  const S0 = x => x.w.hmSprog;
  tjek('Datoformat: Følg sproget da og en', S0(fs).dato('2026-11-04') === '4. nov. 2026' && S0(fe).dato('2026-11-04') === '4 Nov 2026' && S0(fs).datoKort('2026-11-04') === '4/11' && S0(fe).datoKort('2026-11-04') === '4 Nov', `${S0(fs).dato('2026-11-04')} ${S0(fe).dato('2026-11-04')}`);
  tjek('Datoformat: ISO alle steder', S0(fi).dato('2026-11-04') === '2026-11-04' && S0(fi).datoLang('2026-11-04') === '2026-11-04' && S0(fi).datoKort('2026-11-04') === '11-04' && S0(fi).periode('2026-10-04', '2026-11-04') === '2026-10-04 – 2026-11-04' && S0(fi).datoTid('2026-11-04T21:00:00Z') === '2026-11-04 21:00' && /^2026-11-03 \d\d:\d\d$/.test(S0(fi).kl('2026-11-03T08:01:00.000Z')), S0(fi).kl('2026-11-03T08:01:00.000Z'));
  const sys = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: 'medium' }).format(new Date('2026-11-04T00:00:00Z'));
  tjek('Datoformat: Følg systemet bruger webvisningens egen', S0(fy).dato('2026-11-04') === sys, S0(fy).dato('2026-11-04'));
  tjek('Datoformat: De seneste følger formatet', [...fi.d.querySelectorAll('.vg-tabel tbody tr td:first-child')].every(t => /^2026-\d\d-\d\d \d\d:\d\d$/.test(t.textContent)) && [...fs.d.querySelectorAll('.vg-tabel tbody tr td:first-child')].every(t => /^\d+\. [a-zæø]+\.? 2026 \d\d:\d\d$/.test(t.textContent)), fs.d.querySelector('.vg-tabel tbody tr td:first-child')?.textContent);
  tjek('Datoformat: vælgeren og chippen følger formatet', fi.d.querySelector('.dato-knap').textContent === '2026-10-05' && [...fi.d.querySelectorAll('.dyk-filter')].at(-1).textContent.startsWith('2026-11-02') && fs.d.querySelector('.dato-knap').textContent === '5. okt. 2026' && fe.d.querySelector('.dato-knap').textContent === '5 Oct 2026', fi.d.querySelector('.dato-knap').textContent);
  tjek('Datoformat: ingen måned står skrevet i ISO-dyk', !/(oktober|november)/.test(fi.d.getElementById('visning-vaernet').textContent), fi.d.getElementById('visning-vaernet').textContent.match(/.{20}(oktober|november).{10}/)?.[0]);
  const fo = medFormat('iso', '', 'da', { overblik: [MED_MAERKE(OVERBLIK[0])] });
  await sov(120);
  tjek('Datoformat: valget står i Indstillinger og sendes til Rust', fo.d.getElementById('dato-format').value === 'iso' && JSON.stringify(fo.kald.find(k => k[0] === 'dato_format_saet')[1]).startsWith('{"format":"iso","moenster":"'), JSON.stringify(fo.kald.find(k => k[0] === 'dato_format_saet')));
  tjek('Datoformat: standarden er sproget', side('', DYK({})).d.getElementById('dato-format').value === 'sprog');
  /* fast år */ tjek('Datoformat: ingen kalder toLocaleDateString uden om hjælperen', ['vg-tegn.js', 'visning-vaernet.js', 'visning-overblik.js', 'visning-siden.js', 'visning-indstillinger.js', 'visning-land.js', 'visning-login.js', 'visning-robotter.js', 'ramme.js'].every(f => { const k = udenKommentarer(ui('assets/' + f)).replace(/foerste\.toLocaleDateString\(loc2[^)]*\)|new Date\(Date\.UTC\(2026, 10, 2 \+ i\)\)\.toLocaleDateString\(loc2[^)]*\)/g, ''); return !/toLocaleDateString|toLocaleString\(loc, \{ day/.test(k); }));

  /* Mærkerne */
  const REK = { slags: 'rekognoscering', dag: '2026-11-02', stier: 240, normalt: 12, scanner: true, ny: true, netvaerk: null, procent: 0, verden: false, tek: null };
  const MAAL = { slags: 'maalrettet', dag: '2026-11-02', stier: 0, normalt: 0, scanner: false, ny: true, netvaerk: 'Mal AS', procent: 75, verden: true, tek: 'wordpress' };
  const groen = (m, x) => ({ ...OVERBLIK[1], status: 'groen', moenster: m, ...x });
  const ob = sp => side('', { ...MED_SIDEN, overblik: [groen(MAAL, { id: 'z1', navn: 'wi24rd.com' }), groen(REK, { id: 'z2', navn: 'xyz.wi24rd.com' })] }, sp);
  const od = ob('da'), oe = ob('en');
  await sov(120);
  const mk = x => [...x.d.querySelectorAll('.moenster-maerke')];
  tjek('Mærke: i Overblik ved status, også på en grøn række', mk(od).map(m => m.textContent).join() === 'Ligner målrettet,Recon' && mk(od)[1].title.startsWith('Ligner rekognoscering') && od.w.hmSprog.maerkeNavn({ slags: 'rekognoscering' }) === 'Ligner rekognoscering' && mk(od).every(m => m.closest('td.st') && m.closest('td.st').querySelector('.chip.ok')), mk(od).map(m => m.textContent).join());
  tjek('Mærke: engelsk', mk(oe).map(m => m.textContent).join() === 'Looks targeted,Recon' && mk(oe)[1].title.startsWith('Looks like reconnaissance'), mk(oe).map(m => m.textContent).join());
  const knapAf = (m, x) => od.w.hmTegn.moensterKnap(groen(m, x)), k0 = knapAf(MAAL, { id: 'z1', navn: 'wi24rd.com' }), m0 = new URLSearchParams(k0.dataset.dyk), m1 = new URLSearchParams(knapAf(REK, { id: 'z2', navn: 'xyz.wi24rd.com' }).dataset.dyk);
  tjek('Mærke: målrettet åbner dagen med netværket', m0.get('dag') === '2026-11-02' && m0.get('netvaerk') === 'Mal AS' && m0.get('zone') === 'z1' && m0.get('slags') === 'angreb', m0.toString());
  tjek('Mærke: rekognoscering åbner dagen med stierne', m1.get('dag') === '2026-11-02' && m1.get('forsoeg') === 'alle', m1.toString());
  tjek('Mærke: som knap (Angreb, Siden sidst) med label og title', k0.tagName === 'BUTTON' && k0.getAttribute('aria-label') === 'Ligner målrettet på wi24rd.com den 2. november: åbn dagen' && k0.title.startsWith('Ligner målrettet:'), k0.getAttribute('aria-label'));
  tjek('Ét klikmål: i Overblik er mærket tekst med forklaringen som title', mk(od)[0]?.tagName === 'SPAN' && mk(od)[0]?.title.startsWith('Ligner målrettet:'), mk(od)[0]?.outerHTML.slice(0, 100));
  const SP = od.w.hmSprog, SE = oe.w.hmSprog;
  tjek('Mærke: teksterne er ens med Rust', SP.moensterTekst(MAAL) === 'Ligner målrettet: angrebene steg her, men ikke i resten af verden, og 75 % kom fra ét netværk, og angrebene ramte WordPress, som dit site bruger.' && SE.moensterTekst(MAAL) === 'Looks targeted: attacks rose here but not elsewhere, and 75% came from one network, and the attacks hit WordPress, which your site uses.' && SP.moensterTekst({ ...REK, scanner: false }) === 'Ligner rekognoscering: 240 forskellige stier på én dag (normalt 12).' && SP.moensterTekst(REK) === 'Ligner rekognoscering: 240 forskellige stier på én dag (normalt 12), som en almindelig scanner.', SP.moensterTekst(REK));
  tjek('Mærke: altid "ligner" og "looks"', [MAAL, REK, { ...MAAL, verden: false }].every(m => SP.moensterTekst(m).startsWith('Ligner ') && SE.moensterTekst(m).startsWith('Looks ')));
  tjek('Mærke: uden Radar siger teksten kun dine andre domæner', SP.moensterTekst({ ...MAAL, verden: false, tek: null }) === 'Ligner målrettet: angrebene steg her, men ikke på dine andre domæner, og 75 % kom fra ét netværk.');
  tjek('Mærke: status er uændret', od.d.querySelector('#overblik-raekker .chip.ok') && !od.d.querySelector('#overblik-raekker .chip.danger'));
  tjek('Mærke: guide-posterne findes på begge sprog', SP.bog('maalrettet').alle && SP.bog('rekognoscering').alle === 'Nogen har prøvet mange adresser for at se, hvad der findes. De fleste er automatiske scannere.' && SE.bog('maalrettet').alle.includes('cannot say for certain') && SP.bog('maalrettet').ja.join(' ').includes('Under Attack Mode'));
  od.d.querySelector('#overblik-raekker .hv-guide').click(); await sov(10);
  tjek('Mærke: "Hvad betyder Ligner målrettet?" i guiden', od.d.getElementById('hjaelp-guide').textContent.includes('Hvad betyder »Ligner målrettet«?'), od.d.getElementById('hjaelp-guide').textContent.slice(0, 200));

  const SIDE = { ...MED_SIDEN, overblik: [groen(MAAL, { id: 'z1', navn: 'wi24rd.com' })], siden_sidst: { vis: false, nye: ['z1'], raekker: [groen(MAAL, { id: 'z1', navn: 'wi24rd.com' }), groen(null, { id: 'z2', navn: 'xyz.wi24rd.com' })], nye_robotter: [] }, siden_sidst_set: null };
  const sd = side('#siden-sidst', SIDE);
  await sov(120);
  const kortS = sd.d.querySelector('#siden-liste li .moenster-maerke');
  tjek('Mærke: i Siden sidst med dom og klik', kortS && kortS.dataset.dyk.includes('netvaerk=Mal') && kortS.closest('li').textContent.includes('Ligner målrettet: angrebene steg her') && sd.d.getElementById('siden-liste').textContent.includes('1 domæne'), sd.d.getElementById('siden-liste').textContent.slice(0, 240));
  const vn = side('#vaernet?zone=z1&navn=wi24rd.com', { ...DYK({ overblik: [groen(MAAL, { id: 'z1', navn: 'wi24rd.com' })], vaern_cache: vaernUd(), vaern_oversigt: vaernUd() }) });
  await sov(200);
  const ml = vn.d.querySelector('.moenster-linje');
  tjek('Mærke: i Angreb øverst med forklaring', ml && vn.d.getElementById('vagt').firstElementChild === ml && ml.textContent.includes('og 75 % kom fra ét netværk') && ml.querySelector('[data-dyk]') && ml.querySelector('button.link').textContent === 'Hvad betyder det? →', vn.d.getElementById('vagt').textContent.slice(0, 200));
  /* Rækkerne er her allerede, når Angreb åbnes igen: så er det tegningen selv, der skal sætte linjen. */
  vn.w.hmRamme.gaaTil('overblik'); await sov(40);
  vn.w.hmRamme.gaaTil('vaernet', 'zone=z1&navn=wi24rd.com'); await sov(200);
  tjek('Mærke: står også, når Angreb åbnes igen uden nye rækker', vn.d.getElementById('vagt').firstElementChild?.classList.contains('moenster-linje'), vn.d.getElementById('vagt').textContent.slice(0, 120));
  vn.w.hmRamme.tilstand.raekker = [groen(null, { id: 'z1', navn: 'wi24rd.com' })]; vn.w.hmRamme.udsend('raekker'); await sov(20);
  tjek('Mærke: forsvinder, når overblikket ikke længere har det', !vn.d.querySelector('.moenster-linje'));

  const nt = side('#indstillinger', DYK({ notifikation_hent: { niveau: 'standard', roed: true, rekognoscering: false, zoner: {} }, notifikation_rekog_saet: null, data_status: { bytes: 1000, foerste: null, sidste: null, domaener: 0 }, autostart_hent: true }));
  await sov(100);
  const rk = nt.d.getElementById('notif-rekog');
  tjek('Mærke, notifikation: rekognoscering er fra som standard', rk && !rk.checked && rk.getAttribute('role') === 'switch');
  rk.checked = true; rk.dispatchEvent(new nt.w.Event('change')); await sov(30);
  tjek('Mærke, notifikation: kontakten gemmes i Rust', JSON.stringify(nt.kald.filter(k => k[0] === 'notifikation_rekog_saet').at(-1)) === '["notifikation_rekog_saet",{"til":true}]');

  /* Del C */
  const op = side('', { token_status: { sat: false }, autostart_hent: true, aabn_api_token: null, forbindelse_tilfoej: () => { throw { kode: 'mangler_analytics' }; } }), ope = side('', { token_status: { sat: false }, autostart_hent: true, forbindelse_tilfoej: () => { throw { kode: 'mangler_zone' }; } }, 'en');
  await sov(80);
  const opS = op.d.getElementById('guide-trin-token'), ak = [...opS.querySelectorAll('button')].find(b => b.textContent === 'Opret API Token hos Cloudflare');
  tjek('API Token: knappen i guidens trin 2 åbner Cloudflare gennem Rust', ak && (ak.click(), true) && op.kald.some(k => k[0] === 'aabn_api_token'));
  const ind = side('#indstillinger', DYK({ autostart_hent: true, data_status: { bytes: 1000, foerste: null, sidste: null, domaener: 0 } }));
  await sov(100);
  tjek('API Token: knappen og trinene står også under Forbindelse', [...ind.d.querySelectorAll('#indst-dialog button')].some(b => b.textContent === 'Opret API Token hos Cloudflare') && ind.d.querySelector('#indst-dialog details.token-trin'));
  const trin = [...opS.querySelectorAll('.token-trin li')].map(l => l.textContent);
  tjek('API Token: trinene med Cloudflares ord, foldbart', opS.querySelector('details.token-trin') && !opS.querySelector('details.token-trin').open && trin.length === 7 && ['Create Token', 'Policies', 'DNS & Zones', 'Analytics & Logs', 'Zone › Read', 'Analytics › Read', 'Include · All zones', 'Specific zone', 'No expiration', 'Continue to summary', 'Analytics: Read', 'Zone: Read'].every(o => trin.join(' ').includes(o)), trin.join(' | '));
  const it = opS.querySelector('.token-it');
  tjek('API Token: IT-firma-linjen står over feltet', it?.textContent === 'Har du fået et API Token af dit IT-firma? Indsæt det her.' && it && (it.compareDocumentPosition(op.d.getElementById('token')) & 4) !== 0);
  op.d.getElementById('token').value = 'x'.repeat(40); op.d.getElementById('token-form').dispatchEvent(new op.w.Event('submit', { cancelable: true, bubbles: true })); await sov(40);
  const ts = op.d.getElementById('token-status');
  tjek('API Token: fejlen siger, hvilken rettighed der mangler', ts.textContent.startsWith('API Tokenet mangler rettigheden Analytics › Read') && ts.classList.contains('fejl'), ts.textContent);
  ts.querySelector('button')?.click();
  tjek('API Token: fejlen har et link til trinene', ts.querySelector('button')?.textContent === 'Se trinene' && opS.querySelector('details.token-trin').open);
  ope.d.getElementById('token').value = 'x'.repeat(40); ope.d.getElementById('token-form').dispatchEvent(new ope.w.Event('submit', { cancelable: true, bubbles: true })); await sov(40);
  tjek('API Token: engelsk og den anden rettighed', ope.d.getElementById('token-status').textContent.startsWith('The API Token cannot see any domains: it lacks the permission Zone › Read'), ope.d.getElementById('token-status').textContent);
  tjek('API Token: ny kommando har sin rettighed', ['aabn-api-token', 'domaene-valg-hent', 'domaene-valg-saet', 'dato-format-saet', 'notifikation-rekog-saet'].every(k => ui('../src-tauri/capabilities/default.json').includes(`allow-${k}`)));
}

// ── Al tekst har mindst 7:1 mod det, den faktisk står på (målt i en rigtig browser, lys og mørk) ──
{
  const CHROME = [process.env.HM_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => f && fs.existsSync(f));
  /* ── <Land> lige nu fra målsiden, regelkort i dyk og "Er sitet oppe?" ── */
  {
    const s7 = side('#land?kode=DK&periode=7', LANDV()), s30 = side('#land?kode=DK', LANDV({ land_visning: a => ({ ...LAND_UD, kode: a.kode, andel: [{ dag: '2026-11-02', vaerdi: 0.4 }, { dag: '2026-11-01', vaerdi: null }, { dag: '2026-10-31', vaerdi: 0.8 }] }) }));
    const en = side('#land?kode=DK', LANDV(), 'en');
    const ens = side('#land?kode=DK', LANDV({ land_visning: a => ({ ...LAND_UD, kode: a.kode, sammen28: { land: [], rest: null, spurgt: true, mine: [], mine_i_alt: 0, fra: '2026-10-06', til: '2026-11-02' }, udfald: [], udfald_hentet: true }) }));
    const tom = side('#land?kode=DK', LANDV({ land_visning: a => ({ ...LAND_UD, kode: a.kode, sammen28: { land: [], rest: null, spurgt: false, mine: [], mine_i_alt: 0, fra: '2026-10-06', til: '2026-11-02' }, udfald: [], udfald_hentet: false, andel: [] }) }));
    const vd = side('#land?kode=DK&fane=verden', LANDV());
    await sov(90);
    const kol = x => [...x.d.getElementById('land-kilde').querySelectorAll('.vg-tre > div')];
    tjek('Land og site, 7 dage: kolonnerne skifter til 7 dage, og dyk får perioden', kol(s7)[0].textContent.includes('41 %') && new URLSearchParams(kol(s7)[1].querySelector('button').dataset.dyk).get('periode') === '7' && s7.d.querySelector('#baand #land-mod .cb:not([hidden])[aria-pressed="true"]').textContent === '7 dage', kol(s7)[0].textContent);
    tjek('Land og site, procenterne står pr. kolonne, som Rust sender dem', [...kol(s7)[1].querySelectorAll('.vg-l-n')].map(x => x.textContent).join() === '60 %,40 %', kol(s7)[1].textContent);
    tjek('Land og site, XX i din kolonne er "Ukendt land" og kan stadig åbnes', kol(s30)[1].textContent.includes('Ukendt land') && kol(s30)[1].querySelectorAll('button').length === 2);
    const radio = s30.d.querySelectorAll('#baand #land-mod .cb:not([hidden])')[0];
    radio.click();
    await sov(60);
    tjek('Land og site, vælgeren: ét trin i adressen, afsnittet bevares, og fokus bliver på valget', s30.w.location.hash.includes('periode=7') && s30.w.location.hash.includes('afsnit=kilde') && s30.d.activeElement.dataset.fokus === 'land-mod:7 dage', s30.w.location.hash);
    const svg = s30.d.getElementById('land-maal').querySelector('svg');
    tjek('Land og site, andelen dag for dag er én kurve, som ikke kan klikkes og siger andel, ikke antal', svg && svg.getAttribute('role') === 'img' && !svg.querySelector('[data-dyk], [tabindex]') && s30.d.getElementById('land-maal').textContent.includes('Andel af alle angreb, Cloudflare så') && svg.querySelector('title').textContent.includes('af alle angreb, Cloudflare så'), svg && svg.outerHTML.slice(0, 120));
    tjek('Land og site, kurven for andelen: procent på aksen og ingen 100-linje', s30.d.querySelector('#land-maal .dyk-y-top').textContent === '0,8 %' && s30.d.querySelectorAll('#land-maal .dyk-y').length === 1, s30.d.querySelector('#land-maal .dyk-y-top')?.textContent);
    tjek('Trafik og huller, ikke oplyst: ingen liste, en ærlig note, og din kolonne står for sig', kol(ens)[0].textContent.includes('Cloudflare Radar oplyser ikke, hvor angrebene mod Danmark kom fra (landet er for lille i statistikken)') && !kol(ens)[0].querySelector('li'), kol(ens)[0].textContent);
    tjek('Land og site, tom tilstand for forstyrrelser, kun når der er spurgt', ens.d.getElementById('land-rod').textContent.includes('Ingen kendte forstyrrelser i Danmark de seneste 30 dage') && !tom.d.getElementById('land-rod').textContent.includes('Ingen kendte forstyrrelser') && tom.d.getElementById('land-rod').textContent.includes('ikke hentet endnu'));
    tjek('Land og site, tomme kolonner', kol(tom)[0].textContent.includes('Ingen tal for angreb mod Danmark endnu') && kol(tom)[1].textContent.includes('Ingen angreb på dine domæner i perioden'));
    tjek('Land og site, engelsk', kol(en)[0].querySelector('h3').textContent === 'The largest sources of attacks on Denmark' && kol(en)[1].querySelector('.vg-saerligt').textContent === 'Especially you' && en.d.getElementById('land-rod').textContent.includes('A cable was cut · 3 hours · one network'), kol(en)[0].textContent);
    const vt = vd.d.getElementById('land-rod').textContent;
    tjek('Land og site, Verden: kvante, AI-robotter efter navn og noten; intet af det under landet', vt.includes('Kvantesikre forbindelser') && vt.includes('42,5 %') && vt.includes('AI-robotter efter navn') && vt.includes('GPTBot') && vt.includes('ikke hvor sitet står') && !s7.d.getElementById('land-rod').textContent.includes('Kvantesikre') && !s7.d.getElementById('land-rod').textContent.includes('GPTBot'));
    tjek('Land og site, ingen tekst nævner "Angreb fra {land}"', !/landFra|Angreb fra \{land\}|Attacks from \{land\}/.test(ui('assets/sprog.js') + ui('assets/visning-land.js')));

    /* Dyk */
    const dl = side('#dyk?' + dykQ({ land: 'PL' }), DYK()), dr = side('#dyk?' + dykQ({ regel: REACT }), DYK()), dt = side('#dyk?' + dykQ({ dag: '2026-11-03' }), DYK()), dp = side('#dyk?' + dykQ({ periode: '7' }), DYK());
    const ru = side('#dyk?' + dykQ({ land: 'PL', slags: 'rutine' }), DYK()), ang = side('#dyk?' + dykQ({ land: 'PL', slags: 'angreb' }), DYK()), rue = side('#dyk?' + dykQ({ land: 'PL', slags: 'rutine' }), DYK(), 'en');
    const B_VAERN = vaernUd(), dv = side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: B_VAERN, vaern_oversigt: B_VAERN, koe_prioritet: null }));
    await sov(90);
    const kort = dl.d.querySelectorAll('#vagt .vg-regel'), h2 = x => [...x.d.querySelectorAll('#vagt h2')].map(h => h.textContent);
    tjek('Land og site, dyk: overskriften siger udsnittet i ord', h2(dl).includes('Reglerne, der slog til — Polen') && h2(dt).includes('Reglerne, der slog til — 3. november') && h2(dp).includes('Reglerne, der slog til — 7 dage'), h2(dl).join(' | '));
    tjek('Land og site, dyk: samme kort som Angreb (mærke, CVE, stier, fra, datoer)', kort.length === 2 && kort[0].querySelector('.vg-produkt') && kort[0].querySelector('.vg-cve') && kort[0].querySelector('.vg-regel-d').textContent === 'Først set 1. november, sidst 3. november' && kort[1].classList.contains('vg-rutine'), kort[0] && kort[0].textContent);
    tjek('Land og site, dyk: Angreb og dyk bruger samme byggeklods', dv.d.querySelector('.vg-regel .vg-regel-aabn') && /V\.regelKort\(/.test(ui('assets/visning-vaernet.js')) && !fs.existsSync(path.join(repo, 'ui', 'assets', 'visning-dyk.js')));
    const aabnQ = new URLSearchParams(kort[0].querySelector('.vg-regel-aabn').dataset.dyk);
    tjek('Land og site, dyk: et klik på kortet kæder reglen på udsnittet', aabnQ.get('regel') === REACT && aabnQ.get('land') === 'PL' && aabnQ.get('navn') === 'wi24rd.com');
    const sq = new URLSearchParams(kort[0].querySelectorAll('.vg-regel-l button')[0].dataset.dyk), lq = new URLSearchParams(kort[0].querySelectorAll('.vg-regel-l button')[1].dataset.dyk);
    tjek('Land og site, dyk: stier og lande på kortet kæder også reglen på', sq.get('regel') === REACT && sq.get('sti') === '/api' && sq.get('land') === 'PL' && lq.get('regel') === REACT && lq.get('land') === 'PL');
    tjek('Land og site, regelkortet: tallet er periodens, uden "7 dage" og "30 dage"', kort[0].querySelector('.vg-regel-n').textContent === '150 i perioden' && !kort[0].querySelector('.vg-regel-n span'), kort[0].querySelector('.vg-regel-n').textContent);
    tjek('Land og site, regel-dyk: ingen andre regelkort, og hovedet står', !dr.d.querySelector('#vagt .vg-regel') && dr.d.querySelector('.dyk-hoved') && !h2(dr).some(h => h.startsWith('Reglerne, der slog til')), h2(dr).join(' | '));
    tjek('Land og site, Kun rutine: valget står i vælgeren og landet som chip (da, en)', ru.d.querySelector('.dyk-slags .cb:not([hidden])[aria-pressed="true"]')?.textContent.startsWith('Kun rutine') && ru.d.querySelector('#dyk-filtre .dyk-filter').textContent === 'Polen' && rue.d.querySelector('.dyk-slags .cb:not([hidden])[aria-pressed="true"]')?.textContent.startsWith('Routine only'), rue.d.querySelector('.dyk-slags .cb:not([hidden])[aria-pressed="true"]')?.textContent);
    tjek('Land og site, Kun angreb: overskriften hedder stadig Angreb', ang.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com');
    tjek('Land og site, fokus ved åbning af dyk lander på knappen', dl.d.activeElement === dl.d.getElementById('vaernet-h'), dl.d.activeElement && dl.d.activeElement.outerHTML.slice(0, 80));

    /* Er sitet oppe? */
    const ov = side('#overblik', DYK({ overblik: B2B_OVERBLIK })), ove = side('#overblik', DYK({ overblik: B2B_OVERBLIK }), 'en');
    const ingen = side('#overblik', DYK());
    const at = side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: { ...B_VAERN, trafik: B2B_TRAFIK }, vaern_oversigt: { ...B_VAERN, trafik: B2B_TRAFIK }, koe_prioritet: null }));
    await sov(90);
    const rk = id => ov.d.querySelector(`tr[data-zone="${id}"]`), linje = ov.d.getElementById('server-linje');
    tjek('Land og site, egen gul linje med domænerne', !linje.hidden && /--warn-soft/.test(ui('assets/vagt.css').match(/\.server-linje \{[^}]*\}/)[0]) && linje.textContent === 'Din server svarer ikke: roed.wi24rd.com, nede.wi24rd.com', linje.textContent);
    tjek('Land og site, uden 52x står linjen ikke', ingen.d.getElementById('server-linje').hidden);
    const hv = rk('s1').querySelector('.hv-tekst').textContent;
    tjek('Land og site, Hvorfor er ordret den samme som notify::aarsag, plus forstyrrelsen', hv === 'Ingen angreb i går. Din server svarer ikke: 33 % af 120 svar i går var fejl, fordi Cloudflare ikke kunne nå eller finde din server. Se »Hvad gør jeg?«. Samme dag var der en forstyrrelse hos Fjord Net i Danmark.', hv);
    tjek('Land og site, Hvorfor på engelsk', ove.d.querySelector('tr[data-zone="s1"] .hv-tekst').textContent === 'No attacks yesterday. Your server is not answering: 33% of 120 responses yesterday were errors because Cloudflare could not reach or find your server. See “What do I do?”. The same day there was a disruption at Fjord Net in Denmark.', ove.d.querySelector('tr[data-zone="s1"] .hv-tekst').textContent);
    tjek('Land og site, rød forbliver rød, og Hvorfor nævner også serveren', rk('r1').querySelector('.chip').className.includes('danger') && rk('r1').querySelector('.hv-tekst').textContent.includes('Din server svarer ikke'));
    const m = rk('t1').querySelector('.trafik-maerke'), mQ = new URLSearchParams(m.dataset.dyk);
    tjek('Trafik og huller, mærket åbner trafik-dyk for dagen og siger, hvad det er', m.textContent === 'Usædvanlig meget trafik' && mQ.get('dag') === '2026-11-02' && mQ.get('trafik') === '1' && mQ.get('zone') === 't1' && m.getAttribute('aria-label').includes('350.000'), m.getAttribute('aria-label'));
    tjek('Land og site, mærket har egen hover og markør', /\.trafik-maerke:hover \{[^}]*border-color/.test(ui('assets/vagt.css')) && /\.trafik-maerke \{[^}]*cursor: pointer/.test(ui('assets/vagt.css')));
    tjek('Trafik og huller, trafikspring står som Hold øje, og mærket kalder det ikke angreb', rk('t1').querySelector('.chip').className.includes('warn') && !/angreb/i.test(m.textContent));
    rk('s1').querySelector('.hv-guide').click();
    await sov(40);
    const g = ov.d.getElementById('guide-indhold');
    tjek('Land og site, Hvorfor uden angreb har et lille link til guiden, som forklarer 52x og DNS-posten', g && g.textContent.includes('Fejl 520–527 og 530') && g.textContent.includes('Din DNS peger måske på en IP-adresse, du ikke ejer længere') && g.textContent.includes('DNS → Records') && g.textContent.includes('Content') && g.textContent.includes('den, der har adressen nu') && !g.querySelector('.g-se') && !g.querySelector('.g-slut') && w0(ov).location.hash === '#overblik', g && g.textContent.slice(0, 200));
    const b2 = at.d.querySelectorAll('#vagt .vg-trafik .trafik-maerke'), n2 = at.d.querySelector('#vagt .vg-trafik-note');
    tjek('Land og site, Angreb: hver dag er en knap til dyk, med ental ved 1.000 og flertal ellers', b2.length === 2 && b2[0].textContent === 'Usædvanlig meget trafik den 27. oktober: 350.000 forespørgsler. Cloudflare stoppede 67 som angreb, og 349.933 slap igennem' && new URLSearchParams(b2[0].dataset.dyk).get('dag') === '2026-10-27' && new URLSearchParams(b2[0].dataset.dyk).get('trafik') === '1', b2[0] && b2[0].textContent);
    tjek('Trafik og huller, Angreb: noten påstår ikke, at det er harmløst', n2.textContent === 'Det, Cloudflare ikke stoppede, tæller ikke som angreb. Det kan være et forsøg på at overbelaste siden (DDoS), en robot, der løber løbsk, eller en fejl. En normal dag har 2.000 forespørgsler.', n2.textContent);
    tjek('Land og site, Angreb uden trafikspring har ingen linje', !dv.d.querySelector('#vagt .trafik-maerke'));
  }

  /* ── Ærlig trafik, angreb mod landet, datovælger, domænets teknologi og huller ── */
  {
    const TRAFIK_UD = { dag: '2026-11-02', til: '2026-11-02', i_alt: 410000, median: 1500, stoppet: 67, lande: [{ v: 'US', n: 378000, angreb: 60 }, { v: 'DE', n: 32886, angreb: 0 }], lande_i_alt: 410000, status: [{ v: '522', n: 345000 }, { v: '200', n: 65886 }], status_i_alt: 410000, sikkerhed: true, trusler: 0, cachet: 0, server_fejl: 345000, robotter: [{ v: 'Googlebot', n: 300000 }], ekstra: true };
    const tq = (x = {}) => new URLSearchParams({ zone: 'z1', navn: 'wi24rd.com', dag: '2026-11-02', trafik: '1', ...x }).toString();
    const td = side('#dyk?' + tq(), DYK({ trafik_dag: TRAFIK_UD })), tde = side('#dyk?' + tq(), DYK({ trafik_dag: TRAFIK_UD }), 'en');
    const tu = side('#dyk?' + tq(), DYK({ trafik_dag: { ...TRAFIK_UD, lande: [], status: [], robotter: [], lande_i_alt: 0, status_i_alt: 0, sikkerhed: true, trusler: 0, cachet: 0, server_fejl: 0, ekstra: false, median: null } }));
    await sov(90);
    const rodT = td.d.getElementById('vagt'), tt = rodT.textContent, kald = td.kald.find(k => k[0] === 'trafik_dag');
    tjek('Trafik den …: spørger trafik_dag for dagen, og resten af siden følger dagen', kald && kald[1].dag === '2026-11-02' && JSON.stringify(kald[1].omfang) === '{"zone":"z1"}' && JSON.stringify(sidsteDyk(td).periode) === '{"dag":"2026-11-02"}', JSON.stringify(kald));
    tjek('Trafik den …: overskrift, tal og normal', td.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && td.d.querySelector('#vg-trafik-dag h2').textContent === 'Trafik den 2. november' && tt.includes('410.000') && tt.includes('normalt 1.500') && tt.includes('Cloudflare stoppede'), td.d.getElementById('vaernet-h').textContent);
    tjek('Trafik-dyk: de tre fordelinger', ['Besøgende pr. land', 'Svarkoder', 'Robotter'].every(x => [...rodT.querySelectorAll('h3')].some(h => h.textContent === x)), [...rodT.querySelectorAll('h3')].map(h => h.textContent).join());
    tjek('Trafik-dyk: sætninger i klarsprog', tt.includes('92 % kom fra ét land (USA)') && tt.includes('84 % var fejl, fordi Cloudflare ikke kunne nå eller finde din server.') && tt.includes('De fleste var robotten Googlebot'), tt.slice(0, 300));
    tjek('Trafik-dyk: engelsk', tde.d.getElementById('vagt').textContent.includes('84% were errors because Cloudflare could not reach or find your server.') && tde.d.querySelector('#vg-trafik-dag h2').textContent === 'Traffic on 2 November', tde.d.querySelector('#vg-trafik-dag h2')?.textContent);
    const raek = h => [...rodT.querySelectorAll('.dyk-lister > div')].find(x => x.querySelector('h3').textContent === h);
    const usa = raek('Besøgende pr. land').querySelectorAll('li');
    tjek('Trafik-dyk: et land med stoppede åbner dyk; et land uden har intet at åbne', usa[0].querySelector('button') && new URLSearchParams(usa[0].querySelector('button').dataset.dyk).get('land') === 'US' && !new URLSearchParams(usa[0].querySelector('button').dataset.dyk).has('trafik') && !usa[1].querySelector('button'));
    tjek('Trafik-dyk: svarkoder er ikke klikbare, robotter er', !raek('Svarkoder').querySelector('button') && new URLSearchParams(raek('Robotter').querySelector('button').dataset.dyk).get('robot') === 'Googlebot');
    tjek('Trafik-dyk: "Cloudflare stoppede" åbner dagens dyk', new URLSearchParams(rodT.querySelector('button.sflise').dataset.dyk).get('dag') === '2026-11-02' && !new URLSearchParams(rodT.querySelector('button.sflise').dataset.dyk).has('trafik'));
    tjek('Trafik-dyk: guiden med Cloudflares ord', ['HTTP DDoS attack protection', 'Security rules', 'DDoS protection', 'Under Attack Mode', 'Quick Actions', 'Rate limiting rules', 'DNS → Records'].every(x => tt.includes(x)) && rodT.querySelector('details summary').textContent === 'Hvad gør jeg ved usædvanlig meget trafik?', tt.slice(-500));
    tjek('Trafik-dyk: uden ekstra tal siger den det, og uden median ingen "normalt"', tu.d.getElementById('vagt').textContent.includes('Tal for lande og svarkoder er ikke hentet for dagen endnu') && !tu.d.getElementById('vagt').textContent.includes('normalt'));
    tjek('Trafik og huller, ingen tekst kalder et trafikspring "ikke et angreb"', !/ikke et angreb|not an attack/i.test(ui('assets/sprog.js') + ui('assets/visning-overblik.js') + ui('assets/visning-vaernet.js')) && !/ikke et angreb|not an attack/i.test(fs.readFileSync(path.join(repo, 'src-tauri/src/notify.rs'), 'utf8').split('#[cfg(test)]')[0]));
    const trafikR = raekke('t1', 'trafik.wi24rd.com', 'gul', { trafik: { dag: '2026-11-02', n: 410000, median: 1500, stoppet: 67 }, angreb_status: 'groen', sidst_hentet: NU_ISO });
    const ovT = side('#overblik', DYK({ overblik: [trafikR] })), ovTe = side('#overblik', DYK({ overblik: [trafikR] }), 'en');
    await sov(90);
    const hvT = ovT.d.querySelector('tr[data-zone="t1"] .hv-tekst');
    tjek('Trafik og huller, Hvorfor er ordret den samme som notify::aarsag', hvT.textContent === 'Ingen angreb i går. Usædvanlig meget trafik: 410.000 forespørgsler (normalt 1.500). Cloudflare stoppede 67 som angreb. De øvrige 409.933 slap igennem og tæller ikke som angreb — det kan være et forsøg på at overbelaste siden (DDoS), en robot, der løber løbsk, eller en fejl. Se, hvor trafikken kom fra.', hvT.textContent);
    tjek('Trafik og huller, Hvorfor på engelsk', ovTe.d.querySelector('tr[data-zone="t1"] .hv-tekst').textContent === 'No attacks yesterday. Unusually high traffic: 410,000 requests (normally 1,500). Cloudflare stopped 67 as attacks. The other 409,933 got through and do not count as attacks — it may be an attempt to overload the site (DDoS), a robot running wild, or a fault. See where the traffic came from.');
    ovT.d.querySelector('tr[data-zone="t1"] .hv-guide').click(); await sov(40);
    const gT = ovT.d.getElementById('guide-indhold');
    tjek('Trafik og huller, guiden har trafik og DNS, ikke 52x', gT.textContent.includes('Hvad gør jeg ved usædvanlig meget trafik?') && gT.textContent.includes('Din DNS peger måske') && !gT.textContent.includes('Din server svarer ikke'), gT.textContent.slice(0, 120));

    /* Landet */
    const VERDEN_UD = [{ start: '2026-10-30T04:00:00Z', slut: '2026-10-30T06:00:00Z', minutter: 120, aarsag: 'CABLE_CUT', slags: 'NATIONWIDE', netvaerk: [], lande: ['SE', 'ZZ'] }];
    const ld = side('#land?kode=DK', LANDV({ land_visning: a => ({ ...LAND_UD, kode: a.kode, udfald: [], udfald_hentet: true, udfald_verden: VERDEN_UD, udfald_verden_hentet: true }) }));
    const lv = side('#land?kode=DK&fane=verden', LANDV({ land_visning: a => ({ ...LAND_UD, kode: a.kode, udfald_verden: VERDEN_UD, udfald_verden_hentet: true }) }));
    const lf = side('#land?kode=DK', LANDV({ land_visning: a => ({ ...LAND_UD, kode: a.kode, serie_fejl: ['par28', 'udfald'] }) }));
    await sov(90);
    const kilde = ld.d.getElementById('land-kilde'), kolL = [...kilde.querySelectorAll('.vg-tre > div')];
    tjek('Trafik og huller, kilderne: overskrift, andele og resten', kolL[0].querySelector('h3').textContent === 'De største kilder til angreb mod Danmark' && kolL[0].textContent.includes('30 %') && kolL[0].textContent.includes('Andre lande (ikke oplyst af Radar)') && kolL[0].textContent.includes('50 %'), kolL[0].textContent);
    tjek('Trafik og huller, kilderne: resten og Radars lande kan ikke klikkes', !kolL[0].querySelector('button'));
    tjek('Trafik og huller, 4 uger: vælgeren og teksten siger det', ld.d.querySelector('#baand #land-mod .cb:not([hidden])[aria-pressed="true"]').textContent === '4 uger' && kilde.textContent.includes('de seneste 4 uger'), kilde.textContent.slice(0, 200));
    const mitQ = new URLSearchParams(kolL[1].querySelector('button').dataset.dyk);
    tjek('Trafik og huller, 4 uger: dine lande åbner dyk med samme 28 døgn', mitQ.get('fra') === '2026-10-06' && mitQ.get('til') === '2026-11-02' && !mitQ.has('periode'), mitQ.toString());
    const seV = ld.d.getElementById('land-udfald').querySelector('button');
    tjek('Trafik og huller, forstyrrelser: tom tekst og link til verden', ld.d.getElementById('land-udfald').textContent.includes('Ingen kendte forstyrrelser i Danmark de seneste 30 dage') && seV.textContent === 'Se forstyrrelser i verden' && seV.dataset.gaa.includes('fane=verden') && seV.dataset.gaa.includes('afsnit=udfald'), seV.dataset.gaa);
    const uv = lv.d.getElementById('land-udfald-verden');
    tjek('Trafik og huller, Verden: forstyrrelserne med land i klarsprog; et kendt land åbner landet, en ukendt kode er tekst', uv.textContent.includes('Sverige') && uv.textContent.includes('Et kabel blev kappet') && uv.querySelectorAll('button').length === 1 && uv.querySelector('button').dataset.gaa.includes('kode=SE'), uv.textContent);
    const rodF = lf.d.getElementById('land-rod');
    tjek('Trafik og huller, en fejl i én serie: note ved afsnittet, intet banner', lf.d.getElementById('land-kilde').textContent.includes('gav ikke tal til dette afsnit') && lf.d.getElementById('land-udfald').textContent.includes('gav ikke tal til dette afsnit') && !lf.d.getElementById('land-maal').textContent.includes('gav ikke tal') && !rodF.querySelector('.vg-advarsel') && !rodF.textContent.includes('er ikke opdateret'), rodF.textContent.slice(0, 160));
    tjek('Trafik og huller, vagten mod origin?location er væk', !/landModEns|\.ens\b/.test(ui('assets/visning-land.js') + ui('assets/sprog.js')) && !fs.readFileSync(path.join(repo, 'src-tauri/src/radar.rs'), 'utf8').split('#[cfg(test)]')[0].includes('origin?location'));

    /* Datovælgeren */
    const P = { fra: '2026-11-01', til: '2026-11-04', dage: 4, med: 4, data_fra: '2026-10-04', data_til: '2026-11-04', i_dag: '2026-11-05' };
    const dv2 = side('#dyk?' + dykQ({ fra: '2026-11-01', til: '2026-11-04' }), DYK({ dyk: () => dykSvar({ periode: P }) }));
    const ro = side('#robotter?zone=z1&navn=wi24rd.com', DYK({ robotter: { ...ROBOT_UD, periode: P } })), lo = side('#login?zone=z1&navn=wi24rd.com', DYK({ login: { ...LOGIN_UD, periode: P }, login_stier: LOGIN_STIER }));
    await sov(120);
    const felter = x => [...x.d.querySelectorAll('.dato-knap')];
    const vaelgDag = async (x, i, dag) => { felter(x)[i].click(); await sov(5); const kal = x.d.querySelector('.kal'); for (let n = 0; n < 24 && !kal.querySelector(`[data-dag="${dag}"]`); n++) { kal.querySelectorAll('.kal-nav')[dag < felter(x)[i].dataset.dag ? 0 : 1].click(); await sov(1); } kal.querySelector(`[data-dag="${dag}"]`).click(); await sov(50); };
    tjek('Datovælger: Fra og Til som tekstknapper i datoformatet; intervallet står i felterne', felter(dv2).map(i => i.textContent).join() === '1. nov. 2026,4. nov. 2026' && felter(dv2).map(i => i.dataset.dag).join() === '2026-11-01,2026-11-04' && felter(dv2)[0].getAttribute('aria-haspopup') === 'dialog', felter(dv2).map(i => i.outerHTML).join());
    tjek('Datovælger: Robotter og Login har Fra og Til i båndet, tomme ved en fast periode (V-FANER.1)', [[ro, 'robotter-datoer'], [lo, 'login-datoer']].every(([x, id]) => [...x.d.querySelectorAll(`#baand #${id} .dato-knap`)].map(i => i.dataset.dag + i.textContent).join() === '–,–'), felter(lo).map(i => i.dataset.dag + i.textContent).join());
    tjek('Datovælger, interval: noten står i visningen, Fra og Til i båndet, og ingen Nulstil-link', dv2.d.querySelector('#vagt .dato-vaelger').textContent.includes('Hele dage i UTC. Tidspunktet på dagen gemmes ikke.') && dv2.d.querySelectorAll('#baand #dyk-datoer .dato-knap').length === 2 && !dv2.d.querySelector('.dato-vaelger button.link'));
    tjek('Datovælger, interval: "Hele historikken" er tredje valg i Periode (V-FANER.1), og intet er valgt, mens et interval står', [[ro, 'robotter-periode'], [lo, 'login-periode'], [dv2, 'dyk-periode']].every(([x, id]) => [...x.d.querySelectorAll(`#${id} .cb:not([hidden])`)].map(b => b.textContent).join() === '7 dage,30 dage,Hele historikken'));
    const chip = [...dv2.d.querySelectorAll('#dyk-filtre .dyk-filter')].map(b => b.textContent);
    tjek('Datovælger, interval: intervallet får en chip', chip.join() === '1.–4. november', chip.join());
    const antal = dv2.kald.filter(k => k[0] === 'dyk').length, fejlT = dv2.d.querySelector('.dato-fejl');
    await vaelgDag(dv2, 1, '2026-10-30');
    tjek('Datovælger, interval: fra efter til giver en fejltekst og ingen hentning', !fejlT.hidden && fejlT.textContent === '»Fra« skal ligge før eller på »Til«.' && dv2.kald.filter(k => k[0] === 'dyk').length === antal && fejlT.getAttribute('role') === 'alert');
    await vaelgDag(dv2, 1, '2026-11-03');
    const sidst = dv2.kald.filter(k => k[0] === 'dyk').at(-1)[1].periode;
    tjek('Datovælger, interval: et gyldigt interval er ét trin i adressen og hentes', dv2.w.location.hash.includes('fra=2026-11-01') && dv2.w.location.hash.includes('til=2026-11-03') && JSON.stringify(sidst) === '{"spaend":{"fra":"2026-11-01","til":"2026-11-03"}}', JSON.stringify(sidst));
    dv2.d.querySelector('#dyk-periode .cb:not([hidden]):nth-child(3)').click(); await sov(80);
    tjek('Datovælger, interval: Nulstil er hele historikken', dv2.kald.filter(k => k[0] === 'dyk').at(-1)[1].periode === 'alt' && dv2.w.location.hash.includes('periode=alt') && !dv2.w.location.hash.includes('fra='), dv2.w.location.hash);
    const ri = side('#robotter?zone=z1&navn=wi24rd.com&fra=2026-11-01&til=2026-11-04', DYK({ robotter: { ...ROBOT_UD, periode: P } })), li2 = side('#login?zone=z1&navn=wi24rd.com&fra=2026-11-01&til=2026-11-04', DYK({ login: { ...LOGIN_UD, periode: P }, login_stier: LOGIN_STIER }));
    await sov(120);
    tjek('Datovælger, interval: Robotter og Login sender intervallet og har en chip', [[ri, 'robotter'], [li2, 'login']].every(([x, c]) => JSON.stringify(x.kald.find(k => k[0] === c)[1].periode) === '{"spaend":{"fra":"2026-11-01","til":"2026-11-04"}}' && [...x.d.querySelectorAll('.fchip-fjern')].some(b => b.textContent === '1.–4. november')));
    const rq = new URLSearchParams(ri.d.querySelector('#robotter-rod [data-dyk]').dataset.dyk);
    tjek('Datovælger, interval: et klik i Robotter tager intervallet med til dyk', rq.get('fra') === '2026-11-01' && rq.get('til') === '2026-11-04', rq.toString());
    tjek('Trafik og huller, sorte ravne: --text, som følger temaet; båndet og mærker er uændrede', /\.tom-ravn \{[^}]*background: var\(--text\)/.test(ui('assets/app.css')) && !/\.tom-ravn \{[^}]*--color-logo/.test(ui('assets/app.css')));

    /* Dit sites teknologi */
    const TEK = { linjer: [
      { tek: 'wordpress', angreb30: 40, forsoeg30: 312, foerst: '2026-10-04', sidst: '2026-11-02', valg: 'ved_ikke', besked: false, forslag: true },
      { tek: 'react', angreb30: 9, forsoeg30: 0, foerst: '2026-10-05', sidst: '2026-11-01', valg: 'bruger', besked: true, forslag: false },
      { tek: 'php', angreb30: 0, forsoeg30: 0, foerst: null, sidst: null, valg: 'bruger_ikke', besked: false, forslag: false },
    ], generiske: [{ id: 'hemmeligheder', forsoeg30: 4 }] };
    const BV = vaernUd(), TV = (x = {}) => DYK({ vaern_cache: BV, vaern_oversigt: BV, koe_prioritet: null, teknologi_hent: TEK, teknologi_saet: null, teknologi_alle: 3, ...x });
    const tv = side('#vaernet?zone=z1&navn=wi24rd.com', TV()), sa = side('#vaernet?samlet=1', TV({ vaern_samlet_cache: { vaern: BV, valgte: [{ id: 'z1', navn: 'a', med_tal: true }], domaener: 1, med_tal: 1 } }));
    await sov(120);
    const sek = tv.d.getElementById('vg-teknologi');
    tjek('Trafik og huller, teknologi: afsnittet står efter regelkortene, kun for ét domæne', sek && sek.querySelector('h2').textContent === 'Dit sites teknologi' && sek.previousElementSibling.id === 'vg-regler' && !sa.d.getElementById('vg-teknologi'));
    tjek('Trafik og huller, teknologi: generiske slags har intet valg og kan åbnes', sek.textContent.includes('Altid relevant') && !sek.querySelector('.tek-generiske input') && new URLSearchParams(sek.querySelector('.tek-generiske button').dataset.dyk).get('forsoeg') === 'hemmeligheder');
    tjek('Dit sites teknologi: forslaget er én linje, og intet er sat', sek.querySelector('.tek-forslag').textContent.startsWith('Alle 312 WordPress-forsøg fik 404 — sæt til »Bruger ikke«?') && !tv.kald.some(k => k[0] === 'teknologi_saet'), sek.textContent);
    sek.querySelector('.tek-forslag button').click(); await sov(60);
    tjek('Trafik og huller, forslag: først et klik sætter det', JSON.stringify(tv.kald.filter(k => k[0] === 'teknologi_saet').at(-1)[1]) === '{"zone":"z1","tek":"wordpress","valg":"bruger_ikke","besked":false}', JSON.stringify(tv.kald.at(-1)));
    tjek('Teknologinavne: katalogets navne står i sprog.js som i Rust', (r => [...r.slice(r.indexOf('pub const KATALOG'), r.indexOf('pub const GENERISKE_REGLER')).matchAll(/\(\s*"([a-z0-9 ]+)",\s*"([^"]+)",\s*"[a-z]+",\s*&\[/g)].map(m => `${m[1]}=${m[2]}`).sort().join())(fs.readFileSync(path.join(repo, 'src-tauri/src/teknologi.rs'), 'utf8')) === Object.entries(tv.w.hmSprog.T.tek).map(([k, v]) => `${k}=${v}`).sort().join());
    const dt = side('#dyk?' + dykQ({ teknologi: 'wordpress', slags: 'angreb' }), DYK());
    await sov(90);
    tjek('Trafik og huller, dyk på en teknologi: filter, chip og overskrift', dt.kald.find(k => k[0] === 'dyk')[1].filtre[0].dim === 'teknologi' && dt.d.getElementById('vaernet-h').textContent === 'Angreb · wi24rd.com' && dt.d.querySelector('#dyk-filtre .dyk-filter').textContent.includes('WordPress'), dt.d.getElementById('vaernet-h').textContent);
    const top = [{ navn: 'Wordpress', n: 47, tek: 'wordpress' }], fordel = { blokeret: 47, udfordret: 0, labyrint: 0, andet: 0 };
    const ikke = raekke('i1', 'ikke.wi24rd.com', 'groen', { angreb_i_gaar: 47, angreb_snit: 40, angreb_i_gaar_top: top, angreb_fordeling: fordel, ikke_brugt: [{ tek: 'wordpress', n: 47 }], angreb_status: 'groen', sidst_hentet: NU_ISO });
    const uv2 = raekke('u1', 'uventet.wi24rd.com', 'gul', { uventet: { tek: 'wordpress', sti: '/wp-login.php', n: 2 }, angreb_status: 'groen', sidst_hentet: NU_ISO });
    const na = raekke('n1', 'naaet.wi24rd.com', 'roed', { angreb_i_gaar: 4, angreb_snit: 1, angreb_i_gaar_top: top, angreb_fordeling: { ...fordel, blokeret: 0, andet: 4 }, naaet: { tek: 'wordpress', n: 4 }, sidst_hentet: NU_ISO });
    const sp = raekke('s1', 'spoerg.wi24rd.com', 'gul', { angreb_i_gaar: 47, angreb_snit: 3, angreb_i_gaar_top: top, angreb_fordeling: fordel, tek_spoerg: 'wordpress', angreb_status: 'gul', sidst_hentet: NU_ISO });
    const ovK = side('#overblik', DYK({ overblik: [ikke, uv2, na, sp] }));
    await sov(90);
    const hv2 = id => ovK.d.querySelector(`tr[data-zone="${id}"] .hv-tekst`);
    tjek('Trafik og huller, Hvorfor: "Bruger vi ikke" er ordret som notify::aarsag, uden råd', hv2('i1').textContent === '47 angreb i går (snit 40) – alle stoppet. Mest angreb på WordPress (47). 47 angreb på WordPress, som du ikke bruger — ufarlige for dig.', hv2('i1').textContent);
    tjek('Trafik og huller, Hvorfor: tallene står fuldt ved "Bruger vi ikke"', hv2('i1').closest('tr').querySelector('.chip').className.includes('ok') && hv2('i1').textContent.startsWith('47 angreb'));
    tjek('Trafik og huller, Hvorfor: sikkerhedsnettet', hv2('u1').textContent === 'Ingen angreb i går. Uventet: din server svarede på en WordPress-sti. Bruger du alligevel WordPress?', hv2('u1').textContent);
    tjek('Trafik og huller, Hvorfor: nåede din server', hv2('n1').textContent.endsWith(' 4 angreb på WordPress nåede din server, og du har sagt, at du bruger WordPress.'), hv2('n1').textContent);
    const lk = hv2('s1').closest('td').querySelector('.hv-spoerg');
    tjek('Trafik og huller, Hvorfor: linket "Bruger du ikke …?" fører til #teknologi', lk && lk.textContent === 'Bruger du ikke WordPress? Sig det her' && lk.dataset.gaa.startsWith('teknologi?') && !hv2('i1').closest('td').querySelector('.hv-spoerg'), lk && lk.outerHTML);
    const tvv = side('#vaernet?zone=z1&navn=wi24rd.com&vis=teknologi', TV()); let rullet = false;
    tvv.w.HTMLElement.prototype.scrollIntoView = function () { if (this.id === 'vg-teknologi') rullet = true; };
    await sov(120);
    tjek('Trafik og huller, linket ruller til afsnittet', rullet);

    /* Huller */
    const H = { linjer: [{ noegle: '2026-09-02_2026-10-04', fra: '2026-09-02', til: '2026-10-04', tabt: 9 }, { noegle: '2026-08-01_2026-08-05', fra: '2026-08-01', til: '2026-08-05', tabt: 0 }], dage: ['2026-09-03', '2026-09-04', '2026-09-10'], aeldste: '2026-08-01' };
    const hv = { ...DYK({ overblik: [raekke('h1', 'hul.wi24rd.com', 'groen', { hele7: 12, hele30: 40, med7: 6, med30: 27, sidst_hentet: NU_ISO }), raekke('h2', 'tom.wi24rd.com', 'groen', { hele7: 0, hele30: 3, med7: 0, med30: 30, sidst_hentet: NU_ISO })], huller: H, hul_luk: null }), siden_sidst: { vis: false, nye: [], raekker: [] } };
    const oh = side('#overblik', hv), sh = side('#siden-sidst', hv);
    await sov(100);
    const linjer = x => [...x.querySelectorAll('.hul-linje')];
    tjek('Trafik og huller, hul-linjen i Overblik', linjer(oh.d.getElementById('hul-linjer'))[0].textContent.startsWith('Huginn var ikke tændt fra 2. september til 4. oktober. Cloudflare gemmer kun en måned, så 9 dage mangler for altid i historikken.'), linjer(oh.d.getElementById('hul-linjer'))[0]?.textContent);
    tjek('Trafik og huller, hul-linjen uden tabte dage', linjer(oh.d.getElementById('hul-linjer'))[1].textContent.startsWith('Huginn var ikke tændt fra 1. august til 5. august. Cloudflare havde stadig tallene, så intet mangler.'));
    tjek('Trafik og huller, hul-linjen i Siden sidst', linjer(sh.d.getElementById('siden-huller')).length === 2);
    linjer(oh.d.getElementById('hul-linjer'))[0].querySelector('button').click(); await sov(50);
    const tilbage = linjer(oh.d.getElementById('hul-linjer'));
    tjek('Trafik og huller, hul-linjen kan lukkes og huskes pr. hul', oh.kald.some(k => k[0] === 'hul_luk' && k[1].noegle === '2026-09-02_2026-10-04') && tilbage.length === 1 && tilbage[0].textContent.includes('1. august'));
    const c = id => [...oh.d.querySelectorAll(`tr[data-zone="${id}"] .tal-kol`)];
    tjek('Trafik og huller, Overblik: summer med huller siger "N af M dage"', c('h1')[1].textContent.includes('6 af 7 dage') && c('h1')[2].textContent.includes('27 af 30 dage') && !c('h2')[2].textContent.includes('af 30'), c('h1')[2].textContent);
    tjek('Trafik og huller, Overblik: uden hentede døgn er tallet "–", ikke 0', c('h2')[1].textContent === '–', c('h2')[1].textContent);
    const HD = vaernUd(), huller = [HD.h_dage[HD.h_dage.length - 2].dag, HD.h_dage[0].dag], hvv = { ...HD, uhentet: huller };
    const ah = side('#vaernet?zone=z1&navn=wi24rd.com', DYK({ vaern_cache: hvv, vaern_oversigt: hvv, koe_prioritet: null }));
    await sov(120);
    tjek('Trafik og huller, Angreb: et hul er markeret og kan ikke åbnes, aldrig som 0', ah.d.querySelectorAll('#vagt .dyk-uhentet').length === 2 && !ah.d.querySelector('#vagt .dyk-uhentet[data-dyk]') && ah.d.querySelector('#vagt .dyk-uhentet title').textContent.endsWith('ingen data — Huginn var slukket'), ah.d.querySelector('#vagt .dyk-uhentet title')?.textContent);
    tjek('Trafik og huller, Angreb: fliserne siger "N af M dage"', ah.d.querySelector('#vagt').textContent.includes('6 af 7 dage') && ah.d.querySelector('#vagt').textContent.includes('28 af 30 dage'));
    const hr = [...ah.d.querySelectorAll('#vagt tr[data-raekke="hul-raekke"]')];
    tjek('Trafik og huller, Angreb: tabellen skriver "ingen data", ikke 0, og uden knapper', hr.length === 2 && hr[0].querySelectorAll('td')[0].textContent === 'ingen data' && !hr[0].querySelector('button'));
    const dS = dykSvar({ periode: { ...P, dage: 30, med: 27 }, noegletal: { i_gaar: 6, i_dag_hidtil: 2, hele7: 57, hele30: 198, alt: 240, med7: 6, med30: 27 } }), dh = side('#dyk?' + dykQ(), DYK({ dyk: () => dS }));
    await sov(90);
    const dtxt = dh.d.getElementById('vagt').textContent;
    tjek('Trafik og huller, dyk: fliserne og noten siger "N af M dage"', dtxt.includes('27 af 30 dage') && dtxt.includes('6 af 7 dage') && dtxt.includes('Tallene dækker 27 af 30 dage'), dtxt.slice(0, 200));
    const rh = side('#robotter?zone=z1&navn=wi24rd.com', DYK({ robotter: { ...ROBOT_UD, periode: { ...P, dage: 7, med: 6 } } })), lh = side('#login?zone=z1&navn=wi24rd.com', DYK({ login: { ...LOGIN_UD, periode: { ...P, dage: 30, med: 28 } }, login_stier: LOGIN_STIER }));
    const land = side('#land?kode=DK', LANDV({ land_visning: a => ({ ...LAND_UD, kode: a.kode, dage: [{ dag: '2026-11-01', mit: null, mit_indeks: null, verden_indeks: 90 }, { dag: '2026-11-02', mit: 0, mit_indeks: 0, verden_indeks: 110 }] }) }));
    await sov(120);
    tjek('Trafik og huller, Robotter og Login: noten', rh.d.getElementById('robotter-rod').textContent.includes('Tallene dækker 6 af 7 dage') && lh.d.getElementById('login-rod').textContent.includes('Tallene dækker 28 af 30 dage'));
    const titler = [...land.d.querySelectorAll('.dyk-soejle title')].map(t => t.textContent);
    tjek('Trafik og huller, kurven: et døgn uden tal er "ingen data", og 0 er 0', titler[0].includes('ingen data') && titler[1].includes('mine domæner 0'), titler.join(' | '));
    const ih = side('#indstillinger', { ...DYK({ huller: H, data_status: { bytes: 1000, foerste: '2026-08-01', sidste: '2026-11-02', domaener: 2 }, autostart_hent: false }) }), ij = side('#indstillinger', { ...DYK({ huller: { linjer: [], dage: [], aeldste: '2026-08-01' }, data_status: { bytes: 1000, foerste: '2026-08-01', sidste: '2026-11-02', domaener: 2 }, autostart_hent: true, autostart_saet: false }) });
    await sov(120);
    tjek('Trafik og huller, Indstillinger: Start ved login fra giver teksten i banneret', !ih.d.getElementById('autostart-banner').hidden && ih.d.getElementById('autostart-banner').textContent.includes('Så henter Huginn kun, når programmet er åbent. Åbn det mindst hver tredje uge, ellers kommer der huller i historikken.') && ih.d.getElementById('autostart-hul').textContent === 'Slået fra: der kan komme huller i historikken.' && ij.d.getElementById('autostart-hul').hidden && ij.d.getElementById('autostart-banner').hidden);
    const au = ij.d.getElementById('autostart');
    au.checked = false; au.dispatchEvent(new ij.w.Event('change', { bubbles: true })); await sov(60);
    tjek('Trafik og huller, Indstillinger: teksten står, så snart det er slået fra', !ij.d.getElementById('autostart-hul').hidden);
    const bh = ih.d.getElementById('data-huller');
    tjek('Trafik og huller, Data: Ældste dag og Huller', ih.d.getElementById('data-aeldste').textContent === '1. aug. 2026' && bh.textContent === '3 dage' && !bh.disabled, bh.textContent);
    bh.click(); await sov(40);
    const liste = [...ih.d.querySelectorAll('#hjaelp-guide li')].map(l => l.textContent);
    tjek('Trafik og huller, Data: Huller åbner listen med dage i træk samlet', liste.length === 2 && liste[0].includes('3. sep.') && liste[0].includes('4. sep.'), liste.join(' | '));
    tjek('Trafik og huller, Data: uden huller er der intet at klikke på', ij.d.getElementById('data-huller').disabled && ij.d.getElementById('data-huller').textContent === '0');
  }

  if (!CHROME) console.log('SPRUNGET OVER K7 kontrast: Chrome findes ikke (sæt HM_CHROME)');
  else {
    const mappe = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-kontrast-'));
    fs.cpSync(path.join(repo, 'ui'), path.join(mappe, 'ui'), { recursive: true });
    /* Lagene under hvert tekststykke lægges sammen bagfra (farve, gradient, gennemsigtighed), i tre punkter, og det værste tæller.
       Undtaget: --text-disabled og deaktiverede kontroller. Tekst står aldrig i SVG (vg-tegn.js), så color er altid tekstens farve. */
    /* WCAG AA, som Wi24rd UI Kit 2 kræver (Jan 2026-11-11: vi følger kittet): stor tekst (mindst 24 px, eller 18,66 px fed) skal have
       3:1; al anden tekst 4,5:1. Før Kit 2 var kravet AAA (4,5:1 og 7:1). Båndets egne par herunder har stadig deres gamle krav. */
    const stor = (px, vaegt) => px >= 24 || (px >= 18.66 && vaegt >= 700);
    tjek('K7 stor tekst: 24 px, eller 18,66 px fed; 17 px fed og 23 px normal er ikke stor', stor(24, 400) && stor(18.66, 700) && stor(19, 700) && !stor(17, 700) && !stor(23.9, 400) && !stor(19, 600) && !stor(18.6, 700));
    const maal = String.raw`(async () => {
      const stor = ${stor}, baand = [];
      const sov = ms => new Promise(r => setTimeout(r, ms)), H = window.__HM_MAAL__;
      const farve = c => { const m = /^color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([\d.e-]+))?\)/.exec(c); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]]; const t = c.match(/[\d.]+/g).map(Number); return [t[0], t[1], t[2], t[3] === undefined ? 1 : t[3]]; };
      const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
      const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
      const kontrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
      const opacitet = e => { let o = 1; for (let x = e; x; x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity); return o; };
      function gradient(e, billede, x, y) {
        const g = /linear-gradient\((?:([\d.]+)deg, )?(.*)\)$/.exec(billede); if (!g) return null;
        const stop = [...g[2].matchAll(/(rgba?\([^)]*\)|color\([^)]*\)) ([\d.]+)%/g)].map(m => [farve(m[1]), +m[2] / 100]); if (stop.length < 2) return null;
        const r = e.getBoundingClientRect(), a = (g[1] === undefined ? 180 : +g[1]) * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), L = Math.abs(r.width * dx) + Math.abs(r.height * dy);
        const t = ((x - r.left - r.width / 2) * dx + (y - r.top - r.height / 2) * dy) / L + .5;
        for (let i = 1; i < stop.length; i++) if (t <= stop[i][1]) { const [c0, p0] = stop[i - 1], [c1, p1] = stop[i], k = Math.max(0, (t - p0) / (p1 - p0 || 1)); return c0.map((v, j) => v + (c1[j] - v) * k); }
        return stop.at(-1)[0];
      }
      /* Båndets bølger er SVG-stier, ikke baggrunde: de lægges til, hvor punktet ligger inde i dem (øverste først). */
      function boelger(band, x, y) {
        const svg = band.querySelector('.band-boelge'), r = svg.getBoundingClientRect(), pt = svg.createSVGPoint();
        pt.x = (x - r.left) * 1200 / r.width; pt.y = (y - r.top) * 60 / r.height;
        return [...svg.querySelectorAll('path')].reverse().filter(s => s.isPointInFill(pt)).map(s => farve(getComputedStyle(s).fill));
      }
      function bag(p, x, y) {
        let stak = document.elementsFromPoint(x, y); const i = stak.findIndex(e => e === p || e.contains(p) || p.contains(e)); if (i > 0) stak = stak.slice(i);
        const lag = [];
        for (const e of stak) {
          const cs = getComputedStyle(e), o = opacitet(e), g = cs.backgroundImage !== 'none' ? gradient(e, cs.backgroundImage, x, y) : null, c = farve(cs.backgroundColor);
          if (e.matches('.band')) lag.push(...boelger(e, x, y));
          if (g) lag.push([g[0], g[1], g[2], g[3] * o]);
          if (c[3] > 0) lag.push([c[0], c[1], c[2], c[3] * o]);
          if (lag.length && lag.at(-1)[3] >= 1) break;
        }
        return lag.reverse().reduce((b, f) => over(f, b), [255, 255, 255, 1]);
      }
      const prove = document.createElement('span'); prove.style.color = 'var(--text-disabled)'; document.body.append(prove); const graa = getComputedStyle(prove).color; prove.remove();
      const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
      const navn = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '');
      function mal(rod, hvad, ud) {
        const v = { hvad, n: 0, undtaget: 0, klasser: [] }, kl = new Set();
        const et = (p, felter, tekst, cf) => {
          const cs = getComputedStyle(p), f = farve(cf || cs.color);
          if ((cf || cs.color) === graa) { v.undtaget++; return; }
          f[3] *= opacitet(p);
          let min = 99, b0 = null;
          const r = felter[0], y = r.top + r.height / 2;
          for (const x of [r.left + 1, r.left + r.width / 2, r.right - 1]) { const b = bag(p, x, y), k = kontrast(over(f, b), b); if (k < min) { min = k; b0 = b; } }
          v.n++; for (let x = p; x; x = x.parentElement) for (const c of x.classList) kl.add(c);
          const erStor = stor(parseFloat(cs.fontSize), parseInt(cs.fontWeight, 10));
          if (p.closest('.titel')) baand.push({ e: p.tagName, k: +min.toFixed(2), stor: erStor, px: cs.fontSize });
          if (min < (erStor ? 3 : 4.5)) ud.push({ hvad, k: +min.toFixed(2), fg: hex(over(f, b0)), bg: hex(b0), e: navn(p), t: tekst.slice(0, 40) });
        };
        const felter = g => [...g.getClientRects()].filter(r => r.width > 1 && r.height > 1);
        const w = document.createTreeWalker(rod, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const p = n.parentElement, t = n.textContent.trim();
          if (!t || !p || p.closest('script, style, select, .sr-only, noscript, title, [hidden]') || !p.checkVisibility({ visibilityProperty: true })) continue;
          if (p.closest(':disabled, [aria-disabled="true"]')) { v.undtaget++; continue; }
          const g = document.createRange(); g.selectNodeContents(n);
          let r = felter(g); if (!r.length) continue;
          if (r[0].top < 0 || r[0].bottom > innerHeight) { p.scrollIntoView({ block: 'center' }); r = felter(g); if (!r.length) continue; }
          if (r[0].left < 0 || r[0].right > innerWidth || r[0].top < 0 || r[0].bottom > innerHeight) continue;
          et(p, r, t);
        }
        for (const e of rod.querySelectorAll('input, select, textarea')) {
          if (!e.checkVisibility({ visibilityProperty: true }) || ['checkbox', 'radio', 'hidden'].includes(e.type) || e.closest('.sr-only')) continue;
          if (e.disabled) { v.undtaget++; continue; }
          e.scrollIntoView({ block: 'center' });
          const r = e.getBoundingClientRect(); if (!r.width) continue;
          if (e.tagName !== 'SELECT' && !e.value && e.placeholder) et(e, [r], 'pladsholder: ' + e.placeholder, getComputedStyle(e, '::placeholder').color);
          else et(e, [r], String(e.value || e.tagName));
        }
        v.klasser = [...kl]; return v;
      }
      await sov(1200);
      const ud = [], sider = [], trin = [], igen = []; let afsluttet = 0;
      /* V-CIFIX.1 F1: trinnene venter på deres element (højst 3 s virtuel tid) i stedet for en fast pause, og et trin, der ikke finder
         sit element, skrives i trin og fejler K7 med vælgerens navn. Før sprang "if (e)" stille over, og en dialog blev ikke åbnet. */
      const vent = async (ok, ms = 3000) => { for (const t0 = performance.now(); !ok(); await sov(20)) if (performance.now() - t0 > ms) return false; return true; };
      const synlig = e => Boolean(e && e.isConnected && e.checkVisibility({ visibilityProperty: true }));
      const iLukketDialog = q => { const r = document.querySelector(q), d = r && r.closest('dialog'); return Boolean(d && !d.open); };
      const rodKlar = q => synlig(document.querySelector(q)) && !iLukketDialog(q);
      const aabn = async h => {
        for (const s of h.aabn) {
          const [q, t] = Array.isArray(s) ? s : [s, null];
          if (!await vent(() => synlig(document.querySelector(q)))) { trin.push(h.navn + ': aabn fandt ikke ' + q + (document.querySelector(q) ? ' (findes, men er ikke synlig)' : '')); return false; }
          const e = document.querySelector(q); if (t == null) e.click(); else e.value = t;
        }
        /* Roden skal være synlig og, står den i en dialog, skal dialogen være åben. Derefter en kort pause, så indholdet er tegnet. */
        const ok = !h.rod || await vent(() => rodKlar(h.rod));
        await sov(100);
        return ok;
      };
      for (const h of H) {
        if (h.hash !== undefined) { location.hash = h.hash; await sov(900); }
        /* Et trin er en vælger, der klikkes, eller [vælger, tekst] til et felt (som i fotobogen). Det næste trin venter på sit eget element.
           I headless Chrome med virtuel tid kan close-hændelsen fra en dialog, som forrige visning lukkede, komme først nu (først ved
           næste frame). Popuppens vedLuk (ryd) lukker så den dialog, der lige er åbnet. Står roden derfor i en lukket dialog efter
           pausen, køres trinnene én gang til; det tælles i igen og skrives i loggen. Lykkes det heller ikke, fejler K7 med navnet. */
        if (h.aabn && await aabn(h) && h.rod && iLukketDialog(h.rod)) { igen.push(h.navn); await aabn(h); }
        if (h.rod && !rodKlar(h.rod)) { const r = document.querySelector(h.rod), d = r && r.closest('dialog'); trin.push(h.navn + ': rod ' + h.rod + (!r ? ' findes ikke' : d && !d.open ? ' står i #' + d.id + ', som ikke er åben' : ' er ikke synlig')); }
        const rod = h.rod ? document.querySelector(h.rod) : document.body;
        if (!rod) { sider.push({ hvad: h.navn, n: 0, undtaget: 0, klasser: [] }); continue; }
        /* Sluttilstanden måles (V-CIFIX.1): med Reduce motion havde alt før en overgang på .01 ms (nu ingen, app.css), og i headless Chrome med
           virtuel tid kunne den blive stående ved start (en knap, der lige er slået til, stod så stadig ved .5). Sikringen bliver stående. Kun overgange:
           finish() kaster på uendelige animationer. */
        for (const a of document.getAnimations()) if (a instanceof CSSTransition) { a.finish(); afsluttet++; }
        sider.push(mal(rod, h.navn, ud));
        /* luk: knappen skal findes, og står den i en dialog, skal dialogen være lukket bagefter (tilstanden; close-hændelsen kan komme sent). */
        if (h.luk) {
          const e = document.querySelector(h.luk), d = e && e.closest('dialog');
          if (!e) trin.push(h.navn + ': luk fandt ikke ' + h.luk);
          else { e.click(); await sov(200); if (d && d.open) trin.push(h.navn + ': luk ' + h.luk + ' lukkede ikke #' + d.id); }
        }
      }
      /* Kontrolprøve: samme farve (3,69:1) skal fejle som lille tekst og bestå som stor, ellers måler testen ikke det, den siger. */
      const proeve = document.createElement('div'), kontrol = [];
      proeve.style.cssText = 'position:fixed;top:0;left:0;z-index:9999;padding:20px;background:#fff;color:#858585';
      for (const [navn, css] of [['lille', 'font:400 14px sans-serif'], ['fed', 'font:700 19px sans-serif'], ['stor', 'font:400 24px sans-serif']]) { const e = document.createElement('p'); e.textContent = navn; e.style.cssText = css; proeve.append(e); }
      document.body.append(proeve);
      mal(proeve, 'kontrolprøve', kontrol);
      document.body.textContent = 'MAALT:' + JSON.stringify({ sider, ud, baand, kontrol: kontrol.map(k => k.t), reduceret: matchMedia('(prefers-reduced-motion: reduce)').matches, afsluttet, trin, igen }) + ':SLUT';
    })();`;
    const vaern = vaernUd(), MED = SIDER.filter(s => !s.ekstra), OPS = SIDER.find(s => s.id === 'opsaetning'), G1 = SIDER.find(s => s.id === 'guide-1'), G2 = SIDER.find(s => s.id === 'guide-2'), FRA = SIDER.find(s => s.id === 'alle-fra'), EST = SIDER.find(s => s.id === 'angreb-estimat');
    const koer = (navn, tema, ekstra, sider, bredde = 1400, tekst = 'normal', flag = []) => {
      const stub = `<script>localStorage.setItem('hm-sprog','da');localStorage.setItem('hm-tekst',${JSON.stringify(tekst)});localStorage.setItem('hm-tema',${JSON.stringify(tema)});window.__HM_PLATFORM__='macos';window.__HM_MAAL__=${JSON.stringify(sider)};const SVAR=${JSON.stringify({ ...svar, ...ekstra })};window.__TAURI__={core:{invoke:async(c,a)=>{const k=c==='dyk'&&a.filtre.some(f=>f.dim==='regel')?'dyk_regel':${BES_NOEGLE};return k in SVAR?JSON.parse(JSON.stringify(SVAR[k])):null}},event:{listen:async()=>()=>{}},app:{getVersion:async()=>'9.8.7'}};</script>`;
      const html = ui('index.html').replace('<script src="assets/gamle-valg.js"></script>', UR_STUB + stub + '<script src="assets/gamle-valg.js"></script>').replace('</body>', `<script>addEventListener('load',()=>{${maal}});</script></body>`);
      const fil = path.join(mappe, 'ui', `kontrast-${navn}-${tema}.html`);
      fs.writeFileSync(fil, html);
      const p = spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(mappe, `p-${navn}-${tema}`)}`, `--window-size=${bredde},1600`, '--virtual-time-budget=40000', ...flag, '--dump-dom', pathToFileURL(fil).href], { encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 26 });
      const m = /MAALT:(.*):SLUT/s.exec(p.stdout || '');
      return m ? JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) : null;
    };
    for (const tema of ['light', 'dark']) {
      const REK7 = { slags: 'rekognoscering', dag: '2026-11-02', stier: 240, normalt: 12, scanner: true, ny: true, netvaerk: null, procent: 0, verden: false, tek: null }, MAAL7 = { ...REK7, slags: 'maalrettet', netvaerk: 'Mal AS', procent: 75, verden: true };
      const B3RK = [{ ...OVERBLIK[0], moenster: MAAL7 }, { ...OVERBLIK[1], moenster: REK7 }];
      const B3 = koer('b3', tema, { autostart_hent: false, overblik: B3RK, siden_sidst: { vis: false, nye: [], raekker: B3RK, nye_robotter: [] }, dyk: dykSvar({ trafik: { i_alt: 809000, dage: [{ dag: '2026-10-28', n: 410000, median: 1500, stoppet: 19 }, { dag: '2026-10-29', n: 399000, median: 1500, stoppet: 26 }] }, kun_i_dag: { stier: [{ v: '/x', n: 1 }], lande: [], t: null } }) }, [{ navn: 'Overblik med mærker', hash: 'overblik' }, { navn: 'Siden sidst med mærker', hash: 'siden-sidst' }, { navn: 'Angreb med mærke', hash: 'vaernet?' + dom }, { navn: 'Start ved login fra', hash: 'overblik', aabn: ['#indst-knap'], rod: '#indst-dialog', luk: '#indst-luk' }, { navn: 'dyk med gul linje, boks og kalender', hash: 'dyk?' + dom, aabn: ['.dato-knap'] }]);
      const KAL = koer('kal900', tema, {}, [{ navn: 'kalenderen ved 1100 px og Stor tekst', hash: 'dyk?' + dom, aabn: ['.dato-knap'] }], 1100, 'large');
      const FIX3 = koer('fix3', tema, { overblik: [{ ...OVERBLIK[0], tilstand: [{ slags: 'pause', status: null, kl: null }], laek: { dag: '2026-11-02', n: 3, naaet: 1 } }, OVERBLIK[1]], vurdering: VURD7, login: { ...LOGIN_UD, laek: [{ dag: '2026-11-02', sti: '/login', n: 3, naaet: 1 }], laek_andet: [{ v: 'username_leaked', n: 2 }], laek_dage: 30 }, dyk: dykSvar({ periode: { fra: '2026-01-01', til: '2026-11-02', dage: 306, med: 30, data_fra: '2026-01-01', data_til: '2026-11-02', i_dag: '2026-11-03', sikkerhed_fra: '2026-10-04', trafik_fra: '2026-01-01' }, trafik_serie: [{ dag: '2026-01-01', n: 40, hentet: true }, { dag: '2026-01-02', n: 0, hentet: false }] }) }, [{ navn: 'Overblik med tilstand og læk', hash: 'overblik' }, { navn: 'Angreb med Vurdering', hash: 'vaernet?' + dom, aabn: ['details.vurdering summary'] }, { navn: 'Login med læk', hash: 'login?' + dom }, { navn: 'dyk med året', hash: 'dyk?' + dom + '&periode=alt' }]);
      /* DMARC-afsnittet og den åbne kolonnemenu. */
      const TEK5 = { domaener: [{ zone: 'z1', navn: 'eksempel.wi24rd.com', valg: { react: ['bruger', false] }, antal: { react: 4 } }], katalog: [{ tek: 'react', navn: 'React', gruppe: 'ramme', angreb: 4, set: true, vis: true, ny: false }] };
      const FIX5 = koer('fix5', tema, { email_oversigt: { mails: 1200, fejlet: 41, afsendere: 2, hentede_dage: 30, fejl: null, liste: [{ afsender: 'Ond Afsender', land: 'RU', mails: 40, fejlet: 40 }, { afsender: '', land: '', mails: 9, fejlet: 1 }] }, teknologi_side: TEK5 }, [{ navn: 'Angreb med DMARC', hash: 'vaernet?' + dom }, { navn: '#teknologi med åben kolonnemenu', hash: 'teknologi', aabn: ['.tek-kol-knap'] }]);
      const r = [koer('alt', tema, {}, MED), B3, FIX3, FIX5, KAL, koer('serveren', tema, { overblik: B2B_OVERBLIK, vaern_cache: { ...vaern, trafik: B2B_TRAFIK }, vaern_oversigt: { ...vaern, trafik: B2B_TRAFIK } }, [{ navn: 'Overblik med server og trafik', hash: 'overblik' }, { navn: 'Angreb med trafik', hash: 'vaernet?' + dom }]), koer('opsaetning', tema, OPS.ekstra, [OPS]), koer('guide1', tema, G1.ekstra, [G1]), koer('guide2', tema, G2.ekstra, [G2]), koer('velkomst', tema, FRA.ekstra, [FRA]), koer('estimat', tema, EST.ekstra, [EST]), ...[...new Set(SIDER.filter(s => s.ekstra && (s.id.startsWith('konti-') || s.id.startsWith('subdom-') || s.id.startsWith('drift-') || s.id.startsWith('opdat-'))).map(s => s.ekstra))].map((e, i) => koer('ekstra' + i, tema, e, SIDER.filter(s => s.ekstra === e)))];
      /* Gradienten er lysest længst mod højre, så båndet måles også i det smalleste vindue og i standardvinduet. */
      const smalle = [1100, 1200].map(b => koer('baand' + b, tema, {}, [{ navn: `skallen ved ${b} px`, hash: 'vaernet?samlet=1' }], b));
      const sider = r.flatMap(x => (x ? x.sider : [])), ud = [...r, ...smalle].flatMap(x => (x ? x.ud : [])), klasser = new Set(sider.flatMap(s => s.klasser));
      console.log(`     kontrast ${tema}: ` + sider.map(s => `${s.hvad} ${s.n}`).join(' · ') + ` · undtaget ${sider.reduce((a, s) => a + s.undtaget, 0)}`);
      tjek(`K7 ${tema}: alle ${SIDER.length + 14} visninger er målt, hver med tekst`, sider.length === SIDER.length + 14 && sider.every(s => s.n >= 3), sider.map(s => `${s.hvad} ${s.n}`).join(' · '));
      tjek(`K7 ${tema}: målingen rammer brødteksten (.vg-fordeling, .vg-note, .vg-intro), og dyks knap, mærke og chips`, ['vg-fordeling', 'vg-note', 'vg-intro', 'dyk-filter', 'btn', 'vg-saerligt', 'trafik-maerke', 'server-linje', 'hul-linje', 'tek-chip', 'dato-felt', 'vg-trafik-note', 'land-udfald', 'moenster-maerke', 'moenster-linje', 'autostart-banner', 'autostart-note', 'dato-knap', 'kal-dag', 'dyk-trafik-linje', 'dyk-kun-i-dag'].every(k => klasser.has(k)), ['vg-fordeling', 'vg-note', 'vg-intro', 'dyk-filter', 'btn', 'vg-saerligt', 'trafik-maerke', 'server-linje', 'hul-linje', 'tek-chip', 'dato-felt', 'vg-trafik-note', 'land-udfald', 'moenster-maerke', 'moenster-linje', 'autostart-banner', 'autostart-note', 'dato-knap', 'kal-dag', 'dyk-trafik-linje', 'dyk-kun-i-dag'].filter(k => !klasser.has(k)).join());
      tjek(`K7 ${tema}: kontrolprøven: 3,69:1 fejler som lille tekst og består som stor`, r[0] && r[0].kontrol.join() === 'lille', r[0] && r[0].kontrol.join());
      const baand = [r[0], ...smalle].flatMap(x => (x ? x.baand : [])), navne = baand.filter(b => b.e !== 'SMALL'), lille = baand.filter(b => b.e === 'SMALL'), lav = l => Math.min(...l.map(b => b.k));
      console.log(`     titellinje ${tema}: navnet og knapperne ${lav(navne)}:1 (${navne[0]?.px}), "for Cloudflare®" ${lav(lille)}:1 (${lille[0]?.px})`);
      tjek(`K7 ${tema}: titellinjens navn og knapper har mindst 4,5:1 mod kittets mørke titellinje (ved 1100 og 1200 px)`, navne.length > 0 && lav(navne) >= 4.5, JSON.stringify(navne.slice(0, 3)));
      tjek(`K7 ${tema}: "for Cloudflare®" i titellinjen er lille tekst og har mindst 4,5:1`, lille.length > 0 && lille.every(b => !b.stor) && lav(lille) >= 4.5, JSON.stringify(lille.slice(0, 3)));
      const set = new Map(); for (const f of ud) { const k = `${f.e} ${f.fg}/${f.bg}`; if (!set.has(k) || set.get(k).k > f.k) set.set(k, f); }
      tjek(`K7 ${tema}: al tekst undtagen --text-disabled har mindst 4,5:1 mod sin faktiske baggrund (stor tekst 3:1)`, ud.length === 0, [...set.values()].sort((a, b) => a.k - b.k).slice(0, 60).map(f => `${f.hvad}: ${f.e} ${f.fg}/${f.bg} ${f.k} »${f.t}«`).join('\n  '));
      /* Kontrolkørsel (V-CIFIX.1): GitHubs macOS-runner har Reduce motion slået til, så samme visninger måles også sådan her. */
      const RM = koer('alt-rm', tema, {}, MED, 1400, 'normal', ['--force-prefers-reduced-motion']);
      console.log(`     kontrast ${tema} med Reduce motion: ${RM ? `${RM.sider.length} visninger, ${RM.afsluttet} overgange afsluttet før måling` : 'ingen måling'}`);
      tjek(`K7 ${tema}: kontrolkørslen har Reduce motion (prefers-reduced-motion: reduce), og alle ${MED.length} visninger er målt`, Boolean(RM && RM.reduceret && RM.sider.length === MED.length), RM && `reduceret=${RM.reduceret} visninger=${RM.sider.length}`);
      tjek(`K7 ${tema}: med Reduce motion har al tekst også mindst 4,5:1 (stor tekst 3:1)`, Boolean(RM && RM.ud.length === 0), RM && RM.ud.slice(0, 20).map(f => `${f.hvad}: ${f.e} ${f.fg}/${f.bg} ${f.k} »${f.t}«`).join('\n  '));
      /* V-CIFIX.1 F1: et trin, der ikke fandt sit element, eller en dialog, der ikke var åben, fejler her med vælgerens navn. */
      const trin = [...r, ...smalle, RM].flatMap(x => (x ? x.trin : [])), igen = [...r, ...smalle, RM].flatMap(x => (x ? x.igen : []));
      console.log(`     trin ${tema}: ${igen.length} visninger fik trinnene kørt igen, fordi en sen close-hændelse lukkede dialogen${igen.length ? ': ' + igen.join(' · ') : ''}`);
      tjek(`K7 ${tema}: hvert trin i aabn og luk fandt sit element, og hver rod var synlig (en dialog åben), før der blev målt`, trin.length === 0, trin.join('\n  '));
    }
    /* ── Alle visninger med appens egen CSP som rigtig header, og ingen inline-script i testsiden. En kontrolprøve viser, at lytteren virker. ── */
    const CSP = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8')).app.security.csp;
    const typer = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
    const vaert = http.createServer((q, s) => {
      const f = path.join(mappe, 'ui', decodeURIComponent(new URL(q.url, 'http://x').pathname));
      if (!f.startsWith(path.join(mappe, 'ui')) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
      s.writeHead(200, { 'Content-Type': typer[path.extname(f)] || 'application/octet-stream', 'Content-Security-Policy': CSP });
      s.end(fs.readFileSync(f));
    });
    await new Promise(r => vaert.listen(0, '127.0.0.1', r));
    const gang = `addEventListener('load', async () => {
      const sov = ms => new Promise(r => setTimeout(r, ms)), set = [];
      for (const v of window.__HM_SIDER__) {
        location.hash = '#' + v.hash; await sov(350);
        for (const a of v.aabn || []) { const e = document.querySelector(a); if (e) { e.click(); await sov(120); } }
        document.querySelector('#indhold').scrollTop = 400; await sov(30);
        if (v.luk) { const e = document.querySelector(v.luk); if (e) e.click(); }
        const d = document.querySelector('dialog[open]'); if (d) d.close();
        set.push(v.navn);
      }
      location.hash = '#vaernet?zone=z1&navn=wi24rd.com'; await sov(350);
      const ark = document.adoptedStyleSheets.flatMap(a => [...a.cssRules]).length, tegnet = [...document.querySelectorAll('.dyk-diagram')].some(e => parseFloat(getComputedStyle(e).minWidth) > 0);
      location.hash = '#teknologi?zone=z2&navn=xyz.wi24rd.com'; await sov(500);
      const a = document.activeElement, li = a.closest('tr'), r = li ? li.getBoundingClientRect() : null;
      const fokus = { tek: li && li.dataset.zone, valgt: a.checked, kant: li && li.classList.contains('tek-fokus'), synlig: Boolean(r && r.top >= 0 && r.bottom <= innerHeight), hash: location.hash.includes('zone='), side: document.documentElement.scrollTop };
      const brud = window.__HM_BRUD__.slice(), proeve = document.createElement('div'); document.body.append(proeve);
      proeve.style.setProperty('color', 'rgb(1, 2, 3)'); await sov(30);
      const cssom = { ok: getComputedStyle(proeve).color === 'rgb(1, 2, 3)', brud: window.__HM_BRUD__.length - brud.length };
      proeve.setAttribute('style', 'color: rgb(4, 5, 6)'); await sov(60);
      const kontrol = window.__HM_BRUD__.slice(brud.length).map(b => b.dir);
      document.body.textContent = 'MAALT:' + JSON.stringify({ set, brud, ark, tegnet, fokus, cssom, kontrol }) + ':SLUT';
    });`;
    const csp = (tema, sprog, sider = MED, ekstra = {}, maerke = 'alt') => new Promise(ok => {
      const navn = `csp-${tema}-${sprog}-${maerke}`, stub = `localStorage.setItem('hm-sprog',${JSON.stringify(sprog)});localStorage.setItem('hm-tekst','normal');localStorage.setItem('hm-tema',${JSON.stringify(tema)});window.__HM_PLATFORM__='macos';window.__HM_BRUD__=[];addEventListener('securitypolicyviolation',e=>__HM_BRUD__.push({dir:e.effectiveDirective,uri:e.blockedURI,fil:e.sourceFile,linje:e.lineNumber,prove:e.sample}));window.__HM_SIDER__=${JSON.stringify(sider)};const SVAR=${JSON.stringify({ ...svar, ...ekstra })};window.__TAURI__={core:{invoke:async c=>(c in SVAR?SVAR[c]:null)},event:{listen:async()=>()=>{}},app:{getVersion:async()=>'9.8.7'}};`;
      fs.writeFileSync(path.join(mappe, 'ui', `${navn}-stub.js`), stub);
      fs.writeFileSync(path.join(mappe, 'ui', 'csp-gang.js'), gang);
      fs.writeFileSync(path.join(mappe, 'ui', `${navn}.html`), ui('index.html').replace('<head>', `<head><script src="${navn}-stub.js"></script>`).replace('</body>', '<script src="csp-gang.js"></script></body>'));
      let ud = '';
      const p = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(mappe, 'p-' + navn)}`, '--window-size=1400,1000', '--virtual-time-budget=60000', '--dump-dom', `http://127.0.0.1:${vaert.address().port}/${navn}.html`]);
      const ur = setTimeout(() => p.kill(), 120000);
      p.stdout.on('data', x => { ud += x; });
      p.on('close', () => { clearTimeout(ur); const m = /MAALT:(.*):SLUT/s.exec(ud); ok(m ? JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) : null); });
    });
    for (const [tema, sprog] of [['light', 'da'], ['dark', 'da'], ['light', 'en'], ['dark', 'en']]) {
      const r = await csp(tema, sprog), nav2 = `${tema}, ${sprog}`;
      /* Posterne med deres eget svar får deres egen indlæsning og tæller med i samme tjek; kontrolprøverne hører til den store. */
      for (const s of SIDER.filter(s => s.ekstra)) { const x = await csp(tema, sprog, [s], s.ekstra, s.id); if (r && x) { r.set.push(...x.set); r.brud.push(...x.brud); } }
      tjek(`CSP ${nav2}: alle ${SIDER.length} visninger er besøgt med appens CSP som header`, r && r.set.length === SIDER.length, r && r.set.length);
      tjek(`CSP ${nav2}: 0 overtrædelser`, r && r.brud.length === 0, JSON.stringify(r && r.brud.slice(0, 6)));
      tjek(`CSP ${nav2}: kontrolprøve: setAttribute('style') bliver stoppet og set af lytteren`, r && r.kontrol.join() === 'style-src-attr', r && r.kontrol.join());
      tjek(`CSP ${nav2}: CSSOM virker: setProperty og reglerne i eget stylesheet slår igennem uden overtrædelse`, r && r.cssom.ok && !r.cssom.brud && r.ark > 0 && r.tegnet, JSON.stringify(r && [r.cssom, r.ark, r.tegnet]));
      tjek(`Teknologi-linjen ${nav2}: klik i tabellen: linjen er synlig, fokus på det valgte, med kant`, r && r.fokus.tek && r.fokus.valgt && r.fokus.kant && r.fokus.synlig && r.fokus.hash && r.fokus.side === 0, JSON.stringify(r && r.fokus));
    }
    vaert.close();
    fs.rmSync(mappe, { recursive: true, force: true });
  }
}

// ── V-INDST.1: popuppen Indstillinger, dialogerne Domæner og Om, og guiden ved første start ──
{
  const foerste = w => w.localStorage.removeItem('hm-guide');
  const ZL = [{ id: 'z1', navn: 'wi24rd.com', til: true, ny: false }, { id: 'z2', navn: 'xyz.wi24rd.com', til: true, ny: false }];
  let sat = false, auto = true;
  const g = side('', B2({ token_status: () => ({ sat }), forbindelse_tilfoej: a => { if (a.token === 'forkert') throw { kode: 'afvist' }; sat = true; return null; }, domaener_hent: () => (sat ? ZL : []), domaener_saet: null, autostart_hent: () => auto, autostart_saet: a => { auto = a.til; return auto; }, notifikation_hent: { niveau: 'standard', roed: true, zoner: {} }, notifikation_saet: null }), 'da', 'windows', foerste);
  await sov(80);
  const { d, w } = g, $ = id => d.getElementById(id), trin = () => [...d.querySelectorAll('#guide .trin li')].map(li => li.textContent).join(), indhold = q => d.querySelector('#guide .trin-indhold ' + q);
  const send = (felt, v) => { felt.value = v; felt.closest('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); };
  tjek('V-INDST.1 guiden åbner af sig selv, første gang programmet står uden API Token: fire trin, trin 1 er velkomsten uden felter, og Tilbage er slået fra', aabneDialoger(d) === 'guide-dialog' && trin() === '1Velkommen,2Dit API Token,3Dine domæner,4Besked' && $('guide-h').textContent === 'Velkommen til Huginn and Muninn' && indhold('.velkomst-kompakt') && indhold('.velkomst-punkter') && !indhold('input') && $('guide-tilbage').disabled && $('guide-naeste').textContent === 'Næste' && $('guide-spring').textContent === 'Spring over' && synlige(d).join() === 'opsaetning' && $('guide-dialog').getAttribute('aria-labelledby') === 'guide-h', aabneDialoger(d) + ' ' + trin());
  tjek('V-INDST.1 guiden: "for Cloudflare®" står for sig og er ikke en del af navnet i en overskrift', indhold('.velkomst-cf').textContent === 'for Cloudflare®' && indhold('.velkomst-navn').tagName === 'P');
  $('guide-naeste').click(); await sov(20);
  tjek('V-INDST.1 guiden, trin 2: Cloudflare-knappen, vejledningen, feltet og Gem og forbind; Næste er spærret uden et gemt API Token, og teksten siger hvorfor', $('guide-h').textContent === 'Forbind med Cloudflare' && indhold('#token-form #token') && indhold('.token-hjaelp button')?.textContent === 'Opret API Token hos Cloudflare' && indhold('details.token-trin') && $('guide-naeste').disabled && $('guide-naeste').getAttribute('aria-describedby') === 'guide-spaerret' && !$('guide-spaerret').hidden && $('guide-spaerret').textContent === 'Gem et API Token, der virker, før du går videre.' && !$('guide-tilbage').disabled, $('guide-h').textContent);
  $('guide-naeste').click(); await sov(10);
  tjek('V-INDST.1 guiden, trin 2: et klik på den spærrede Næste flytter ikke trinnet', $('guide-h').textContent === 'Forbind med Cloudflare');
  send($('token'), 'forkert'); await sov(40);
  tjek('V-INDST.1 guiden, trin 2: et forkert API Token giver fejlen i trinnet, og Næste er stadig spærret', $('token-status').classList.contains('fejl') && $('token-status').textContent.length > 10 && $('guide-naeste').disabled && aabneDialoger(d) === 'guide-dialog', $('token-status').textContent);
  send($('token'), 'x'.repeat(40)); await sov(120);
  tjek('V-INDST.1 guiden, trin 2: et API Token, der virker, frigør Næste; guiden bliver stående, feltet er tømt, og fanerne er slået til bag den', !$('guide-naeste').disabled && $('guide-spaerret').hidden && !$('guide-naeste').hasAttribute('aria-describedby') && aabneDialoger(d) === 'guide-dialog' && $('token').value === '' && synlige(d).join() === 'overblik' && d.querySelector('#vis-overblik').getAttribute('aria-disabled') !== 'true' && g.kald.filter(k => k[0] === 'forbindelse_tilfoej').length === 2, $('token-status').textContent + ' ' + synlige(d).join());
  $('guide-naeste').click(); await sov(30);
  tjek('V-INDST.1 guiden, trin 3: samme domæneliste som dialogen Domæner, med en kontakt pr. domæne; de færdige trin kan vælges igen', $('guide-h').textContent === 'Vælg dine domæner' && d.querySelectorAll('#guide .trin-indhold #dom-del #domaener-liste input.tilfra').length === 2 && $('guide-domaener-venter').hidden && d.querySelectorAll('#guide .trin button.t.done').length === 2, $('guide-h').textContent + ' ' + d.querySelectorAll('#guide .trin-indhold #domaener-liste input').length);
  d.querySelector('#guide #domaener-liste input').click(); await sov(40);
  tjek('V-INDST.1 guiden, trin 3: et fravalg gemmes med det samme (domaener_saet)', JSON.stringify(g.kald.filter(k => k[0] === 'domaener_saet').pop()?.[1].valgte) === '["z2"]', JSON.stringify(g.kald.filter(k => k[0] === 'domaener_saet')));
  $('guide-naeste').click(); await sov(30);
  tjek('V-INDST.1 guiden, trin 4: notifikationsniveauet og Start ved login; knappen hedder Færdig, og domænedelen er lagt tilbage', $('guide-h').textContent === 'Besked og start' && indhold('#opsaet-niveau input[value=standard]')?.checked && indhold('#guide-autostart')?.checked === true && $('guide-naeste').textContent === 'Færdig' && d.querySelector('#indst-dele > #dom-del') && d.querySelector('#guide-dele > #guide-trin-domaener'), $('guide-h').textContent + ' ' + $('guide-naeste').textContent);
  indhold('#opsaet-niveau input[value=alt]').click(); $('guide-autostart').click(); await sov(30);
  tjek('V-INDST.1 guiden, trin 4: valgene gemmes med det samme, og popuppens kontroller følger med', JSON.stringify(g.kald.filter(k => k[0] === 'notifikation_saet').pop()?.[1]) === '{"niveau":"alt","roed":true}' && JSON.stringify(g.kald.filter(k => k[0] === 'autostart_saet').pop()?.[1]) === '{"til":false}' && !$('autostart').checked && d.querySelector('#indst-niveau input[value=alt]').checked, JSON.stringify(g.kald.filter(k => /_saet$/.test(k[0])).slice(-3)));
  $('guide-naeste').click(); await sov(60);
  tjek('V-INDST.1 guiden: Færdig lukker og åbner Overblik, og at guiden er vist, huskes lokalt (hm-guide), ikke i Rust', aabneDialoger(d) === '' && w.location.hash === '#overblik' && synlige(d).join() === 'overblik' && w.localStorage.getItem('hm-guide') === 'vist' && !g.kald.some(k => /guide/.test(k[0])), aabneDialoger(d) + ' ' + w.location.hash);
  $('indst-knap').click(); await sov(10); $('guide-igen').click(); await sov(20);
  tjek('V-INDST.1 "Vis guiden igen" (Indstillinger › Første start) lukker popuppen og åbner guiden på trin 1; med et gemt API Token er Næste fri hele vejen', aabneDialoger(d) === 'guide-dialog' && $('guide-h').textContent === 'Velkommen til Huginn and Muninn' && ($('guide-naeste').click(), $('guide-h').textContent === 'Forbind med Cloudflare') && !$('guide-naeste').disabled && $('guide-spaerret').hidden, aabneDialoger(d) + ' ' + $('guide-h').textContent);
  $('guide-dialog').dispatchEvent(new w.Event('cancel')); $('guide-dialog').close(); await sov(10);
  tjek('V-INDST.1 guiden: Esc lukker den, og alle trin og kontroller står stadig i dokumentet', aabneDialoger(d) === '' && ['guide-trin-velkommen', 'guide-trin-token', 'guide-trin-domaener', 'guide-trin-besked', 'token', 'opsaet-niveau', 'guide-autostart', 'dom-del', 'domaener-liste'].every(id => $(id) && $(id).isConnected));

  const u = side('', { token_status: { sat: false }, autostart_hent: true }, 'da', 'windows', foerste);
  await sov(60);
  const aabnede = aabneDialoger(u.d);
  u.d.getElementById('guide-spring').click(); await sov(20);
  tjek('V-INDST.1 Spring over uden API Token: bag guiden står den rolige tomme tilstand med én knap, fanerne er slået fra, og intet af det gamle står i arbejdsfladen', aabnede === 'guide-dialog' && aabneDialoger(u.d) === '' && synlige(u.d).join() === 'opsaetning' && u.d.getElementById('opsaetning-h').textContent === 'Forbind med Cloudflare' && u.d.querySelector('#opsaet-tom .tomt .tomt-h').textContent === 'Der er ikke gemt et API Token' && u.d.querySelectorAll('#visning-opsaetning button').length === 1 && u.d.getElementById('opsaet-guide').textContent === 'Åbn guiden' && u.d.querySelector('#vis-overblik').getAttribute('aria-disabled') === 'true' && u.w.localStorage.getItem('hm-guide') === 'vist' && !u.d.querySelector('main .kasse, main .indst, main form, main #sprog, main #token, main .velkomst-kompakt, main .filosofi'), aabnede + ' → ' + aabneDialoger(u.d));
  u.d.getElementById('opsaet-guide').focus(); u.d.getElementById('opsaet-guide').click(); await sov(20);
  const igen = aabneDialoger(u.d);
  u.d.getElementById('guide-dialog').dispatchEvent(new u.w.Event('cancel')); u.d.getElementById('guide-dialog').close(); await sov(10);
  tjek('V-INDST.1 "Åbn guiden" åbner guiden igen, og Esc giver fokus tilbage til knappen', igen === 'guide-dialog' && aabneDialoger(u.d) === '' && u.d.activeElement.id === 'opsaet-guide', igen + ' ' + u.d.activeElement.id);
  const anden = side('', { token_status: { sat: false }, autostart_hent: true });
  await sov(60);
  tjek('V-INDST.1 anden start uden API Token: guiden åbner ikke af sig selv igen; den tomme tilstand står', aabneDialoger(anden.d) === '' && synlige(anden.d).join() === 'opsaetning' && Boolean(anden.d.getElementById('opsaet-guide')));
  anden.d.getElementById('indst-knap').click(); await sov(10);
  tjek('V-INDST.1 uden API Token kan popuppen åbnes (sprog, tema, Forbindelse), og "Glem API Token…" er skjult', aabneDialoger(anden.d) === 'indst-dialog' && !anden.d.getElementById('sprog').disabled && anden.d.getElementById('glem').hidden && !anden.d.getElementById('skift-noegle').disabled);

  let pSat = true;
  const p = side('#vaernet?samlet=1', B2({ token_status: () => ({ sat: pSat }), forbindelse_glem: () => { pSat = false; return null; } }));
  await sov(80);
  const pd = p.d, knap = pd.getElementById('indst-knap');
  knap.focus(); knap.click(); await sov(10);
  const iPopup = [aabneDialoger(pd), pd.activeElement.id, knap.getAttribute('aria-expanded'), p.w.location.hash, p.w.history.length].join(' ');
  pd.getElementById('nulstil').click(); await sov(30);
  const oven = aabneDialoger(pd);
  pd.getElementById('nulstil-dialog').dispatchEvent(new p.w.Event('cancel')); pd.getElementById('nulstil-dialog').close(); await sov(10);
  const efterEsc = aabneDialoger(pd);
  pd.getElementById('indst-dialog').dispatchEvent(new p.w.Event('cancel')); pd.getElementById('indst-dialog').close(); await sov(10);
  tjek('V-INDST.1 tandhjulet åbner popuppen over visningen (fokus på overskriften, aria-expanded, adressen og historikken urørt); en bekræftelse ligger oven på, Esc lukker kun den øverste, og fokus går tilbage til tandhjulet', iPopup === `indst-dialog indst-h true #vaernet?samlet=1 ${p.w.history.length}` && oven === 'nulstil-dialog,indst-dialog' && efterEsc === 'indst-dialog' && aabneDialoger(pd) === '' && pd.activeElement.id === 'indst-knap' && knap.getAttribute('aria-expanded') === 'false' && synlige(pd).join() === 'vaernet', [iPopup, oven, efterEsc, pd.activeElement.id].join(' | '));
  knap.click(); await sov(10); pd.getElementById('glem').click(); pd.getElementById('glem-ja').click(); await sov(60);
  tjek('V-INDST.1 "Glem API Token…" lukker popuppen, viser den tomme tilstand med beskeden, og guiden åbner igen', p.kald.some(k => k[0] === 'forbindelse_glem') && aabneDialoger(pd) === 'guide-dialog' && synlige(pd).join() === 'opsaetning' && pd.getElementById('opsaet-status').textContent.length > 5 && pd.getElementById('glem').hidden, aabneDialoger(pd) + ' ' + synlige(pd).join() + ' »' + pd.getElementById('opsaet-status').textContent + '«');

  const dm = side('#overblik', DOMV(['z2']));
  await sov(80);
  const vd = dm.d.getElementById('vaelg-dom');
  vd.focus(); vd.click(); await sov(20);
  const iDom = aabneDialoger(dm.d) + ' ' + dm.d.querySelectorAll('#domaener-dialog #domaener-liste input.tilfra').length + ' ' + Boolean(dm.d.querySelector('#domaener-dialog #pr-domaene-liste'));
  dm.d.getElementById('domaener-luk').click(); await sov(10);
  const gb = dm.d.getElementById('giv-besked');
  gb.focus(); gb.click(); await sov(20);
  const besked = [...dm.d.querySelectorAll('#besked-dialog #pr-domaene-liste select')];
  tjek('V-INDST.1 Overblik › Vælg domæner åbner dialogen Domæner med valget pr. domæne (også det fravalgte); Overblik › Notifikationer (klokken) åbner sin egen dialog med et valg for hvert valgt domæne', iDom === 'domaener-dialog 3 false' && aabneDialoger(dm.d) === 'besked-dialog' && gb.textContent === 'Notifikationer' && gb.querySelector('svg path').getAttribute('d') === dm.w.Kit.ikon('hm-klokke').querySelector('path').getAttribute('d') && gb.closest('.grp').querySelector('.cap').textContent === 'Besked' && besked.length === 2 && besked.every(v => v.getAttribute('aria-label').startsWith('Notifikationer for ') || v.getAttribute('aria-label').length > 5) && !dm.d.getElementById('pr-domaene-liste').textContent.includes('xyz.wi24rd.com') && dm.d.getElementById('besked-h').textContent === 'Notifikationer pr. domæne' && dm.d.querySelector('#besked-dialog [data-t=domBeskedP]').textContent.startsWith('Hvornår du vil have besked om hvert valgt domæne.') && !dm.d.querySelector('#indst-dialog #pr-domaene-liste, #indst-dialog #domaener-liste'), iDom + ' / ' + aabneDialoger(dm.d) + ' ' + besked.length);
  dm.d.getElementById('besked-luk').click(); await sov(10);
  tjek('V-INDST.1 Notifikationer pr. domæne: Luk lukker, og fokus går tilbage til knappen i båndet', aabneDialoger(dm.d) === '' && dm.d.activeElement.id === 'giv-besked', dm.d.activeElement.id);

  /* De gamle adresser (A2): hver åbner det rigtige over den visning, der står, og adressen bliver visningens. */
  for (const [hash, dialog] of [['#indstillinger', 'indst-dialog'], ['#indstillinger?afsnit=om', 'om-dialog'], ['#indstillinger?afsnit=domaener', 'domaener-dialog'], ['#indstillinger?afsnit=data', 'indst-dialog']]) {
    const x = side(hash, B2());
    await sov(70);
    tjek(`V-INDST.1 den gamle adresse ${hash} åbner ${dialog} over Overblik`, aabneDialoger(x.d) === dialog && synlige(x.d).join() === 'overblik' && x.w.location.hash === '#overblik', aabneDialoger(x.d) + ' ' + x.w.location.hash);
  }
  const iApp = side('#vaernet?samlet=1', B2());
  await sov(70);
  const trinFoer = iApp.w.history.state?.hmTrin;
  iApp.w.location.hash = '#indstillinger'; await sov(40);
  const stod = aabneDialoger(iApp.d) + ' ' + iApp.w.location.hash + ' ' + synlige(iApp.d).join();
  iApp.tast('1', { ctrlKey: true }); await sov(50);
  tjek('V-INDST.1 den gamle adresse inde i programmet: popuppen åbner over Angreb, adressen bliver Angrebs igen, og et visningsskift lukker popuppen', stod === 'indst-dialog #vaernet?samlet=1 vaernet' && aabneDialoger(iApp.d) === '' && synlige(iApp.d).join() === 'overblik', stod);
  const gen = side('#overblik', B2(), 'da', 'windows', w2 => w2.sessionStorage.setItem('hm-indst-aaben', '1'));
  await sov(70);
  const efterGen = aabneDialoger(gen.d);
  gen.d.getElementById('indst-luk').click(); await sov(10);
  tjek('V-INDST.1 efter et skift af sprog eller datoformat (genindlæsning) åbner popuppen igen; Luk glemmer det', efterGen === 'indst-dialog' && gen.w.sessionStorage.getItem('hm-indst-aaben') === null && /sessionStorage, 'hm-indst-aaben', '1'/.test(ui('assets/visning-indstillinger.js')), efterGen);
  tjek('V-INDST.1 knappen Indstillinger i titellinjen er et tandhjul: samme form som kittets ikon tandhjul (ikke solen med stråler)', (k => k.querySelector('path').getAttribute('d') === gen.w.Kit.ikon('tandhjul').querySelector('path').getAttribute('d') && k.querySelectorAll('circle').length === 1 && k.querySelectorAll('path').length === 1)(gen.d.querySelector('#indst-knap svg')));
  tjek('V-INDST.1 Rust er urørt: programmenuen sender stadig "indstillinger" og "om", og ruten oversætter', /INDSTILLINGER => Some\(Handling::Visning\("indstillinger"\)\)/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'programmenu.rs'), 'utf8')) && /if \(navn === 'indstillinger'\) return aabnIndst\(/.test(ui('assets/ramme.js')));
  tjek('V-INDST.1 ny kode nævner ikke kittets hjemsted, og ingen andre domæner end wi24rd.com', !/grimnir/i.test(ui('assets/visning-indstillinger.js') + ui('assets/visning-teknologi.js') + ui('assets/ramme.js')) && !/[a-z0-9-]+\.(dk|com|net|org)\b/i.test(ui('assets/visning-indstillinger.js').replace(/wi24rd\.com|wi24rd\b/gi, '')));
}

// ── V-SIGN.1: signeringen til Apple (selve scriptet prøves af npm run test:signer) ──
{
  const mac = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8')).bundle.macOS || {};
  const ent = fs.readFileSync(path.join(repo, 'src-tauri', 'Huginn-Muninn.entitlements'), 'utf8');
  tjek('V-SIGN.1 tauri.conf.json: hardened runtime, entitlements peger på filen, ingen signingIdentity, og kun .app bygges', mac.hardenedRuntime === true && mac.entitlements === 'Huginn-Muninn.entitlements' && !('signingIdentity' in mac) && mac.minimumSystemVersion === '11.0' && JSON.stringify(JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8')).bundle.targets) === '["app"]', JSON.stringify(mac));
  tjek('V-SIGN.1 entitlements: listen er tom, og get-task-allow er ikke slået til', /<plist version="1\.0">\s*<dict\/>\s*<\/plist>\s*$/.test(ent) && !/<key>/.test(ent));
  const sh = fs.readFileSync(path.join(repo, 'tools', 'signer.sh'), 'utf8'), kode = sh.replace(/^\s*#.*$/gm, '');
  tjek('V-SIGN.1 signer.sh: ingen adgangskode, intet adgangskodeflag, intet kald til security, og git hentes og pushes aldrig', !sh.includes('--' + 'pass' + 'word') && !/(^|[\s;|&(])security\s/m.test(kode) && !/git[^\n]*\b(fetch|push|pull)\b/.test(kode) && !/[a-z]{4}-[a-z]{4}-[a-z]{4}-[a-z]{4}/.test(sh));
  tjek('V-SIGN.1 signer.sh: udgivelserne ligger uden for repoet, og en mappe i repoet afvises', /UD=\$\{UD:-\$HOME\/\$FILNAVN-udgivelser\}/.test(sh) && /case "\$UD\/" in "\$ROD"\/\*\) fejl "udgivelser=\$UD ligger i repoet/.test(sh));
  tjek('V-SIGN.1 signer.sh: programmets egne navne (bundlen med mellemrum under src-tauri/target, filnavne uden)', sh.includes('APPNAVN="Huginn and Muninn"') && sh.includes('FILNAVN="Huginn-Muninn"') && sh.includes('app="$ROD/src-tauri/target/release/bundle/macos/$APPNAVN.app"') && sh.includes('STANDARD_PROFIL="ham-notary"'));
  tjek('V-SIGN.1 .gitignore: tools/signer.lokal, og package.json har test:signer', fs.readFileSync(path.join(repo, '.gitignore'), 'utf8').split('\n').includes('/tools/signer.lokal') && JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).scripts['test:signer'] === 'node tests/signer/signer.mjs');
  /* V-KONTI.1 B2: afsnittet om at verificere det hentede (Jans valg, 5a7b6e4) må nævne udgiverens identitet og Team ID, for det er det, brugeren skal
     sammenligne med. Under Byg og alle andre steder er de stadig forbudt. */
  const afsnit = (t, overskrift) => { const i = t.indexOf('\n## ' + overskrift); if (i < 0) return null; const j = t.indexOf('\n## ', i + 4); return t.slice(i, j < 0 ? t.length : j); };
  const IDENTITET = /Developer ID Application:|\([A-Z0-9]{10}\)/;
  /* V-README.2: afsnittet Byg er væk fra forsiden; de to kommandoer står nu i CONTRIBUTING.md, som forsiden peger på. */
  const readmes = [['README.md', 'Verify your download'], ['README.da.md', 'Verificér det, du har hentet']].map(([f, verificer]) => { const t = fs.readFileSync(path.join(repo, f), 'utf8'), v = afsnit(t, verificer); return { f, v, uden: v ? t.replace(v, '') : t, peger: t.includes('](CONTRIBUTING.md)') }; });
  const bidrag = fs.readFileSync(path.join(repo, 'CONTRIBUTING.md'), 'utf8');
  tjek('V-SIGN.1 de to kommandoer står i CONTRIBUTING.md uden identitet og Team ID; README på begge sprog peger dertil og nævner kun identiteten i verifikationsafsnittet', bidrag.includes('sh tools/signer.sh proeve') && bidrag.includes('npm run test:signer') && !IDENTITET.test(bidrag) && readmes.every(r => r.v && r.peger && !IDENTITET.test(r.uden)), readmes.map(r => `${r.f}: verifikation ${Boolean(r.v)}, peger på CONTRIBUTING ${r.peger}, identitet uden for verifikationen ${IDENTITET.test(r.uden)}`).join(' · '));
}

// ── Fotobogen: listen følger programmet, og et gennemløb giver et billede af hver visning uden fejl ──
{
  const visninger = new Set([...ui('index.html').matchAll(/data-visning="([^"]+)"/g)].map(m => m[1])), ider = SIDER.map(s => s.id);
  tjek('Fotobog: hver post i sider.mjs har sit eget id', ider.every(Boolean) && new Set(ider).size === SIDER.length, ider.join());
  const fIndst = SIDER.find(x => x.id === 'indstillinger'), fForb = SIDER.find(x => x.id === 'indstillinger-forbindelse');
  tjek('V-START.1 fotobog: indstillinger (popuppen bag tandhjulet) er taget fra toppen uden at åbne API Token-feltet; Forbindelse og Data har sit eget id', fIndst && JSON.stringify(fIndst.aabn) === '["#indst-knap"]' && fIndst.rod === '#indst-dialog' && !fIndst.rul && fForb && JSON.stringify(fForb.aabn) === '["#indst-knap","#skift-noegle"]' && fForb.rul, JSON.stringify([fIndst, fForb]));
  tjek('V-INDST.1 fotobog: de gamle id\'er findes stadig, og guiden (fire trin), Domæner og Om har hver sit billede', ['indstillinger', 'indstillinger-forbindelse', 'glem-dialog', 'opsaetning', 'teknologi', 'guide-1', 'guide-2', 'guide-3', 'guide-4', 'domaener-dialog', 'besked-dialog', 'om-dialog'].every(x => ider.includes(x)), ider.join());
  tjek('Fotobog: hver hash i sider.mjs starter med en visning fra index.html', SIDER.every(s => visninger.has(s.hash.split('?')[0])), SIDER.filter(s => !visninger.has(s.hash.split('?')[0])).map(s => s.id).join());
  const CHROME = [process.env.HM_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => f && fs.existsSync(f));
  if (!CHROME) console.log('SPRUNGET OVER Fotobog: Chrome findes ikke (sæt HM_CHROME)');
  else {
    const mappe = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-fotobog-'));
    const p = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'fotobog.mjs')], { encoding: 'utf8', timeout: 300000, env: { ...process.env, HM_REPO: repo, HM_FOTO_MATRIX: 'lille', HM_FOTO_UD: mappe } });
    const filer = fs.readdirSync(mappe).filter(f => f.endsWith('.png')), mf = path.join(mappe, 'manifest.json'), billeder = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')).billeder : [];
    tjek(`Fotobog: lille matrix giver exit 0, ${SIDER.length} billeder og tomt fejl i manifestet`, p.status === 0 && filer.length === SIDER.length && billeder.length === SIDER.length && billeder.every(b => !b.fejl.length), `exit ${p.status}, signal ${p.signal}, ${p.error ? p.error.code : 'ingen fejlkode'}, ${filer.length} filer: ${(p.stdout || '').slice(-400)}`);
    fs.rmSync(mappe, { recursive: true, force: true });
  }
}

// ── P6: README ──
{
  const undtagelser = /wi24rd-tokens|build-tokens|tokens\.css|API Token(?:s|et)?|Custom Token|api-tokens/g;
  for (const f of ['README.md', 'README.da.md']) {
    const rest = fs.readFileSync(path.join(repo, f), 'utf8').replace(undtagelser, '').match(/.{0,30}token.{0,20}/gi) || [];
    tjek(`P6 ${f}: ingen "token" uden for undtagelserne`, rest.length === 0, rest.join(' | '));
  }
  const da = fs.readFileSync(path.join(repo, 'README.da.md'), 'utf8'), en = fs.readFileSync(path.join(repo, 'README.md'), 'utf8');
  /* V-README.2: punkterne er flyttet fra forsiden til vejledningen, så tjekket læser kapitlet Indstillinger. */
  const vIndst = l => fs.readFileSync(path.join(repo, 'docs', 'manual', l, '50-indstillinger.md'), 'utf8');
  tjek('P6 vejledningen har Tekststørrelse og Nulstil historik og de nye valg pr. domæne (da, en), og ingen README har de gamle ord', vIndst('da').includes('**Tekststørrelse**') && vIndst('da').includes('**Nulstil historik…**') && vIndst('da').includes('Alvorligt og hold øje') && vIndst('en').includes('**Text size**') && vIndst('en').includes('**Reset history…**') && vIndst('en').includes('Serious and watch') && !/Kun ved Handl|Only for Act/.test(da + en));
}

// ── ──
{
  const LANG = '2026-11-05';
  /* Hent nu */
  const hentSvar = u => ({ ...MED_TOKEN, overblik: [], hent_nu: u, valg_hent: [], koe_status: null, siden_sidst: { vis: false, nye: [], raekker: [] }, siden_sidst_set: null });
  const hent = async (u, x = {}) => { const s = side('#overblik', { ...hentSvar(u), ...x }); await sov(60); return s; };
  const knap = s => s.d.getElementById('hent-nu'), tekst = s => s.d.getElementById('hent-status').textContent;
  let slip;
  const a1 = await hent(() => new Promise(r => { slip = r; }));
  knap(a1).click(); await sov(5);
  tjek('Hent nu: straks "Henter …": deaktiveret, spinner og aria-busy', knap(a1).disabled && knap(a1).classList.contains('henter') && knap(a1).getAttribute('aria-busy') === 'true' && knap(a1).textContent === 'Henter …' && tekst(a1) === 'Henter …', knap(a1).outerHTML.slice(0, 120));
  tjek('Hent nu: svaret læses op (aria-live)', a1.d.getElementById('hent-status').getAttribute('aria-live') === 'polite');
  a1.d.getElementById('data-hent').click(); await sov(5);
  tjek('Hent nu: Indstillinger → Data viser det samme', a1.d.getElementById('data-hent').disabled && a1.d.getElementById('data-hent-status').textContent === 'Henter …' && a1.kald.filter(k => k[0] === 'hent_nu').length === 1, a1.d.getElementById('data-hent-status').textContent);
  slip({ udfald: 'startet', faerdige: 0, i_alt: 4 }); await sov(10);
  tjek('Hent nu: en startet runde står, til køen melder', knap(a1).disabled);
  const koe = (t, x = {}) => ({ zone: null, navn: null, doegn_faerdige: 1, doegn_i_alt: 2, zoner_faerdige: 4, zoner_i_alt: 4, zoner_fejl: 0, zoner_opdateret: 0, tilstand: t, ...x });
  a1.emit('hentekoe', koe('faerdig', { zoner_opdateret: 3 })); await sov(5);
  tjek('Hent nu: en gammel "færdig" før runden tæller ikke', knap(a1).disabled);
  a1.emit('hentekoe', koe('henter')); await sov(5);
  a1.emit('hentekoe', koe('faerdig', { zoner_opdateret: 3 })); await sov(5);
  tjek('Hent nu: "Hentet kl. … — N domæner opdateret"', /^Hentet kl\. \d\d\.\d\d — 3 domæner opdateret$/.test(tekst(a1)) && !knap(a1).disabled && knap(a1).textContent === 'Hent nu' && !knap(a1).hasAttribute('aria-busy'), tekst(a1));
  const a2 = await hent({ udfald: 'intet_at_hente', faerdige: 0, i_alt: 0 }, { overblik: [{ ...OVERBLIK[0], sidst_hentet: '2026-11-06T08:52:00Z' }] });
  knap(a2).click(); await sov(10);
  tjek('Hent nu: "Alt er hentet — intet nyt siden kl. …"', /^Alt er hentet — intet nyt siden kl\. \d\d\.52$/.test(tekst(a2)) && !knap(a2).disabled, tekst(a2));
  const a3 = await hent({ udfald: 'koerer_allerede', faerdige: 2, i_alt: 4 });
  knap(a3).click(); await sov(10);
  tjek('Hent nu: "Henter allerede (2 af 4) …"', tekst(a3) === 'Henter allerede (2 af 4) …' && !knap(a3).disabled, tekst(a3));
  const a4 = await hent(() => { throw { kode: 'lager' }; });
  knap(a4).click(); await sov(10);
  tjek('Hent nu: en fejl i klarsprog', tekst(a4) === 'Kunne ikke hente: Den lokale database kunne ikke bruges.' && !knap(a4).disabled && a4.d.getElementById('hent-status').classList.contains('roed'), tekst(a4));
  await sov(4300);
  tjek('Hent nu: fejlen står, og "Alt er hentet" forsvinder efter 4 sekunder', tekst(a4).startsWith('Kunne ikke hente') && tekst(a2) === '', tekst(a2));
  const a5 = await hent({ udfald: 'startet', faerdige: 0, i_alt: 4 });
  knap(a5).click(); await sov(10);
  a5.emit('hentekoe', koe('fejl', { fejl: { kode: 'forbindelse' } })); await sov(5);
  tjek('Hent nu: køen fejler undervejs', tekst(a5).startsWith('Kunne ikke hente: ') && !knap(a5).disabled, tekst(a5));
  const a6 = await hent({ udfald: 'intet_at_hente', faerdige: 0, i_alt: 0 }, {});
  a6.emit('hent_nu'); await sov(10);
  tjek('Hent nu: ⌘R går samme vej (hændelsen hent_nu)', a6.kald.some(k => k[0] === 'hent_nu') && tekst(a6) === 'Alt er hentet.', tekst(a6));
  const a7 = side('#overblik', { ...hentSvar({ udfald: 'intet_at_hente', faerdige: 0, i_alt: 0 }) }, 'en'); await sov(60);
  knap(a7).click(); await sov(10);
  tjek('Hent nu engelsk', tekst(a7) === 'All fetched.', tekst(a7));

  /* Blokken står altid */
  const L0 = { ...LOGIN_UD, stier: [], raekker: [] };
  const l1 = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS, login: L0 })), l2 = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS, login: { ...LOGIN_UD, laek_andet: [{ v: 'lookup_timeout', n: 3 }, { v: 'ukendt', n: 1 }] } })), l3 = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS, login: { ...L0, laek_dage: 0 } }));
  await sov(120);
  const rodL = x => x.d.getElementById('login-rod').textContent;
  tjek('Lækkede kodeord: blokken står også uden slåede-til stier', rodL(l1).includes('Kodeord fra kendte læk: ingen forsøg i perioden.') && rodL(l1).includes('Ingen login-stier er slået til') && rodL(l1).includes('Cloudflare sammenligner kodeordet'), rodL(l1).slice(0, 200));
  tjek('Lækkede kodeord: siger, at det er slået til på Free, og hvor på en betalt plan', rodL(l1).includes('slået til som standard på Free-planen') && rodL(l1).includes('Security → Settings'));
  tjek('Lækkede kodeord: med stier', rodL(l2).includes('ingen forsøg i perioden'));
  tjek('Lækkede kodeord: en ukendt værdi står rå, så den kan slås op', rodL(l2).includes('ukendt: lookup_timeout (3)') && rodL(l2).includes('Uden svar fra tjekket: 1.'), rodL(l2).slice(0, 400));
  tjek('Lækkede kodeord: ikke hentet endnu siger det', rodL(l3).includes('Tjekket er ikke hentet for perioden endnu.'));

  /* Årstal */
  const SP = side('#overblik', DYK()).w.hmSprog;
  await sov(40);
  tjek('Årstal: et andet år står med året', SP.datoLang('2025-11-07') === '7. november 2025' && SP.datoLang(`${new Date(urNu()).getUTCFullYear()}-11-07`) === '7. november', SP.datoLang('2025-11-07'));
  tjek('Årstal: to datoer over et årsskifte har begge året', SP.datoPar('2025-11-12', `${new Date(urNu()).getUTCFullYear()}-11-05`).join(' – ') === `12. november 2025 – 5. november ${new Date(urNu()).getUTCFullYear()}`, SP.datoPar('2025-11-12', '2026-11-05').join());
  tjek('Årstal: i samme år uden', SP.datoPar('2026-10-12', '2026-11-05').join(' – ') === '12. oktober – 5. november');
  const dy = side('#dyk?' + dykQ({ fra: '2025-11-12', til: '2026-11-05' }), DYK({ dyk: dykSvar({ sum: 5, periode: { ...dykSvar().periode, fra: '2025-11-12', til: '2026-11-05', dage: 359, med: 359 } }) }));
  await sov(120);
  const rodD = dy.d.getElementById('vagt').textContent, chipD = dy.d.getElementById('dyk-filtre').textContent;
  tjek('Årstal: flise og chip over årsskiftet', rodD.includes('12. november 2025 – 5. november 2026') && chipD.includes('12. nov. 2025 – 5. nov. 2026'), rodD.slice(0, 200) + chipD);
  const dataS = x => side('#indstillinger', DYK({ data_status: { bytes: 1, nulstil: { sikkerhed: null, trafik: null }, domaener: 2, ...x }, autostart_hent: true, domaener_hent: [] }));
  const i1 = dataS({ trafik_fra: '2025-11-07', sikkerhed_fra: '2026-10-04', foerste: '2025-11-07', sidste: '2026-11-06' }), i2 = dataS({ trafik_fra: null, sikkerhed_fra: '2026-10-04', foerste: '2026-10-04', sidste: '2026-11-06' });
  await sov(120);
  tjek('Årstal: Indstillinger med år, og Historik er hele spændet', i1.d.getElementById('data-kilder').textContent === 'Trafik fra 7. nov. 2025 · sikkerhedshændelser fra 4. okt. 2026' && i1.d.getElementById('data-historik').textContent === '7. nov. 2025 – 6. nov. 2026' && i1.d.getElementById('data-aeldste').textContent === '7. nov. 2025', i1.d.getElementById('data-kilder').textContent);
  tjek('Årstal: mangler årstal: "Trafiktal hentes …"', i2.d.getElementById('data-kilder').textContent === 'Trafiktal hentes … · sikkerhedshændelser fra 4. okt. 2026', i2.d.getElementById('data-kilder').textContent);

  /* Del B: kvoten i Indstillinger */
  const q1 = dataS({ kvote: { kald: 1201, minutter: 5, brugt: 42 } }), q2 = dataS({ kvote: null });
  await sov(120);
  tjek('Del B: kvoten står, når Cloudflare har meldt den', q1.d.getElementById('data-kvote').textContent === 'Cloudflare tillader 1.201 kald pr. 5 minutter; Huginn brugte 42 i sidste runde.' && !q1.d.getElementById('data-kvote-raekke').hidden, q1.d.getElementById('data-kvote').textContent);
  tjek('Del B: uden headere står rækken ikke', q2.d.getElementById('data-kvote-raekke').hidden);

  /* Ét mål */
  const R7 = raekke('z1', 'wi24rd.com', 'gul', { i_gaar: 12, hele7: 30, hele30: 90, angreb_i_gaar: 15, angreb_snit: 2, angreb_fordeling: { blokeret: 15 }, angreb_i_gaar_top: [{ navn: 'React RCE (CVE-2025-55182)', n: 15, egen: false, tek: 'react', regler: [] }], ikke_brugt: [{ tek: 'wordpress', n: 9 }, { tek: 'react', n: 6 }], tek_spoerg: 'php', angreb_status: 'gul', trafik: { dag: LANG, n: 300, median: 3, stoppet: 200 }, moenster: { slags: 'maalrettet', dag: LANG, netvaerk: 'X', procent: 75, verden: true, foreloebig: false, tek: null }, sidst_hentet: NU_ISO });
  const ov = side('#overblik', DYK({ overblik: [R7] }));
  await sov(120);
  const nyTr = () => ov.d.querySelector('tr[data-zone="z1"]'), til = () => ov.w.location.hash;
  const klikPaa = async find => { ov.w.location.hash = '#overblik'; await sov(30); find(nyTr()).dispatchEvent(new ov.w.MouseEvent('click', { bubbles: true, cancelable: true })); await sov(30); return til(); };
  const ANGREB = '#vaernet?zone=z1&navn=wi24rd.com';
  for (const [navn, find] of [['domænet', t => t.querySelector('th')], ['status', t => t.querySelector('.chip')], ['mærket "Ligner"', t => t.querySelector('.moenster-maerke')], ['Hvorfor-teksten', t => t.querySelector('.hv-tekst')], ['tom plads', t => t.querySelector('.chev')]]) {
    tjek(`Ét klikmål: et klik på ${navn} åbner Angreb`, await klikPaa(find) === ANGREB, til());
  }
  tjek('Ét klikmål: mærket og chippen i rækken er ikke knapper', !nyTr().querySelector('td.st button'));
  tjek('Ét klikmål: tal går til dyk', (await klikPaa(x => x.querySelector('.tal-knap'))).startsWith('#vaernet?'), til());
  tjek('Ét klikmål: "som du ikke bruger" går til #teknologi', (await klikPaa(x => x.querySelector('.hv-tek'))).startsWith('#teknologi?zone=z1'), til());
  tjek('Ét klikmål: "Bruger du ikke …?" går til #teknologi', (await klikPaa(x => x.querySelector('.hv-spoerg'))).startsWith('#teknologi?zone=z1'), til());
  tjek('Ét klikmål: mærket trafik går til trafik-dyk', (await klikPaa(x => x.querySelector('.trafik-maerke'))).includes('trafik=1'), til());
  await klikPaa(x => x.querySelector('.hv-guide'));
  tjek('Ét klikmål: "Hvad gør jeg?" åbner guiden og ikke Angreb', til() === '#overblik' && !ov.d.getElementById('hjaelp').hidden, til());
  ov.w.hmRamme.hjaelp(false);
  const ht = nyTr().querySelector('.hv-tekst').textContent;
  tjek('Hvorfor-tekst: tegnsætning og flere teknologier i én sætning', ht.includes('15 angreb på WordPress og React, som du ikke bruger — ufarlige for dig.') && !/,som|bruger—/.test(ht), ht);
  const css = ui('assets/vagt.css') + ui('assets/app.css');
  tjek('Ét klikmål: reglen for små links er kun på .link', /\.link\[data-dyk\]:hover/.test(css) && !/(^|[\s,])button\[data-dyk\]:hover/m.test(css));
  tjek('Hvorfor-tekst: linket står inline', /\.hv-tek \{ display: inline;/.test(css));
  const rust = fs.readFileSync(path.join(repo, 'src-tauri/src/notify.rs'), 'utf8');
  tjek('Hvorfor-tekst: Rust samler også sætningen', rust.includes('Flere teknologier står i én sætning'));

  /* #teknologi */
  const SIDE = () => ({ domaener: [{ zone: 'z1', navn: 'wi24rd.com', valg: { react: ['bruger_ikke', false], php: ['bruger', true] }, antal: { react: 204, wordpress: 5 } }, { zone: 'z2', navn: 'b.wi24rd.com', valg: {}, antal: { wordpress: 1 } }], katalog: [
    { tek: 'magento', navn: 'Magento', gruppe: 'cms', angreb: 0, set: false, vis: false, ny: false }, { tek: 'php', navn: 'PHP', gruppe: 'server', angreb: 0, set: false, vis: true, ny: false }, { tek: 'react', navn: 'React', gruppe: 'ramme', angreb: 204, set: true, vis: true, ny: false }, { tek: 'wordpress', navn: 'WordPress', gruppe: 'cms', angreb: 6, set: true, vis: true, ny: true }, { tek: 'yeti platform', navn: 'Yeti Platform', gruppe: 'andet', angreb: 0, set: false, vis: false, ny: false }] });
  const TS = x => DYK({ teknologi_side: SIDE(), teknologi_saet: null, teknologi_vis_saet: null, teknologi_kolonne: null, teknologi_nulstil: null, teknologi_alle: 1, teknologi_tilfoej: 'min butik', ...x });
  const t = side('#teknologi?zone=z2&navn=b.wi24rd.com', TS(), 'da', 'windows', w => { w.HTMLElement.prototype.scrollIntoView = function () { w.__rul = this.dataset.zone; }; });
  await sov(120);
  const { d } = t, rkT = () => [...d.querySelectorAll('.tek-gitter tbody tr')], hd = () => [...d.querySelectorAll('.tek-gitter thead th')].map(x => x.querySelector('.tek-kol')?.textContent || x.textContent);
  tjek('Teknologi: rækker = valgte domæner, kolonner = "Vis i tabellen"', hd().join() === 'Domæne,PHP,React,WordPress' && rkT().map(x => x.dataset.zone).join() === 'z1,z2', hd().join());
  const cel = (r, k) => rkT()[r].cells[k], grp = c => c.querySelector('[role="radiogroup"]');
  tjek('Teknologi: en radiogruppe pr. celle med aria-label "domæne, teknologi"', grp(cel(0, 2)).getAttribute('aria-label') === 'wi24rd.com, React' && grp(cel(0, 2)).querySelectorAll('input[type="radio"]').length === 3 && cel(0, 2).querySelector('input:checked').value === 'bruger_ikke', grp(cel(0, 2)).outerHTML.slice(0, 120));
  tjek('Teknologi: tegnene ✓ ✕ ? med navn til skærmlæsere', [...grp(cel(0, 2)).querySelectorAll('label')].map(l => l.textContent).join('') === '✓✕?' && [...grp(cel(0, 2)).querySelectorAll('input')].map(i => i.getAttribute('aria-label')).join() === 'Bruger,Bruger ikke,Ved ikke');
  tjek('Teknologi: ikke-set er lysere, men kan sættes', cel(1, 2).classList.contains('tek-ikke-set') && !cel(0, 2).classList.contains('tek-ikke-set') && !cel(1, 2).querySelector('input').disabled);
  const nq = new URLSearchParams(cel(0, 2).querySelector('.tek-n')?.dataset.dyk || '');
  tjek('Teknologi: antallet åbner dyk for domænet og teknologien', cel(0, 2).querySelector('.tek-n')?.textContent === '204' && nq.get('zone') === 'z1' && nq.get('teknologi') === 'react' && nq.get('slags') === 'angreb' && cel(0, 2).querySelector('.tek-n')?.getAttribute('aria-label') === '204 angreb på React på wi24rd.com: åbn dem', [...nq].join());
  tjek('Teknologi: Giv mig besked kun ved Bruger', cel(0, 1).querySelector('input[type="checkbox"]').checked && !cel(0, 2).querySelector('input[type="checkbox"]'));
  tjek('Dit sites teknologi: domænet i fokus', d.activeElement.closest('tr')?.dataset.zone === 'z2' && t.w.__rul === 'z2' && rkT()[1].classList.contains('tek-fokus'), d.activeElement.outerHTML.slice(0, 100));
  const tabStop = () => [...d.querySelectorAll('.tek-radio input')].filter(i => i.tabIndex === 0);
  tjek('Teknologi, tastatur: tabellen er ét Tab-stop', tabStop().length === 1, tabStop().length);
  const tryk = (key, x = {}) => d.activeElement.dispatchEvent(new t.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...x }));
  tryk('ArrowRight');
  tjek('Teknologi, tastatur: pil højre flytter mellem celler, uden at ændre valg', d.activeElement.closest('td') === cel(1, 2) && tabStop().length === 1 && !t.kald.some(k => k[0] === 'teknologi_saet'));
  tryk('ArrowUp');
  tjek('Teknologi, tastatur: pil op', d.activeElement.closest('td') === cel(0, 2));
  tryk('ArrowDown'); tryk('ArrowRight'); tryk('ArrowRight');
  tjek('Teknologi, tastatur: ved kanten sker der intet', d.activeElement.closest('td') === cel(1, 3));
  tryk(' '); await sov(40);
  const sidst = () => t.kald.filter(k => k[0] === 'teknologi_saet').at(-1)?.[1];
  tjek('Teknologi: mellemrum skifter valg og gemmer', JSON.stringify(sidst()) === '{"zone":"z2","tek":"wordpress","valg":"bruger","besked":false}' && d.activeElement.closest('td')?.dataset.tek === 'wordpress' && t.kald.some(k => k[0] === 'overblik'), JSON.stringify(sidst()));
  tryk('Enter'); tryk('ArrowRight'); await sov(40);
  tjek('Teknologi: Enter går ind i gruppen, og piletasterne vælger', sidst().valg === 'bruger_ikke' && d.getElementById('tek-side-status').textContent !== '', JSON.stringify(sidst()));
  tryk('ArrowRight'); await sov(40);
  tjek('Teknologi: piletasterne bliver ved med at vælge, selv om cellen tegnes om', sidst().valg === 'ved_ikke' && d.activeElement.closest('td')?.dataset.tek === 'wordpress', JSON.stringify(sidst()));
  tryk('Escape'); tryk('ArrowLeft');
  tjek('Teknologi: Esc går tilbage til tabellen', d.activeElement.closest('td')?.dataset.tek === 'react', d.activeElement.outerHTML.slice(0, 90));
  const kolKnap = (i, n) => d.querySelectorAll('.tek-gitter thead th')[i].querySelectorAll('button')[n];
  kolKnap(2, 0).click(); kolKnap(2, 1).click(); await sov(40);
  tjek('Teknologi: "Bruger ikke på alle"', JSON.stringify(t.kald.filter(k => k[0] === 'teknologi_kolonne').at(-1)[1]) === '{"tek":"react","valg":"bruger_ikke"}');
  kolKnap(2, 0).click(); kolKnap(2, 2).click(); await sov(40);
  tjek('Kolonnemenu: efter handlingen står fokus på kolonnens knap', d.activeElement.classList.contains('tek-kol-knap') && d.activeElement.dataset.tek === 'react', d.activeElement.outerHTML.slice(0, 90));
  tjek('Teknologi: "Nulstil kolonnen"', JSON.stringify(t.kald.filter(k => k[0] === 'teknologi_kolonne').at(-1)[1]) === '{"tek":"react","valg":"ved_ikke"}');
  rkT()[0].querySelector('.tek-rk-knap').click();
  rkT()[0].querySelector('.tek-kol-menu button').click(); await sov(20);
  d.getElementById('bekraeft-ja').click(); await sov(40);
  tjek('Teknologi: "Nulstil domænet" spørger og nulstiller kun domænet', JSON.stringify(t.kald.filter(k => k[0] === 'teknologi_nulstil').at(-1)[1]) === '{"zone":"z1"}');
  const soeg = d.querySelector('.tek-soeg input');
  soeg.value = 'word'; soeg.dispatchEvent(new t.w.Event('input', { bubbles: true })); await sov(10);
  tjek('Teknologi: søgefeltet filtrerer kolonnerne', hd().join() === 'Domæne,WordPress', hd().join());
  soeg.value = 'zzz'; soeg.dispatchEvent(new t.w.Event('input', { bubbles: true })); await sov(10);
  tjek('Teknologi: ingen træf siger det', d.getElementById('teknologi-rod').textContent.includes('Ingen teknologi passer til søgningen.'));
  soeg.value = ''; soeg.dispatchEvent(new t.w.Event('input', { bubbles: true })); await sov(10);
  const nyL = d.querySelector('.tek-ny');
  tjek('Alle teknologier: diskret linje om en ny teknologi', nyL.textContent.startsWith('Ny teknologi set: WordPress — vis i tabellen?'), nyL.textContent);
  nyL.querySelectorAll('button')[1].click(); await sov(40);
  tjek('Alle teknologier: "Nej" skjuler den i tabellen', JSON.stringify(t.kald.filter(k => k[0] === 'teknologi_vis_saet').at(-1)[1]) === '{"tek":"wordpress","vis":false}');
  const a = side('#teknologi?fane=alle', TS());
  await sov(120);
  const ad = a.d, grupper = () => [...ad.querySelectorAll('.tek-gruppe h2')].map(x => x.textContent);
  tjek('Alle teknologier: fanen "Alle teknologier" er grupperet', grupper().join() === 'CMS,Webrammeværk,Server og sprog,Andet', grupper().join());
  tjek('Alle teknologier: kun synlige er afkrydset', ad.querySelector('[data-tek="magento"] input').checked === false && ad.querySelector('[data-tek="react"] input').checked === true);
  const rq = new URLSearchParams(ad.querySelector('[data-tek="react"] [data-dyk]').dataset.dyk);
  tjek('Alle teknologier: antal angreb på kontoen åbner det samlede dyk', ad.querySelector('[data-tek="react"] [data-dyk]').textContent === '204 angreb på kontoen' && rq.get('samlet') === '1' && rq.get('teknologi') === 'react' && ad.querySelector('[data-tek="magento"]').textContent.includes('Ikke set'), [...rq].join());
  const vb = ad.querySelector('[data-tek="react"] input');
  vb.checked = false; vb.dispatchEvent(new a.w.Event('change', { bubbles: true })); await sov(40);
  tjek('Alle teknologier: skjul i tabellen er ét kald og intet valg', JSON.stringify(a.kald.filter(k => k[0] === 'teknologi_vis_saet').at(-1)[1]) === '{"tek":"react","vis":false}' && !a.kald.some(k => k[0] === 'teknologi_saet' || k[0] === 'teknologi_kolonne'));
  ad.querySelector('[data-tek="magento"] .tek-lille').click(); await sov(40);
  tjek('Alle teknologier: "Bruger ikke på alle" før første angreb', JSON.stringify(a.kald.filter(k => k[0] === 'teknologi_kolonne').at(-1)[1]) === '{"tek":"magento","valg":"bruger_ikke"}');
  const fm = ad.querySelector('form.login-egen'), felt = fm.querySelector('input');
  tjek('Teknologinavne: "Tilføj teknologi" foreslår kendte navne', ad.querySelector('#tek-navne').querySelectorAll('option').length === 5 && felt.getAttribute('list') === 'tek-navne');
  felt.value = ' Min Butik '; fm.dispatchEvent(new a.w.Event('submit', { bubbles: true, cancelable: true })); await sov(50);
  tjek('Teknologinavne: fri tekst tilføjes', a.kald.filter(k => k[0] === 'teknologi_tilfoej').at(-1)[1].navn === 'Min Butik' && ad.getElementById('tek-side-status').textContent === 'Min Butik er tilføjet.', ad.getElementById('tek-side-status').textContent);
  const af = side('#teknologi?fane=alle', TS({ teknologi_tilfoej: () => { throw { kode: 'ugyldigt_filter' }; } }));
  await sov(120);
  const fm2 = af.d.querySelector('form.login-egen');
  fm2.querySelector('input').value = 'generic rules'; fm2.dispatchEvent(new af.w.Event('submit', { bubbles: true, cancelable: true })); await sov(40);
  tjek('Teknologinavne: et navn, der ikke kan bruges, siger hvorfor', af.d.getElementById('tek-side-status').textContent.startsWith('Navnet kan ikke bruges.'), af.d.getElementById('tek-side-status').textContent);
  tjek('Teknologi: fanen Angreb er den aktuelle, båndet har Hent nu, Tilbage til Angreb og Nulstil for alle domæner, og vinduet har en titel', a.d.querySelector('#vis-vaernet').getAttribute('aria-current') === 'page' && [...a.d.querySelectorAll('#baand .grupper > .grp')].filter(g => !g.hidden).map(g => g.querySelector('.cap').textContent).join() === 'Data,Teknologi' && a.d.getElementById('tek-tilbage').textContent === 'Tilbage til Angreb' && a.d.title.startsWith('Teknologi pr. domæne'), a.d.title);
  {
    let valg = true;
    const SIDE2 = () => { const x = SIDE(); if (!valg) x.domaener.forEach(dm => { dm.valg = {}; }); return x; };
    const na = side('#teknologi', TS({ teknologi_side: () => SIDE2(), teknologi_nulstil: () => { valg = false; return null; } }));
    await sov(120);
    const knap = na.d.getElementById('tek-nulstil-alle'), nulKald = () => na.kald.filter(k => k[0] === 'teknologi_nulstil');
    knap.click(); await sov(10);
    tjek('Nulstil teknologi: Nulstil for alle (båndet på Teknologi) spørger først', knap.textContent === 'Nulstil for alle domæner' && knap.getAttribute('aria-disabled') !== 'true' && na.d.getElementById('bekraeft-dialog').hasAttribute('open') && !nulKald().length);
    na.d.getElementById('bekraeft-nej').click(); await sov(20);
    tjek('Nulstil teknologi: Annullér nulstiller intet', !nulKald().length && !na.d.getElementById('bekraeft-dialog').hasAttribute('open'));
    knap.click(); await sov(10); na.d.getElementById('bekraeft-ja').click(); await sov(80);
    tjek('Nulstil teknologi: alle domæner, beskeden står, og knappen slås fra, når der ikke er flere valg', JSON.stringify(nulKald().at(-1)) === '["teknologi_nulstil",{"zone":null}]' && na.d.getElementById('tek-side-status').textContent === 'Teknologi-valgene er nulstillet.' && knap.getAttribute('aria-disabled') === 'true', JSON.stringify(nulKald().at(-1)) + ' ' + na.d.getElementById('tek-side-status').textContent);
    na.d.getElementById('tek-tilbage').click(); await sov(60);
    tjek('Teknologi: Tilbage til Angreb åbner Angreb', synlige(na.d).join() === 'vaernet' && na.w.location.hash.startsWith('#vaernet'), na.w.location.hash);
  }
  tjek('Teknologi: de nye kommandoer er tilladt', ['teknologi_side', 'teknologi_vis_saet', 'teknologi_kolonne', 'teknologi_tilfoej'].every(tilladt));
  const tom = side('#teknologi', TS({ teknologi_side: { domaener: [], katalog: [] } }));
  await sov(120);
  tjek('Teknologi: intet valgt: velkomsten', !tom.d.querySelector('.tek-gitter') && tom.d.getElementById('teknologi-rod').textContent.length > 0);
  const eng = side('#teknologi', TS(), 'en');
  await sov(120);
  tjek('Teknologi engelsk', eng.d.getElementById('teknologi-rod').textContent.includes('✓ Uses · ✕ Does not use · ? Don’t know') && eng.d.querySelector('.tek-gitter thead .tek-lille').textContent === 'Not used anywhere', eng.d.querySelector('.tek-gitter thead').textContent.slice(0, 80));

  /* "Hvad angrebene var rettet mod" */
  const RM = [{ tek: 'react', n: 1800, valg: 'bruger_ikke' }, { tek: 'wordpress', n: 40, valg: 'bruger' }, { tek: 'magento', n: 7, valg: 'ved_ikke' }, { tek: 'andet', n: 3, valg: 'ved_ikke' }];
  const V4 = vaernUd(), RV = x => DYK({ vaern_cache: V4, vaern_oversigt: V4, koe_prioritet: null, teknologi_hent: { linjer: [], generiske: [] }, dyk: dykSvar({ sum: 1879, rettet_mod: RM }), ...x });
  const rv = side('#vaernet?zone=z1&navn=wi24rd.com', RV()), rs = side('#vaernet?samlet=1', RV({ vaern_samlet_cache: { vaern: V4, valgte: [{ id: 'z1', navn: 'a', med_tal: true }], domaener: 1, med_tal: 1 } }));
  await sov(160);
  const lj = x => [...x.d.querySelectorAll('.rettet-linje')];
  tjek('Rettet mod: alle teknologier står i Angreb, sorteret efter antal', lj(rv).map(l => l.querySelector('.rettet-navn').textContent).join() === 'React,WordPress,Magento,Andet' && rv.d.querySelector('.rettet-linje').closest('section').querySelector('h2').textContent === 'Hvad angrebene var rettet mod', lj(rv).map(l => l.textContent).join('|'));
  tjek('Rettet mod: følger perioden på siden', (k => k && k[1].periode === 'd7' && k[1].omfang.zone === 'z1')(rv.kald.find(x => x[0] === 'dyk')));
  tjek('Rettet mod: "Bruger ikke" står gråt med "ufarligt for dig", men står der', lj(rv)[0].classList.contains('rettet-ikke') && lj(rv)[0].textContent.includes('ufarligt for dig') && lj(rv)[0].textContent.includes('Bruger ikke'), lj(rv)[0].textContent);
  tjek('Rettet mod: valget er et mærke', lj(rv)[1].querySelector('.tek-maerke').textContent === 'Bruger' && lj(rv)[2].querySelector('.tek-maerke').textContent === 'Ved ikke' && !lj(rv)[3].querySelector('.tek-maerke'));
  const rq2 = new URLSearchParams(lj(rv)[0].querySelector('.rettet-n').dataset.dyk);
  tjek('Rettet mod: antallet åbner dyk', lj(rv)[0].querySelector('.rettet-n').textContent === '1.800' && rq2.get('teknologi') === 'react' && rq2.get('slags') === 'angreb' && rq2.get('zone') === 'z1', [...rq2].join());
  tjek('Rettet mod: står også samlet', lj(rs).length === 4 && rs.kald.find(x => x[0] === 'dyk')[1].omfang.zoner.length > 0 && new URLSearchParams(lj(rs)[0].querySelector('.rettet-n').dataset.dyk).get('samlet') === '1');
  const dr = side('#dyk?' + dykQ({}), RV({ teknologi_hent: { linjer: [{ tek: 'php', angreb30: 1, forsoeg30: 0, foerst: '2026-10-05', sidst: '2026-11-02', valg: 'bruger', besked: false, forslag: false }], generiske: [] } })), dq = side('#dyk?' + dykQ({ teknologi: 'react' }), RV());
  await sov(160);
  const rodR = dr.d.getElementById('vagt');
  tjek('Dit sites teknologi: dyk for ét domæne har chips og "Ret teknologier"', rodR.querySelector('.tek-chip')?.textContent === 'Bruger: PHP' && rodR.querySelector('.tek-ret')?.dataset.gaa === 'teknologi?zone=z1&navn=wi24rd.com', rodR.textContent.slice(0, 160));
  tjek('Rettet mod: dyk har listen, og tallet lægger et filter på', lj(dr).length === 4 && new URLSearchParams(lj(dr)[2].querySelector('.rettet-n').dataset.dyk).get('teknologi') === 'magento');
  tjek('Rettet mod: ikke, når udsnittet allerede er én teknologi', !lj(dq).length);

  // ── ──
  {
  /* `none` er ikke et læk, og linjen siger det med almindelige ord. */
  const LN = { ...LOGIN_UD, laek_andet: [{ v: 'none', n: 1234 }, { v: 'ukendt', n: 3 }, { v: 'username_leaked', n: 2 }] };
  const n1 = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS, login: LN })), n2 = side('#login?zone=z1&navn=wi24rd.com', DYK({ ...VIS, login: LN }), 'en');
  await sov(120);
  const rodN = x => x.d.getElementById('login-rod').textContent;
  tjek('none: linjen siger, at det ikke er et login-forsøg, med tallet', rodN(n1).includes('Ikke et login-forsøg (intet kodeord sendt): 1.234') && !rodN(n1).includes('ifølge Cloudflare') && !rodN(n1).includes('»none«'), rodN(n1).slice(0, 300));
  tjek('none: tom værdi har sin egen linje', rodN(n1).includes('Uden svar fra tjekket: 3.'));
  tjek('none: aldrig "ukendt: none", og linjen kalder det ikke et læk', !rodN(n1).includes('ukendt: none') && !rodN(n1).includes('(1.234)') && !/læk/i.test(n1.d.querySelector('.login-laek-none').textContent));
  tjek('none: de andre svar står stadig', rodN(n1).includes('Andre svar fra tjekket: kun brugernavnet stod i et læk (2).'));
  tjek('none: "none" tæller ikke i læk-tallet', rodN(n1).includes('Kodeord fra kendte læk: ingen forsøg i perioden.') && !n1.d.querySelector('.login-laek-linje'));
  tjek('none: engelsk', rodN(n2).includes('Not a login attempt (no password sent): 1,234') && rodN(n2).includes('No answer from the check: 3.'));

  /* Ét Tab-stop pr. kolonne. */
  const m1 = side('#teknologi', TS());
  await sov(120);
  const kol = i => m1.d.querySelectorAll('.tek-gitter thead th')[i], stop = th => [...th.querySelectorAll('button')].filter(b => !b.closest('[hidden]'));
  tjek('Kolonnemenu: ét Tab-stop pr. kolonne', [1, 2, 3].every(i => stop(kol(i)).length === 1), [1, 2, 3].map(i => stop(kol(i)).length).join());
  const mk = kol(2).querySelector('.tek-kol-knap');
  tjek('Kolonnemenu: knappen siger hvilken kolonne, og at den er lukket', mk.textContent === '⋯' && mk.getAttribute('aria-label') === 'Handlinger for React' && mk.getAttribute('aria-expanded') === 'false');
  mk.click();
  tjek('Kolonnemenu: åben viser handlingerne, og fokus står på den første', stop(kol(2)).length === 3 && mk.getAttribute('aria-expanded') === 'true' && m1.d.activeElement === stop(kol(2))[1], m1.d.activeElement.outerHTML.slice(0, 80));
  kol(3).querySelector('.tek-kol-knap').click();
  tjek('Kolonnemenu: kun én er åben ad gangen', stop(kol(2)).length === 1 && stop(kol(3)).length === 3 && mk.getAttribute('aria-expanded') === 'false');
  m1.d.activeElement.dispatchEvent(new m1.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  tjek('Kolonnemenu: Esc lukker og giver fokus tilbage', stop(kol(3)).length === 1 && m1.d.activeElement === kol(3).querySelector('.tek-kol-knap'));
  tjek('Kolonnemenu: ingen handling kaldes af at åbne', !m1.kald.some(k => k[0] === 'teknologi_kolonne'));
  const tast = (x, key) => x.d.activeElement.dispatchEvent(new x.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  kol(1).querySelector('.tek-kol-knap').click();
  const kolK = stop(kol(1));
  tast(m1, 'ArrowDown');
  tjek('Kolonnemenu: pil ned flytter til næste handling', m1.d.activeElement === kolK[2], m1.d.activeElement.outerHTML.slice(0, 80));
  tast(m1, 'Escape');

  /* Ét Tab-stop pr. domæne. */
  const rk = i => m1.d.querySelectorAll('.tek-gitter tbody th')[i];
  tjek('Domænemenu: ét Tab-stop pr. domæne', [...m1.d.querySelectorAll('.tek-gitter tbody th')].every(th => stop(th).length === 1 && !th.querySelector('a[href], [tabindex="0"]')), [...m1.d.querySelectorAll('.tek-gitter tbody th')].map(th => stop(th).length).join());
  const rm = rk(0).querySelector('.tek-rk-knap'), navn0 = rk(0).querySelector('.domaene').textContent;
  tjek('Domænemenu: knappen siger hvilket domæne, og at den er lukket', rm.textContent === '⋯' && rm.getAttribute('aria-label') === `Handlinger for ${navn0}` && rm.getAttribute('aria-expanded') === 'false', rm.outerHTML.slice(0, 120));
  rm.click();
  const rkK = stop(rk(0));
  tjek('Domænemenu: åben viser handlingerne, og fokus står på den første', rkK.length === 3 && rm.getAttribute('aria-expanded') === 'true' && m1.d.activeElement === rkK[1], m1.d.activeElement.outerHTML.slice(0, 80));
  tast(m1, 'ArrowDown');
  tjek('Domænemenu: pil ned flytter', m1.d.activeElement === rkK[2]);
  tast(m1, 'ArrowDown');
  tjek('Domænemenu: pil ned går rundt', m1.d.activeElement === rkK[1]);
  tast(m1, 'ArrowUp');
  tjek('Domænemenu: pil op går rundt', m1.d.activeElement === rkK[2]);
  rm.focus(); tast(m1, 'ArrowUp');
  tjek('Domænemenu: pil op fra knappen går til den sidste handling', m1.d.activeElement === rkK[2], m1.d.activeElement.outerHTML.slice(0, 80));
  rm.focus(); tast(m1, 'ArrowDown');
  tjek('Domænemenu: pil ned fra knappen går til den første handling', m1.d.activeElement === rkK[1], m1.d.activeElement.outerHTML.slice(0, 80));
  rk(1)?.querySelector('.tek-rk-knap').click();
  tjek('Domænemenu: kun én er åben ad gangen, også sammen med kolonnerne', stop(rk(0)).length === 1 && stop(rk(1)).length === 3);
  tast(m1, 'Escape');
  tjek('Domænemenu: Esc lukker og giver fokus tilbage', stop(rk(1)).length === 1 && m1.d.activeElement === rk(1).querySelector('.tek-rk-knap'));
  tjek('Domænemenu: ingen handling kaldes af at åbne', !m1.kald.some(k => ['teknologi_nulstil', 'teknologi_alle'].includes(k[0])));
  rk(0).querySelector('.tek-rk-knap').click();
  stop(rk(0))[2].click(); await sov(60);
  tjek('Domænemenu: "Brug på alle domæner" kører, og fokus står på domænets knap', m1.kald.some(k => k[0] === 'teknologi_alle') && m1.d.activeElement === rk(0).querySelector('.tek-rk-knap'), m1.d.activeElement.outerHTML.slice(0, 90));
  rk(0).querySelector('.tek-rk-knap').click();
  stop(rk(0))[1].click(); await sov(20);
  m1.d.getElementById('bekraeft-nej')?.click(); await sov(40);
  tjek('Domænemenu: afvist bekræftelse lukker menuen og nulstiller ikke', !m1.kald.some(k => k[0] === 'teknologi_nulstil') && stop(rk(0)).length === 1, stop(rk(0)).length);

  /* DNS-mærket og boksen "Vurdering". */
  const DNS_M = { slags: 'dns_rekognoscering', dag: '2026-11-02', stier: 300, normalt: 4.4, dns_navne: true, scanner: false, ny: true, netvaerk: null, procent: 0, verden: false, tek: null, angreb: 0, stoppet: 0, foreloebig: false };
  const OD = [{ ...OVERBLIK[1], moenster: DNS_M }];
  const VD = { dag: '2026-11-02', maal_ja: false, foreloebig: false, rekog_ja: false, maal: [], rekog: [], dns_ja: true, dns: [{ id: 'dns_nx', ok: false, n: 41, m: 100, navn: null, domaener: [] }, { id: 'dns_navne', ok: true, n: 300, m: 100, navn: 'vpn.a.wi24rd.com, mail2.a.wi24rd.com', domaener: [] }] };
  const o1 = side('#overblik', { ...MED_SIDEN, overblik: OD }), o2 = side('#overblik', { ...MED_SIDEN, overblik: OD }, 'en');
  await sov(120);
  const chipD = o1.d.querySelector('#overblik-raekker .moenster-maerke');
  tjek('DNS og DMARC: mærket står som tekst i rækken', chipD?.textContent === 'DNS-recon' && chipD.tagName === 'SPAN' && chipD.classList.contains('moenster-dns_rekognoscering'), chipD?.outerHTML.slice(0, 120));
  tjek('DNS og DMARC: mærkets forklaring', chipD?.title === 'Ligner DNS-rekognoscering: 300 forskellige navne, der ikke findes, på én dag (normalt 4).', chipD?.title);
  tjek('DNS-mærke: engelsk', o2.d.querySelector('#overblik-raekker .moenster-maerke')?.textContent === 'DNS recon');
  tjek('DNS og DMARC: ental og flertal', o1.w.hmSprog.moensterTekst({ ...DNS_M, stier: 1, normalt: 1 }).includes('1 navn, der ikke findes') && o2.w.hmSprog.moensterTekst({ ...DNS_M, stier: 1, dns_navne: false }).includes('1 lookup of non-existent names'));
  const kn = o1.w.hmTegn.moensterKnap(OD[0]), kq = new URLSearchParams(kn.dataset.dyk);
  tjek('DNS og DMARC: knappen åbner dagen uden et stifilter', kq.get('dag') === '2026-11-02' && kq.get('zone') === OD[0].id && !kq.has('forsoeg') && !kq.has('netvaerk'), kn.dataset.dyk);
  tjek('DNS og DMARC: guiden har sit eget afsnit', o1.w.hmSprog.bog('dns_rekognoscering').alle.includes('mange navne under dit domæne'));
  const v1 = side('#overblik', { ...MED_SIDEN, overblik: OD, vurdering: VD });
  await sov(120);
  const boks = v1.w.hmTegn.vurderingBoks({ zone: 'z1', navn: 'a.wi24rd.com', dag: '2026-11-02' });
  await sov(40);
  const li = id => boks.querySelector(`li[data-id="${id}"]`);
  tjek('DNS og DMARC: Vurdering viser ✗ og ✓ med tallene', li('dns_nx')?.textContent === '✗Ikke opfyldt: Opslag på navne, der ikke findes: 41 (skal være mindst 100)' && li('dns_navne')?.textContent === '✓Opfyldt: Forskellige navne, der ikke findes: 300 (skal være mindst 100), fx vpn.a.wi24rd.com, mail2.a.wi24rd.com', li('dns_nx')?.textContent + ' | ' + li('dns_navne')?.textContent);
  tjek('DNS og DMARC: Vurdering siger ja, når et af tallene er opfyldt', [...boks.querySelectorAll('h4')].some(h => h.textContent === 'Ligner DNS-rekognoscering: ja'));
  const vn = side('#overblik', { ...MED_SIDEN, overblik: OD, vurdering: { ...VD, dns_ja: false, dns: VD.dns.map(b => ({ ...b, ok: false, navn: null })) } });
  await sov(120);
  const boks2 = vn.w.hmTegn.vurderingBoks({ zone: 'z1', navn: 'a.wi24rd.com', dag: '2026-11-02' });
  await sov(40);
  tjek('DNS og DMARC: nej, når ingen af dem er opfyldt', [...boks2.querySelectorAll('h4')].some(h => h.textContent === 'Ligner DNS-rekognoscering: nej') && boks2.querySelectorAll('.vurd-nej').length === 2);
  tjek('DNS og DMARC: notifikationen gælder også DNS', o1.w.hmSprog.T.notifRekogNote.includes('Ligner DNS-rekognoscering'));

  /* DMARC. */
  const EM = { mails: 1200, fejlet: 41, afsendere: 2, hentede_dage: 30, fejl: null, liste: [{ afsender: 'Ond Afsender', land: 'RU', mails: 40, fejlet: 40 }, { afsender: '', land: '', mails: 9, fejlet: 1 }] };
  const em = x => RV({ email_oversigt: x });
  const e1 = side('#vaernet?zone=z1&navn=wi24rd.com', em(EM)), e2 = side('#vaernet?zone=z1&navn=wi24rd.com', em(EM), 'en'), e3 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ ...EM, mails: 0, fejlet: 0, afsendere: 0, liste: [] }));
  const e4 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ ...EM, mails: 0, fejlet: 0, afsendere: 0, liste: [], hentede_dage: 0 })), e5 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ mails: 0, fejlet: 0, afsendere: 0, liste: [], hentede_dage: 0, fejl: 'does not have access to the field' }));
  const e6 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ ...EM, fejlet: 0, afsendere: 0, liste: [] })), e7 = side('#vaernet?zone=z1&navn=wi24rd.com', RV()), e8 = side('#vaernet?samlet=1', RV({ email_oversigt: EM, vaern_samlet_cache: { vaern: V4, valgte: [{ id: 'z1', navn: 'a' }], i_alt: 1 } }));
  const e9 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ ...EM, fejlet: 3, afsendere: 1, liste: EM.liste.slice(0, 1) }));
  await sov(200);
  const pl = x => x.d.querySelector('[data-plads="email"]');
  tjek('DNS og DMARC: linjen med tal', pl(e1)?.querySelector('.email-linje')?.textContent === '1.200 mails · 41 ikke godkendt fra 2 afsendere', pl(e1)?.textContent.slice(0, 200));
  tjek('DNS og DMARC: ental', pl(e9).querySelector('.email-linje').textContent.endsWith('3 ikke godkendt fra 1 afsender'), pl(e9).querySelector('.email-linje').textContent);
  tjek('DNS og DMARC: engelsk', pl(e2).querySelector('.email-linje').textContent === '1,200 emails · 41 not approved from 2 senders');
  const er = [...pl(e1).querySelectorAll('tbody tr')].map(r => [...r.cells].map(c => c.textContent).join('|'));
  tjek('DNS og DMARC: listen over afsendere, der fejlede', er.join(';') === 'Ond Afsender|RU|40|40;Ukendt afsender|–|1|9', er.join(';'));
  tjek('DNS og DMARC: rækkerne har intet bag sig, så de ser ikke klikbare ud', !pl(e1).querySelector('tbody button, tbody a, tbody [data-dyk]'));
  tjek('DNS og DMARC: listen ruller i sin egen boks og har et navn', pl(e1).querySelector('.vg-tabel-rul').getAttribute('aria-label') === 'Mails sendt i dit domænes navn');
  tjek('DNS og DMARC: ingen IP-adresser i teksten', !/\b\d{1,3}(\.\d{1,3}){3}\b/.test(pl(e1).textContent));
  tjek('DNS og DMARC: tom tilstand med Cloudflares ord og guide', pl(e3).querySelector('.email-tom').textContent === 'Cloudflare har ingen DMARC-rapporter for domænet — DMARC Management er måske ikke slået til.' && pl(e3).querySelector('details')?.textContent.includes('Email → DMARC Management') && pl(e3).querySelector('details')?.textContent.includes('Enable DMARC Management'), pl(e3).textContent.slice(0, 200));
  tjek('DNS og DMARC: ikke hentet endnu er noget andet end tomt', pl(e4).querySelector('.email-tom').textContent === 'DMARC-tallene er ikke hentet endnu.' && !pl(e4).querySelector('details'));
  tjek('DNS og DMARC: en fejl står ved afsnittet med Cloudflares ord', pl(e5).textContent.includes('Cloudflare svarede ikke på DMARC-tallene: does not have access to the field') && !pl(e5).querySelector('details'));
  tjek('DNS og DMARC: alle godkendt', pl(e6).querySelector('.email-linje').textContent === '1.200 mails · alle godkendt' && !pl(e6).querySelector('table'));
  /* Mails: linjen gentager ikke overskriften, og ental og flertal følger tallene. */
  const e10 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ ...EM, mails: 1, fejlet: 0, afsendere: 0, liste: [] })), e11 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ ...EM, mails: 1, fejlet: 0, afsendere: 0, liste: [] }), 'en');
  const e12 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ ...EM, mails: 1, fejlet: 1, afsendere: 1, liste: EM.liste.slice(0, 1) })), e13 = side('#vaernet?zone=z1&navn=wi24rd.com', em({ ...EM, mails: 2, fejlet: 1, afsendere: 1, liste: EM.liste.slice(0, 1) }), 'en');
  await sov(200);
  const emailTekst = x => pl(x)?.querySelector('.email-linje')?.textContent;
  tjek('Mails: ental, alle godkendt', emailTekst(e10) === '1 mail · alle godkendt' && emailTekst(e11) === '1 email · all approved', [emailTekst(e10), emailTekst(e11)].join('|'));
  tjek('Mails: ental og flertal, ikke godkendt', emailTekst(e12) === '1 mail · 1 ikke godkendt fra 1 afsender' && emailTekst(e13) === '2 emails · 1 not approved from 1 sender', [emailTekst(e12), emailTekst(e13)].join('|'));
  tjek('Mails: linjen gentager ikke overskriften', [e1, e6, e10, e12].every(x => !emailTekst(x).includes(x.w.hmSprog.T.emailH)) && [e2, e11, e13].every(x => !emailTekst(x).includes(x.w.hmSprog.T.emailH)));

  /* Verdenskortet: lande efter antal angreb. */
  const kp = side('#overblik', { ...MED_SIDEN, overblik: OD }), kpe = side('#overblik', { ...MED_SIDEN, overblik: OD }, 'en');
  await sov(120);
  const KV = kp.w.hmTegn, trinAf = n => [...KV.angrebsTrin(n.map((x, i) => ({ kode: 'L' + i, n: x }))).values()].join();
  tjek('Kort: fem tal giver de fem trin', trinAf([1, 2, 3, 4, 5]) === '1,2,3,4,5', trinAf([1, 2, 3, 4, 5]));
  tjek('Kort: ti tal fordeles jævnt', trinAf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) === '1,1,2,2,3,3,4,4,5,5', trinAf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  tjek('Kort: ét land med alt skubber ikke de andre ned i det laveste trin', trinAf([1000000, 1, 2, 3, 4]) === '5,1,2,3,4', trinAf([1000000, 1, 2, 3, 4]));
  tjek('Kort: samme tal giver samme trin, og det største står altid øverst', trinAf([7, 7, 7, 9]) === '3,3,3,5' && trinAf([4]) === '5', trinAf([7, 7, 7, 9]));
  tjek('Kort: et land uden angreb får intet trin', !KV.angrebsTrin([{ kode: 'DK', n: 0 }, { kode: 'SE', n: 3 }]).has('DK'));
  const spring = [...Object.values(KORT.verden.flader), KORT.verden.flader_uden_kode].flatMap(d => d.split('M').slice(1)).filter(r => { const x = r.replace('Z', '').split('L').map(p => Number(p.split(',')[0])); return x.some((v, i) => Math.abs(v - x[(i + 1) % x.length]) > 500); });
  tjek('Kort: ingen flade springer tværs over kortet ved datolinjen', spring.length === 0, String(spring.length));
  tjek('Kort: lande over datolinjen står i begge sider af kortet', (x => Math.min(...x) < 20 && Math.max(...x) > 980)(KORT.verden.flader.RU.split('M').slice(1).flatMap(r => r.replace('Z', '').split('L').map(p => Number(p.split(',')[0])))));
  tjek('Kort: fladerne findes for de store lande, og alle har en landekode', ['DK', 'US', 'RU', 'BR', 'FR', 'XK'].every(k => KORT.verden.flader[k]) && Object.keys(KORT.verden.flader).every(k => k in KORT.verden.lande) && KORT.verden.flader_uden_kode.length > 0);
  const DYKK = { land: k => `zone=z1&land=${k}`, colo: k => `zone=z1&colo=${k}`, bue: (a, b) => `zone=z1&land=${a}&colo=${b}` };
  const tegnKort = (lande, vis = 'verden', dyk = DYKK) => KV.kort({ lande, colos: [], buer: [] }, vis, { titel: 'Kort', tal: n => String(n), dyk }).querySelector('svg');
  const k1 = tegnKort([{ kode: 'DK', n: 500 }, { kode: 'SE', n: 20 }, { kode: 'SG', n: 7 }, { kode: 'XX', n: 2 }]), fy = k => [...k.querySelectorAll('.vg-fyld')], flDK = fy(k1).find(e => e.getAttribute('d') === KORT.verden.flader.DK), ringDK = [...k1.querySelectorAll('circle.vg-land')][0];
  tjek('Kort: kun lande med angreb og en flade fyldes', fy(k1).length === 2 && !fy(k1).some(e => e.getAttribute('d') === KORT.verden.flader.NO), fy(k1).length);
  tjek('Kort: det største land står i det øverste trin', flDK?.classList.contains('vg-trin-5'), flDK?.getAttribute('class'));
  tjek('Kort: fladen åbner det samme som ringen', flDK?.getAttribute('data-dyk') === ringDK.getAttribute('data-dyk') && flDK.getAttribute('data-dyk') === 'zone=z1&land=DK', flDK?.getAttribute('data-dyk'));
  tjek('Kort: fladen har land og tal i <title>', flDK?.querySelector('title')?.textContent === 'Danmark: 500', flDK?.querySelector('title')?.textContent);
  tjek('Kort: fladen er ikke et ekstra Tab-stop, og ringen er stadig mærket', flDK && !flDK.hasAttribute('tabindex') && flDK.getAttribute('aria-hidden') === 'true' && ringDK.getAttribute('tabindex') === '0' && k1.querySelectorAll('[tabindex="0"]').length === 1);
  tjek('Kort: hver ring har en glorie, der ikke tager klik', k1.querySelectorAll('circle.vg-land-halo').length === k1.querySelectorAll('circle.vg-land').length && /\.vg-land-halo \{[^}]*pointer-events: none/.test(ui('assets/vagt.css')));
  const kortStil = ui('assets/vagt.css'), haloRegel = kortStil.match(/\.vg-land-halo \{([^}]*)\}/)?.[1] || '', haloEl = k1.querySelector('.vg-land-halo');
  tjek('Kort: glorien er en smal streg uden fyld, også når kortet skaleres', /fill: none/.test(haloRegel) && /stroke: var\(--surface\)/.test(haloRegel) && /stroke-width: (1\.5|1\.75|2)px/.test(haloRegel) && /vector-effect: non-scaling-stroke/.test(haloRegel) && !haloEl.hasAttribute('fill') && !haloEl.hasAttribute('stroke-width'), haloRegel);
  tjek('Kort: ingen regel for hover eller fokus ændrer glorien', !/\.vg-land-halo[^{,]*:(hover|focus)/.test(kortStil));
  tjek('Kort: musen maler ikke klikfladen', !/\.dyk-hit[^{]*:hover/.test(kortStil) && /\.vg-fyld\[data-dyk\]:hover/.test(kortStil), kortStil.match(/\.dyk-hit[^{]*:hover[^}]*\}/)?.[0]);
  const dcKode = Object.keys(KORT.verden.colo)[0], kM = KV.kort({ lande: [{ kode: 'DK', n: 5 }], colos: [{ kode: dcKode, n: 2 }], buer: [{ land: 'DK', colo: dcKode, n: 2 }] }, 'verden', { titel: 'Kort', tal: n => String(n), dyk: DYKK }).querySelector('svg');
  const mus = (e, type) => e.dispatchEvent(new e.ownerDocument.defaultView.Event(type));
  for (const [navn, fladeV, maerkeV] of [['ringen', 'circle.dyk-hit[data-dyk*="land=DK"]', '.vg-land'], ['datacentret', `circle.dyk-hit[data-dyk*="colo=${dcKode}"]`, '.vg-colo'], ['buen', '.dyk-hit-bue', '.vg-bue:not(.dyk-hit)']]) {
    const f = kM.querySelector(fladeV), m = kM.querySelector(maerkeV);
    const foer = m?.classList.contains('vg-over');
    if (f) mus(f, 'pointerenter');
    const under = m?.classList.contains('vg-over');
    if (f) mus(f, 'pointerleave');
    tjek(`Kort: musen på klikfladen lyser ${navn} op og slipper igen`, f && m && !foer && under && !m.classList.contains('vg-over') && new RegExp(`\\.${m.classList[0]}\\.vg-over[^{]*\\{|\\.${m.classList[0]}\\.vg-over`).test(kortStil), `${f?.outerHTML.slice(0, 80)} ${m?.getAttribute('class')}`);
  }
  tjek('Kort: musen over et land giver kun landet en kontur', /\.vg-fyld\[data-dyk\]:hover[^{]*\{[^}]*stroke: var\(--surface\)/.test(kortStil));
  tjek('Kort: et land uden flade beholder ringen', [...k1.querySelectorAll('circle.vg-land')].some(c => c.querySelector('title')?.textContent.endsWith(': 7')));
  tjek('Kort: fladerne ligger under grænserne, og prikkerne over', (b => b.indexOf(fy(k1)[0].parentNode) < b.indexOf(k1.querySelector('.vg-graense')) && b.indexOf(k1.querySelector('.vg-graense')) < b.indexOf(k1.querySelector('.vg-net').parentNode))([...k1.children]));
  const kE = tegnKort([{ kode: 'RU', n: 40 }, { kode: 'DK', n: 3 }], 'europa'), ruE = fy(kE).find(e => e.getAttribute('d') === KORT.verden.flader.RU);
  tjek('Kort: Europa: et land, hvis ring er uden for billedet, kan åbnes med tastaturet på fladen', ruE?.classList.contains('dyk-maerke') && ruE.getAttribute('role') === 'link' && ruE.getAttribute('tabindex') === '-1' && ruE.getAttribute('data-dyk') === 'zone=z1&land=RU', ruE?.outerHTML.slice(0, 120));
  const kU = tegnKort([{ kode: 'DK', n: 3 }], 'verden', null), flU = fy(kU)[0];
  const kUden = side('#overblik', { ...MED_SIDEN, overblik: OD, kortdata: { ...KORT, verden: { ...KORT.verden, flader: undefined, flader_uden_kode: undefined } } });
  await sov(120);
  tjek('Kort: fladerne er valgfrie i kortdata', kUden.w.hmTegn.kort({ lande: [{ kode: 'DK', n: 3 }], colos: [], buer: [] }, 'verden', { titel: 'Kort' }).querySelectorAll('circle.vg-land').length === 1);
  tjek('Kort: uden dyk kan fladen ikke klikkes, men har stadig <title>', flU && !flU.hasAttribute('data-dyk') && flU.querySelector('title')?.textContent === 'Danmark: 3');
  const skala = kp.w.hmTegn.kortSkala([{ kode: 'DK', n: 1200 }, { kode: 'SE', n: 3 }, { kode: 'NO', n: 0 }]), skalaEn = kpe.w.hmTegn.kortSkala([{ kode: 'DK', n: 1200 }, { kode: 'SE', n: 3 }]);
  tjek('Kort: forklaringen har skalaen med tal ved enderne', skala.querySelectorAll('.vg-skala-trin i').length === 5 && skala.firstElementChild.textContent === '3' && skala.children[2].textContent === '1.200', skala.textContent);
  tjek('Kort: forklaringens tekst', skala.lastElementChild.textContent === 'Landet, Cloudflare så angrebet komme fra (kan være en VPN eller proxy)' && skalaEn.lastElementChild.textContent === 'Country Cloudflare saw the attack come from (may be a VPN or proxy)' && skalaEn.children[2].textContent === '1,200', skalaEn.textContent);
  tjek('Kort: ingen forklaring uden angreb', kp.w.hmTegn.kortSkala([]) === null && kp.w.hmTegn.kortSkala([{ kode: 'DK', n: 0 }]) === null);
  const ka = side('#vaernet?zone=z1&navn=wi24rd.com', RV()), kd = side('#dyk?' + dykQ({}), RV());
  await sov(200);
  tjek('Kort: forklaringen står under kortet i Angreb og dyk', ka.d.querySelector('.vg-legende .vg-skala') && kd.d.querySelector('.vg-legende .vg-skala') && ka.d.querySelector('svg.vg-kort .vg-fyld') && kd.d.querySelector('svg.vg-kort .vg-fyld'), ka.d.querySelector('.vg-legende')?.textContent.slice(0, 120));

  /* Det foreløbige mærke siger det samme overalt. */
  const foreloebig = x => Object.entries(x.w.hmSprog.T).filter(([n, v]) => /foreloeb/i.test(n) && typeof v === 'string').map(([, v]) => v);
  tjek('Foreløbigt mærke: ingen tekst siger i morgen', [...foreloebig(kp), ...foreloebig(kpe)].length === 6 && ![...foreloebig(kp), ...foreloebig(kpe)].some(t => /i morgen|tomorrow/i.test(t)) && foreloebig(kp).filter(t => t.includes('afgøres, når dagen efter er hentet')).length === 2 && foreloebig(kpe).filter(t => t.includes('decided when the next day is fetched')).length === 2, [...foreloebig(kp), ...foreloebig(kpe)].join(' | '));

  /* Vurdering: status pr. mærke, grænser som hele tal og betingelser uden noget at sammenligne med. */
  const bet = (id, ok, n, m, x = {}) => ({ id, ok, n, m, navn: null, domaener: [], ...x });
  const vurd = (x = {}) => ({ dag: '2026-11-02', maal: [bet('stigning', true, 40, 12.4)], maal_ja: false, foreloebig: false, rekog: [bet('stier', true, 120, 100), bet('faktor', true, 120, 4.5)], rekog_ja: false, dns: [bet('dns_nx', false, 10, 1671.4), bet('dns_navne', false, 1, 160)], dns_ja: false, ...x });
  const vurdBoks = async (v, sprog) => { const s = side('#overblik', { ...MED_SIDEN, overblik: OD, vurdering: v }, sprog); await sov(120); const k = s.w.hmTegn.vurderingBoks({ zone: 'z1', navn: 'a.wi24rd.com', dag: '2026-11-02' }); await sov(40); return { k, T: s.w.hmSprog.T }; };
  const vLinje = (k, id) => k.querySelector(`li[data-id="${id}"]`), vH = k => [...k.querySelectorAll('h4')].map(h => h.textContent);
  const hel = await vurdBoks(vurd());
  tjek('Vurdering: en grænse med decimal rundes op til et helt tal', vLinje(hel.k, 'dns_nx').textContent.endsWith('10 (skal være mindst 1.672)') && vLinje(hel.k, 'dns_navne').textContent.endsWith('1 (skal være mindst 160)') && vLinje(hel.k, 'faktor').textContent.endsWith('120 (grænsen er 5)'), hel.k.textContent);
  tjek('Vurdering: et snit er ikke en grænse og beholder decimalen', vLinje(hel.k, 'stigning').textContent.includes('mod snit 12,4'), vLinje(hel.k, 'stigning').textContent);
  tjek('Vurdering: nej ved alle tre mærker', vH(hel.k).join('|') === 'Ligner målrettet: nej|Ligner rekognoscering: nej|Ligner DNS-rekognoscering: nej', vH(hel.k).join('|'));
  const ja = await vurdBoks(vurd({ maal_ja: true, rekog_ja: true, dns_ja: true })), for1 = await vurdBoks(vurd({ maal_ja: true, foreloebig: true }));
  tjek('Vurdering: ja ved alle tre mærker', vH(ja.k).join('|') === 'Ligner målrettet: ja|Ligner rekognoscering: ja|Ligner DNS-rekognoscering: ja', vH(ja.k).join('|'));
  tjek('Vurdering: foreløbigt siger, hvad der mangler', vH(for1.k)[0] === 'Ligner målrettet: ja, foreløbigt — afgøres, når dagen efter er hentet', vH(for1.k)[0]);
  const enJa = await vurdBoks(vurd({ rekog_ja: true, dns_ja: true }), 'en');
  tjek('Vurdering: engelsk status', vH(enJa.k).join('|') === 'Looks targeted: no|Looks like reconnaissance: yes|Looks like DNS reconnaissance: yes', vH(enJa.k).join('|'));
  const uklart = /står ikke|står som|: står|not shown|shown as/;
  tjek('Vurdering: de uklare ord om mærker er væk i begge sprog', [hel, ja, for1, enJa].every(x => !uklart.test(x.k.textContent) && !Object.keys(x.T).some(n => n.startsWith('vurd') && typeof x.T[n] === 'string' && uklart.test(x.T[n]))) && !/Mærket står/.test(hel.T.notifRekogNote), hel.k.textContent.slice(0, 200));
  const nul = await vurdBoks(vurd({ rekog: [bet('stier', false, 0, 100), bet('faktor', true, 0, 0, { uden_normal: true })] }));
  const ln = vLinje(nul.k, 'faktor');
  tjek('Vurdering: uden flueben, når det normale er 0', ln.textContent === '–Tæller ikke med: Det normale: 0 (ingen sammenligning)' && ln.classList.contains('vurd-ikke') && !ln.classList.contains('vurd-ja'), ln.outerHTML.slice(0, 200));
  tjek('Vurdering: en betingelse med noget at sammenligne med beholder fluebenet', vLinje(hel.k, 'faktor').querySelector('.vurd-tegn').textContent === '✓' && vLinje(hel.k, 'faktor').classList.contains('vurd-ja'));
  const faa = await vurdBoks(vurd({ dns: [bet('dns_nx', false, 10, 100, { uden_normal: true }), bet('dns_navne', false, 1, 100, { uden_normal: true })] })), faaEn = await vurdBoks(vurd({ dns: [bet('dns_nx', false, 10, 100, { uden_normal: true })] }), 'en');
  tjek('Vurdering: uden kryds, når der er for få dage', vLinje(faa.k, 'dns_nx').textContent === '–Tæller ikke med: Opslag på navne, der ikke findes: 10. Det normale: for få dage (ingen sammenligning)' && vLinje(faa.k, 'dns_navne').textContent === '–Tæller ikke med: Forskellige navne, der ikke findes: 1. Det normale: for få dage (ingen sammenligning)' && !faa.k.querySelector('li[data-id^="dns"].vurd-nej'), vLinje(faa.k, 'dns_nx').textContent);
  tjek('Vurdering: uden sammenligning på engelsk', vLinje(faaEn.k, 'dns_nx').textContent === '–Does not count: Lookups of names that do not exist: 10. Normal: too few days (no comparison)', vLinje(faaEn.k, 'dns_nx').textContent);
  tjek('DNS og DMARC: fejler opslaget, står afsnittet ikke, og resten af Angreb gør', pl(e7) && !pl(e7).children.length && e7.d.querySelectorAll('.rettet-linje').length === 4);
  tjek('DNS og DMARC: kun for ét domæne', !pl(e8) && !e8.kald.some(k => k[0] === 'email_oversigt'));
  tjek('DNS og DMARC: spørger om domænet', e1.kald.find(k => k[0] === 'email_oversigt')[1].zone === 'z1');

  const DF = { dag: '2026-11-02', nye: ['Ny A/S'], stiger: true, procent: 40, normalt: 10 };
  const h1 = side('#overblik', { ...MED_SIDEN, overblik: [{ ...OVERBLIK[1], status: 'gul', dmarc: DF }] }), h2 = side('#overblik', { ...MED_SIDEN, overblik: [{ ...OVERBLIK[1], status: 'gul', dmarc: DF }] }, 'en');
  await sov(120);
  const ht5 = x => x.d.querySelector('#overblik-raekker .hv-tekst').textContent;
  tjek('DNS og DMARC: Hvorfor nævner DMARC', ht5(h1).includes('Mails i dit domænes navn fejlede DMARC fra en ny afsender: Ny A/S.') && ht5(h1).includes('40 % af mails i dit domænes navn fejlede DMARC (normalt 10 %).'), ht5(h1));
  tjek('DNS og DMARC: engelsk Hvorfor', ht5(h2).includes('Mail in your domain’s name failed DMARC from a new sender: Ny A/S.'), ht5(h2));
  tjek('DNS og DMARC: "Hvad gør jeg?" står, og guiden har afsnittet', h1.d.querySelector('#overblik-raekker .hv-guide') && h1.w.hmSprog.bog('dmarc').alle.includes('udgiver sig for dig'));
  const lib5 = fs.readFileSync(path.join(repo, 'src-tauri/src/lib.rs'), 'utf8'), bygg = fs.readFileSync(path.join(repo, 'src-tauri/build.rs'), 'utf8');
  tjek('DNS og DMARC: allow-email-oversigt i capabilities, build.rs og handleren', cap.permissions.includes('allow-email-oversigt') && bygg.includes('"email_oversigt",') && lib5.includes('            email_oversigt,'));

  /* V-TOKEN.1: følsomme filer med svar 200 (B2) og Cloudflares egne fund (B3). */
  const ST = { stier: [{ sti: '/.env', n: 2, snit: 900, troevaerdig: true }, { sti: '/.git/HEAD', n: 6, snit: 59665, troevaerdig: false }], forside: 28949, hentede_dage: 7, liste: 39 };
  const CF = { tilstand: 'ok', fejl: null, hentet: '2026-11-03T08:00:00.000Z', fund: [{ zone: 'z1', alvor: 'Critical', klasse: 'always_use_https_not_enabled', type: 'insecure_configuration', siden: '2026-04-24' }, { zone: 'z1', alvor: 'Low', klasse: 'ny_klasse_fra_cloudflare', type: 'configuration_suggestion', siden: '2026-04-24' }] };
  const VT = (x = {}) => RV({ sti200_oversigt: ST, sikkerhedsfund_oversigt: CF, aabn_sikkerhedsfund: null, ...x });
  const EN_DOM = '#vaernet?zone=z1&navn=wi24rd.com';
  const t1 = side(EN_DOM, VT()), t2 = side(EN_DOM, VT(), 'en'), t3 = side(EN_DOM, VT({ sti200_oversigt: { ...ST, stier: [] } })), t4 = side(EN_DOM, VT({ sti200_oversigt: { ...ST, stier: [], hentede_dage: 0 } }));
  const t5 = side(EN_DOM, VT({ sikkerhedsfund_oversigt: { tilstand: 'mangler_ret', fejl: null, hentet: '2026-11-03T08:00:00.000Z', fund: [] } })), t6 = side(EN_DOM, VT({ sikkerhedsfund_oversigt: { ...CF, fund: [] } })), t7 = side(EN_DOM, VT({ sikkerhedsfund_oversigt: { tilstand: 'venter', fejl: null, hentet: null, fund: [] } }));
  const t8 = side('#vaernet?samlet=1', VT({ vaern_samlet_cache: { vaern: V4, valgte: [{ id: 'z1', navn: 'a' }], i_alt: 1 } })), t9 = side(EN_DOM + '&land=US', VT()), t10 = side(EN_DOM, VT({ sikkerhedsfund_oversigt: { ...CF, tilstand: 'fejl', fejl: 'cf_nede' } }));
  const t11 = side(EN_DOM, VT({ sti200_oversigt: { ...ST, stier: ST.stier.map(x => ({ ...x, troevaerdig: false })) } }));
  await sov(200);
  const s2p = x => x.d.querySelector('[data-plads="sti200"]'), cfp = x => x.d.querySelector('[data-plads="cf"]');
  const s2r = x => [...s2p(x).querySelectorAll('tbody tr')].map(r => [...r.cells].map(c => c.textContent).join('|'));
  tjek('V-TOKEN.1 B2: afsnittet viser stierne med antal, snit og vurdering', s2r(t1).join(';') === '/.env|2|900 B|Ligner filen;/.git/HEAD|6|58,3 KB|Ligner sidens almindelige side' && s2p(t1).querySelector('h2').textContent === 'Følsomme filer, der svarede 200', s2p(t1)?.textContent.slice(0, 300));
  tjek('V-TOKEN.1 B2: engelsk', s2r(t2).join(';') === '/.env|2|900 B|Looks like the file;/.git/HEAD|6|58.3 KB|Looks like the site’s ordinary page', s2r(t2).join(';'));
  const s2b = s2p(t1).querySelector('tbody button');
  tjek('V-TOKEN.1 B2: stien er klikbar og filtrerer Angreb på stien', s2b && s2b.classList.contains('link') && s2b.dataset.dyk.includes('sti=%2F.env') && s2b.dataset.dyk.includes('zone=z1') && s2b.getAttribute('aria-label') === 'Vis angreb på /.env', s2b?.outerHTML);
  tjek('V-TOKEN.1 B2: kun stien er klikbar: antal, snit og vurdering har intet bag sig', s2p(t1).querySelectorAll('tbody button').length === 2 && [...s2p(t1).querySelectorAll('tbody td.tal-kol, tbody td:last-child')].every(td => !td.querySelector('button, a')));
  tjek('V-TOKEN.1 B2: noten nævner forsidens størrelse og grænserne', s2p(t1).textContent.includes('mere end 25 % fra forsidens størrelse (28,3 KB)') && s2p(t1).textContent.includes('højst 8 KB'), s2p(t1).querySelector('.vg-note')?.textContent);
  tjek('V-TOKEN.1 B2: "Hvad gør jeg?" står ved en troværdig træffer, ikke ellers', s2p(t1).querySelector('details.dyk-guide summary')?.textContent === 'Hvad gør jeg?' && !s2p(t11).querySelector('details.dyk-guide'));
  tjek('V-TOKEN.1 B2: ingen træffere og ikke hentet endnu', s2p(t3).textContent.includes('Ingen af stierne på listen (39) svarede 200 i perioden.') && s2p(t4).textContent.includes('Tallene er ikke hentet for perioden endnu.'), s2p(t3)?.textContent);
  tjek('V-TOKEN.1 B2: spørger om domænet og perioden', JSON.stringify(t1.kald.find(k => k[0] === 'sti200_oversigt')[1]) === JSON.stringify({ zone: 'z1', fra: t1.kald.find(k => k[0] === 'email_oversigt')[1].fra, til: t1.kald.find(k => k[0] === 'email_oversigt')[1].til }), JSON.stringify(t1.kald.find(k => k[0] === 'sti200_oversigt')));
  tjek('V-TOKEN.1 B2+B3: kun for ét domæne og uden filter (linjen nævner dem)', !s2p(t8) && !cfp(t8) && !t8.kald.some(k => k[0] === 'sti200_oversigt' || k[0] === 'sikkerhedsfund_oversigt') && !s2p(t9) && (t9.d.querySelector('.ang-skjult')?.textContent || '').includes('Følsomme filer, der svarede 200') && t9.d.querySelector('.ang-skjult').textContent.includes('Cloudflares egne fund'), t9.d.querySelector('.ang-skjult')?.textContent);
  const cfl = x => [...cfp(x).querySelectorAll('.cf-liste li')];
  tjek('V-TOKEN.1 B3: fundene med alvor, titel og dato, højeste først', cfl(t1).map(li => li.textContent).join(';') === '×Kritisk Always Use HTTPS er ikke slået til · siden 24. april;–Lav ny klasse fra cloudflare · siden 24. april' && cfl(t1)[0].querySelector('.chip .ord').textContent === 'Kritisk' && cfl(t1)[0].querySelector('.chip.danger') && cfl(t1)[1].querySelector('.chip.none'), cfl(t1).map(li => li.textContent).join(';'));
  tjek('V-TOKEN.1 B3: engelsk', cfl(t2)[0].textContent.startsWith('×Critical Always Use HTTPS is not turned on') && cfp(t2).querySelector('h2').textContent === 'Cloudflare’s own findings', cfl(t2)[0]?.textContent);
  const cfb = cfp(t1).querySelector('.cf-fund');
  tjek('V-TOKEN.1 B3: hvert fund er klikbart med aria-label', cfp(t1).querySelectorAll('.cf-fund').length === 2 && cfb.tagName === 'BUTTON' && cfb.classList.contains('link') && cfb.getAttribute('aria-label') === 'Åbn fundet hos Cloudflare: Always Use HTTPS er ikke slået til', cfb?.outerHTML);
  cfb.click();
  await sov(20);
  tjek('V-TOKEN.1 B3: et klik åbner Cloudflares faste side (ingen adresse fra webvisningen)', JSON.stringify(t1.kald.filter(k => k[0] === 'aabn_sikkerhedsfund')) === '[["aabn_sikkerhedsfund",{}]]', JSON.stringify(t1.kald.filter(k => k[0] === 'aabn_sikkerhedsfund')));
  tjek('V-TOKEN.1 B3: uden rettigheden siger afsnittet, hvilken rettighed der kan tilføjes, og viser ingen fund', cfp(t5).querySelector('.cf-ret')?.textContent.includes('Security Center Insights › Read') && cfp(t5).textContent.includes('valgfri') && !cfp(t5).querySelector('.cf-liste') && s2p(t5).querySelectorAll('tbody tr').length === 2, cfp(t5)?.textContent);
  tjek('V-TOKEN.1 B3: ingen fund, ikke hentet og fejl', cfp(t6).textContent.includes('Cloudflare har ingen aktive fund for domænet.') && cfp(t7).textContent.includes('Fundene er ikke hentet endnu.') && cfp(t10).querySelector('.vg-advarsel')?.textContent === 'Cloudflare svarede ikke på fundene (cf_nede). De senest hentede står.' && cfl(t10).length === 2, cfp(t10)?.textContent);
  const vo = side('#overblik', { ...MED_SIDEN, overblik: [{ ...OVERBLIK[1], status: 'roed', sti200: { n: 2, stier: ['/.env'] } }, { ...OVERBLIK[0], status: 'gul', angreb_i_gaar: 0, cf_fund: { n: 1, klasser: ['always_use_https_not_enabled'] } }] });
  const voEn = side('#overblik', { ...MED_SIDEN, overblik: [{ ...OVERBLIK[1], status: 'roed', sti200: { n: 9, stier: ['/.env', '/.git/config', '/.git/HEAD', '/.npmrc'] } }, { ...OVERBLIK[0], status: 'gul', angreb_i_gaar: 0, cf_fund: { n: 2, klasser: [] } }] }, 'en');
  await sov(120);
  const vhv = x => [...x.d.querySelectorAll('#overblik-raekker .hv-tekst')].map(b => b.textContent);
  tjek('V-TOKEN.1: Hvorfor nævner den følsomme fil og Cloudflares kritiske fund', vhv(vo).some(t => t.includes('En følsom fil (/.env) svarede 200 i går – den kan ligge åbent.')) && vhv(vo).some(t => t.includes('Cloudflare har et kritisk sikkerhedsfund for domænet.')), vhv(vo).join(' || '));
  tjek('V-TOKEN.1: engelsk Hvorfor, flere stier og flere fund', vhv(voEn).some(t => t.includes('Sensitive files (/.env, /.git/config, /.git/HEAD, …) answered 200 yesterday – they may be exposed.')) && vhv(voEn).some(t => t.includes('Cloudflare has 2 critical security findings for the domain.')), vhv(voEn).join(' || '));
  tjek('V-TOKEN.1: "Hvad gør jeg?" står ved begge, og guiden har afsnittene (da, en)', vo.d.querySelectorAll('#overblik-raekker .hv-guide').length === 2 && ['sti200', 'cf_fund'].every(id => vo.w.hmSprog.bog(id).ja.length >= 3 && voEn.w.hmSprog.bog(id).alle.length > 20) && vo.w.hmSprog.T.gSti200H && voEn.w.hmSprog.T.gCfFundH);
  tjek('V-TOKEN.1: token-trinnet nævner den valgfri rettighed (da, en)', [vo.w.hmSprog.T, voEn.w.hmSprog.T].every(x => x.tokenTrin.some(t => t.includes('Security Center Insights › Read') && /Valgfrit|Optional/.test(t))), vo.w.hmSprog.T.tokenTrin.join(' | '));
  /* V-START.1 (IDEA-045): rettigheden er Account Security Center Insights i en kontopolitik, som i manualens kapitel 31. Zone-udgaven giver 403. */
  const vsT = vo.w.hmSprog.T, vsE = voEn.w.hmSprog.T;
  tjek('V-START.1: token-trin 3 siger Add new policy › Add new Account policy, All accounts og Account Security Center Insights › Read (da, en)', [vsT, vsE].every(x => { const t = x.tokenTrin[2]; return x.tokenTrin.length === 7 && /^(Valgfrit|Optional)/.test(t) && t.includes('Add new policy › Add new Account policy') && t.includes('Include · All accounts') && t.includes('Security Center') && t.includes('Account Security Center Insights › Read') && t.includes('Zone Security Center Insights'); }), vsT.tokenTrin[2] + ' | ' + vsE.tokenTrin[2]);
  tjek('V-START.1: token-trin 6 siger, at opsummeringen viser Account Security Center Insights: Read under All accounts (da, en)', [vsT, vsE].every(x => x.tokenTrin[5].includes('Account Security Center Insights: Read under All accounts') && x.tokenTrin[5].includes('Analytics: Read') && x.tokenTrin[5].includes('Create Token')), vsT.tokenTrin[5] + ' | ' + vsE.tokenTrin[5]);
  tjek('V-START.1: uden rettigheden (403) siger afsnittet, at den tilføjes som kontorettighed, med samme henvisning (da, en)', vsT.cfManglerRet.includes('som kontorettighed: Account Security Center Insights › Read i en ny politik (Add new policy › Add new Account policy)') && vsE.cfManglerRet.includes('as an account permission: Account Security Center Insights › Read in a new policy (Add new policy › Add new Account policy)') && [vsT, vsE].every(x => x.cfManglerRet.includes('Zone Security Center Insights')) && cfp(t5).querySelector('.cf-ret')?.textContent === t5.w.hmSprog.T.cfManglerRet, vsT.cfManglerRet + ' | ' + vsE.cfManglerRet);
  const udenAccount = t => /(?<!Account )Security Center Insights( ›|:) Read/.test(t);
  tjek('V-START.1: ingen "Security Center Insights › Read" eller ": Read" uden Account foran: programmets tekster og README (da, en)', ![JSON.stringify(vsT), JSON.stringify(vsE), ...['README.md', 'README.da.md'].map(f => fs.readFileSync(path.join(repo, f), 'utf8'))].some(udenAccount) && udenAccount('tilføj Security Center Insights › Read') && udenAccount('*Security Center Insights › Read*') && udenAccount('Zone Security Center Insights: Read') && !udenAccount('Account Security Center Insights › Read'), [vsT.tokenTrin[2], vsT.cfManglerRet].join(' | '));
  tjek('V-START.1: manualens kapitel 31 og README bruger de samme ord som programmet (da, en)', ['da', 'en'].every(l => { const m = fs.readFileSync(path.join(repo, 'docs', 'manual', l, '31-cloudflare.md'), 'utf8'); return m.includes('**Add new Account policy**') && m.includes('**Account Security Center Insights › Read**') && m.includes('**Account Security Center Insights: Read**'); }) && ['README.md', 'README.da.md'].every(f => { const t = fs.readFileSync(path.join(repo, f), 'utf8'); return !t.includes('Security Center Insights') || t.includes('*Account Security Center Insights › Read*'); }));
  tjek('V-TOKEN.1: de tre nye kommandoer står i capabilities, build.rs og handleren', ['sti200_oversigt', 'sikkerhedsfund_oversigt', 'aabn_sikkerhedsfund'].every(c => cap.permissions.includes('allow-' + c.replace(/_/g, '-')) && bygg.includes(`"${c}",`) && lib5.includes(`            ${c},`)));

  /* V-SAMPLE.1: afviste som Cloudflares estimat (sampleInterval), grænsen mod de talte rækker og "mindst N" ved loftet. */
  const VS = x => DYK({ dyk: () => dykSvar(x) });
  const vs1 = side('#dyk?' + dykQ({ periode: '30' }), VS({ vaegt_fra: '2026-10-10', loft: true })), vs2 = side('#dyk?' + dykQ({ periode: '30' }), VS({ vaegt_fra: '2026-10-10', loft: true }), 'en');
  const vs3 = side('#dyk?' + dykQ({ periode: '30' }), VS({ vaegt_fra: null }));
  await sov(150);
  const vsN = x => x.d.querySelector('.vg-vaegt'), vsL = x => [...x.d.querySelectorAll('.vg-advarsel.vg-gul')].map(p => p.textContent).find(t => t.includes('10.000') || t.includes('10,000')) || '';
  const vsF = x => [...x.d.querySelectorAll('#vagt .vg-note')].at(-1)?.textContent || '';
  tjek('V-SAMPLE.1: note, når perioden krydser grænsen (da)', vsN(vs1)?.textContent === 'Før 10. oktober er tallene talte rækker, derefter Cloudflares estimat.', vsN(vs1)?.textContent);
  tjek('V-SAMPLE.1: note, når perioden krydser grænsen (en)', vsN(vs2)?.textContent === 'Before 10 October the figures are counted rows, after that Cloudflare’s estimate.', vsN(vs2)?.textContent);
  tjek('V-SAMPLE.1: ingen note uden grænse i perioden, og noten er ikke klikbar', !vsN(vs3) && !vsN(vs1).querySelector('button, a') && !vsN(vs1).closest('button, a'));
  tjek('V-SAMPLE.1: loftet siger "mindst N" (da, en)', vsL(vs1).endsWith('Der er mindst 198.') && vsL(vs2).endsWith('There are at least 198.'), vsL(vs1) + ' | ' + vsL(vs2));
  tjek('V-SAMPLE.1: fodnoten siger Cloudflares estimat ud fra en stikprøve (da, en)', vsF(vs1).endsWith('Tallene er Cloudflares estimat ud fra en stikprøve.') && vsF(vs2).endsWith('The figures are Cloudflare’s estimate from a sample.') && !/kan sample|may sample/.test(vsF(vs1) + vsF(vs2)), vsF(vs1) + ' | ' + vsF(vs2));
  tjek('V-SAMPLE.1: "Det, der ikke gemmes" siger estimat, ikke "omtrentlige" (da, en)', vs1.w.hmSprog.T.m4.includes('Cloudflares estimat ud fra en stikprøve') && vs2.w.hmSprog.T.m4.includes('Cloudflare’s estimate from a sample') && !/omtrentlige|approximate/.test(vs1.w.hmSprog.T.m4 + vs2.w.hmSprog.T.m4), vs1.w.hmSprog.T.m4);

  /* Det faste ur. */
  urSkift = 400 * 864e5;
  const u1 = side('#overblik', { ...MED_SIDEN, overblik: OD });
  const skiftet = u1.w.eval('new Date().getTime()'), skiftetNu = u1.w.eval('Date.now()');
  urSkift = 0;
  tjek('Fast ur: siderne følger testens ur, ikke maskinens', Math.abs(skiftet - (NU_MS + 400 * 864e5)) < 3600e3 * 2 && Math.abs(skiftetNu - skiftet) < 60e3, new Date(skiftet).toISOString());
  tjek('Fast ur: uret går stadig', u1.w.eval('new Date(5).getTime()') === 5 && u1.w.eval('Date.UTC(2026, 0, 1)') === Date.UTC(2026, 0, 1));
  const kilde = [process.env.HM_KILDE || fileURLToPath(import.meta.url), path.join(path.dirname(fileURLToPath(import.meta.url)), 'sider.mjs')].map(f => fs.readFileSync(f, 'utf8')).join('\n').split('\n').filter(l => !l.includes('/* uret */') && !l.includes('tjek(\'Fast ur')).join('\n');
  tjek('Fast ur: ingen test læser dagens dato uden om uret', !/new Date\(\)|\bDate\.now\(\)/.test(kilde.replace(/`<script>\(\(\)=>\{const D=Date[^`]*`/, '').replace(/static now\(\) \{ return urNu\(\); \}/, '').replace(/u1\.w\.eval\('[^']*'\)/g, '')), (kilde.match(/.*(new Date\(\)|\bDate\.now\(\)).*/) || [''])[0].slice(0, 120));
  }
}

// ── V-KONTI.1 B2: flere forbindelser (API Tokens) i Indstillinger, Domæner, Overblik og fodlinjen ──
{
  const ZD = [{ id: 'z1', navn: 'wi24rd.com', til: true, ny: false, forbindelse: 1 }, { id: 'z2', navn: 'xyz.wi24rd.com', til: false, ny: false, forbindelse: 1 }, { id: 'z3', navn: 'abe.wi24rd.com', til: true, ny: false, forbindelse: 2 }];
  const TO = [{ id: 1, cf_navn: 'Eksempel ApS', eget_navn: null, konti: 1, domaener: 2, afvist: false }, { id: 2, cf_navn: "test@wi24rd.com's Account", eget_navn: null, konti: 1, domaener: 1, afvist: false }];
  const KONTI = (fs, x) => B2({ forbindelser_hent: () => JSON.parse(JSON.stringify(fs)), domaener_hent: ZD, domaener_saet: null, ...x });
  const $ = (s, id) => s.d.getElementById(id);
  const aabnIndst = async s => { $(s, 'indst-knap').click(); await sov(20); };

  // Én forbindelse: som i dag, plus Omdøb… og Tilføj API Token… (D8).
  const en = side('#overblik', KONTI([TO[0]]));
  await sov(80);
  await aabnIndst(en);
  const synligeIds = ids => ids.filter(id => !$(en, id).hidden);
  tjek('V-KONTI.1 én forbindelse ser ud som før: "Forbindelse", Status-chippen og knapperne; ingen liste', $(en, 'forb-overskrift').textContent === 'Forbindelse' && synligeIds(['forb-status-raekke', 'forb-noegle-raekke', 'forb-tilfoej-raekke', 'forb-omdoeb', 'glem']).length === 5 && $(en, 'forb-liste').hidden && $(en, 'forb-chip').querySelector('.ord').textContent === 'Forbundet · 3 domæner' && $(en, 'skift-noegle').textContent === 'Skift API Token…' && $(en, 'glem').textContent === 'Glem API Token…' && $(en, 'forb-omdoeb').textContent === 'Omdøb…' && $(en, 'forb-tilfoej').textContent === 'Tilføj API Token…', $(en, 'forb-overskrift').textContent);
  tjek('V-KONTI.1 én forbindelse: Domæner er som i dag (én tabel, fælles Vælg alle/Fravælg alle, ingen grupper)', !$(en, 'domaener-tabel').hidden && $(en, 'domaener-grupper').hidden && !$(en, 'domaener-alle-til').parentElement.hidden);
  tjek('V-KONTI.1 én forbindelse: intet banner i Overblik', !en.d.querySelector('#afvist-linjer .ban'));
  $(en, 'skift-noegle').click(); await sov(5);
  tjek('V-KONTI.1 Skift API Token…: noten om Tilføj står i formularen (testbrugerens fejl)', !$(en, 'skift-form').hidden && !$(en, 'skift-note').hidden && $(en, 'skift-note').textContent === 'Har du en konto mere? Brug Tilføj API Token… i stedet. Skift erstatter API Tokenet på denne forbindelse.');
  $(en, 'skift-annuller').click(); await sov(5);

  // To forbindelser.
  let fs2 = JSON.parse(JSON.stringify(TO));
  const to = side('#overblik', KONTI(TO, { forbindelser_hent: () => JSON.parse(JSON.stringify(fs2)), forbindelse_glem: a => { fs2 = fs2.filter(f => f.id !== a.id); return null; }, forbindelse_omdoeb: a => { fs2.find(f => f.id === a.id).eget_navn = a.navn; return null; } }));
  await sov(80);
  await aabnIndst(to);
  const raekker = () => [...to.d.querySelectorAll('#forb-liste .forb-raekke')];
  const vist = raekker().map(r => [r.dataset.forbindelse, r.querySelector('.forb-navn').textContent, r.querySelector('.forb-domaener').textContent, r.querySelector('.forb-tilstand .ord').textContent].join('|'));
  tjek('V-KONTI.1 to forbindelser: "Forbindelser", én række pr. forbindelse i id-orden med navn, antal domæner og tilstand', $(to, 'forb-overskrift').textContent === 'Forbindelser' && $(to, 'forb-status-raekke').hidden && $(to, 'forb-noegle-raekke').hidden && !$(to, 'forb-liste').hidden && vist.join(' · ') === "1|Eksempel ApS|2 domæner|Forbundet · 2|test@wi24rd.com's Account|1 domæne|Forbundet", vist.join(' · '));
  tjek('V-KONTI.1 navnet med e-mailadresse vises uændret (D5)', raekker()[1].querySelector('.forb-navn').textContent === "test@wi24rd.com's Account" && $(to, 'forb-2-glem').getAttribute('aria-label') === "Glem test@wi24rd.com's Account");
  const r1 = raekker()[0];
  tjek('V-KONTI.1 klikbarhed: navnet er ikke klikbart; "2 domæner", chippen og de tre knapper er knapper med aria-label', !r1.querySelector('.forb-navn').closest('button, a') && r1.querySelector('.forb-domaener').tagName === 'BUTTON' && r1.querySelector('.forb-domaener').getAttribute('aria-label') === 'Vis domænerne for Eksempel ApS' && r1.querySelector('.forb-tilstand').dataset.gaa === 'overblik' && !r1.querySelector('.forb-tilstand').disabled && ['omdoeb', 'skift', 'glem'].map(n => $(to, `forb-1-${n}`).getAttribute('aria-label')).join(' / ') === 'Omdøb Eksempel ApS / Skift API Token for Eksempel ApS / Glem Eksempel ApS' && ['Omdøb…', 'Skift API Token…', 'Glem…'].every((t, i) => [...r1.querySelectorAll('.raekke-knapper > .btn')][i].textContent === t));
  tjek('V-KONTI.1 rækkerne er en liste med navn (role list/listitem, aria-labelledby på navnet)', $(to, 'forb-liste').getAttribute('role') === 'list' && $(to, 'forb-liste').getAttribute('aria-label') === 'Dine forbindelser til Cloudflare' && r1.getAttribute('role') === 'listitem' && r1.getAttribute('aria-labelledby') === 'forb-1-navn');

  // Skift API Token… på rækken: formularen står under rækken og kalder forbindelse_skift med rækkens id.
  $(to, 'forb-2-skift').click(); await sov(5);
  tjek('V-KONTI.1 Skift API Token… på række 2: formularen står lige under rækken, med noten, og knappen er udfoldet', !$(to, 'skift-form').hidden && raekker()[1].nextElementSibling === $(to, 'skift-form') && !$(to, 'skift-note').hidden && $(to, 'forb-2-skift').getAttribute('aria-expanded') === 'true' && to.d.activeElement === $(to, 'skift-felt'));
  $(to, 'skift-felt').value = 'nyt-api-token'; $(to, 'skift-form').dispatchEvent(new to.w.Event('submit', { cancelable: true, bubbles: true })); await sov(60);
  tjek('V-KONTI.1 Skift på række 2 kalder forbindelse_skift {id: 2}', JSON.stringify(to.kald.filter(k => k[0] === 'forbindelse_skift').pop()) === '["forbindelse_skift",{"id":2,"token":"nyt-api-token"}]' && $(to, 'skift-form').hidden && !to.kald.some(k => k[0] === 'forbindelse_tilfoej'));

  // Tilføj API Token…: forbindelse_tilfoej og så zones; formularen uden noten om Tilføj. Ser den nye forbindelse mere end ét domæne, åbner Domæner ved dens gruppe.
  {
    let fs3 = [TO[0]];
    const ny = side('#overblik', KONTI(TO, { forbindelser_hent: () => JSON.parse(JSON.stringify(fs3)), forbindelse_tilfoej: () => { fs3 = [...fs3, { id: 3, cf_navn: 'Tredje Konto', eget_navn: null, konti: 2, domaener: 2, afvist: false }]; return 3; }, domaener_hent: () => (fs3.length > 1 ? [...ZD.slice(0, 2), { id: 'z4', navn: 'ny.wi24rd.com', til: false, ny: false, forbindelse: 3 }, { id: 'z5', navn: 'ny2.wi24rd.com', til: false, ny: false, forbindelse: 3 }] : ZD.slice(0, 2)) }));
    await sov(80);
    await aabnIndst(ny);
    const zonesFoer = ny.kald.filter(k => k[0] === 'zones').length;
    $(ny, 'forb-tilfoej').click(); await sov(5);
    tjek('V-KONTI.1 Tilføj API Token… folder formularen ud under knappen, uden noten om Tilføj', !$(ny, 'skift-form').hidden && $(ny, 'skift-note').hidden && $(ny, 'forb-tilfoej-raekke').nextElementSibling === $(ny, 'skift-form') && $(ny, 'forb-tilfoej').getAttribute('aria-expanded') === 'true' && ny.d.activeElement === $(ny, 'skift-felt'));
    $(ny, 'skift-felt').value = 'api-token-nr-3'; $(ny, 'skift-form').dispatchEvent(new ny.w.Event('submit', { cancelable: true, bubbles: true })); await sov(120);
    const iT = ny.kald.findIndex(k => k[0] === 'forbindelse_tilfoej'), iZ = ny.kald.findIndex((k, i) => i > iT && k[0] === 'zones');
    tjek('V-KONTI.1 Tilføj kalder forbindelse_tilfoej og derefter zones', iT >= 0 && JSON.stringify(ny.kald[iT]) === '["forbindelse_tilfoej",{"token":"api-token-nr-3"}]' && iZ > iT && ny.kald.filter(k => k[0] === 'zones').length > zonesFoer && !ny.kald.some(k => k[0] === 'forbindelse_skift'), JSON.stringify(ny.kald.slice(iT, iT + 3)));
    tjek('V-KONTI.1 en ny forbindelse med to domæner: Domæner åbner ved dens gruppe (navnet med "+ 1 anden"), og domænerne er ikke valgt', aaben(ny.d, 'domaener') && ny.d.activeElement === $(ny, 'dom-gruppe-3-h') && $(ny, 'dom-gruppe-3-h').textContent === 'Tredje Konto + 1 anden' && [...ny.d.querySelectorAll('#domaener-grupper [data-forbindelse="3"] input.tilfra')].every(k => !k.checked), aabneDialoger(ny.d) + ' ' + ny.d.activeElement?.id);
  }

  // Omdøb: tomt felt sender null; et navn sendes renset af Rust.
  $(to, 'forb-1-omdoeb').click(); await sov(5);
  tjek('V-KONTI.1 Omdøb… åbner en dialog med ét felt; tomt viser Cloudflares navn som pladsholder', aaben(to.d, 'omdoeb') && $(to, 'omdoeb-h').textContent === 'Omdøb forbindelsen' && $(to, 'omdoeb-felt').value === '' && $(to, 'omdoeb-felt').placeholder === 'Eksempel ApS' && to.d.querySelectorAll('#omdoeb-dialog input').length === 1 && to.d.activeElement === $(to, 'omdoeb-felt'));
  $(to, 'omdoeb-felt').value = 'Kunden'; $(to, 'omdoeb-gem').click(); await sov(40);
  tjek('V-KONTI.1 Omdøb med et navn sender navnet, og rækken viser det', JSON.stringify(to.kald.filter(k => k[0] === 'forbindelse_omdoeb').pop()) === '["forbindelse_omdoeb",{"id":1,"navn":"Kunden"}]' && !aaben(to.d, 'omdoeb') && raekker()[0].querySelector('.forb-navn').textContent === 'Kunden', raekker()[0].querySelector('.forb-navn').textContent);
  $(to, 'forb-1-omdoeb').click(); await sov(5);
  const foerTom = $(to, 'omdoeb-felt').value;
  $(to, 'omdoeb-felt').value = '   '; $(to, 'omdoeb-gem').click(); await sov(40);
  tjek('V-KONTI.1 Omdøb med tomt felt sender null, og Cloudflares navn står igen', foerTom === 'Kunden' && JSON.stringify(to.kald.filter(k => k[0] === 'forbindelse_omdoeb').pop()) === '["forbindelse_omdoeb",{"id":1,"navn":null}]' && raekker()[0].querySelector('.forb-navn').textContent === 'Eksempel ApS', raekker()[0].querySelector('.forb-navn').textContent);

  // Domæner: to grupper i id-orden, hver med sit eget Vælg alle / Ingen; "2 domæner" åbner ved forbindelsens gruppe.
  $(to, 'forb-2-domaener').click(); await sov(20);
  const grp = [...to.d.querySelectorAll('#domaener-grupper .dom-gruppe')];
  tjek('V-KONTI.1 domænevalget i to grupper: overskrift med navnet, egne domæner, egne knapper; fokus på gruppen, der blev klikket', aaben(to.d, 'domaener') && $(to, 'domaener-tabel').hidden && $(to, 'domaener-alle-til').parentElement.hidden && grp.map(g => g.querySelector('h3').textContent + ':' + [...g.querySelectorAll('tbody th')].map(t => t.textContent).join('+') + ':' + [...g.querySelectorAll('.raekke-knapper .btn')].map(b => b.textContent).join('/')).join(' · ') === "Eksempel ApS:wi24rd.com+xyz.wi24rd.com:Vælg alle/Ingen · test@wi24rd.com's Account:abe.wi24rd.com:Vælg alle/Ingen" && to.d.activeElement === $(to, 'dom-gruppe-2-h') && $(to, 'domaener-ser').textContent === '2 API Tokens ser 3 domæner i alt', grp.map(g => g.textContent).join(' | '));
  grp[0].querySelectorAll('.raekke-knapper .btn')[0].click(); await sov(30);
  tjek('V-KONTI.1 Vælg alle i gruppe 1 vælger kun gruppens domæner og beholder de andre', JSON.stringify(to.kald.filter(k => k[0] === 'domaener_saet').pop()?.[1].valgte?.sort()) === '["z1","z2","z3"]' && grp[1].querySelectorAll('.raekke-knapper .btn')[0].getAttribute('aria-label') === "Vælg alle domæner for test@wi24rd.com's Account", JSON.stringify(to.kald.filter(k => k[0] === 'domaener_saet')));
  to.d.getElementById('domaener-dialog').close(); await sov(5);

  // Glem… med navnet i overskriften; kalder forbindelse_glem med rækkens id og lader den anden stå.
  await aabnIndst(to);
  $(to, 'forb-2-glem').click(); await sov(5);
  tjek('V-KONTI.1 Glem… spørger med forbindelsens navn i overskriften', aaben(to.d, 'glem') && $(to, 'glem-h').textContent === "Glem forbindelsen «test@wi24rd.com's Account»?" && $(to, 'glem-p').textContent === 'Programmet holder op med at hente dens domæner, og dine valg for dem slettes. Historikken bliver.' && !to.kald.some(k => k[0] === 'forbindelse_glem'), $(to, 'glem-h').textContent);
  $(to, 'glem-ja').click(); await sov(60);
  tjek('V-KONTI.1 Glem kalder forbindelse_glem med det rigtige id; popuppen og den anden forbindelse står, og kassen er tilbage ved én', JSON.stringify(to.kald.filter(k => k[0] === 'forbindelse_glem')) === '[["forbindelse_glem",{"id":2}]]' && aaben(to.d, 'indst') && $(to, 'forb-liste').hidden && !$(to, 'forb-status-raekke').hidden && $(to, 'forb-overskrift').textContent === 'Forbindelse' && !to.kald.slice(to.kald.findIndex(k => k[0] === 'forbindelse_glem')).some(k => k[0] === 'zones'), JSON.stringify(to.kald.filter(k => k[0] === 'forbindelse_glem')));
  $(to, 'glem').click(); await sov(5);
  tjek('V-KONTI.1 med én tilbage er Glem igen "Glem API Tokenet?"', $(to, 'glem-h').textContent === 'Glem API Tokenet?' && $(to, 'glem-p').textContent === 'Programmet holder op med at hente, og dine valg pr. domæne slettes. Historikken bliver.');
  $(to, 'glem-nej').click();

  // Én afvist af to: rød chip på rækken, banneret i Overblik, fodlinjen med navnet.
  const af = side('#overblik', KONTI(TO, { koe_status: { zone: null, zoner_i_alt: 3, zoner_faerdige: 3, doegn_i_alt: 1, doegn_faerdige: 1, zoner_fejl: 0, tilstand: 'faerdig', afviste: [2] } }));
  await sov(100);
  const ban = [...af.d.querySelectorAll('#afvist-linjer .ban')];
  tjek('V-KONTI.1 banneret ved én afvist af to: kittets banner med navnet og "Skift API Token…"', ban.length === 1 && ban[0].classList.contains('danger') && ban[0].getAttribute('role') === 'alert' && ban[0].querySelector('.ord').textContent === "Cloudflare afviste API Tokenet «test@wi24rd.com's Account». Dens domæner hentes ikke." && ban[0].querySelector('button').textContent === 'Skift API Token…' && ban[0].querySelector('button').getAttribute('aria-label') === "Skift API Token for test@wi24rd.com's Account", ban.map(b => b.textContent).join());
  tjek('V-KONTI.1 fodlinjen følger samme regel: gul, "1 API Token afvist", navnet i title; ingen dobbelt linje i indholdet', af.d.getElementById('koe').dataset.status === 'warn' && af.d.querySelector('#koe').textContent.includes('1 API Token afvist') && koeTekst(af.d).textContent === "Cloudflare afviste API Tokenet «test@wi24rd.com's Account». Dens domæner hentes ikke." && af.d.getElementById('koe-besked').textContent === '', af.d.getElementById('koe').dataset.status + ' ' + koeTekst(af.d).textContent);
  const foerBan = ban[0];
  af.emit('hentekoe', { zone: null, zoner_i_alt: 3, zoner_faerdige: 3, doegn_i_alt: 1, doegn_faerdige: 1, zoner_fejl: 0, tilstand: 'faerdig', afviste: [2] }); await sov(10);
  tjek('V-KONTI.1 banneret tegnes ikke om ved hver melding fra køen (role="alert" læses ikke op igen)', af.d.querySelector('#afvist-linjer .ban') === foerBan);
  ban[0].querySelector('button').click(); await sov(30);
  tjek('V-KONTI.1 "Skift API Token…" i banneret åbner Indstillinger med formularen på den afviste række', aaben(af.d, 'indst') && !af.d.getElementById('skift-form').hidden && af.d.querySelector('#forb-liste [data-forbindelse="2"]').nextElementSibling === af.d.getElementById('skift-form') && af.d.getElementById('forb-2-skift').getAttribute('aria-expanded') === 'true');
  const roed = af.d.getElementById('forb-2-chip'), groen = af.d.getElementById('forb-1-chip');
  tjek('V-KONTI.1 rød chip "Afvist" på den afviste række (åbner Skift), grøn på den anden (→ Overblik)', roed.querySelector('.ord').textContent === 'Afvist' && roed.classList.contains('danger') && !roed.dataset.gaa && roed.getAttribute('aria-label') === "Skift API Token for test@wi24rd.com's Account" && groen.classList.contains('ok') && groen.dataset.gaa === 'overblik');
  af.d.getElementById('skift-annuller').click(); await sov(5);
  roed.click(); await sov(5);
  tjek('V-KONTI.1 klik på den røde chip åbner Skift API Token… på rækken', !af.d.getElementById('skift-form').hidden && af.d.querySelector('#forb-liste [data-forbindelse="2"]').nextElementSibling === af.d.getElementById('skift-form'));
  af.emit('hentekoe', { zone: null, zoner_i_alt: 3, zoner_faerdige: 0, doegn_i_alt: 1, doegn_faerdige: 0, zoner_fejl: 0, tilstand: 'fejl', fejl: { kode: 'afvist', status: 403 }, afviste: [1, 2] }); await sov(10);
  tjek('V-KONTI.1 alle afvist: intet banner, og køen står som i dag (rød, "stoppet")', !af.d.querySelector('#afvist-linjer .ban') && af.d.getElementById('koe').dataset.status === 'danger' && koeTekst(af.d).textContent.startsWith('Hentningen i baggrunden er stoppet: Cloudflare afviste API Tokenet'), koeTekst(af.d).textContent);
  af.emit('hentekoe', { zone: null, zoner_i_alt: 3, zoner_faerdige: 3, doegn_i_alt: 1, doegn_faerdige: 1, zoner_fejl: 0, tilstand: 'faerdig' }); await sov(10);
  tjek('V-KONTI.1 ingen afviste: banneret er væk, og fodlinjen er grøn', !af.d.querySelector('#afvist-linjer .ban') && af.d.getElementById('koe').dataset.status === 'ok');
  const afEn = side('#overblik', KONTI(TO, { koe_status: { zone: null, zoner_i_alt: 3, zoner_faerdige: 3, doegn_i_alt: 1, doegn_faerdige: 1, zoner_fejl: 0, tilstand: 'faerdig', afviste: [2] } }), 'en');
  await sov(100);
  tjek('V-KONTI.1 banneret på engelsk', afEn.d.querySelector('#afvist-linjer .ban .ord')?.textContent === "Cloudflare rejected the API Token “test@wi24rd.com's Account”. Its domains are not fetched." && afEn.d.querySelector('#afvist-linjer .ban button').textContent === 'Change API Token…', afEn.d.querySelector('#afvist-linjer')?.textContent);

  // Guiden: noten om flere konti under formularen, ikke klikbar.
  const gd = $(en, 'guide-flere');
  tjek('V-KONTI.1 guiden, trin "Dit API Token": noten om flere konti står under formularen og er ikke klikbar', gd && gd.closest('#guide-trin-token') && gd.textContent === 'Har du flere Cloudflare-konti? Tilføj dem bagefter under Indstillinger → Forbindelser.' && !gd.querySelector('a, button') && !gd.closest('a, button') && (en.d.getElementById('token-form').compareDocumentPosition(gd) & 4) !== 0);

  // Det viste navn: samme tabel som agent::vist_navn (cargo test vist_navn_som_ui_et).
  const tabel = JSON.parse(fs.readFileSync(path.join(repo, 'tests', 'faelles', 'vist-navn.json'), 'utf8')).tilfaelde;
  for (const sp of ['da', 'en']) {
    const x = side('', B2(), sp); await sov(5);
    const forkert = tabel.filter(t => x.w.hmRamme.vistNavn(t) !== (t[sp] ?? (sp === 'da' ? `Forbindelse ${t.id}` : `Connection ${t.id}`))).map(t => `${t.id}: ${x.w.hmRamme.vistNavn(t)}`);
    tjek(`V-KONTI.1 vistNavn (${sp}) giver samme navne som agent::vist_navn (${tabel.length} tilfælde)`, tabel.length >= 10 && !forkert.length, forkert.join(' · '));
  }

  // da/en har de samme nye nøgler, og ingen er tom.
  const NYE = ['grpForbindelser', 'forbTilfoej', 'forbOmdoeb', 'forbOmdoebH', 'forbNavnFelt', 'forbNavnNote', 'forbNavnGem', 'forbNavnGemt', 'forbStandard', 'forbFlereKonti', 'forbForbundet', 'forbDomaenerAria', 'forbOmdoebAria', 'forbSkiftAria', 'forbGlem', 'forbGlemAria', 'forbListe', 'forbFlereH', 'forbFlereNote', 'forbSkiftNote', 'glemForbH', 'glemForbP', 'afvistForb', 'afvistFlere', 'pilleAfvist', 'domGruppeAlle', 'domGruppeIngen', 'domGruppeAlleAria', 'domGruppeIngenAria', 'domaenerSerFlere', 'guideFlere'];
  const Tda = side('', B2(), 'da').w.hmSprog, Ten = side('', B2(), 'en').w.hmSprog;
  tjek('V-KONTI.1 da/en-paritet: de nye nøgler findes på begge sprog med samme pladsholdere', NYE.every(k => typeof Tda.T[k] === 'string' && typeof Ten.T[k] === 'string' && Tda.T[k] && Ten.T[k] && [...new Set(Tda.T[k].match(/\{\w+/g) || [])].sort().join() === [...new Set(Ten.T[k].match(/\{\w+/g) || [])].sort().join()), NYE.filter(k => !Tda.T[k] || !Ten.T[k]).join());
  tjek('V-KONTI.1 ental og flertal: "1 anden"/"2 andre", "1 API Token"/"2 API Tokens", "1 domæne"', Tda.fmt(Tda.T.forbFlereKonti, { navn: 'A', n: 1 }) === 'A + 1 anden' && Tda.fmt(Tda.T.forbFlereKonti, { navn: 'A', n: 2 }) === 'A + 2 andre' && Tda.fmt(Tda.T.pilleAfvist, { n: 1 }) === '1 API Token afvist' && Tda.fmt(Tda.T.pilleAfvist, { n: 2 }) === '2 API Tokens afvist' && Ten.fmt(Ten.T.pilleAfvist, { n: 2 }) === '2 API Tokens rejected' && Tda.fmt(Tda.T.domaenerSerFlere, { n: 1, m: 2 }) === '2 API Tokens ser 1 domæne i alt');
  tjek('V-KONTI.1 sikkerhedsporten: de fem kommandoer er tilladt, token_set og token_delete er væk (capabilities, build.rs, handleren)', ['forbindelser_hent', 'forbindelse_tilfoej', 'forbindelse_skift', 'forbindelse_omdoeb', 'forbindelse_glem', 'token_status'].every(c => cap.permissions.includes('allow-' + c.replace(/_/g, '-')) && fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8').includes(`"${c}"`)) && !['allow-token-set', 'allow-token-delete'].some(c => cap.permissions.includes(c)) && !/"token_(set|delete)"/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8')) && !/generate_handler!\[[^\]]*\btoken_(set|delete)\b/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'lib.rs'), 'utf8')) && !/token_(set|delete)/.test(ui('assets/ramme.js') + ui('assets/visning-indstillinger.js')));
}

// ── V-KONTI.1 FIX 1: delte domæner i Domæner (F2), ens navne (F1), samme API Token to gange (V1), fokus efter Omdøb (F3) og feltet ved kanten (V3) ──
{
  const $ = (s, id) => s.d.getElementById(id);
  const aabnIndst = async s => { $(s, 'indst-knap').click(); await sov(20); };
  const ENS = "test@wi24rd.com's Account";
  // Jans forsøg: forbindelse 1 ser hele kontoen, forbindelse 2 er et API Token til ét af dens domæner (z2). Ejeren er 1 (D3).
  const FS = [{ id: 1, cf_navn: 'Eksempel ApS', eget_navn: null, konti: 1, domaener: 2, afvist: false, hentet: true }, { id: 2, cf_navn: 'Kunde B', eget_navn: null, konti: 1, domaener: 1, afvist: false, hentet: true }];
  let dom = [{ id: 'z1', navn: 'wi24rd.com', til: true, ny: false, forbindelse: 1, forbindelser: [1] }, { id: 'z2', navn: 'abe.wi24rd.com', til: false, ny: false, forbindelse: 1, forbindelser: [1, 2] }];
  const delt = side('#overblik', B2({ forbindelser_hent: () => JSON.parse(JSON.stringify(FS)), domaener_hent: () => JSON.parse(JSON.stringify(dom)), domaener_saet: a => { dom = dom.map(d => ({ ...d, til: a.valgte.includes(d.id) })); return null; } }));
  await sov(80);
  delt.w.hmIndst.domaener(2); await sov(20);
  const grp = id => delt.d.querySelector(`#domaener-grupper [data-forbindelse="${id}"]`);
  const raekkerI = id => [...grp(id).querySelectorAll('tbody tr')].map(r => [r.querySelector('th .dom') ? r.querySelector('th .dom').textContent : r.querySelector('th')?.firstChild?.textContent, r.querySelector('.dom-hentes')?.textContent || ''].join('|'));
  const navnI = r => r.querySelector('th').textContent;
  tjek('V-KONTI.1 FIX 1 F2: et delt domæne står i begge grupper; noten "Hentes med «…»" kun i den, der ikke ejer det', aaben(delt.d, 'domaener') && grp(1).querySelectorAll('tbody tr').length === 2 && grp(2).querySelectorAll('tbody tr').length === 1 && !grp(1).querySelector('.dom-hentes') && grp(2).querySelector('.dom-hentes')?.textContent === 'Hentes med «Eksempel ApS»' && navnI(grp(2).querySelector('tbody tr')).startsWith('abe.wi24rd.com'), [...delt.d.querySelectorAll('#domaener-grupper tbody tr')].map(navnI).join(' | '));
  tjek('V-KONTI.1 FIX 1 F2: noten er ikke klikbar', !grp(2).querySelector('.dom-hentes').closest('button, a') && !grp(2).querySelector('.dom-hentes').querySelector('button, a'));
  tjek('V-KONTI.1 FIX 1 F2: "N API Tokens ser M domæner i alt" tæller hvert domæne én gang', $(delt, 'domaener-ser').textContent === '2 API Tokens ser 2 domæner i alt', $(delt, 'domaener-ser').textContent);
  tjek('V-KONTI.1 FIX 1 F2: gruppe 2\'s Vælg alle / Ingen gælder dens ene række (Vælg alle til, Ingen fra)', !grp(2).querySelectorAll('.raekke-knapper .btn')[0].disabled && grp(2).querySelectorAll('.raekke-knapper .btn')[1].disabled);
  const k2 = () => [1, 2].map(id => grp(id).querySelector('input[data-zone="z2"]'));
  const kontakt = k2()[1];
  kontakt.focus(); kontakt.checked = true; kontakt.dispatchEvent(new delt.w.Event('change', { bubbles: true }));
  const straks = k2().map(k => k.checked).join();
  await sov(40);
  tjek('V-KONTI.1 FIX 1 F2: kontakten i gruppe 2 vælger domænet; begge rækker følger med straks og efter omtegningen, og fokus bliver på kontakten', straks === 'true,true' && JSON.stringify(delt.kald.filter(k => k[0] === 'domaener_saet').pop()?.[1].valgte?.sort()) === '["z1","z2"]' && k2().every(k => k.checked) && delt.d.activeElement === grp(2).querySelector('input[data-zone="z2"]'), `${straks} → ${k2().map(k => k.checked).join()} ${delt.d.activeElement?.dataset?.fokus}`);
  grp(1).querySelector('input[data-zone="z2"]').click(); await sov(40);
  tjek('V-KONTI.1 FIX 1 F2: fra i gruppe 1 slår det også fra i gruppe 2 (ét valg pr. domæne)', k2().every(k => !k.checked) && JSON.stringify(delt.kald.filter(k => k[0] === 'domaener_saet').pop()?.[1].valgte) === '["z1"]');
  grp(2).querySelectorAll('.raekke-knapper .btn')[0].click(); await sov(40);
  tjek('V-KONTI.1 FIX 1 F2: Vælg alle i gruppe 2 vælger kun de rækker, gruppen viser', JSON.stringify(delt.kald.filter(k => k[0] === 'domaener_saet').pop()?.[1].valgte?.sort()) === '["z1","z2"]');

  // Tom gruppe: "står her, når zonelisten er hentet" kun før listen er hentet; bagefter "ser ingen domæner" (da og en).
  for (const [sp, foer, efter] of [['da', 'Domænerne står her, når zonelisten er hentet.', 'Dette API Token ser ingen domæner.'], ['en', 'The domains appear here once the zone list is fetched.', 'This API Token sees no domains.']]) {
    let hentet = false;
    const tom = side('#overblik', B2({ forbindelser_hent: () => [FS[0], { id: 3, cf_navn: null, eget_navn: null, konti: 0, domaener: 0, afvist: false, hentet }], domaener_hent: [{ id: 'z1', navn: 'wi24rd.com', til: true, ny: false, forbindelse: 1, forbindelser: [1] }] }), sp);
    await sov(80);
    tom.w.hmIndst.domaener(3); await sov(20);
    const tekst = () => tom.d.querySelector('#domaener-grupper [data-forbindelse="3"] tbody td.note')?.textContent;
    const t1 = tekst();
    hentet = true;
    await tom.w.hmRamme.hentForbindelser(); await sov(10);
    tjek(`V-KONTI.1 FIX 1 F2 (${sp}): tom gruppe før og efter den hentede zoneliste`, t1 === foer && tekst() === efter, `${t1} → ${tekst()}`);
  }

  // F1: en ny forbindelse med samme navn som en anden åbner Omdøb med noten; Domæner (mere end ét domæne) kommer bagefter. Annullér lader navnet stå.
  {
    let fs3 = [{ ...FS[0], cf_navn: ENS }];
    const ny = side('#overblik', B2({ forbindelser_hent: () => JSON.parse(JSON.stringify(fs3)), domaener_hent: [], domaener_saet: null, forbindelse_tilfoej: () => { fs3 = [...fs3, { id: 3, cf_navn: ENS, eget_navn: null, konti: 1, domaener: 2, afvist: false, hentet: true }]; return 3; } }));
    await sov(80);
    await aabnIndst(ny);
    $(ny, 'forb-tilfoej').click(); await sov(5);
    $(ny, 'skift-felt').value = 'api-token-nr-3'; $(ny, 'skift-form').dispatchEvent(new ny.w.Event('submit', { cancelable: true, bubbles: true })); await sov(120);
    tjek('V-KONTI.1 FIX 1 F1: samme viste navn efter den hentede zoneliste → Omdøb åbner for den nye med noten; Domæner venter', aaben(ny.d, 'omdoeb') && !aaben(ny.d, 'domaener') && !$(ny, 'omdoeb-ens').hidden && $(ny, 'omdoeb-ens').textContent === 'To forbindelser hedder det samme. Giv denne et navn, så du kan kende dem fra hinanden.' && $(ny, 'omdoeb-dialog').getAttribute('aria-describedby') === 'omdoeb-ens' && $(ny, 'omdoeb-felt').placeholder === ENS && ny.d.activeElement === $(ny, 'omdoeb-felt'), aabneDialoger(ny.d));
    $(ny, 'omdoeb-nej').click(); await sov(20);
    tjek('V-KONTI.1 FIX 1 F1: Annullér lader navnet stå, og derefter åbner Domæner ved den nye gruppe', !ny.kald.some(k => k[0] === 'forbindelse_omdoeb') && !aaben(ny.d, 'omdoeb') && aaben(ny.d, 'domaener') && ny.d.activeElement === $(ny, 'dom-gruppe-3-h'), aabneDialoger(ny.d) + ' ' + ny.d.activeElement?.id);
    ny.w.hmIndst.lukAlle(); await sov(5);
    ny.w.hmIndst.aabn(); await sov(10);
    $(ny, 'forb-3-omdoeb').click(); await sov(5);
    tjek('V-KONTI.1 FIX 1 F1: Omdøb… fra rækken har ikke noten', aaben(ny.d, 'omdoeb') && $(ny, 'omdoeb-ens').hidden && !$(ny, 'omdoeb-dialog').hasAttribute('aria-describedby'));
  }

  // V1: samme domæner som en forbindelse, der findes → fejlkoden med id; UI'et skriver navnet (da og en). Intet er tilføjet, og zones kaldes ikke.
  for (const [sp, tekst] of [['da', 'Dette API Token ser de samme domæner som «Eksempel ApS». Det er ikke tilføjet.'], ['en', 'This API Token sees the same domains as “Eksempel ApS”. It was not added.']]) {
    const v1 = side('#overblik', B2({ forbindelser_hent: () => JSON.parse(JSON.stringify(FS)), domaener_hent: [], forbindelse_tilfoej: () => { throw { kode: 'allerede_forbundet', detalje: '1' }; } }), sp);
    await sov(80);
    await aabnIndst(v1);
    $(v1, 'forb-tilfoej').click(); await sov(5);
    const zonesFoer = v1.kald.filter(k => k[0] === 'zones').length;
    $(v1, 'skift-felt').value = 'samme-api-token'; $(v1, 'skift-form').dispatchEvent(new v1.w.Event('submit', { cancelable: true, bubbles: true })); await sov(60);
    tjek(`V-KONTI.1 FIX 1 V1 (${sp}): allerede_forbundet viser forbindelsens navn; formularen står, og zonelisten hentes ikke`, $(v1, 'skift-status').textContent === tekst && $(v1, 'skift-status').classList.contains('fejl') && !$(v1, 'skift-form').hidden && v1.kald.filter(k => k[0] === 'zones').length === zonesFoer && v1.d.querySelectorAll('#forb-liste .forb-raekke').length === 2, $(v1, 'skift-status').textContent);
  }

  // F3: efter Omdøb (Gem, Annullér, Esc) har "Omdøb…" på rækken fokus, og "Navnet er gemt." står i rækken (role="status"), ikke øverst.
  {
    let fs4 = JSON.parse(JSON.stringify(FS));
    const f3 = side('#overblik', B2({ forbindelser_hent: () => JSON.parse(JSON.stringify(fs4)), domaener_hent: [], forbindelse_omdoeb: a => { fs4.find(f => f.id === a.id).eget_navn = a.navn; return null; } }));
    await sov(80);
    await aabnIndst(f3);
    $(f3, 'forb-2-omdoeb').focus(); $(f3, 'forb-2-omdoeb').click(); await sov(5);
    $(f3, 'omdoeb-felt').value = 'Kunden'; $(f3, 'omdoeb-gem').click(); await sov(40);
    const st = $(f3, 'forb-status');
    tjek('V-KONTI.1 FIX 1 F3: Gem → fokus på "Omdøb…" i den omdøbte (omtegnede) række, og beskeden står i rækken', !aaben(f3.d, 'omdoeb') && aaben(f3.d, 'indst') && f3.d.activeElement === $(f3, 'forb-2-omdoeb') && st.closest('[data-forbindelse="2"]') && st.textContent === 'Navnet er gemt.' && st.getAttribute('role') === 'status' && $(f3, 'indst-status').textContent === '' && f3.d.querySelector('[data-forbindelse="2"] .forb-navn').textContent === 'Kunden', `${f3.d.activeElement?.id} ${st.parentElement?.closest('[data-forbindelse]')?.dataset.forbindelse} "${st.textContent}"`);
    $(f3, 'forb-1-omdoeb').focus(); $(f3, 'forb-1-omdoeb').click(); await sov(5);
    const tomNu = st.textContent;
    $(f3, 'omdoeb-nej').click(); await sov(10);
    tjek('V-KONTI.1 FIX 1 F3: Annullér → fokus tilbage på "Omdøb…" på rækken; den gamle besked er væk', f3.d.activeElement === $(f3, 'forb-1-omdoeb') && tomNu === '' && !f3.kald.some(k => k[0] === 'forbindelse_omdoeb' && k[1].id === 1), f3.d.activeElement?.id);
    $(f3, 'forb-1-omdoeb').click(); await sov(5);
    $(f3, 'indst-h').focus();
    $(f3, 'omdoeb-dialog').dispatchEvent(new f3.w.Event('cancel')); $(f3, 'omdoeb-dialog').close(); await sov(10);
    tjek('V-KONTI.1 FIX 1 F3: Esc → fokus på "Omdøb…" på rækken (også når noget andet havde fokus før)', f3.d.activeElement === $(f3, 'forb-1-omdoeb'), f3.d.activeElement?.id);
    // Med én forbindelse: knappen i kassen og beskeden i rækken med API Tokenet.
    const en = side('#overblik', B2({ forbindelser_hent: () => [FS[0]], domaener_hent: [], forbindelse_omdoeb: null }));
    await sov(80);
    await aabnIndst(en);
    $(en, 'forb-omdoeb').click(); await sov(5);
    $(en, 'omdoeb-gem').click(); await sov(40);
    tjek('V-KONTI.1 FIX 1 F3: med én forbindelse får "Omdøb…" fokus, og beskeden står i rækken med API Tokenet', en.d.activeElement === $(en, 'forb-omdoeb') && $(en, 'forb-status').closest('#forb-noegle-raekke') && $(en, 'forb-status').textContent === 'Navnet er gemt.', en.d.activeElement?.id);
    en.w.hmIndst.lukAlle(); await sov(5);
    tjek('V-KONTI.1 FIX 1 F3: når popuppen lukkes, ryddes beskeden', $(en, 'forb-status').textContent === '' && $(en, 'forb-status').closest('#forb-hjem'));
  }

  // V3: "Skift API Token…" fra banneret: feltet har fokus (rul og kant prøves i fotobogen, konti-afvist-skift med fokus).
  {
    const KOE = { zone: null, navn: null, zoner_i_alt: 3, zoner_faerdige: 3, doegn_i_alt: 93, doegn_faerdige: 93, zoner_fejl: 0, tilstand: 'faerdig', afviste: [2] };
    const v3 = side('#overblik', B2({ forbindelser_hent: () => FS.map(f => ({ ...f, afvist: f.id === 2 })), domaener_hent: [], koe_status: KOE }));
    await sov(120);
    v3.d.querySelector('#afvist-linjer .ban button')?.click(); await sov(20);
    tjek('V-KONTI.1 FIX 1 V3: Skift fra banneret: formularen står under rækken, og feltet har fokus', aaben(v3.d, 'indst') && v3.d.querySelector('#forb-liste [data-forbindelse="2"]')?.nextElementSibling === $(v3, 'skift-form') && v3.d.activeElement === $(v3, 'skift-felt'), v3.d.activeElement?.id);
    const fotoSide = SIDER.find(x => x.id === 'konti-afvist-skift');
    tjek('V-KONTI.1 FIX 1 V3: fotobogen ruller ikke selv på siden og kræver fokus i feltet inden for kanten', fotoSide && !fotoSide.rul && fotoSide.fokus === '#skift-felt');
  }

  // Formularen overlever en omtegning af listen, mens den står åben (den hentes ikke med id efter omtegningen).
  {
    let navn1 = null;
    const om = side('#overblik', B2({ forbindelser_hent: () => FS.map(f => ({ ...f, eget_navn: f.id === 1 ? navn1 : null })), domaener_hent: [] }));
    await sov(80);
    await aabnIndst(om);
    $(om, 'forb-2-skift').click(); await sov(5);
    const foerRaekke = om.d.querySelector('#forb-liste [data-forbindelse="2"]');
    navn1 = 'Kunden';
    await om.w.hmRamme.hentForbindelser(); await sov(10);
    const r2 = om.d.querySelector('#forb-liste [data-forbindelse="2"]');
    tjek('V-KONTI.1 FIX 1: en omtegning af listen med formularen åben lægger den samme formular under rækken igen', r2 !== foerRaekke && om.d.getElementById('skift-form') && r2.nextElementSibling === om.d.getElementById('skift-form') && !om.d.getElementById('skift-form').hidden && ![...om.d.getElementById('forb-liste').childNodes].some(n => n.nodeType === 3), `${r2 !== foerRaekke} ${Boolean(om.d.getElementById('skift-form'))} ${r2?.nextElementSibling?.id} ${om.d.getElementById('skift-form').hidden}`);
  }

  // da/en-paritet for de nye nøgler, og fejlkoden findes i Rust og på begge sprog.
  const Tda = side('', B2(), 'da').w.hmSprog, Ten = side('', B2(), 'en').w.hmSprog;
  const NYE = ['domHentesMed', 'domIngenSer', 'forbNavnEns'];
  tjek('V-KONTI.1 FIX 1 da/en-paritet: de nye nøgler og fejlteksten findes på begge sprog med samme pladsholdere', [...NYE.map(k => [Tda.T[k], Ten.T[k]]), [Tda.T.fejl.allerede_forbundet, Ten.T.fejl.allerede_forbundet]].every(([a, b]) => typeof a === 'string' && typeof b === 'string' && a && b && a !== b && [...new Set(a.match(/\{\w+/g) || [])].sort().join() === [...new Set(b.match(/\{\w+/g) || [])].sort().join()) && /"allerede_forbundet"/.test(fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'cf.rs'), 'utf8')));
  tjek('V-KONTI.1 FIX 1 sikkerhedsporten: ingen nye kommandoer eller tilladelser (de fem fra B1, token_status og aabn_api_token)', JSON.stringify(cap.permissions.filter(p => /forbindels|token/.test(p)).sort()) === JSON.stringify(['allow-aabn-api-token', 'allow-forbindelse-glem', 'allow-forbindelse-omdoeb', 'allow-forbindelse-skift', 'allow-forbindelse-tilfoej', 'allow-forbindelser-hent', 'allow-token-status']), JSON.stringify(cap.permissions.filter(p => /forbindels|token/.test(p))));
}

// ── V-SUBDOM.1 B2: afsnittet "Subdomæner" i Besøgende og Angreb, og filteret pr. subdomæne ──
{
  const DOM = 'zone=z1&navn=wi24rd.com', sidst = (x, c) => x.kald.filter(k => k[0] === c).pop();
  /* subdomaener regner for den periode, visningen spørger om (som Rust). */
  const subFn = (spec, x) => a => subSvar(a.fra, a.til, spec, x);
  const BESV = x => DYK({ besoegende: a => (a.vaert === 'api' ? BES_API : a.vaert != null && !a.sti ? BES_SHOP : BES_VAERT), trafik_dag: B2C_TRAFIK, subdomaener: subFn(SUB_FIRE), ...x });
  const s = side('#besoegende?' + DOM, BESV()), en = side('#besoegende?' + DOM, BESV(), 'en', 'macos');
  await sov(100);
  const { d, w } = s, q = x => d.querySelector('#visning-besoegende ' + x), qa = x => [...d.querySelectorAll('#visning-besoegende ' + x)];
  const sek = q('#besoeg-sub'), rk = sek ? [...sek.querySelectorAll('tbody tr')] : [], navne = rk.map(r => r.querySelector('th').textContent);
  tjek('SUB Besøgende: afsnittet står efter grafen med kittets tabel og kolonnerne Subdomæne · Besøg · Forespørgsler · Angreb · Andel', sek && sek.querySelector('h2').textContent === 'Subdomæner' && sek.previousElementSibling === q('#besoeg-graf') && sek.querySelector('.tabel') && [...sek.querySelectorAll('thead th')].map(x => x.textContent).join(' · ') === 'Subdomæne · Besøg · Forespørgsler · Angreb · Andel', sek && [...sek.querySelectorAll('thead th')].map(x => x.textContent).join(' · '));
  tjek('SUB Besøgende: kaldet har zonen og visningens periode; domænet selv står som sit eget navn, www som www.<domæne>, og IP-rækken som tekst', JSON.stringify(sidst(s, 'subdomaener')[1]) === JSON.stringify({ zone: 'z1', fra: '2026-10-30', til: '2026-11-05' }) && navne.join() === 'wi24rd.com,api.wi24rd.com,www.wi24rd.com,shop.wi24rd.com,blog.wi24rd.com,Kaldt med IP-adresse', navne.join());
  const besoegSum = rk.reduce((a, r) => a + Number(r.querySelectorAll('td')[0].textContent.replace(/\D/g, '')), 0), forvent = 7 * SUB_FIRE.reduce((a, x) => a + x[2], 0);
  tjek('SUB summen af Besøg i tabellen er domænets besøg for perioden (alle værter)', besoegSum === forvent && forvent === 3549, `${besoegSum} / ${forvent}`);
  const andel = rk.map(r => r.querySelectorAll('td')[3].textContent);
  tjek('SUB Andel er andelen af forespørgslerne og er ikke klikbar', andel[0] === '77,9 %' && rk.every(r => !r.querySelectorAll('td')[3].querySelector('button, [data-gaa], [data-dyk]')), andel.join());
  const ip = rk.find(r => r.textContent.startsWith('Kaldt med IP-adresse'));
  tjek('SUB [ip]-rækken er ikke klikbar (ingen knap, intet mål)', ip && !ip.querySelector('button, [data-gaa], [data-dyk], [tabindex]'));
  const shop = rk.find(r => r.querySelector('th').textContent === 'shop.wi24rd.com'), navnKnap = shop && shop.querySelector('th button'), talKnapper = shop ? [...shop.querySelectorAll('td button')] : [];
  tjek('SUB rækken: navnet er en knap (Tab-stop, Enter/mellemrum) med aria-label "Vis Besøgende for …"; Besøg, Forespørgsler og Angreb er uden ekstra Tab-stop (FIX 1: hvert tal sit eget mål, se FIX1-testene)', navnKnap && navnKnap.tagName === 'BUTTON' && navnKnap.getAttribute('aria-label') === 'Vis Besøgende for shop.wi24rd.com' && navnKnap.dataset.gaa === `besoegende?${DOM}&vaert=shop.wi24rd.com` && navnKnap.tabIndex === 0 && talKnapper.length === 3 && talKnapper.every(b => b.tabIndex === -1), navnKnap && navnKnap.dataset.gaa);
  tjek('SUB noterne: DNS only står altid under tabellen; "Pr. subdomæne fra" kun når tallene ikke når hele perioden tilbage', q('#besoeg-sub .sub-dns')?.textContent === 'Kun trafik gennem Cloudflare. Et subdomæne, der er «DNS only», har ingen tal her.' && !q('#besoeg-sub .sub-fra') && !q('#besoeg-sub .sub-dns button'));
  tjek('SUB engelsk: overskrift, kolonner, IP-rækken og aria-label', en.d.querySelector('#besoeg-sub h2')?.textContent === 'Subdomains' && [...en.d.querySelectorAll('#besoeg-sub thead th')].map(x => x.textContent).join() === 'Subdomain,Visits,Requests,Attacks,Share' && en.d.querySelector('#besoeg-sub tbody').textContent.includes('Called by IP address') && en.d.querySelector('#besoeg-sub tbody th button').getAttribute('aria-label') === 'Show Visitors for wi24rd.com');

  // Mest besøgte sider: samme sti på to subdomæner er to rækker, med subdomænet ved stien; klik åbner stien på den vært.
  const stier = qa('#besoeg-sider .besoeg-sider tbody th button').filter(b => b.textContent.startsWith('/'));
  const stiAf = b => b.textContent.slice(0, b.textContent.length - (b.querySelector('.besoeg-vaert')?.textContent.length || 0));
  const skraa = stier.filter(b => stiAf(b) === '/');
  const shopRod = skraa.find(b => b.querySelector('.besoeg-vaert')?.textContent === 'shop.wi24rd.com');
  tjek('SUB Mest besøgte sider: "/" på domænet selv, shop og blog er tre rækker; subdomænet står ved stien (som tekst), domænet selv uden', skraa.length === 3 && shopRod && stier.find(b => b.textContent === '/')?.querySelector('.besoeg-vaert') === null && shopRod.getAttribute('aria-label') === 'Vis visninger af / på shop.wi24rd.com pr. dag (320 visninger)', stier.map(b => b.textContent).join(' | '));
  tjek('SUB et klik på stien på et subdomæne åbner stien på den vært; på domænet selv stien på domænet', shopRod && new URLSearchParams(shopRod.dataset.gaa.split('?')[1]).get('sti') === '/' && new URLSearchParams(shopRod.dataset.gaa.split('?')[1]).get('vaert') === 'shop.wi24rd.com' && new URLSearchParams(stier.find(b => b.textContent === '/').dataset.gaa.split('?')[1]).get('vaert') === 'wi24rd.com');

  // Filteret: klik på rækken sætter vaert og chippen; Ikke pr. subdomæne; × fjerner det; tilbage/frem.
  await klik(s, navnKnap, 120);
  const chip = q('.besoeg-vaert-chip');
  tjek('SUB klik på et subdomæne: adressen og kaldet har værten, og chippen "Subdomæne: shop.wi24rd.com" står', w.location.hash === `#besoegende?${DOM}&vaert=shop.wi24rd.com` && sidst(s, 'besoegende')[1].vaert === 'shop' && chip && chip.textContent === 'Subdomæne: shop.wi24rd.com' && chip.getAttribute('aria-label') === 'Fjern filtret Subdomæne: shop.wi24rd.com' && chip.dataset.gaa === `besoegende?${DOM}`, w.location.hash);
  const fl = qa('.besoeg-fliser > *').map(x => x.textContent);
  tjek('SUB filtreret: fliserne med unikke besøgende står ikke (FIX 1); besøg og forespørgsler på værten de seneste 30 dage står med tal', fl.length === 2 && !fl.some(t => t.includes('Unikke besøgende')) && fl.some(t => t.includes('Besøg på shop.wi24rd.com på 30 dage') && t.includes('90')) && fl.some(t => t.includes('Forespørgsler til shop.wi24rd.com på 30 dage') && t.includes('4.290')) && JSON.stringify(s.kald.filter(k => k[0] === 'subdomaener').slice(-2).map(k => [k[1].fra, k[1].til])) === JSON.stringify([['2026-10-30', '2026-11-05'], ['2026-10-07', '2026-11-05']]), fl.join(' | '));
  tjek('SUB filtreret: graferne er besøg og forespørgsler pr. dag på værten (7 dage), og et klik på en dag viser dagen med samme filter', q('#besoeg-graf h2')?.textContent === 'Besøg på shop.wi24rd.com pr. dag' && q('#besoeg-graf-foresp h2')?.textContent === 'Forespørgsler til shop.wi24rd.com pr. dag' && qa('#besoeg-graf .dyk-soejle').length === 7 && q('#besoeg-graf .dyk-soejle[data-gaa]')?.dataset.gaa === `besoegende?${DOM}&vaert=shop.wi24rd.com&fra=2026-10-30&til=2026-10-30`, q('#besoeg-graf .dyk-soejle[data-gaa]')?.dataset.gaa);
  tjek('SUB filtreret (FIX 1): lande og robotter er værtens, uden IP-klasserne; afsnittet Subdomæner står ikke', qa('#besoeg-lande tbody th').map(x => x.textContent).join() === 'Danmark,USA,Tyskland' && qa('#besoeg-robotter tbody tr').length === 2 && !q('#besoeg-robotter .besoeg-klasse') && !q('.sub-ikke') && !q('#besoeg-sub'), qa('#besoeg-lande tbody th').map(x => x.textContent).join());
  tjek('SUB filtreret: Mest besøgte sider er værtens (fra Rust), uden navnet ved hver sti', qa('#besoeg-sider .besoeg-sider tbody th button').map(b => b.textContent).join() === '/,/kurv' && !q('#besoeg-sider .besoeg-vaert'));
  w.history.back(); await sov(150);
  tjek('SUB tilbage: uden filter, med afsnittet', w.location.hash === `#besoegende?${DOM}` && sidst(s, 'besoegende')[1].vaert === null && q('#besoeg-sub') && !q('.besoeg-vaert-chip'), w.location.hash);
  w.history.forward(); await sov(150);
  tjek('SUB frem: filteret igen', w.location.hash === `#besoegende?${DOM}&vaert=shop.wi24rd.com` && sidst(s, 'besoegende')[1].vaert === 'shop' && q('.besoeg-vaert-chip'), w.location.hash);
  await klik(s, q('.besoeg-vaert-chip'), 120);
  tjek('SUB × fjerner filteret pr. subdomæne', w.location.hash === `#besoegende?${DOM}` && !q('.besoeg-vaert-chip') && sidst(s, 'besoegende')[1].vaert === null, w.location.hash);
  // Et andet domæne nulstiller filteret.
  const sk = side(`#besoegende?${DOM}&periode=30&vaert=shop.wi24rd.com`, BESV());
  await sov(100);
  const v = zoneVaelger(sk.d); v.value = 'z2'; v.dispatchEvent(new sk.w.Event('change')); await sov(120);
  tjek('SUB et andet domæne: samme periode, men intet filter pr. subdomæne', sk.w.location.hash.includes('zone=z2') && sk.w.location.hash.includes('periode=30') && !sk.w.location.hash.includes('vaert='), sk.w.location.hash);
  // Et navn i adressen uden for domænet (her domænet over xyz.wi24rd.com) eller med ulovlige tegn er intet filter.
  const ude = side('#besoegende?zone=z2&navn=xyz.wi24rd.com&vaert=wi24rd.com', BESV()), ugyldig = side(`#besoegende?${DOM}&vaert=${encodeURIComponent('<b>.wi24rd.com')}`, BESV());
  await sov(100);
  tjek('SUB et navn uden for domænet eller med ulovlige tegn i adressen er intet filter', sidst(ude, 'besoegende')[1].vaert === null && !ude.d.querySelector('.besoeg-vaert-chip') && sidst(ugyldig, 'besoegende')[1].vaert === null && !ugyldig.d.querySelector('.besoeg-vaert-chip') && ugyldig.d.querySelector('#besoeg-sub'));

  // Et domæne med én vært ser ud præcis som før (subdomaener fandtes ikke).
  const BES1 = x => DYK({ besoegende: BESOEG_UD, trafik_dag: B2C_TRAFIK, ...x });
  const foer = side('#besoegende?' + DOM, BES1()), efter = side('#besoegende?' + DOM, BES1({ subdomaener: subFn(SUB_EN) })), ipEn = side('#besoegende?' + DOM, BES1({ subdomaener: subFn([...SUB_EN, ['[ip]', 30, 0, 12, 14]]) }));
  await sov(120);
  const html = x => x.d.getElementById('besoegende-rod').outerHTML;
  tjek('SUB et domæne med én vært: Besøgende er uændret (samme DOM som uden kommandoen), også med en IP-række', efter.kald.some(k => k[0] === 'subdomaener') && html(foer) === html(efter) && html(foer) === html(ipEn) && !efter.d.querySelector('#besoeg-sub'));
  const vfoer = side('#vaernet?' + DOM + '&periode=30', DYK()), vefter = side('#vaernet?' + DOM + '&periode=30', DYK({ subdomaener: subFn(SUB_EN) }));
  await sov(150);
  tjek('SUB et domæne med én vært: Angreb er uændret (samme DOM som uden kommandoen)', vefter.kald.some(k => k[0] === 'subdomaener') && vfoer.d.getElementById('vagt').outerHTML === vefter.d.getElementById('vagt').outerHTML && !vefter.d.querySelector('#vg-sub'));

  // Andre (n), Pr. subdomæne fra, afslag, loftet over sider, kun uden filter, og et navn med tegn, der skal undslippes.
  const mange = [...SUB_FIRE.slice(0, 5), ...Array.from({ length: 18 }, (_, i) => [`s${i + 1}`, 50 - i, 1, 0, 0]), ['[andre]', 5, 1, 0, 0]];
  const m = side('#besoegende?' + DOM, BESV({ subdomaener: subFn(mange) }));
  await sov(120);
  const mr = [...m.d.querySelectorAll('#besoeg-sub .sub-tabel')[0].querySelectorAll('tbody tr')], sidsteR = mr.at(-1);
  const flere = m.d.querySelector('#besoeg-sub details.sub-flere');
  tjek('SUB flere end 20 værter: 20 rækker og en sidste "Andre (4)" (3 navne + [andre]), som ikke er klikbar; navnene kan åbnes under "Vis 3 subdomæner mere"', mr.length === 21 && sidsteR.querySelector('th').textContent === 'Andre (4)' && !sidsteR.querySelector('button') && sidsteR.querySelectorAll('td')[0].textContent === String(7 * 4) && flere && flere.querySelector('summary').textContent === 'Vis 3 subdomæner mere' && flere.querySelectorAll('tbody tr th button').length === 3, `${mr.length} ${sidsteR.textContent}`);
  const fra = side('#besoegende?' + DOM, BESV({ subdomaener: subFn(SUB_FIRE, { trafik_fra: '2026-11-01', angreb_fra: '2026-10-07' }) })), fraEn = side('#besoegende?' + DOM, BESV({ subdomaener: subFn(SUB_FIRE, { trafik_fra: '2026-11-01' }) }), 'en');
  await sov(120);
  tjek('SUB "Pr. subdomæne fra {dato}." under tabellen, når tallene ikke når hele perioden tilbage (da/en)', fra.d.querySelector('#besoeg-sub .sub-fra')?.textContent === 'Pr. subdomæne fra 1. november.' && fraEn.d.querySelector('#besoeg-sub .sub-fra')?.textContent === 'Per subdomain from 1 November.', fra.d.querySelector('#besoeg-sub .sub-fra')?.textContent + ' / ' + fraEn.d.querySelector('#besoeg-sub .sub-fra')?.textContent);
  const afv = side('#besoegende?' + DOM, BESV({ subdomaener: subFn([], { trafik_afvist: true, sider_afskaaret: true }) }));
  await sov(120);
  tjek('SUB Cloudflare afviste: teksten i stedet for tabellen, og noten om loftet under Mest besøgte sider', afv.d.querySelector('#besoeg-sub .sub-ikke-tilg')?.textContent === 'Cloudflare svarede ikke på subdomænerne for dette domæne.' && !afv.d.querySelector('#besoeg-sub table') && afv.d.querySelector('#besoeg-sider .besoeg-side-afskaaret')?.textContent === 'Kun de mest besøgte sider er med: Cloudflare sendte højst 10.000 rækker.');
  const land = side('#besoegende?' + DOM + '&land=DK', BESV({ besoegende: BESOEG_LAND }));
  await sov(120);
  tjek('SUB afsnittet står kun uden filter (ikke med et land)', !land.d.querySelector('#besoeg-sub') && land.d.querySelector('#besoeg-lande'));
  const ond = '"><img src=x onerror=alert(1)>';
  const esc = side('#besoegende?' + DOM, BESV({ subdomaener: subFn([...SUB_FIRE.slice(0, 2), [ond, 20, 1, 0, 0]]) }));
  await sov(120);
  const escR = [...esc.d.querySelectorAll('#besoeg-sub tbody th')].map(x => x.textContent);
  tjek('SUB en vært med tegn, der skal undslippes, står som tekst (intet element bliver til)', escR.includes(ond + '.wi24rd.com') && !esc.d.querySelector('#besoeg-sub img') && esc.d.querySelectorAll('img[src="x"]').length === 0, escR.join(' | '));

  // Angreb: afsnittet, klik, filteret og "Ikke pr. subdomæne".
  const ANG = x => DYK({ subdomaener: subFn(SUB_FIRE), sti200_oversigt: null, sikkerhedsfund_oversigt: null, email_oversigt: null, ...x });
  const a = side('#vaernet?' + DOM + '&periode=30', ANG()), aEn = side('#vaernet?' + DOM + '&periode=30', ANG(), 'en');
  await sov(150);
  const aq = x => a.d.querySelector('#visning-vaernet ' + x), asek = aq('#vg-sub'), ashop = asek && [...asek.querySelectorAll('tbody th button')].find(b => b.textContent === 'shop.wi24rd.com');
  tjek('SUB Angreb: afsnittet står efter søjlerne og før reglerne, med perioden fra dyk', asek && asek.previousElementSibling === aq('#vg-dage') && asek.nextElementSibling === aq('#vg-regler') && JSON.stringify(sidst(a, 'subdomaener')[1]) === JSON.stringify({ zone: 'z1', fra: '2026-10-05', til: '2026-11-03' }) && asek.querySelectorAll('tbody tr').length === 6, asek && asek.previousElementSibling?.id);
  tjek('SUB Angreb: rækken åbner Angreb for subdomænet ("Vis Angreb for …"), og Angreb-kolonnen er angreb uden rutine', ashop && ashop.getAttribute('aria-label') === 'Vis Angreb for shop.wi24rd.com' && new URLSearchParams(ashop.dataset.dyk).get('vaert') === 'shop.wi24rd.com' && new URLSearchParams(ashop.dataset.dyk).get('periode') === '30' && ashop.closest('tr').querySelectorAll('td')[2].textContent === '2.310' && aEn.d.querySelector('#vg-sub tbody th button').getAttribute('aria-label') === 'Show Attacks for wi24rd.com', ashop && ashop.dataset.dyk);
  await klik(a, ashop, 150);
  const achip = a.d.querySelector('#dyk-filtre .ang-vaert-chip');
  tjek('SUB Angreb filtreret: adressen har værten, dyk spørges uden filtre, og chippen står i filterlinjen', a.w.location.hash === `#vaernet?${DOM}&periode=30&vaert=shop.wi24rd.com` && JSON.stringify(sidsteDyk(a).filtre) === '[]' && achip && achip.textContent === 'Subdomæne: shop.wi24rd.com' && achip.dataset.gaa === `vaernet?${DOM}&periode=30`, a.w.location.hash);
  const afl = [...a.d.querySelectorAll('#visning-vaernet .sub-fliser > *')].map(x => x.textContent);
  tjek('SUB Angreb filtreret: fliserne er angreb og afviste på værten i perioden, og søjlerne har en søjle pr. dag med to serier', afl.length === 2 && afl[0].includes('Angreb på shop.wi24rd.com') && afl[0].includes('2.310') && afl[1].includes('Afviste på shop.wi24rd.com') && afl[1].includes('2.400') && aq('#sub-dage h2')?.textContent === 'Angreb og afviste på shop.wi24rd.com pr. dag' && a.d.querySelectorAll('#sub-dage .dyk-soejle').length === 30 && a.d.querySelectorAll('#sub-dage .dyk-soejle')[0].querySelectorAll('rect.vg-s-edge, rect.vg-s-server').length === 2, afl.join(' | '));
  const afsnitH = [...a.d.querySelectorAll('#visning-vaernet .vg-blok h2')].map(h => h.textContent);
  tjek('SUB Angreb filtreret (FIX 1): regler, lande, stier, "De seneste" og Cloudflares egne fund står ikke; ingen af domænets tal står', afsnitH.join() === 'Angreb og afviste på shop.wi24rd.com pr. dag' && !a.d.querySelector('#visning-vaernet .sub-ikke') && !aq('#vg-regler') && !aq('#vg-seneste') && !aq('#vg-kort') && !aq('.dyk-lister') && !aq('#vg-sub'), afsnitH.join());
  const dagS = [...a.d.querySelectorAll('#sub-dage .dyk-soejle[data-dyk]')].at(-1);
  tjek('SUB Angreb filtreret: et klik på en dag viser dagen med samme filter', dagS && new URLSearchParams(dagS.dataset.dyk).get('dag') === '2026-11-03' && new URLSearchParams(dagS.dataset.dyk).get('vaert') === 'shop.wi24rd.com');
  a.w.history.back(); await sov(150);
  tjek('SUB Angreb tilbage: uden filter, med afsnittet', a.w.location.hash === `#vaernet?${DOM}&periode=30` && aq('#vg-sub') && !a.d.querySelector('.ang-vaert-chip'), a.w.location.hash);
  a.w.history.forward(); await sov(150);
  tjek('SUB Angreb frem: filteret igen', a.w.location.hash.endsWith('&vaert=shop.wi24rd.com') && a.d.querySelector('.ang-vaert-chip'), a.w.location.hash);
  await klik(a, a.d.querySelector('.ang-vaert-chip'), 150);
  tjek('SUB Angreb × fjerner filteret', a.w.location.hash === `#vaernet?${DOM}&periode=30` && !a.d.querySelector('.ang-vaert-chip') && aq('#vg-sub'), a.w.location.hash);
  const ar = side(`#vaernet?${DOM}&periode=30&regel=${encodeURIComponent(REACT)}`, ANG());
  await sov(150);
  tjek('SUB Angreb: afsnittet står ikke med et filter (regel)', !ar.d.querySelector('#vg-sub') && !ar.kald.some(k => k[0] === 'subdomaener'));
  const aAfv = side(`#vaernet?${DOM}&periode=30&vaert=shop.wi24rd.com`, ANG({ subdomaener: subFn([], { angreb_afvist: true }) }));
  await sov(150);
  tjek('SUB Angreb filtreret, Cloudflare afviste: teksten står, fliserne har intet tal', aAfv.d.querySelector('#visning-vaernet .sub-ikke-tilg')?.textContent === 'Cloudflare svarede ikke på subdomænerne for dette domæne.' && [...aAfv.d.querySelectorAll('.sub-fliser > *')].every(f => f.textContent.includes('–') && !f.querySelector('[data-rul]')));
  const aSkift = side(`#vaernet?${DOM}&periode=30&vaert=shop.wi24rd.com`, ANG());
  await sov(150);
  const av = zoneVaelger(aSkift.d); av.value = 'z2'; av.dispatchEvent(new aSkift.w.Event('change')); await sov(150);
  tjek('SUB Angreb: et andet domæne nulstiller filteret pr. subdomæne', aSkift.w.location.hash.includes('zone=z2') && !aSkift.w.location.hash.includes('vaert='), aSkift.w.location.hash);

  // da/en-paritet, sikkerhedsporten og notifikationerne.
  const Tda = side('', B2(), 'da').w.hmSprog.T.sub, Ten = side('', B2(), 'en').w.hmSprog.T.sub;
  const ph = t => [...new Set(t.match(/\{\w+/g) || [])].sort().join();
  tjek('SUB da/en-paritet: samme nøgler, ingen tomme, samme pladsholdere, og forskellig tekst', Object.keys(Tda).sort().join() === Object.keys(Ten).sort().join() && Object.keys(Tda).length === 47 && Object.keys(Tda).every(k => typeof Tda[k] === 'string' && Tda[k] && Ten[k] && ph(Tda[k]) === ph(Ten[k]) && Tda[k] !== Ten[k]), Object.keys(Tda).filter(k => ph(Tda[k]) !== ph(Ten[k]) || Tda[k] === Ten[k]).join());
  const brugere = fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => f.endsWith('.js') && /'subdomaener'/.test(ui('assets/' + f)));
  const notif = ['notify.rs', 'agent.rs', 'overblik.rs'].map(f => fs.readFileSync(path.join(repo, 'src-tauri', 'src', f), 'utf8')).join('\n');
  tjek('SUB ingen vært i notifikationerne: kun Besøgende og Angreb spørger om subdomænerne, og notifikationer, menulinje og Overblik kender dem ikke', brugere.sort().join() === 'visning-besoegende.js,visning-vaernet.js' && !/vaert::|v_fw|subdomaen|clientRequestHTTPHost/.test(notif), brugere.join());
  const kode = ['visning-besoegende.js', 'visning-vaernet.js', 'vg-tegn.js'].map(f => udenKommentarer(ui('assets/' + f))).join('\n');
  tjek('SUB værtsnavne kun som tekst: ingen innerHTML, insertAdjacentHTML eller outerHTML =, og kommandoen er tilladt', !/innerHTML|insertAdjacentHTML|outerHTML\s*=|document\.write/.test(kode) && cap.permissions.includes('allow-subdomaener') && fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8').includes('"subdomaener",'));
  const fotoSub = SIDER.filter(x => x.id.startsWith('subdom-'));
  tjek('SUB fotobogen har Besøgende og Angreb ufiltreret og filtreret for wi24rd.com og et domæne uden subdomæner', fotoSub.map(x => x.id).join() === 'subdom-besoegende,subdom-besoegende-sider,subdom-besoegende-filter,subdom-besoegende-filter-lande,subdom-besoegende-filter-tom,subdom-angreb,subdom-angreb-filter,subdom-besoegende-uden,subdom-angreb-uden,subdom-besoegende-henter' && fotoSub.every(x => x.ekstra));
}

// ── V-SUBDOM.1 FIX 1: ingen overskrift uden tal, hvert tal sit mål, lande og robotter pr. subdomæne, noten om dage på loftet ──
{
  const DOM = 'zone=z1&navn=wi24rd.com', sidst = (x, c) => x.kald.filter(k => k[0] === c).pop();
  const subFn = (spec, x) => a => subSvar(a.fra, a.til, spec, x);
  /* Besøgende: værten api har ingen lande eller robotter; shop har sine egne (BES_SHOP). Med et land er grafen landets besøg på værten pr. dag. */
  const SHOP_LAND = { ...BES_SHOP, land: 'DK', besoeg30: { n: 60, med: 30, dage: 30 }, dage: BES_SHOP.dage.map((x, i) => ({ dag: x.dag, n: i === 3 ? null : 2 })) };
  const BESV = x => DYK({ besoegende: a => (a.vaert === 'api' ? BES_API : a.vaert != null && a.land ? SHOP_LAND : a.vaert != null && !a.sti ? BES_SHOP : BES_VAERT), trafik_dag: B2C_TRAFIK, subdomaener: subFn(SUB_FIRE), ...x });
  /* Angreb, og Besøgende efter et klik på et tal i Angrebs tabel. */
  const ANG = x => DYK({ subdomaener: subFn(SUB_FIRE), sti200_oversigt: null, sikkerhedsfund_oversigt: null, email_oversigt: null, besoegende: a => (a.vaert != null ? BES_SHOP : BES_VAERT), ...x });
  /* Et afsnit (h2 i #…-rod) uden andet end overskriften og indledningen er en "overskrift uden tal". */
  const tommeAfsnit = (d, rod) => [...d.querySelectorAll(rod + ' .vg-blok')].filter(b => ![...b.children].some(c => c.tagName !== 'H2' && !c.classList.contains('vg-intro') && c.textContent.trim())).map(b => b.querySelector('h2')?.textContent);
  const hash = (b, k) => new URLSearchParams((b.dataset.gaa || b.dataset.dyk || '').replace(/^[a-z]+\?/, ''));

  // F1, Besøgende filtreret: ingen tomme afsnit, ingen "Ikke pr. subdomæne", lande og robotter er værtens, linjen under chippen.
  const s = side(`#besoegende?${DOM}&vaert=shop.wi24rd.com`, BESV()), en = side(`#besoegende?${DOM}&vaert=shop.wi24rd.com`, BESV(), 'en');
  const tom = side(`#besoegende?${DOM}&vaert=api.wi24rd.com`, BESV());
  await sov(150);
  const q = x => s.d.querySelector('#visning-besoegende ' + x), qa = x => [...s.d.querySelectorAll('#visning-besoegende ' + x)];
  tjek('FIX1 F1 Besøgende filtreret: intet afsnit står med kun en overskrift (shop og api)', tommeAfsnit(s.d, '#besoegende-rod').length === 0 && tommeAfsnit(tom.d, '#besoegende-rod').length === 0, [...tommeAfsnit(s.d, '#besoegende-rod'), ...tommeAfsnit(tom.d, '#besoegende-rod')].join());
  tjek('FIX1 F1 teksten "Ikke pr. subdomæne"/"Not per subdomain" findes ikke i dokumentet (da/en, Besøgende)', ![s, en, tom].some(x => /Ikke pr\. subdomæne|Not per subdomain/.test(x.d.body.textContent)));
  tjek('FIX1 F1 Besøgende filtreret: kun de to fliser for værten (unikke besøgende og IP-klasserne står ikke)', qa('.besoeg-fliser > *').length === 2 && !q('.besoeg-klasse') && !/Unikke besøgende/.test(q('.besoeg-faste').textContent), qa('.besoeg-fliser > *').map(x => x.textContent).join(' | '));
  const lr = qa('#besoeg-lande tbody tr'), lk = lr.map(r => r.querySelector('th button'));
  tjek('FIX1 F1 lande pr. subdomæne: værtens tal og andele med samme tabel som for domænet', lr.map(r => [r.querySelector('th').textContent, ...[...r.querySelectorAll('td')].map(c => c.textContent)].join(':')).join() === 'Danmark:14:66,7 %,USA:5:23,8 %,Tyskland:2:9,5 %' && q('#besoeg-lande h2').textContent === 'Hvor besøgene kom fra', lr.map(r => r.textContent).join(' | '));
  tjek('FIX1 F1 kendte robotter pr. subdomæne: værtens grupper, intet om IP-klasser', qa('#besoeg-robotter tbody th').map(x => x.textContent).join() === 'Søgemaskiner,AI-træning' && !q('#besoeg-robotter .besoeg-klasse'), qa('#besoeg-robotter tbody th').map(x => x.textContent).join());
  tjek('FIX1 F1 et land beholder subdomænet: målet har vaert og land', lk[0] && hash(lk[0]).get('vaert') === 'shop.wi24rd.com' && hash(lk[0]).get('land') === 'DK', lk[0] && lk[0].dataset.gaa);
  await klik(s, lk[0], 150);
  tjek('FIX1 F1 klik på et land: kaldet har værten og landet, grafen er landets besøg pr. dag, og et klik på en dag viser dagen her med samme filtre', sidst(s, 'besoegende')[1].vaert === 'shop' && sidst(s, 'besoegende')[1].land === 'DK' && q('#besoeg-graf h2')?.textContent === 'Besøg fra Danmark pr. dag' && hash(q('#besoeg-graf .dyk-soejle[data-gaa]')).get('vaert') === 'shop.wi24rd.com' && hash(q('#besoeg-graf .dyk-soejle[data-gaa]')).get('land') === 'DK' && q('.besoeg-vaert-chip') && q('.besoeg-land-chip') && qa('.besoeg-fliser > *').length === 1 && qa('.besoeg-fliser > *')[0].textContent.includes('Besøg fra Danmark'), q('#besoeg-graf .dyk-soejle[data-gaa]')?.dataset.gaa);
  s.w.history.back(); await sov(150);
  tjek('FIX1 F1 api uden lande og robotter: de to afsnit står ikke (ingen overskrift uden tal); Mest besøgte sider står', !tom.d.querySelector('#besoeg-lande') && !tom.d.querySelector('#besoeg-robotter') && tom.d.querySelector('#besoeg-sider'));
  const uden = q('.sub-uden'), heleK = uden && uden.querySelector('button'), chip = q('.besoeg-vaert-chip');
  tjek('FIX1 F1 én linje under chippen: tekst, og "hele wi24rd.com" er et link med samme mål som chippens ×', uden && uden.textContent === 'Unikke besøgende findes ikke pr. subdomæne. Se dem for hele wi24rd.com.' && heleK.textContent === 'hele wi24rd.com' && heleK.dataset.gaa === chip.dataset.gaa && heleK.dataset.gaa === `besoegende?${DOM}` && uden.previousElementSibling === q('.besoeg-chips') && heleK.getAttribute('aria-label') === 'Fjern filteret pr. subdomæne og vis hele wi24rd.com' && heleK.title === heleK.getAttribute('aria-label'), uden && uden.textContent);
  tjek('FIX1 F1 linjen på engelsk', en.d.querySelector('.sub-uden')?.textContent === 'Unique visitors are not available per subdomain. See them for all of wi24rd.com.', en.d.querySelector('.sub-uden')?.textContent);
  await klik(s, heleK, 150);
  tjek('FIX1 F1 linkets klik fjerner subdomæne-filteret', s.w.location.hash === `#besoegende?${DOM}` && !q('.besoeg-vaert-chip') && !q('.sub-uden') && q('#besoeg-sub'), s.w.location.hash);

  // F1, Angreb filtreret.
  const a = side(`#vaernet?${DOM}&periode=30&vaert=shop.wi24rd.com`, ANG()), aEn = side(`#vaernet?${DOM}&periode=30&vaert=shop.wi24rd.com`, ANG(), 'en'), aDag = side(`#vaernet?${DOM}&dag=2026-11-02&vaert=shop.wi24rd.com`, ANG());
  await sov(200);
  const ah = [...a.d.querySelectorAll('#vagt .vg-blok h2')].map(h => h.textContent);
  tjek('FIX1 F1 Angreb filtreret: intet afsnit står med kun en overskrift; regler, lande, stier, De seneste og Cloudflares egne fund står ikke', tommeAfsnit(a.d, '#vagt').length === 0 && tommeAfsnit(aDag.d, '#vagt').length === 0 && !ah.some(h => /Regler|Lande|Stier|seneste|egne fund/.test(h)) && ![a, aEn, aDag].some(x => /Ikke pr\. subdomæne|Not per subdomain/.test(x.d.body.textContent)), ah.join());
  const au = a.d.querySelector('#vagt .sub-uden'), ak = au && au.querySelector('button'), achip = a.d.querySelector('#dyk-filtre .ang-vaert-chip');
  tjek('FIX1 F1 Angreb: linjen under chippen og linket med chippens mål (den eneste chip: siden uden filtre)', au && au.textContent === 'Regler, lande og stier vises for hele wi24rd.com, ikke pr. subdomæne.' && ak.dataset.gaa === achip.dataset.gaa && a.d.querySelector('#vagt').children[1] === au && aEn.d.querySelector('#vagt .sub-uden')?.textContent === 'Rules, countries and paths are shown for all of wi24rd.com, not per subdomain.', au && au.textContent);
  const adk = aDag.d.querySelector('#vagt .sub-uden button'), adchip = aDag.d.querySelector('#dyk-filtre .ang-vaert-chip');
  tjek('FIX1 F1 Angreb med en dag: linkets mål er stadig chippens', adk && adchip && (adk.dataset.dyk || adk.dataset.gaa) === (adchip.dataset.dyk || adchip.dataset.gaa) && new URLSearchParams(adk.dataset.dyk).get('dag') === '2026-11-02' && !new URLSearchParams(adk.dataset.dyk).has('vaert'), adk && (adk.dataset.dyk || adk.dataset.gaa));
  await klik(a, ak, 150);
  tjek('FIX1 F1 Angreb: linkets klik fjerner filteret', a.w.location.hash === `#vaernet?${DOM}&periode=30` && !a.d.querySelector('.ang-vaert-chip'), a.w.location.hash);

  // F2: et tal åbner det, tallet tæller, med samme periode (7, 30, et år, Fra–Til).
  const raekke = (x, rod, navn) => [...x.d.querySelectorAll(rod + ' tbody tr')].find(r => r.querySelector('th').textContent === navn);
  const talK = (r, i) => r.querySelectorAll('td')[i].querySelector('button');
  const forPeriode = async (q) => { const x = side(`#besoegende?${DOM}${q}`, BESV()); await sov(150); return x; };
  const b7 = await forPeriode(''), b30 = await forPeriode('&periode=30'), bAar = await forPeriode('&periode=aar'), bFT = await forPeriode('&fra=2026-10-20&til=2026-11-02'), b1 = await forPeriode('&fra=2026-11-02&til=2026-11-02');
  const angAf = x => talK(raekke(x, '#besoeg-sub', 'shop.wi24rd.com'), 2);
  const p = b => { const h = hash(b); return ['periode', 'dag', 'fra', 'til'].filter(k => h.has(k)).map(k => `${k}=${h.get(k)}`).join('&'); };
  tjek('FIX1 F2 Besøgende: Angreb-tallet åbner Angreb (data-dyk) filtreret til subdomænet med samme periode (7/30/år→alt/Fra–Til/én dag)', [b7, b30, bAar, bFT, b1].every(x => angAf(x) && angAf(x).dataset.dyk && hash(angAf(x)).get('vaert') === 'shop.wi24rd.com' && hash(angAf(x)).get('zone') === 'z1') && [b7, b30, bAar, bFT, b1].map(x => p(angAf(x))).join(' | ') === 'periode=7 | periode=30 | periode=alt | fra=2026-10-20&til=2026-11-02 | dag=2026-11-02', [b7, b30, bAar, bFT, b1].map(x => p(angAf(x))).join(' | '));
  const bShop = raekke(b30, '#besoeg-sub', 'shop.wi24rd.com');
  tjek('FIX1 F2 Besøgende: Besøg og Forespørgsler åbner Besøgende for subdomænet (samme periode), navnet også; aria-label og title følger målet', talK(bShop, 0).dataset.gaa === `besoegende?${DOM}&periode=30&vaert=shop.wi24rd.com` && talK(bShop, 1).dataset.gaa === talK(bShop, 0).dataset.gaa && bShop.querySelector('th button').dataset.gaa === talK(bShop, 0).dataset.gaa && [0, 1].every(i => talK(bShop, i).getAttribute('aria-label') === 'Vis Besøgende for shop.wi24rd.com' && talK(bShop, i).title === 'Vis Besøgende for shop.wi24rd.com') && talK(bShop, 2).getAttribute('aria-label') === 'Vis Angreb for shop.wi24rd.com' && talK(bShop, 2).title === 'Vis Angreb for shop.wi24rd.com' && bShop.querySelector('th button').title === 'Vis Besøgende for shop.wi24rd.com', talK(bShop, 0).dataset.gaa);
  tjek('FIX1 F2 stadig ét Tab-stop pr. række: tallene har tabindex=-1', [0, 1, 2].every(i => talK(bShop, i).tabIndex === -1) && bShop.querySelector('th button').tabIndex === 0);
  const api = raekke(b30, '#besoeg-sub', 'api.wi24rd.com'), www = raekke(b30, '#besoeg-sub', 'www.wi24rd.com');
  tjek('FIX1 F2 et tal, der er 0, er ikke klikbart (api: 0 besøg; www: 0 besøg og 0 angreb)', api.querySelectorAll('td')[0].textContent === '0' && !talK(api, 0) && talK(api, 1) && talK(api, 2) && !talK(www, 0) && !talK(www, 2) && talK(www, 1) && !www.querySelectorAll('td')[2].querySelector('[data-dyk], [data-gaa]'));
  await klik(b30, angAf(b30), 200);
  tjek('FIX1 F2 Jans forsøg: et klik på Angreb-tallet i Besøgendes tabel lander i Angreb filtreret til subdomænet (30 dage)', b30.w.location.hash === `#vaernet?${DOM}&periode=30&vaert=shop.wi24rd.com` && b30.d.querySelector('#dyk-filtre .ang-vaert-chip') && sidst(b30, 'subdomaener'), b30.w.location.hash);
  const angPer = async q => { const x = side(`#vaernet?${DOM}${q}`, ANG()); await sov(200); return x; };
  const a7 = await angPer('&periode=7'), a30 = await angPer('&periode=30'), aAlt = await angPer('&periode=alt'), aFT = await angPer('&fra=2026-10-20&til=2026-11-02');
  const besAf = x => talK(raekke(x, '#vg-sub', 'shop.wi24rd.com'), 0);
  const bp = b => { const h = new URLSearchParams(b.dataset.gaa.split('?')[1]); return [h.get('vaert'), ['periode', 'fra', 'til'].filter(k => h.has(k)).map(k => `${k}=${h.get(k)}`).join('&')].join(' '); };
  tjek('FIX1 F2 Angreb: Besøg-tallet åbner Besøgende filtreret til subdomænet med samme periode (7→ingen, 30, alt→aar, Fra–Til)', [a7, a30, aAlt, aFT].every(x => besAf(x) && besAf(x).dataset.gaa.startsWith('besoegende?')) && [a7, a30, aAlt, aFT].map(x => bp(besAf(x))).join(' | ') === 'shop.wi24rd.com  | shop.wi24rd.com periode=30 | shop.wi24rd.com periode=aar | shop.wi24rd.com fra=2026-10-20&til=2026-11-02', [a7, a30, aAlt, aFT].map(x => besAf(x) && bp(besAf(x))).join(' | '));
  const aShop = raekke(a30, '#vg-sub', 'shop.wi24rd.com');
  tjek('FIX1 F2 Angreb: navnet og Angreb-tallet åbner Angreb; Forespørgsler Besøgende; aria-label og title følger målet', aShop.querySelector('th button').dataset.dyk === talK(aShop, 2).dataset.dyk && new URLSearchParams(talK(aShop, 2).dataset.dyk).get('vaert') === 'shop.wi24rd.com' && talK(aShop, 1).dataset.gaa === talK(aShop, 0).dataset.gaa && talK(aShop, 0).title === 'Vis Besøgende for shop.wi24rd.com' && talK(aShop, 2).title === 'Vis Angreb for shop.wi24rd.com' && aShop.querySelector('th button').getAttribute('aria-label') === 'Vis Angreb for shop.wi24rd.com');
  await klik(a30, besAf(a30), 200);
  tjek('FIX1 F2 et klik på Besøg-tallet i Angrebs tabel lander i Besøgende filtreret til subdomænet', a30.w.location.hash === `#besoegende?${DOM}&periode=30&vaert=shop.wi24rd.com` && a30.d.querySelector('.besoeg-vaert-chip') && sidst(a30, 'besoegende')[1].vaert === 'shop', `${a30.w.location.hash} chip=${Boolean(a30.d.querySelector('.besoeg-vaert-chip'))} kald=${JSON.stringify(sidst(a30, 'besoegende'))} rod=${a30.d.getElementById('besoegende-rod')?.textContent.slice(0, 120)}`);
  const aDagP = await angPer('&dag=2026-11-02');
  tjek('FIX1 F2 én dag i Angreb er Fra = Til i Besøgende', aDagP.d.querySelector('#vg-sub') === null || bp(besAf(aDagP)) === 'shop.wi24rd.com fra=2026-11-02&til=2026-11-02', aDagP.d.querySelector('#vg-sub') ? bp(besAf(aDagP)) : 'intet afsnit');

  // V2: noten om dage på Cloudflares loft (ental og flertal, da og en), i begge tabeller.
  const loft = (spec, sprog, vis = 'besoegende') => side(`#${vis}?${DOM}&periode=30`, vis === 'besoegende' ? BESV({ subdomaener: subFn(SUB_FIRE, spec) }) : ANG({ subdomaener: subFn(SUB_FIRE, spec) }), sprog);
  const l1 = loft({ trafik_afskaaret: ['2026-11-01'] }, 'da'), l3 = loft({ trafik_afskaaret: ['2026-11-01', '2026-11-02'], angreb_afskaaret: ['2026-11-02', '2026-11-03'] }, 'da'), e1 = loft({ angreb_afskaaret: ['2026-11-01'] }, 'en'), e3 = loft({ trafik_afskaaret: ['2026-11-01', '2026-11-02', '2026-11-03'] }, 'en'), a2 = loft({ angreb_afskaaret: ['2026-10-30', '2026-11-01'] }, 'da', 'vaernet'), l0 = loft({}, 'da');
  await sov(200);
  const note = x => x.d.querySelector('.sub-afskaaret')?.textContent;
  tjek('FIX1 V2 noten under tabellen: ental og flertal (da/en); dagene tælles én gang, også når trafik og angreb har samme dag', note(l1) === '1 dag er ikke med: Cloudflare sendte flere rækker, end programmet kan hente på én gang.' && note(l3) === '3 dage er ikke med: Cloudflare sendte flere rækker, end programmet kan hente på én gang.' && note(e1) === '1 day is not included: Cloudflare sent more rows than the program can fetch at once.' && note(e3) === '3 days are not included: Cloudflare sent more rows than the program can fetch at once.', [note(l1), note(l3), note(e1), note(e3)].join(' | '));
  tjek('FIX1 V2 noten står også i Angrebs tabel, og ingen note uden dage på loftet; noten er ikke klikbar', note(a2) === '2 dage er ikke med: Cloudflare sendte flere rækker, end programmet kan hente på én gang.' && a2.d.querySelector('#vg-sub .sub-afskaaret') && !note(l0) && !l1.d.querySelector('.sub-afskaaret button, .sub-afskaaret [data-gaa]') && l1.d.querySelector('.sub-afskaaret').closest('#besoeg-sub'), note(a2));

  // da/en-paritet for de nye nøgler, og de ubrugte nøgler fra B2 er væk.
  const Tda = side('', B2(), 'da').w, Ten = side('', B2(), 'en').w;
  const NYE = ['afskDage', 'udenBes', 'udenAng', 'hele', 'heleAria'], ph = t => [...new Set(t.match(/\{\w+/g) || [])].sort().join();
  tjek('FIX1 da/en-paritet: de nye nøgler findes på begge sprog med samme pladsholdere og forskellig tekst', NYE.every(k => typeof Tda.hmSprog.T.sub[k] === 'string' && Tda.hmSprog.T.sub[k] && ph(Tda.hmSprog.T.sub[k]) === ph(Ten.hmSprog.T.sub[k]) && Tda.hmSprog.T.sub[k] !== Ten.hmSprog.T.sub[k]));
  const kildeUI = ['visning-besoegende.js', 'visning-vaernet.js', 'vg-tegn.js'].map(f => udenKommentarer(ui('assets/' + f))).join('\n');
  tjek('FIX1 de ubrugte nøgler fra B2 (ikke, hRegler) og subIkke er fjernet fra begge sprog og fra koden', ['ikke', 'hRegler'].every(k => !(k in Tda.hmSprog.T.sub) && !(k in Ten.hmSprog.T.sub)) && !('subIkke' in Tda.hmTegn) && !/subIkke|U\.ikke\b|sub\.ikke\b|U\.hRegler/.test(kildeUI));
}

// ── V-SUBDOM.1 FIX 2 (F3): aldrig 0, før dagen er hentet; robotnoten i det filtrerede ──
{
  const DOM = 'zone=z1&navn=wi24rd.com', FULD = a => subSvar(a.fra, a.til, SUB_FIRE);
  /* Trafikken mangler for hele perioden (køen har de seneste 30 dage til gode); x lægges oven på. */
  const HELE = (x = {}) => a => { const dg = dageFraTil(a.fra, a.til); return subSvar(a.fra, a.til, SUB_FIRE, { trafikHuller: dg, trafik_mangler: dg.slice(-30), ...x }); };
  /* Kun nogle dage mangler: tallene for de hentede står. */
  const DELE = (n, k = 'trafik') => a => subSvar(a.fra, a.til, SUB_FIRE, { [`${k}_mangler`]: dageFraTil(a.fra, a.til).slice(-n) });
  /* Angrebene mangler for hele perioden. */
  const ANG_HELE = a => { const dg = dageFraTil(a.fra, a.til); return { ...subSvar(a.fra, a.til, SUB_FIRE.map(([v, f, b]) => [v, f, b, 0, 0])), angreb_dage: 0, angreb_mangler: dg.slice(-30), vaerter: subSvar(a.fra, a.til, SUB_FIRE).vaerter.map(v => ({ ...v, angreb: 0, afvist: 0, dage: v.dage.map(d => ({ ...d, angreb: null, afvist: null })) })) }; };
  const BES = sub => DYK({ besoegende: a => (a.vaert != null ? BES_SHOP : BES_VAERT), trafik_dag: B2C_TRAFIK, subdomaener: sub });
  const ANG = sub => DYK({ subdomaener: sub, sti200_oversigt: null, sikkerhedsfund_oversigt: null, email_oversigt: null, besoegende: a => (a.vaert != null ? BES_SHOP : BES_VAERT) });
  const celleTekst = (x, rod) => [...x.d.querySelectorAll(rod + ' tbody tr')].map(r => [...r.querySelectorAll('td')].map(c => c.textContent));
  const linje = (x, sel = '.sub-henter') => x.d.querySelector(sel);
  const klikbar = e => Boolean(e && e.querySelector('button, a, [data-gaa], [data-dyk], [tabindex]'));

  // Hele perioden mangler (Jans billede efter FIX 1, og en opgraderet bruger): "–" i Besøg, Forespørgsler og Andel, Angreb har tal, og linjen.
  const h = side(`#besoegende?${DOM}`, BES(HELE())), hEn = side(`#besoegende?${DOM}`, BES(HELE()), 'en');
  const d1 = side(`#besoegende?${DOM}`, BES(DELE(1))), d3 = side(`#besoegende?${DOM}`, BES(DELE(3))), e1 = side(`#besoegende?${DOM}`, BES(DELE(1)), 'en'), e3 = side(`#besoegende?${DOM}`, BES(DELE(3)), 'en');
  const ah = side(`#vaernet?${DOM}&periode=30`, ANG(ANG_HELE)), ad = side(`#vaernet?${DOM}&periode=30`, ANG(DELE(2, 'angreb')));
  const blandet = side(`#vaernet?${DOM}&periode=30`, ANG(HELE({ angreb_mangler: ['2026-11-01', '2026-11-02'] })));
  const intet = side(`#besoegende?${DOM}`, BES(FULD));
  await sov(250);
  const ht = celleTekst(h, '#besoeg-sub');
  tjek('FIX2 hele perioden: Besøg, Forespørgsler og Andel er "–" i alle rækker (også IP og Andre), Angreb har tal', ht.length >= 5 && ht.every(r => [0, 1, 3].every(i => r[i].startsWith('–'))) && ht.some(r => /^\d/.test(r[2]) && r[2] !== '0'), JSON.stringify(ht));
  tjek('FIX2 intet 0 i en kolonne, der mangler (Besøg og Forespørgsler)', ht.every(r => r[0] !== '0' && r[1] !== '0' && !/^0/.test(r[0]) && !/^0/.test(r[1])));
  tjek('FIX2 "–" er ikke klikbar (ingen knap, intet mål, ingen tabindex), og skærmlæseren hører "ikke hentet endnu"', [...h.d.querySelectorAll('#besoeg-sub td .sub-streg')].length >= 10 && [...h.d.querySelectorAll('#besoeg-sub td .sub-streg')].every(c => c.textContent === '–' && !klikbar(c.closest('td')) && c.closest('td').querySelector('.sr-only')?.textContent === ' (ikke hentet endnu)') && !h.d.querySelector('#besoeg-sub thead .sub-streg'), [...h.d.querySelectorAll('#besoeg-sub .sub-streg')].slice(0, 2).map(c => c.closest('td, th').outerHTML).join(' '));
  tjek('FIX2 hele perioden: linjen "Henter besøg og forespørgsler pr. subdomæne …" står under tabellen (da/en), role=status, ikke klikbar', linje(h)?.textContent === 'Henter besøg og forespørgsler pr. subdomæne …' && linje(hEn)?.textContent === 'Fetching visits and requests per subdomain …' && linje(h).getAttribute('role') === 'status' && !klikbar(linje(h)) && linje(h).closest('#besoeg-sub') && Boolean(linje(h).compareDocumentPosition(h.d.querySelector('#besoeg-sub table')) & 2), linje(h)?.textContent);
  tjek('FIX2 afsnittet står, når der kun er angreb pr. subdomæne (mindst to rigtige navne i en hvilken som helst kolonne)', Boolean(h.d.querySelector('#besoeg-sub table')) && h.d.querySelectorAll('#besoeg-sub tbody tr[data-raekke="sub-raekke"]').length >= 2);
  const dTal = celleTekst(d3, '#besoeg-sub');
  tjek('FIX2 kun nogle dage mangler: tallene for de hentede står, og linjen siger "Henter {n} dage endnu." (ental og flertal, da og en)', dTal.every(r => !r[0].startsWith('–')) && linje(d1)?.textContent === 'Henter 1 dag endnu.' && linje(d3)?.textContent === 'Henter 3 dage endnu.' && linje(e1)?.textContent === 'Still fetching 1 day.' && linje(e3)?.textContent === 'Still fetching 3 days.', [linje(d1), linje(d3), linje(e1), linje(e3)].map(x => x?.textContent).join(' | '));
  tjek('FIX2 Angreb: angrebene mangler for hele perioden: Angreb er "–", trafikken har tal, og linjen "Henter angreb pr. subdomæne …"', celleTekst(ah, '#vg-sub').every(r => r[2].startsWith('–') && !r[0].startsWith('–')) && linje(ah)?.textContent === 'Henter angreb pr. subdomæne …' && linje(ad)?.textContent === 'Henter 2 dage endnu.', [linje(ah), linje(ad)].map(x => x?.textContent).join(' | '));
  tjek('FIX2 trafikken mangler helt og angrebene for nogle dage: linjen siger, hvilken kolonne dagene hører til', linje(blandet)?.textContent === 'Henter besøg og forespørgsler pr. subdomæne … Henter angreb for 2 dage endnu.', linje(blandet)?.textContent);
  tjek('FIX2 linjen står ikke, når intet mangler, og tabellen har ingen "–"', !linje(intet) && !intet.d.querySelector('#besoeg-sub .sub-streg') && Boolean(intet.d.querySelector('#besoeg-sub table')));

  // Det filtrerede følger samme regel: fliserne "–", graferne huller (ingen søjle med 0), og linjen.
  const f = side(`#besoegende?${DOM}&vaert=shop.wi24rd.com`, BES(HELE())), fEn = side(`#besoegende?${DOM}&vaert=shop.wi24rd.com`, BES(HELE()), 'en');
  const fd = side(`#besoegende?${DOM}&vaert=shop.wi24rd.com`, BES(DELE(2)));
  const fa = side(`#vaernet?${DOM}&periode=30&vaert=shop.wi24rd.com`, ANG(ANG_HELE)), fad = side(`#vaernet?${DOM}&periode=30&vaert=shop.wi24rd.com`, ANG(DELE(4, 'angreb')));
  await sov(250);
  const fliser = x => [...x.d.querySelectorAll('.besoeg-fliser > *, .sub-fliser > *')].map(e => e.textContent);
  tjek('FIX2 Besøgende filtreret, hele perioden: begge fliser "–" (ikke 0), graferne uden tal, og linjen (da/en)', fliser(f).length === 2 && fliser(f).every(t => t.includes('–') && !/\b0\b/.test(t)) && linje(f)?.textContent === 'Henter besøg og forespørgsler pr. subdomæne …' && linje(fEn)?.textContent === 'Fetching visits and requests per subdomain …' && linje(f).getAttribute('role') === 'status' && !klikbar(linje(f)) && !f.d.querySelector('#besoeg-graf .dyk-soejle[data-gaa]'), fliser(f).join(' | '));
  tjek('FIX2 Besøgende filtreret, nogle dage: tallene står, og "Henter 2 dage endnu."', linje(fd)?.textContent === 'Henter 2 dage endnu.' && fliser(fd).every(t => !t.startsWith('–')), linje(fd)?.textContent);
  tjek('FIX2 Angreb filtreret: fliserne "–" og "Henter angreb pr. subdomæne …"; nogle dage: "Henter 4 dage endnu."', fliser(fa).length === 2 && fliser(fa).every(t => t.includes('–')) && linje(fa)?.textContent === 'Henter angreb pr. subdomæne …' && linje(fad)?.textContent === 'Henter 4 dage endnu.' && !klikbar(linje(fa)), [fliser(fa).join(' / '), linje(fa)?.textContent, linje(fad)?.textContent].join(' | '));

  // Robotnoten: i det filtrerede uden IP-klasser; for hele domænet uændret.
  const rn = x => x.d.querySelector('.besoeg-robot-note')?.textContent || '';
  const shop = side(`#besoegende?${DOM}&vaert=shop.wi24rd.com`, BES(FULD)), shopEn = side(`#besoegende?${DOM}&vaert=shop.wi24rd.com`, BES(FULD), 'en');
  await sov(200);
  tjek('FIX2 robotnoten i Besøgende filtreret nævner ikke IP-klasser (da/en); for hele domænet er noten uændret', rn(shop) && !/IP-klasse|IP class/i.test(rn(shop)) && rn(shopEn) && !/IP class/i.test(rn(shopEn)) && rn(intet) === intet.w.hmSprog.T.bes.robotNote && /IP-klasser/.test(rn(intet)), [rn(shop), rn(shopEn), rn(intet)].join(' | '));

  // Køen melder nye tal ('ekstra'): linjen forsvinder, tallene står, og fokus og rullepositionen bliver.
  let tilstand = 'hele';
  const skift = sub => a => (tilstand === 'hele' ? HELE()(a) : FULD(a));
  const b = side(`#besoegende?${DOM}`, BES(skift())), an = side(`#vaernet?${DOM}&periode=30`, ANG(skift()));
  await sov(250);
  const huskRul = x => { const r = x.d.getElementById('indhold'); let top = 0; Object.defineProperty(r, 'scrollTop', { configurable: true, get: () => top, set: v => { top = v; } }); r.scrollTop = 420; return r; };
  const rb = huskRul(b), ra = huskRul(an);
  const navnKnap = (x, rod) => [...x.d.querySelectorAll(rod + ' tbody tr')].find(r => r.querySelector('th').textContent === 'shop.wi24rd.com')?.querySelector('th button');
  const gammelB = navnKnap(b, '#besoeg-sub'), gammelA = navnKnap(an, '#vg-sub');
  gammelB.focus();
  an.d.defaultView.focus && gammelA.focus();
  const foerB = b.kald.filter(k => k[0] === 'subdomaener').length, foerA = an.kald.filter(k => k[0] === 'subdomaener').length, hashB = b.w.location.hash, hashA = an.w.location.hash;
  const linjeFoer = Boolean(linje(b)) && Boolean(linje(an));
  tilstand = 'fuld';
  b.emit('ekstra', 'z1');
  an.emit('ekstra', 'z1');
  await sov(3300);
  const nyB = navnKnap(b, '#besoeg-sub'), nyA = navnKnap(an, '#vg-sub');
  tjek('FIX2 køens melding (ekstra) tegner tabellen igen fra cachen i Besøgende og Angreb', b.kald.filter(k => k[0] === 'subdomaener').length > foerB && an.kald.filter(k => k[0] === 'subdomaener').length > foerA, `${foerB}→${b.kald.filter(k => k[0] === 'subdomaener').length} ${foerA}→${an.kald.filter(k => k[0] === 'subdomaener').length}`);
  tjek('FIX2 efter meldingen: linjen er væk, og tallene står (ingen "–")', linjeFoer && !linje(b) && !linje(an) && !b.d.querySelector('#besoeg-sub .sub-streg') && celleTekst(b, '#besoeg-sub').every(r => !r[0].startsWith('–')));
  tjek('FIX2 efter meldingen: fokus er på samme subdomæne (ny knap), rullepositionen og adressen er uændrede', nyB && nyB !== gammelB && !gammelB.isConnected && b.d.activeElement === nyB && rb.scrollTop === 420 && b.w.location.hash === hashB, `${b.d.activeElement?.textContent} ${rb.scrollTop}`);
  tjek('FIX2 efter meldingen i Angreb: fokus og rulleposition bliver', nyA && nyA !== gammelA && an.d.activeElement === nyA && ra.scrollTop === 420 && an.w.location.hash === hashA, `${an.d.activeElement?.textContent} ${ra.scrollTop}`);

  // da/en-paritet for de nye nøgler.
  const Tda = side('', B2(), 'da').w.hmSprog.T, Ten = side('', B2(), 'en').w.hmSprog.T;
  const NYE = ['henterBes', 'henterAng', 'henterDage', 'henterBesDage', 'henterAngDage', 'ikkeHentet'], ph = t => [...new Set(t.match(/\{\w+/g) || [])].sort().join();
  tjek('FIX2 da/en-paritet: de nye nøgler (T.sub og T.bes.robotNoteVaert) findes på begge sprog med samme pladsholdere og forskellig tekst', NYE.every(k => typeof Tda.sub[k] === 'string' && Tda.sub[k] && ph(Tda.sub[k]) === ph(Ten.sub[k]) && Tda.sub[k] !== Ten.sub[k]) && Tda.bes.robotNoteVaert && Ten.bes.robotNoteVaert && Tda.bes.robotNoteVaert !== Ten.bes.robotNoteVaert && Tda.bes.robotNote.startsWith(Tda.bes.robotNoteVaert.slice(0, -1)) && Ten.bes.robotNote.startsWith(Ten.bes.robotNoteVaert.slice(0, -1)));
}

// ── V-DRIFT.1 B2: fanen Drift (fejl pr. dag og time, cache, filteret pr. subdomæne) ──
{
  const DOM = 'zone=z1&navn=wi24rd.com', sidst = (x, c) => x.kald.filter(k => k[0] === c).pop();
  const DR = (m, x) => DYK({ valg_hent: ['z1', 'z2', 'z3'], overblik: OVERBLIK, drift: m.drift, drift_fejl: m.drift_fejl, trafik_dag: B2C_TRAFIK, ...x });
  const s = side('#drift?' + DOM, DR(DRIFT_NAT)), en = side('#drift?' + DOM, DR(DRIFT_NAT), 'en', 'macos');
  await sov(120);
  const { d, w } = s, q = x => d.querySelector('#visning-drift ' + x), qa = x => [...d.querySelectorAll('#visning-drift ' + x)];
  const hash = x => x.w.location.hash, par = x => new URLSearchParams(hash(x).split('?')[1] || '');
  const fliser = (x, k = '.drift-fliser:not(.drift-cache-fliser)') => [...x.d.querySelectorAll(`#visning-drift ${k} > *`)].map(f => [f.querySelector('.sflise-tal').textContent, f.textContent]);
  const flise = (x, k) => x.d.querySelector(`#visning-drift .drift-${k}`), maalAf = f => (f ? (f.matches('[data-gaa]') ? f : f.querySelector('[data-gaa]')) : null);
  const tabel = x => [...x.d.querySelectorAll('#visning-drift #drift-fejl .drift-tabel tbody tr')].map(r => [...r.children].map(c => c.textContent));

  // Fanen, genvejen og rammen.
  const faner = x => [...x.d.querySelectorAll('#baand a.vk')], punkt = x => x.d.querySelector('a[data-visning="drift"]');
  tjek('DRIFT fanen er den ottende og sidste, efter Besøgende, med Ctrl+8 (dansk, Windows) og ⌘8 (engelsk, macOS), og den er den aktuelle', faner(s).length === 8 && faner(s).at(-2).dataset.visning === 'besoegende' && faner(s).at(-1) === punkt(s) && punkt(s).textContent === 'Drift' && punkt(s).getAttribute('aria-keyshortcuts') === 'Control+8' && punkt(en).textContent === 'Health' && punkt(en).getAttribute('aria-keyshortcuts') === 'Meta+8' && punkt(s).getAttribute('aria-current') === 'page' && punkt(s).matches('.vfane') && d.querySelectorAll('#baand a.vk[aria-current="page"]').length === 1, faner(s).map(a => a.dataset.visning).join());
  tjek('DRIFT titel og hjælp følger visningen, og Genveje i hjælpen har ⌘8/Ctrl+8', synlige(d).join() === 'drift' && d.title.startsWith('Drift · wi24rd.com') && en.d.title.startsWith('Health · wi24rd.com') && !d.querySelector('.hjaelp-del[data-hjaelp=drift]').hidden && d.querySelector('[data-t=hjDrift]').textContent.startsWith('Her ser du') && d.getElementById('genveje').textContent.includes('Ctrl+8Drift') && en.d.getElementById('genveje').textContent.includes('⌘8Health'), d.title);
  tjek('DRIFT kaldene: domænet, de seneste 7 hele dage (til og med i går) og intet subdomæne, til både drift og drift_fejl', JSON.stringify(sidst(s, 'drift')[1]) === JSON.stringify({ zone: 'z1', fra: '2026-10-30', til: '2026-11-05', vaert: null }) && JSON.stringify(sidst(s, 'drift_fejl')[1]) === JSON.stringify(sidst(s, 'drift')[1]), JSON.stringify(sidst(s, 'drift')));
  tjek('DRIFT båndet: Periode (7 dage valgt, 30 dage, Et år) og Egne datoer hører til fanen', [...d.querySelectorAll('#drift-periode .cb:not([hidden])')].map(b => `${b.textContent.trim()}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`).join() === '7 dage*,30 dage,Et år' && d.querySelectorAll('#drift-datoer .dato-knap').length === 2 && !d.getElementById('drift-periode').closest('.grp').hidden && d.getElementById('besoegende-periode').closest('.grp').hidden, [...d.querySelectorAll('#drift-periode .cb:not([hidden])')].map(b => b.textContent.trim()).join());
  tjek('DRIFT to afsnit og ingen ændringslog (D6): "Svarede dit website?" og "Hvor meget Cloudflare klarede selv", plus Subdomæner med fejl', qa('.vg-blok > h2').map(h => h.textContent).join(' | ') === 'Svarede dit website? | Subdomæner med fejl | Hvor meget Cloudflare klarede selv' && !/ændring|aendr|audit/i.test(q('#drift-rod').textContent + ui('assets/visning-drift.js')), qa('.vg-blok > h2').map(h => h.textContent).join(' | '));

  tjek('DRIFT datonoten er fanens egen: timerne gemmes, så den siger ikke, at tidspunktet på dagen ikke gemmes', q('.dato-vaelger > .vg-note').textContent === 'Dagene er hele døgn i UTC. Klokkeslæt i fanen er din lokale tid.' && !q('#drift-rod').textContent.includes('gemmes ikke'), q('.dato-vaelger > .vg-note')?.textContent);

  // Fliserne.
  const f0 = fliser(s);
  tjek('DRIFT fliserne: Kunne ikke nås (svar og andel; 522 og 530 sammen), Dit website svarede med en fejl (FIX 1: serverens 500 og 502 uden svar fra en server), Timer med fejl og Forsiden svarede ikke (Ja)', f0.map(f => f[0]).join() === '123,8,4,Ja' && f0[0][1].includes('Kunne ikke nås') && f0[0][1].includes('1,5 % af alle svar') && f0[1][1].includes('Dit website svarede med en fejl') && f0[2][1].includes('Timer med fejl') && f0[3][1].includes('Forsiden svarede ikke'), JSON.stringify(f0));
  tjek('DRIFT hver flise med tal har aria-label, der siger, hvor den fører hen, og sit filter som mål', ['naa', 'server', 'timer', 'forside'].every(k => { const m = maalAf(flise(s, 'f-' + k)); return m && m.dataset.gaa === `drift?${DOM}&vis=${k}` && /Vis dem i tabellen\.$/.test(m.getAttribute('aria-label')); }) && maalAf(flise(s, 'f-naa')).getAttribute('aria-label') === 'Kunne ikke nås: 123. Vis dem i tabellen.', maalAf(flise(s, 'f-naa'))?.getAttribute('aria-label'));
  const t0 = tabel(s);
  tjek('DRIFT tabellen: Domæne · Hvad skete der · Svar · Første og sidste time, flest svar først, koden i klart sprog og tiden i lokal tid', qa('#drift-fejl .drift-tabel thead th').map(x => x.textContent).join(' · ') === 'Domæne · Hvad skete der · Svar · Første og sidste time' && JSON.stringify(t0) === JSON.stringify([['wi24rd.com', 'Cloudflare kunne ikke få forbindelse til din server i tide (svar 522)', '120', '3/11 kl. 01.00 – 3/11 kl. 04.00'], ['wi24rd.com', 'Din server svarede med en fejl (svar 500)', '6', '1/11 kl. 14.00'], ['wi24rd.com', 'Cloudflare kunne ikke finde din server: navnet kunne ikke slås op (svar 530)', '3', '31/10 kl. 09.00'], ['wi24rd.com', 'Ingen server svarede: dit website hos Cloudflare fejlede, eller Cloudflare selv svarede med en fejl (svar 502)', '2', '4/11 kl. 20.00']]), JSON.stringify(t0));
  tjek('DRIFT for ét domæne er domænet i tabellen tekst (det er allerede det, der vises), og intet i tabellen ser klikbart ud', !q('#drift-fejl .drift-tabel tbody').querySelector('button, a, [data-gaa], [data-dyk], [tabindex]'));
  tjek('DRIFT linjen fra spændet: forsiden fejlede også, så teksten siger, at websitet ikke svarede, med dagen foran', qa('.drift-mellem').map(x => x.textContent).join('|') === '3. november: Mellem kl. 01.00 og 05.00 svarede dit website ikke: Cloudflare kunne ikke nå din server.' && !q('.drift-nogle'), qa('.drift-mellem').map(x => x.textContent).join('|'));
  tjek('DRIFT nederst i afsnittet står altid, hvad programmet ikke ser', q('#drift-fejl > :last-child').matches('.drift-ser') && q('.drift-ser').textContent === 'Programmet ser kun trafik, der går gennem Cloudflare. Svarer Cloudflare med en gammel kopi, ser den besøgende siden, selv om dit website er nede.' && !q('.drift-fra'), q('#drift-fejl > :last-child').textContent);

  // Fliserne filtrerer tabellen; filteret kan fjernes; tilbage/frem.
  await klik(s, maalAf(flise(s, 'f-naa')), 120);
  tjek('DRIFT klik på Kunne ikke nås: adressen har vis=naa, flisen er valgt, chippen står, og tabellen har kun 522 og 530', hash(s) === `#drift?${DOM}&vis=naa` && maalAf(flise(s, 'f-naa')).getAttribute('aria-current') === 'true' && !maalAf(flise(s, 'f-server')).hasAttribute('aria-current') && q('.drift-vis-chip')?.textContent === 'Kun: Kunne ikke nås' && tabel(s).map(r => r[2]).join() === '120,3', hash(s) + ' ' + tabel(s).map(r => r[2]).join() + ' ' + flise(s, 'f-naa').outerHTML.slice(0, 200));
  tjek('DRIFT den valgte flises aria-label siger, at et klik viser alle fejl igen, og dens mål er adressen uden filteret', maalAf(flise(s, 'f-naa')).getAttribute('aria-label') === 'Kunne ikke nås: 123. Vis alle fejl igen.' && maalAf(flise(s, 'f-naa')).dataset.gaa === `drift?${DOM}`);
  await klik(s, maalAf(flise(s, 'f-server')), 120);
  tjek('DRIFT klik på Dit website svarede med en fejl (FIX 1): alle fejl, der ikke er kunne ikke nås: serverens 500 og 502 uden svar fra en server', hash(s) === `#drift?${DOM}&vis=server` && tabel(s).map(r => r[1] + r[2]).join('|') === 'Din server svarede med en fejl (svar 500)6|Ingen server svarede: dit website hos Cloudflare fejlede, eller Cloudflare selv svarede med en fejl (svar 502)2', tabel(s).map(r => r.join('/')).join());
  await klik(s, maalAf(flise(s, 'f-timer')), 120);
  tjek('DRIFT klik på Timer med fejl: svarene i de fire timer med fejl', hash(s) === `#drift?${DOM}&vis=timer` && tabel(s).map(r => r[2]).join() === '120', tabel(s).map(r => r.join('/')).join());
  await klik(s, maalAf(flise(s, 'f-forside')), 120);
  tjek('DRIFT klik på Forsiden svarede ikke: forsidens svar med første og sidste time', hash(s) === `#drift?${DOM}&vis=forside` && JSON.stringify(tabel(s)) === JSON.stringify([['wi24rd.com', 'Forsiden svarede med en fejl', '12', '3/11 kl. 02.00 – 3/11 kl. 03.00']]), JSON.stringify(tabel(s)));
  await klik(s, q('.drift-vis-chip'), 120);
  tjek('DRIFT × på chippen fjerner filteret: alle fire rækker igen', hash(s) === `#drift?${DOM}` && tabel(s).length === 4 && !q('.drift-vis-chip'), hash(s));
  w.history.back(); await sov(150);
  tjek('DRIFT tilbage: filteret Forsiden står igen', hash(s) === `#drift?${DOM}&vis=forside` && tabel(s).length === 1 && q('.drift-vis-chip')?.textContent === 'Kun: Forsiden svarede ikke', hash(s));
  w.history.forward(); await sov(150);
  tjek('DRIFT frem: uden filter', hash(s) === `#drift?${DOM}` && tabel(s).length === 4, hash(s));

  // Grafen: dag → timer → tilbage.
  const soejler = x => [...x.d.querySelectorAll('#visning-drift #drift-graf .dyk-soejle')];
  const sj = soejler(s), nat = sj[4];
  tjek('DRIFT grafen pr. dag: 7 søjler, én Tab-stop, og kun dage med fejl kan åbnes; hver har aria-label', sj.length === 7 && sj.filter(g => g.dataset.gaa).length === 4 && sj.filter(g => g.getAttribute('tabindex') === '0').length === 1 && sj.filter(g => g.dataset.gaa).every(g => g.getAttribute('role') === 'link' && g.getAttribute('aria-label')) && nat.getAttribute('aria-label') === '3. november: 120 svar med fejl. Vis dagens timer.' && nat.dataset.gaa === `drift?${DOM}&dag=${D_NAT}` && !sj[0].dataset.gaa && sj[0].querySelector('title').textContent === '30. oktober: ingen fejl' && q('#drift-graf svg').getAttribute('aria-label').startsWith('Svar med fejl pr. dag'), sj.map(g => g.getAttribute('aria-label') || '-').join(' | '));
  const klikbare = sj.filter(g => g.dataset.gaa);
  klikbare.at(-1).focus();
  klikbare.at(-1).dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  tjek('DRIFT piletasterne flytter mellem dagene med fejl i grafen (ét Tab-stop)', d.activeElement === klikbare.at(-2) && klikbare.at(-2).getAttribute('tabindex') === '0' && klikbare.at(-1).getAttribute('tabindex') === '-1', d.activeElement?.getAttribute('aria-label'));
  nat.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await sov(150);
  const st = soejler(s);
  tjek('DRIFT Enter på natten: dagens 24 timer i samme graf, kaldet er for dagen, og overskriften og chippen siger dagen', hash(s) === `#drift?${DOM}&dag=${D_NAT}` && JSON.stringify([sidst(s, 'drift')[1].fra, sidst(s, 'drift')[1].til]) === JSON.stringify([D_NAT, D_NAT]) && st.length === 24 && q('#drift-graf h3').textContent === 'Svar med fejl pr. time den 3. november' && q('.drift-dag-chip')?.textContent === '3. november' && q('.drift-valgt-h').textContent === 'Valgt periode: 3. november', hash(s) + ' ' + st.length);
  tjek('DRIFT timerne: fire timer med fejl kan åbnes, klokkeslættene er lokal tid, og resten fører ingen steder hen', st.filter(g => g.dataset.gaa).length === 4 && st[1].getAttribute('aria-label') === 'Kl. 01.00 til 02.00: 30 svar med fejl. Vis timen i tabellen.' && st[1].dataset.gaa === `drift?${DOM}&dag=${D_NAT}&time=01` && st[0].querySelector('title').textContent === 'Kl. 00.00 til 01.00: ingen fejl' && !st[0].dataset.gaa && q('#drift-graf .dyk-x').textContent.startsWith('00.0003.00'), st[1].getAttribute('aria-label') + ' ' + q('#drift-graf .dyk-x').textContent);
  tjek('DRIFT dagen: fliserne og tabellen er dagens, og linjen står uden dato foran', fliser(s).map(f => f[0]).join() === '120,0,4,Ja' && JSON.stringify(tabel(s)) === JSON.stringify([['wi24rd.com', 'Cloudflare kunne ikke få forbindelse til din server i tide (svar 522)', '120', '3/11 kl. 01.00 – 3/11 kl. 04.00']]) && q('.drift-mellem').textContent === 'Mellem kl. 01.00 og 05.00 svarede dit website ikke: Cloudflare kunne ikke nå din server.', JSON.stringify(fliser(s).map(f => f[0])) + JSON.stringify(tabel(s)));
  tjek('DRIFT et 0 på en flise er ikke klikbart', !maalAf(flise(s, 'f-server')) && flise(s, 'f-server').tagName !== 'BUTTON');
  const tilbage = q('.drift-tilbage'), angreb = q('.drift-angreb');
  tjek('DRIFT dagen har en tydelig vej tilbage til perioden og et link til Trafik den dag på Angreb', tilbage && tilbage.textContent === 'Tilbage til perioden' && tilbage.getAttribute('aria-label') === 'Tilbage til perioden 7 dage' && tilbage.dataset.gaa === `drift?${DOM}` && angreb && angreb.dataset.dyk === `${DOM}&dag=${D_NAT}&trafik=1` && angreb.getAttribute('aria-label') === 'Åbn Trafik den 3. november på Angreb', tilbage?.outerHTML + angreb?.outerHTML);
  await klik(s, st[2], 150);
  tjek('DRIFT klik på en time filtrerer tabellen til timen, med chippen "Kl. 02.00–03.00"', hash(s) === `#drift?${DOM}&dag=${D_NAT}&time=02` && tabel(s).map(r => r[2]).join() === '30' && q('.drift-time-chip')?.textContent === 'Kl. 02.00–03.00' && q('.drift-time-chip').dataset.gaa === `drift?${DOM}&dag=${D_NAT}`, hash(s) + ' ' + JSON.stringify(tabel(s)));
  await klik(s, q('.drift-tilbage'), 150);
  tjek('DRIFT Tilbage til perioden: de 7 dage igen, uden dag og time', hash(s) === `#drift?${DOM}` && soejler(s).length === 7 && sidst(s, 'drift')[1].fra === '2026-10-30' && !q('.drift-dag-chip') && !q('.drift-tilbage'), hash(s));
  w.history.back(); await sov(150);
  tjek('DRIFT tilbage i historikken: timen står igen', hash(s) === `#drift?${DOM}&dag=${D_NAT}&time=02` && soejler(s).length === 24 && tabel(s).map(r => r[2]).join() === '30', hash(s));
  w.history.forward(); await sov(150);

  // Perioden.
  await klik(s, [...d.querySelectorAll('#drift-periode .cb')][1], 150);
  tjek('DRIFT 30 dage: kaldet går 30 hele dage tilbage, og grafen har 30 søjler', hash(s) === `#drift?${DOM}&periode=30` && JSON.stringify([sidst(s, 'drift')[1].fra, sidst(s, 'drift')[1].til]) === JSON.stringify(['2026-10-07', '2026-11-05']) && soejler(s).length === 30 && !q('.drift-fra'), hash(s) + ' ' + soejler(s).length);
  await klik(s, [...d.querySelectorAll('#drift-periode .cb')][2], 200);
  tjek('DRIFT et år: grafen står pr. uge, og linjen siger, hvorfra timetallene findes (foerste_dag fra kommandoen)', hash(s) === `#drift?${DOM}&periode=aar` && sidst(s, 'drift')[1].fra === '2025-11-06' && q('#drift-graf h3').textContent === 'Svar med fejl pr. uge' && soejler(s).length >= 52 && soejler(s).length <= 54 && q('.drift-fra')?.textContent === 'Fejl pr. time fra 7. oktober.' && soejler(s).filter(g => g.dataset.gaa).every(g => /fra=\d{4}-\d\d-\d\d&til=/.test(g.dataset.gaa)), hash(s) + ' ' + soejler(s).length + ' ' + q('.drift-fra')?.textContent);
  tjek('DRIFT et år: fliserne siger, hvor mange dage tallene dækker, og summen er den samme som for de hentede dage', fliser(s)[0][0] === '123' && fliser(s)[0][1].includes('Tal for 30 af 365 dage'), fliser(s)[0][1]);

  // Subdomænefilteret.
  const u = side('#drift?' + DOM, DR(DRIFT_NAT));
  await sov(120);
  const uq = x => u.d.querySelector('#visning-drift ' + x), uqa = x => [...u.d.querySelectorAll('#visning-drift ' + x)];
  const subRk = uqa('#drift-sub tbody tr'), www = subRk[0].querySelector('th button');
  tjek('DRIFT Subdomæner med fejl: står for ét domæne med fejl på mindst to værter, flest først; domænet selv som sit eget navn, og [ip] som tekst uden mål', uq('#drift-sub h2').textContent === 'Subdomæner med fejl' && subRk.map(r => [...r.children].map(c => c.textContent).join('/')).join(' | ') === 'www.wi24rd.com/96/96 | wi24rd.com/23/23 | shop.wi24rd.com/10/4 | Kaldt med IP-adresse/2/0' && !subRk[3].querySelector('button, a, [data-gaa], [data-dyk], [tabindex]') && [...u.d.querySelectorAll('#drift-sub thead th')].map(x => x.textContent).join(' · ') === 'Subdomæne · Svar med fejl · Kunne ikke nås', subRk.map(r => [...r.children].map(c => c.textContent).join('/')).join(' | '));
  tjek('DRIFT rækken: navnet er en knap med aria-label "Vis fejl for …", og tallene har intet mål', www.tagName === 'BUTTON' && www.getAttribute('aria-label') === 'Vis fejl for www.wi24rd.com' && www.dataset.gaa === `drift?${DOM}&vaert=www.wi24rd.com` && !subRk[0].querySelector('td button, td [data-gaa]'));
  const cacheFoer = uqa('.drift-cache-fliser > *').length;
  await klik(u, www, 150);
  tjek('DRIFT klik på et subdomæne: adressen og kaldene har værten, og chippen "Subdomæne: www.wi24rd.com" står', hash(u) === `#drift?${DOM}&vaert=www.wi24rd.com` && sidst(u, 'drift')[1].vaert === 'www' && sidst(u, 'drift_fejl')[1].vaert === 'www' && uq('.drift-vaert-chip')?.textContent === 'Subdomæne: www.wi24rd.com' && uq('.drift-vaert-chip').dataset.gaa === `drift?${DOM}`, hash(u));
  tjek('DRIFT filtreret: Kunne ikke nås er værtens; timer, forsiden og serverens egne fejl er "–" med "Findes ikke pr. subdomæne" og kan ikke klikkes', fliser(u).map(f => f[0]).join() === '96,–,–,–' && fliser(u).slice(1).every(f => f[1].includes('Findes ikke pr. subdomæne')) && ['server', 'timer', 'forside'].every(k => !maalAf(flise(u, 'f-' + k))) && uq('.drift-sub-uden').textContent === 'Timer med fejl, forsiden og websitets egne fejl findes ikke pr. subdomæne. Se dem for hele wi24rd.com.' && uq('.drift-sub-uden button').dataset.gaa === `drift?${DOM}`, JSON.stringify(fliser(u)));
  tjek('DRIFT filtreret: tabellen har subdomænet, koden og første og sidste dag; afsnittet Subdomæner med fejl står ikke', [...u.d.querySelectorAll('#drift-fejl .drift-tabel thead th')].map(x => x.textContent).join(' · ') === 'Subdomæne · Hvad skete der · Svar · Første og sidste dag' && JSON.stringify(tabel(u)) === JSON.stringify([['www.wi24rd.com', 'Cloudflare kunne ikke få forbindelse til din server i tide (svar 522)', '96', '3/11']]) && !uq('#drift-sub'), JSON.stringify(tabel(u)));
  tjek('DRIFT filtreret: Cache-afsnittet viser kun "Cache gælder hele domænet." og aldrig domænets tal', cacheFoer === 4 && uq('#drift-cache').textContent === 'Hvor meget Cloudflare klarede selvCache gælder hele domænet.' && !uq('#drift-cache .sflise, #drift-cache table, #drift-cache svg'), uq('#drift-cache').textContent);
  u.w.history.back(); await sov(150);
  tjek('DRIFT tilbage: uden filter, med Subdomæner med fejl og cachens tal', hash(u) === `#drift?${DOM}` && sidst(u, 'drift')[1].vaert === null && uq('#drift-sub') && !uq('.drift-vaert-chip') && uqa('.drift-cache-fliser > *').length === 4, hash(u));
  u.w.history.forward(); await sov(150);
  tjek('DRIFT frem: filteret igen', hash(u) === `#drift?${DOM}&vaert=www.wi24rd.com` && uq('.drift-vaert-chip') && !uq('#drift-sub'), hash(u));
  await klik(u, uq('.drift-vaert-chip'), 150);
  tjek('DRIFT × på chippen fjerner filteret', hash(u) === `#drift?${DOM}` && !uq('.drift-vaert-chip') && uq('#drift-sub'), hash(u));
  await klik(u, uq('#drift-sub tbody tr th button'), 150);
  zoneVaelger(u.d).value = 'z2'; zoneVaelger(u.d).dispatchEvent(); await sov(150);
  tjek('DRIFT et andet domæne nulstiller filteret pr. subdomæne og beholder perioden', hash(u) === '#drift?zone=z2&navn=xyz.wi24rd.com' && sidst(u, 'drift')[1].zone === 'z2' && sidst(u, 'drift')[1].vaert === null && !uq('.drift-vaert-chip'), hash(u));
  tjek('DRIFT et domæne uden fejl: "Ingen fejl i perioden.", alle tal 0 og Nej, ingen klikbare fliser eller søjler, og intet afsnit med subdomæner', uq('.drift-tom')?.textContent === 'Ingen fejl i perioden.' && fliser(u).map(f => f[0]).join() === '0,0,0,Nej' && !u.d.querySelector('#visning-drift #drift-fejl [data-gaa], #visning-drift #drift-fejl [data-dyk]') && !uq('#drift-sub') && !uq('.drift-mellem') && !uq('.drift-nogle'), JSON.stringify(fliser(u)));

  // Et værtsnavn med tegn, der skal undslippes, står som tekst; et navn uden for domænet er ikke et filter.
  const ond = '<img src=x onerror=alert(1)>', M_OND = driftModel({ z1: { [D_NAT]: { timer: 50, fejl: [[1, 522, 0, 9]], forside: [], cache: {} } } }, { z1: { [D_NAT]: [[ond, 522, 5], ['a&b', 522, 4]] } }, { vaertFra: '2026-10-07' });
  const o = side('#drift?' + DOM, DR(M_OND));
  await sov(120);
  const ondRk = [...o.d.querySelectorAll('#drift-sub tbody tr')];
  tjek('DRIFT en vært med tegn, der skal undslippes, vises som tekst: intet element fra navnet, og ingen innerHTML i visningen', ondRk.length === 2 && ondRk[0].querySelector('th').textContent === `${ond}.wi24rd.com` && ondRk[1].querySelector('th').textContent === 'a&b.wi24rd.com' && !o.d.querySelector('#visning-drift img') && !/innerHTML|insertAdjacentHTML|outerHTML/.test(udenKommentarer(ui('assets/visning-drift.js'))), ondRk.map(r => r.querySelector('th').innerHTML).join(' | '));
  const ude = side(`#drift?${DOM}&vaert=udenfor`, DR(DRIFT_NAT));
  await sov(120);
  tjek('DRIFT et navn uden for domænet i adressen er ikke et filter: kaldet har intet subdomæne, og ingen chip står', sidst(ude, 'drift')[1].vaert === null && !ude.d.querySelector('.drift-vaert-chip') && !ude.d.getElementById('drift-rod').textContent.includes('udenfor'));

  // Cache.
  const c = side('#drift?' + DOM, DR(DRIFT_NAT));
  await sov(120);
  const cq = x => c.d.querySelector('#visning-drift ' + x), cqa = x => [...c.d.querySelectorAll('#visning-drift ' + x)];
  const cf = fliser(c, '.drift-cache-fliser');
  tjek('DRIFT cache: fire fliser: Fra Cloudflares lager (andel), Data, dit website slap for at sende (læselige enheder), Svaret af Cloudflare selv og Hentet hos dit website', cf.map(f => f[0]).join(' | ') === '15,3 % | 101,9 MB | 280 | 6.740' && cf[0][1].includes('Fra Cloudflares lager') && cf[0][1].includes('1.274 af 8.294 forespørgsler') && cf[1][1].includes('Data, dit website slap for at sende') && cf[2][1].includes('Svaret af Cloudflare selv') && cf[3][1].includes('Hentet hos dit website'), JSON.stringify(cf));
  const sumTal = cq('.drift-cache-sum').textContent.match(/\d+,\d %/g).map(x => Number(x.replace(',', '.').replace(' %', '')));
  tjek('DRIFT cachegrupperne summer til 100 %', sumTal.length === 3 && Math.round(sumTal.reduce((a, x) => a + x, 0) * 10) === 1000 && cq('.drift-cache-sum').textContent === 'Fra Cloudflares lager 15,3 % · Svaret af Cloudflare selv 3,4 % · Hentet hos dit website 81,3 %', cq('.drift-cache-sum').textContent);
  const ct = () => cqa('.drift-cache-tabel tbody tr').map(r => [...r.children].map(x => x.textContent));
  tjek('DRIFT cachetabellen: cache-status i klart sprog, forespørgsler og data; ingen rå status, og intet er klikbart eller fører ud af programmet', JSON.stringify(ct().map(r => r[0])) === JSON.stringify(['Sider, der hentes hos dit website hver gang', 'Fundet i Cloudflares lager', 'Ikke i lageret endnu, så svaret blev hentet hos dit website', 'Svaret af Cloudflare selv: fx en omdirigering, eller et website, der ligger hos Cloudflare (Workers)', 'Kopien i lageret var for gammel, så svaret blev hentet hos dit website', 'Dit website bekræftede, at kopien i lageret stadig gælder', 'En gammel kopi fra lageret, fordi dit website ikke svarede']) && ct()[0][1] === '6.180' && ct()[0][2] === '185,4 MB' && !cq('#drift-cache table').querySelector('button, a, [data-gaa], [data-dyk]') && !cq('#drift-cache a[href], #drift-cache [data-cve], #drift-cache [data-radar]') && !/dynamic|revalidated|bypass/.test(cq('#drift-cache table').textContent), JSON.stringify(ct()));
  tjek('DRIFT stale > 0 giver linjen om gamle kopier; noterne om sider, der hentes hver gang, og om data står', cq('.drift-gammel').textContent === 'Gamle kopier vist, fordi dit website ikke svarede: 14' && cq('.drift-dynamisk').textContent.startsWith('Har du din egen server, hentes de fleste sider hos den hver gang.') && cq('.drift-data-note').textContent === 'Data er det, Cloudflare sendte til den besøgende. Det kan være mindre end det, dit website ville have sendt.' && !/Cache Rules|dash\.cloudflare|regel hos Cloudflare/i.test(cq('#drift-cache').textContent));
  const cs = cqa('#drift-cache-graf .dyk-soejle');
  tjek('DRIFT cachegrafen: to serier pr. dag side om side (fra lageret, hentet hos dit website), og et klik åbner dagen', cs.length === 7 && cs.every(g => g.querySelectorAll('rect.vg-soejle').length === 2 && g.querySelector('.drift-lager') && g.querySelector('.drift-server') && Number(g.querySelector('.drift-lager').getAttribute('x')) < Number(g.querySelector('.drift-server').getAttribute('x'))) && cs[4].dataset.gaa === `drift?${DOM}&dag=${D_NAT}` && cs[4].getAttribute('aria-label') === '3. november: 194 fra Cloudflares lager, 860 hentet hos dit website. Vis dagen.' && cqa('#drift-cache-graf .vg-legende li').map(x => x.textContent).join() === 'Fra Cloudflares lager,Hentet hos dit website', cs[4]?.getAttribute('aria-label'));
  const cm = k => maalAf(cq('.drift-c-' + k));
  tjek('DRIFT hver cacheflise har aria-label og sit filter som mål', ['lager', 'data', 'selv', 'server'].every(k => cm(k) && cm(k).dataset.gaa === `drift?${DOM}&cache=${k}` && cm(k).getAttribute('aria-label').endsWith('Vis dem i tabellen.')));
  await klik(c, cm('lager'), 150);
  tjek('DRIFT klik på Fra Cloudflares lager: cachetabellen har kun lagerets rækker (ikke "bekræftet", som tæller som hentet hos serveren)', hash(c) === `#drift?${DOM}&cache=lager` && JSON.stringify(ct().map(r => r[0])) === JSON.stringify(['Fundet i Cloudflares lager', 'En gammel kopi fra lageret, fordi dit website ikke svarede']) && cq('.drift-cache-chip')?.textContent === 'Kun: Fra Cloudflares lager', JSON.stringify(ct().map(r => r[0])));
  await klik(c, cm('data'), 150);
  tjek('DRIFT klik på Data, dit website slap for: i data tæller "bekræftet" som fra lageret', hash(c) === `#drift?${DOM}&cache=data` && ct().length === 3 && ct().some(r => r[0] === 'Dit website bekræftede, at kopien i lageret stadig gælder'), JSON.stringify(ct().map(r => r[0])));
  await klik(c, cm('selv'), 150);
  const selvRk = ct();
  await klik(c, cm('server'), 150);
  tjek('DRIFT Svaret af Cloudflare selv og Hentet hos dit website filtrerer hver sin gruppe', JSON.stringify(selvRk.map(r => r[0])) === JSON.stringify(['Svaret af Cloudflare selv: fx en omdirigering, eller et website, der ligger hos Cloudflare (Workers)']) && ct().length === 4 && hash(c) === `#drift?${DOM}&cache=server`, JSON.stringify(ct().map(r => r[0])));
  const M_UK = driftModel({ z1: { [D_NAT]: { timer: 50, fejl: [], forside: [], cache: { dynamic: [70, 700], nyt_ord: [20, 200], '[ukendt]': [10, 100] } } } });
  const uk = side(`#drift?${DOM}&dag=${D_NAT}`, DR(M_UK));
  await sov(120);
  const ukRk = [...uk.d.querySelectorAll('.drift-cache-tabel tbody tr')].map(r => [...r.children].map(x => x.textContent));
  tjek('DRIFT en ukendt cache-status står som "Andet" (lagt sammen), og andelene summer stadig til 100 %', JSON.stringify(ukRk) === JSON.stringify([['Sider, der hentes hos dit website hver gang', '70', '700 B'], ['Andet', '30', '300 B']]) && uk.d.querySelector('.drift-cache-sum').textContent === 'Fra Cloudflares lager 0,0 % · Svaret af Cloudflare selv 0,0 % · Hentet hos dit website 70,0 % · Andet 30,0 %' && !uk.d.getElementById('drift-rod').textContent.includes('nyt_ord'), JSON.stringify(ukRk) + uk.d.querySelector('.drift-cache-sum')?.textContent);
  tjek('DRIFT med en dag valgt står cachegrafen ikke (et klik ville føre til samme dag)', !uk.d.querySelector('#drift-cache-graf') && uk.d.querySelectorAll('.drift-cache-fliser > *').length === 4);

  // Ikke hentet er aldrig 0; tom tilstand.
  const ih = side('#drift?' + DOM, DR(DRIFT_IKKE));
  await sov(120);
  const iq = x => ih.d.querySelector('#visning-drift ' + x);
  tjek('DRIFT ikke hentet: fliserne er "–" med "Ikke hentet", aldrig 0, og ingen kan klikkes', fliser(ih).map(f => f[0]).join() === '–,–,–,–' && fliser(ih).every(f => f[1].includes('Ikke hentet')) && !ih.d.querySelector('#visning-drift .drift-fliser [data-gaa], #visning-drift .drift-fliser button') && !/(^|\D)0(\D|$)/.test(fliser(ih).map(f => f[0]).join()), JSON.stringify(fliser(ih)));
  tjek('DRIFT ikke hentet: "Tallene er ikke hentet for perioden endnu." i begge afsnit, søjlerne er huller uden mål, og "Ingen fejl" står ikke', iq('#drift-fejl .drift-ikke-hentet')?.textContent === 'Tallene er ikke hentet for perioden endnu.' && iq('#drift-cache .drift-cache-ikke')?.textContent === 'Tallene er ikke hentet for perioden endnu.' && !iq('.drift-tom') && [...ih.d.querySelectorAll('#drift-graf .dyk-soejle')].every(g => g.classList.contains('dyk-uhentet') && !g.dataset.gaa) && ih.d.querySelector('#drift-graf .dyk-soejle title').textContent === '30. oktober: ikke hentet' && !iq('#drift-cache .sflise'), iq('#drift-fejl')?.textContent.slice(0, 300));
  /* Én af flere dage mangler: summen står med dækningen; forsiden er Nej for de dage, der er hentet. */
  const M_DEL = driftModel({ z1: { '2026-11-04': { timer: 50, fejl: [[3, 522, 0, 2]], forside: [], cache: { hit: [5, 50] } }, '2026-11-05': { timer: 50, fejl: [], forside: [], cache: { hit: [5, 50] } } } });
  const del = side('#drift?' + DOM, DR(M_DEL));
  await sov(120);
  tjek('DRIFT nogle dage hentet: tallene står med "Tal for 2 af 7 dage", og linjen siger, at forsiden virkede', fliser(del).map(f => f[0]).join() === '2,0,0,Nej' && fliser(del).every(f => f[1].includes('Tal for 2 af 7 dage')) && del.d.querySelector('.drift-nogle')?.textContent === 'Nogle sider svarede med fejl, men forsiden virkede.' && del.d.querySelector('.drift-fra')?.textContent === 'Fejl pr. time fra 4. november.', JSON.stringify(fliser(del)));
  const M_AFSK = driftModel({ z1: { [D_NAT]: { timer: 50, fejl: [[3, 522, 0, 2]], forside: [], cache: { hit: [5, 50] }, afskaaret: ['d_fejl'] } } }, {}, { afvist: true });
  const af = side(`#drift?${DOM}&dag=${D_NAT}`, DR(M_AFSK));
  await sov(120);
  tjek('DRIFT en dag på Cloudflares loft har ingen fejltal ("–", ikke 0), og linjerne om loftet og om et afslag står', fliser(af).map(f => f[0]).join() === '–,–,–,Nej' && af.d.querySelector('.drift-afskaaret')?.textContent === '1 dag er ikke med: Cloudflare sendte flere rækker, end programmet kan hente på én gang.' && af.d.querySelector('.drift-afvist')?.textContent.startsWith('Cloudflare afviste forespørgslen om fejl og cache'), JSON.stringify(fliser(af)));

  // Alle domæner.
  const al = side('#drift?samlet=1', DR(DRIFT_NAT));
  await sov(150);
  const alRk = [...al.d.querySelectorAll('#drift-fejl .drift-tabel tbody tr')], domKnap = alRk[0].querySelector('th button');
  tjek('DRIFT Alle domæner er standarden fra fanen og spørger uden zone; domænet i tabellen åbner Drift for domænet med samme periode', sidst(al, 'drift')[1].zone === null && al.d.title.startsWith('Drift · 3 domæner') && domKnap && domKnap.textContent === 'wi24rd.com' && domKnap.getAttribute('aria-label') === 'Vis Drift for wi24rd.com' && domKnap.dataset.gaa === `drift?${DOM}` && !al.d.querySelector('#drift-sub') && al.d.querySelector('.drift-mellem').textContent.startsWith('wi24rd.com, 3. november: Mellem kl. 01.00 og 05.00'), al.d.title + ' ' + domKnap?.outerHTML);
  const g = side('#overblik', DR(DRIFT_NAT)), gm = side('#overblik', DR(DRIFT_NAT), 'da', 'macos');
  await sov(80);
  g.tast('8', { ctrlKey: true }); gm.tast('8', { ctrlKey: true });
  await sov(120);
  tjek('DRIFT Ctrl+8 på Windows åbner Drift med det fælles domænevalg (Alle domæner); på macOS har programmenuen genvejen', hash(g) === '#drift?samlet=1' && synlige(g.d).join() === 'drift' && hash(gm) === '#overblik', hash(g) + ' ' + hash(gm));
  gm.emit('visning', 'drift');
  await sov(120);
  tjek('DRIFT programmenuen: hændelsen visning åbner Drift', hash(gm).startsWith('#drift') && synlige(gm.d).join() === 'drift', hash(gm));
  const pm = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'programmenu.rs'), 'utf8'), bygge = fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8'), cap = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'capabilities', 'default.json'), 'utf8')), conf = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  tjek('DRIFT programmenuen har Drift/Health med CmdOrCtrl+8 efter Besøgende', pm.includes('GENVEJ_DRIFT: &str = "CmdOrCtrl+8"') && pm.includes('drift: "Drift"') && pm.includes('drift: "Health"') && pm.indexOf('&punkt(DRIFT, t.drift, GENVEJ_DRIFT)') > pm.indexOf('&punkt(BESOEG, t.besoeg, GENVEJ_BESOEG)'));
  tjek('DRIFT sikkerhedsporten: kun app-kommandoerne drift og drift_fejl er nye; CSP er uændret, og visningen kalder kun dem og valg_hent', cap.permissions.includes('allow-drift') && cap.permissions.includes('allow-drift-fejl') && bygge.includes('"drift_fejl",') && conf.app.security.csp.includes("connect-src ipc: http://ipc.localhost") && [...new Set([...udenKommentarer(ui('assets/visning-drift.js')).matchAll(/invoke\('([a-z_]+)'/g)].map(m => m[1]))].sort().join() === 'drift,drift_fejl,valg_hent' && !/fetch\(|XMLHttpRequest|https?:\/\//.test(udenKommentarer(ui('assets/visning-drift.js'))), conf.app.security.csp);

  // Engelsk.
  const ef = fliser(en), et = tabel(en);
  tjek('DRIFT engelsk: overskrifter, fliser, tabel og linjen', [...en.d.querySelectorAll('#visning-drift .vg-blok > h2')].map(h => h.textContent).join(' | ') === 'Did your website answer? | Subdomains with errors | How much Cloudflare handled itself' && ef[0][1].includes('Could not be reached') && ef[3][0] === 'Yes' && et[0][1] === 'Cloudflare could not connect to your server in time (response 522)' && et[0][3] === '3 Nov at 01.00 – 3 Nov at 04.00' && en.d.querySelector('.drift-mellem').textContent === '3 November: Between 01.00 and 05.00, your website did not answer: Cloudflare could not reach your server.' && en.d.querySelector('.drift-cache-sum').textContent === 'From Cloudflare’s store 15.3 % · Answered by Cloudflare itself 3.4 % · Fetched from your website 81.3 %', JSON.stringify(ef[0]) + JSON.stringify(et[0]) + en.d.querySelector('.drift-mellem')?.textContent + en.d.querySelector('.drift-cache-sum')?.textContent);

  // da/en-paritet for alle nye nøgler.
  const Tda = s.w.hmSprog.T, Ten = en.w.hmSprog.T, ph = t => [...new Set(String(t).match(/\{\w+/g) || [])].sort().join();
  const flad = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flad(v, `${p}${k}.`) : [[p + k, v]]));
  const da = new Map(flad(Tda.drift)), eng = new Map(flad(Ten.drift)), ENS = new Set(['medForan', 'sum']);
  const skaeve = [...da.keys()].filter(k => !eng.has(k) || ph(da.get(k)) !== ph(eng.get(k)) || (!ENS.has(k) && da.get(k) === eng.get(k)));
  tjek(`DRIFT da/en-paritet: alle ${da.size} nøgler i T.drift findes på begge sprog med samme pladsholdere og forskellig tekst`, da.size >= 100 && da.size === eng.size && !skaeve.length, skaeve.join());
  const TOP = ['navDrift', 'hjDrift', 'hjDrift2', 'hvServer', 'hvServerNat', 'hvServerMellem', 'serverDrift', 'sidenServer', 'trafik52'];
  tjek('DRIFT da/en-paritet: de nye og ændrede nøgler uden for T.drift, og titlen', TOP.every(k => typeof Tda[k] === 'string' && Tda[k] && ph(Tda[k]) === ph(Ten[k]) && Tda[k] !== Ten[k]) && Tda.titel.drift === 'Drift · {domaene}' && Ten.titel.drift === 'Health · {domaene}', TOP.filter(k => !(typeof Tda[k] === 'string' && ph(Tda[k]) === ph(Ten[k]) && Tda[k] !== Ten[k])).join());
  const alle = flad(Tda.drift).concat(flad(Ten.drift)).map(x => x[1]).join(' ') + TOP.map(k => Tda[k] + Ten[k]).join(' ');
  tjek('DRIFT klart sprog: ingen "origin", "5xx", "52x", "edge" eller "cache hit" i de nye tekster, og intet forkert tal-interval', !/\borigin\b|5xx|52x|\bedge\b|cache hit|520–527(?! og 530| and 530)/i.test(alle), (alle.match(/\borigin\b|5xx|52x|\bedge\b|cache hit/i) || []).join());

  // Overblik og Siden sidst: timespændet i Hvorfor, og linjen åbner Drift for domænet og dagen.
  const ov = side('#overblik', DR(DRIFT_NAT, { overblik: D_OVERBLIK })), ove = side('#overblik', DR(DRIFT_NAT, { overblik: D_OVERBLIK }), 'en');
  await sov(120);
  const hvT = x => x.d.querySelector('tr[data-zone="z1"] .hv-tekst').textContent;
  tjek('DRIFT Overblik: Hvorfor nævner tidsrummet, ordret som notify::server_tekst', hvT(ov).includes('Din server svarer ikke: 10 % af 1.160 svar i går var fejl, fordi Cloudflare ikke kunne nå eller finde din server, mellem kl. 01.00 og 05.00. Se »Hvad gør jeg?«.') && hvT(ove).includes('Your server is not answering: 10% of 1,160 responses yesterday were errors because Cloudflare could not reach or find your server, between 01.00 and 05.00. See “What do I do?”.'), hvT(ov) + ' / ' + hvT(ove));
  const uden = side('#overblik', DR(DRIFT_NAT, { overblik: [{ ...D_OVERBLIK[0], server: { ...D_OVERBLIK[0].server, mellem: null } }, OVERBLIK[1]] }));
  await sov(120);
  tjek('DRIFT Overblik: uden spænd er teksten som før (intet tidsrum)', hvT(uden).includes('var fejl, fordi Cloudflare ikke kunne nå eller finde din server. Se »Hvad gør jeg?«.') && !hvT(uden).includes('mellem kl.'), hvT(uden));
  const lk = ov.d.querySelector('#server-linje button');
  tjek('DRIFT Overblik: linjen "Din server svarer ikke" har domænet som knap med aria-label, og målet er Drift for domænet og dagen', ov.d.getElementById('server-linje').textContent === 'Din server svarer ikke: wi24rd.com' && lk.getAttribute('aria-label') === 'Vis Drift for wi24rd.com den 3. november' && lk.dataset.gaa === `drift?${DOM}&dag=${D_NAT}`, lk?.outerHTML);
  await klik(ov, lk, 200);
  tjek('DRIFT Overblik: et klik på linjen åbner Drift med dagens timer', hash(ov) === `#drift?${DOM}&dag=${D_NAT}` && synlige(ov.d).join() === 'drift' && ov.d.querySelectorAll('#drift-graf .dyk-soejle').length === 24 && sidst(ov, 'drift')[1].fra === D_NAT, hash(ov));
  ov.w.history.back(); await sov(150);
  tjek('DRIFT tilbage fra Drift lander på Overblik igen', hash(ov) === '#overblik' && synlige(ov.d).join() === 'overblik', hash(ov));
  const ss = side('#siden-sidst', DR(DRIFT_NAT, { overblik: D_OVERBLIK, siden_sidst: { vis: true, nye: [], raekker: D_OVERBLIK } }));
  await sov(150);
  const sl = ss.d.querySelector('#siden-liste .hm-siden-drift');
  tjek('DRIFT Siden sidst: domænet med "Din server svarer ikke" har et link til Drift for domænet og dagen; andre domæner har det ikke', sl && sl.textContent === 'Din server svarede ikke: se timerne i Drift' && sl.dataset.gaa === `drift?${DOM}&dag=${D_NAT}` && sl.getAttribute('aria-label') === 'Vis Drift for wi24rd.com den 3. november' && ss.d.querySelectorAll('#siden-liste .hm-siden-drift').length === 1, sl?.outerHTML);

  tjek('DRIFT fotobogen og kontrasten: fjorten poster for Drift (FIX 1: fire nye), og de syv med fejl er uden ekstra, så de også måles med Reduce motion', SIDER.filter(x => x.id.startsWith('drift-')).length === 14 && SIDER.filter(x => x.id.startsWith('drift-') && !x.ekstra).length === 7 && SIDER.filter(x => x.id.startsWith('drift-')).every(x => /^(drift\?|overblik$)/.test(x.hash) && !/(?<!wi24rd)\.com/.test(x.hash)), SIDER.filter(x => x.id.startsWith('drift-')).map(x => x.id + (x.ekstra ? '*' : '')).join());

  // Køen melder nye tal: siden tegnes igen, og fokus bliver.
  const k = side('#drift?' + DOM, DR(DRIFT_NAT));
  await sov(120);
  const foer = k.kald.filter(x => x[0] === 'drift').length, kn = maalAf(k.d.querySelector('#visning-drift .drift-f-naa'));
  kn.focus();
  k.emit('ekstra', { zone: 'z1' });
  await sov(3400);
  const ny = maalAf(k.d.querySelector('#visning-drift .drift-f-naa'));
  tjek('DRIFT nye tal fra køen: visningen henter igen (højst hvert 3. sekund), og fokus står på samme flise', k.kald.filter(x => x[0] === 'drift').length === foer + 1 && ny !== kn && k.d.activeElement === ny, `${k.kald.filter(x => x[0] === 'drift').length - foer} ${k.d.activeElement?.className}`);
  k.w.location.hash = '#overblik'; await sov(80);
  k.emit('ekstra', { zone: 'z1' }); await sov(3300);
  tjek('DRIFT skjult visning lytter ikke længere på køen', k.kald.filter(x => x[0] === 'drift').length === foer + 1 && k.w.hmRamme.antalAbonnenter('ekstra') <= side('#overblik', DR(DRIFT_NAT)).w.hmRamme.antalAbonnenter('ekstra'));

  // ── FIX 1: websites uden egen server (Workers eller Pages), ordlyden for begge slags og den tomme grafs skala ──
  const us = side('#drift?' + DOM, DR(DRIFT_UDEN)), use = side('#drift?' + DOM, DR(DRIFT_UDEN), 'en', 'macos');
  await sov(150);
  const usq = x => us.d.querySelector('#visning-drift ' + x), usqa = x => [...us.d.querySelectorAll('#visning-drift ' + x)];
  const uf = fliser(us), ud0 = sidst(us, 'drift') && DRIFT_UDEN.drift(sidst(us, 'drift')[1]);
  const sumDage = felt => ud0.dage.reduce((a, x) => a + felt(x), 0);
  tjek('FIX1 website uden server: Kunne ikke nås er 0, og Dit website svarede med en fejl tæller kant 500 og 503 uden svar fra en server (122)', uf.map(f => f[0]).join() === '0,122,0,Ja' && uf[1][1].includes('Dit website svarede med en fejl') && !maalAf(flise(us, 'f-naa')) && maalAf(flise(us, 'f-server'))?.getAttribute('aria-label') === 'Dit website svarede med en fejl: 122. Vis dem i tabellen.', JSON.stringify(uf));
  tjek('FIX1 de to flisers sum er periodens svar med fejl, og hvert svar tælles én gang (modellen af Rusts regel)', sumDage(x => x.kunne_ikke + x.kunne_ikke_530) + sumDage(x => x.website_fejl) === sumDage(x => x.fejl) && sumDage(x => x.fejl) === 122 && (() => { const n = DRIFT_NAT.drift({ zone: 'z1', fra: '2026-10-30', til: '2026-11-05', vaert: null }).dage; return n.length === 7 && n.every(x => x.kunne_ikke + x.kunne_ikke_530 + x.website_fejl === x.fejl); })());
  tjek('FIX1 tabellen for et website uden server: klart sprog med koden i parentes, og ingen "din server"', JSON.stringify(tabel(us)) === JSON.stringify([['wi24rd.com', 'Ingen server svarede: dit website hos Cloudflare fejlede, eller Cloudflare selv svarede med en fejl (svar 500)', '120', '3/11 kl. 01.00 – 3/11 kl. 04.00'], ['wi24rd.com', 'Ingen server svarede: dit website hos Cloudflare fejlede, eller Cloudflare selv svarede med en fejl (svar 503)', '2', '1/11 kl. 14.00']]) && !/din server/i.test(usq('#drift-fejl .drift-tabel').textContent), JSON.stringify(tabel(us)));
  tjek('FIX1 linjen: forsiden fejlede, så den siger, at websitet ikke svarede, uden at påstå, at Cloudflare ikke kunne nå en server; ingen linje med tidsrum', usq('.drift-forside-linje')?.textContent === 'Dit website svarede ikke hver gang: forsiden svarede med en fejl 21 gange.' && usq('.drift-forside-linje').matches('.vg-advarsel.vg-gul') && !usq('.drift-mellem') && !usq('.drift-nogle') && !/kunne ikke nå/i.test(usqa('#drift-fejl .vg-advarsel').map(x => x.textContent).join()), usq('.drift-forside-linje')?.textContent);
  tjek('FIX1 linjen har intet mål (den opsummerer tabellen), og natten med 522 har stadig kun linjen med tidsrummet', !usq('.drift-forside-linje').matches('[data-gaa], [data-dyk], button, a') && !q('.drift-forside-linje') && qa('.drift-mellem').length === 1);
  await klik(us, maalAf(flise(us, 'f-server')), 150);
  tjek('FIX1 klik på Dit website svarede med en fejl: adressen har vis=server, chippen har flisens nye navn, og tabellen har begge rækker', hash(us) === `#drift?${DOM}&vis=server` && usq('.drift-vis-chip')?.textContent === 'Kun: Dit website svarede med en fejl' && tabel(us).map(r => r[2]).join() === '120,2', hash(us) + usq('.drift-vis-chip')?.textContent);
  us.w.history.back();
  await sov(150);
  const NOTE_DA = 'Har du din egen server, er »dit website« den. Fejlene i »Kunne ikke nås« kan kun ske, når der er en server bag. Et website, der ligger hos Cloudflare (Workers eller Pages), har ingen server og får dem derfor ikke.';
  const CNOTE_DA = 'Har du din egen server, er »dit website« den. Ligger dit website hos Cloudflare (Workers eller Pages), er der ingen server at hente noget hos: svar fra en Worker står under »Svaret af Cloudflare selv«.';
  tjek('FIX1 noten i begge afsnit siger det ligeud (egen server eller website hos Cloudflare), for begge slags websites, og "hvad programmet ikke ser" står stadig sidst', [us, s].every(x => x.d.querySelector('#visning-drift #drift-fejl .drift-note')?.textContent === NOTE_DA && x.d.querySelector('#visning-drift #drift-cache .drift-cache-note')?.textContent === CNOTE_DA && x.d.querySelectorAll('#visning-drift .drift-note, #visning-drift .drift-cache-note').length === 2 && x.d.querySelector('#visning-drift #drift-fejl > :last-child').matches('.drift-ser')), usq('.drift-note')?.textContent);
  tjek('FIX1 noten på engelsk i begge afsnit', use.d.querySelector('#visning-drift .drift-note')?.textContent === 'If you have your own server, “your website” is that server. The errors in “Could not be reached” can only happen when there is a server behind the website. A website hosted at Cloudflare (Workers or Pages) has no server, so it does not get them.' && use.d.querySelector('#visning-drift .drift-cache-note')?.textContent.startsWith('If you have your own server, “your website” is that server.') && use.d.querySelector('#visning-drift .drift-forside-linje')?.textContent === 'Your website did not answer every time: the front page answered with an error 21 times.' && fliser(use)[1][1].includes('Your website answered with an error') && tabel(use)[0][1] === 'No server answered: your website at Cloudflare failed, or Cloudflare itself answered with an error (response 500)', use.d.querySelector('#visning-drift .drift-note')?.textContent);
  const ucf = fliser(us, '.drift-cache-fliser');
  tjek('FIX1 cache for et website uden server: intet er hentet hos websitet (0, ikke klikbar), og Cloudflares eget svar er den største gruppe', ucf.map(f => f[0]).join(' | ') === '40,7 % | 268,8 MB | 4.900 | 0' && !maalAf(us.d.querySelector('#visning-drift .drift-c-server')) && usq('.drift-cache-sum').textContent === 'Fra Cloudflares lager 40,7 % · Svaret af Cloudflare selv 59,3 % · Hentet hos dit website 0,0 %', JSON.stringify(ucf) + usq('.drift-cache-sum')?.textContent);
  // "din server" står kun, hvor fejlen kræver en server: "kunne ikke nås", dens koder og linjen med tidsrummet. Aldrig i fliser, overskrifter eller kolonner.
  const overskrifter = x => [...x.d.querySelectorAll('#visning-drift h2, #visning-drift h3, #visning-drift th[scope="col"], #visning-drift .sflise, #visning-drift .drift-fliser > *, #visning-drift .vg-legende, #visning-drift .drift-cache-sum, #visning-drift .vg-intro, #visning-drift .vg-blok > p:first-of-type')].map(e => e.textContent).join(' ¦ ');
  tjek('FIX1 ingen "din server" / "your server" i fliser, overskrifter, kolonner, forklaringer og andele: hverken med eller uden egen server, på dansk og engelsk', [s, us, c].every(x => overskrifter(x).length > 200 && !/din server|dine? servers?\b|serveren/i.test(overskrifter(x))) && [en, use].every(x => overskrifter(x).length > 200 && !/your server|the server/i.test(overskrifter(x))), [s, us, c, en, use].map(x => (overskrifter(x).match(/[^¦]*(din server|your server|serveren|the server)[^¦]*/i) || [''])[0]).join('|'));
  const SERVER_OK = new Set(['kodeNaa', 'kodeServer', 'ogServer', 'mellem', 'mellemForside', 'note', 'cacheNote', 'dynamisk', ...[520, 521, 522, 523, 524, 525, 526, 530].map(k => 'kode.' + k)]);
  const medServer = sprog => flad(sprog.drift).filter(([k, v]) => /din server|din egen server|dine? servers|your server|your own server/i.test(v)).map(x => x[0]);
  tjek('FIX1 i T.drift står "din server" kun i teksterne om "kunne ikke nås" (de kræver en server), i rækken for en servers eget svar og i de forklarende noter; ens på begge sprog', medServer(Tda).every(k => SERVER_OK.has(k)) && medServer(Tda).join() === medServer(Ten).join() && !/din server|your server/i.test(Tda.hjDrift + Tda.hjDrift2 + Ten.hjDrift + Ten.hjDrift2), medServer(Tda).filter(k => !SERVER_OK.has(k)).join() + ' / ' + medServer(Ten).filter(k => !SERVER_OK.has(k)).join());
  tjek('FIX1 de fem nye nøgler findes på begge sprog (kodeUden, forsideLinje, note, cacheNote) og den ændrede kodeAnden nævner ikke Cloudflare som skyldig', ['kodeUden', 'forsideLinje', 'note', 'cacheNote', 'kodeAnden'].every(k => Tda.drift[k] && Ten.drift[k] && Tda.drift[k] !== Ten.drift[k] && ph(Tda.drift[k]) === ph(Ten.drift[k])) && Tda.drift.kodeAnden === 'Den besøgende fik en fejl (svar {kode})');
  const M_ANDEN = driftModel({ z1: { [D_NAT]: { timer: 50, fejl: [[1, 528, 0, 3], [2, 200, 503, 4], [3, 502, 502, 5], [4, 520, 503, 6]], forside: [], cache: {} } } });
  const an = side(`#drift?${DOM}&dag=${D_NAT}`, DR(M_ANDEN));
  await sov(150);
  tjek('FIX1 tabellens tekster for de øvrige par: en servers eget svar (502/502 og 200/503) som før, 520 med serverens 503 under kunne ikke nås, og et ukendt par med en almindelig, sand tekst med koden', JSON.stringify(tabel(an).map(r => r[1] + ' ' + r[2])) === JSON.stringify(['Din server svarede, men svaret kunne ikke bruges (svar 520). Din server svarede 503. 6', 'Din server svarede med en fejl (svar 502) 5', 'Din server svarede med en fejl (svar 503) 4', 'Den besøgende fik en fejl (svar 528) 3']) && fliser(an).map(f => f[0]).join() === '6,12,0,Nej', JSON.stringify(tabel(an)) + fliser(an).map(f => f[0]).join());

  // Den tomme grafs skala (F1): rettet i vg-tegn.js, så det gælder alle grafer, der bruger soejler og soejlerSerier.
  const yMaerker = (x, k) => [...x.d.querySelectorAll(`#visning-drift ${k} .dyk-diagram .dyk-y`)].map(e => e.textContent);
  const akser = (x, k) => x.d.querySelectorAll(`#visning-drift ${k} .dyk-diagram svg line.vg-akse`).length;
  const ro = side('#drift?' + DOM, DR(DRIFT_ROLIG));
  await sov(150);
  tjek('FIX1 den tomme graf (alle dage 0): ingen mærker på skalaen og kun nullinjen, ikke to linjer mærket "1"', yMaerker(ro, '#drift-graf').length === 0 && akser(ro, '#drift-graf') === 1 && ro.d.querySelector('#visning-drift #drift-graf svg line.vg-nul') && ro.d.querySelectorAll('#visning-drift #drift-graf .dyk-soejle').length === 7 && ro.d.querySelector('#visning-drift #drift-graf svg').getAttribute('role') === 'img', yMaerker(ro, '#drift-graf').join() + ' / ' + akser(ro, '#drift-graf'));
  tjek('FIX1 den tomme graf, når intet er hentet: heller ingen mærker', yMaerker(ih, '#drift-graf').length === 0 && akser(ih, '#drift-graf') === 1, yMaerker(ih, '#drift-graf').join());
  const M_EN = driftModel({ z1: Object.fromEntries(D_DAGE.map(dag => [dag, { timer: 50, fejl: dag === D_NAT ? [[3, 500, 0, 1]] : [], forside: [], cache: { hit: [dag === D_NAT ? 1 : 0, 10] } }])) });
  const e1 = side('#drift?' + DOM, DR(M_EN));
  await sov(150);
  tjek('FIX1 største tal 1: ét mærke ("1") og én hjælpelinje over nullinjen, så samme tal ikke står to gange (fejlgrafen og cachegrafen)', yMaerker(e1, '#drift-graf').join() === '1' && akser(e1, '#drift-graf') === 2 && yMaerker(e1, '#drift-cache-graf').join() === '1' && akser(e1, '#drift-cache-graf') === 2, yMaerker(e1, '#drift-graf').join() + ' / ' + yMaerker(e1, '#drift-cache-graf').join());
  tjek('FIX1 en graf med tal har stadig to mærker, det største og det halve, og de er forskellige (natten med 522: 120 og 60; største tal 2 og 3)', yMaerker(s, '#drift-graf').length === 2 && new Set(yMaerker(s, '#drift-graf')).size === 2 && yMaerker(c, '#drift-cache-graf').length === 2 && [[2, '2,1'], [3, '3,2']].every(([n, facit]) => { const g = w.hmTegn.soejler([{ dag: '2026-11-01', n }, { dag: '2026-11-02', n: 0 }], { titel: 't' }); return [...g.querySelectorAll('.dyk-y')].map(e => e.textContent).join() === facit; }), yMaerker(s, '#drift-graf').join() + ' / ' + yMaerker(c, '#drift-cache-graf').join());
  tjek('FIX1 ingen graf i programmet har to ens mærker på skalaen: alle søjlediagrammer i de tre Drift-sider', [s, us, ro, e1, c].every(x => [...x.d.querySelectorAll('#visning-drift .dyk-diagram')].every(g => { const m = [...g.querySelectorAll('.dyk-y')].map(e => e.textContent); return new Set(m).size === m.length; })));
  tjek('FIX1 fotobogen: et website uden server (tre poster) og den tomme graf', ['drift-uden-server', 'drift-uden-server-tabel', 'drift-uden-server-cache', 'drift-tom-graf'].every(id => SIDER.some(x => x.id === id && x.ekstra)));

  // ── FIX 2: noten kan ikke misforstås (F5), og en graf uden tal er lav (F6) ──
  const NOTE_EN = 'If you have your own server, “your website” is that server. The errors in “Could not be reached” can only happen when there is a server behind the website. A website hosted at Cloudflare (Workers or Pages) has no server, so it does not get them.';
  const noteI = x => x.d.querySelector('#visning-drift #drift-fejl .drift-note')?.textContent;
  tjek('FIX2 noten på dansk: ny ordlyd, ens for et website med server (flisen 123) og uden (flisen 0), uden tal og uden "derfor er"', Tda.drift.note === NOTE_DA && [s, us, ro].every(x => noteI(x) === NOTE_DA) && fliser(s)[0][0] === '123' && fliser(us)[0][0] === '0' && !/\d/.test(NOTE_DA) && !/derfor er/.test(NOTE_DA) && /kan kun ske, når der er en server bag/.test(NOTE_DA) && /Workers eller Pages/.test(NOTE_DA), noteI(s));
  tjek('FIX2 noten på engelsk: ny ordlyd, ens med og uden server, uden tal og uden "that is why"', Ten.drift.note === NOTE_EN && [en, use].every(x => noteI(x) === NOTE_EN) && !/\d/.test(NOTE_EN) && !/that is why/.test(NOTE_EN) && /can only happen when there is a server behind/.test(NOTE_EN) && /Workers or Pages/.test(NOTE_EN), noteI(en));
  tjek('FIX2 da/en-paritet for noten: samme pladsholdere (ingen), ingen tal på noget sprog, og begge nævner flisen ved navn', ph(Tda.drift.note) === ph(Ten.drift.note) && ph(Tda.drift.note) === '' && [Tda, Ten].every(t => !/\d/.test(t.drift.note) && t.drift.note.includes(t.drift.kunneIkke)), ph(Tda.drift.note) + ' / ' + ph(Ten.drift.note));
  const hoejde = regel => { const m = vagtCss.match(new RegExp(regel.replace(/[.]/g, '\\.') + ' \\{[^}]*\\bheight: (\\d+)px;')); return m ? Number(m[1]) : NaN; };
  const TOM_H = hoejde('.dyk-diagram-tom .dyk-soejler'), FULD_H = hoejde('\n.dyk-soejler');
  const diagram = (x, k) => x.d.querySelector(`#visning-drift ${k} .dyk-diagram`);
  const erTom = g => g.classList.contains('dyk-diagram-tom');
  tjek('FIX2 en tom graf er lavere end en graf med tal: klassen dyk-diagram-tom står på grafen uden fejl og på grafen, der ikke er hentet, og dens flade er lav i vagt.css', erTom(diagram(ro, '#drift-graf')) && erTom(diagram(ih, '#drift-graf')) && TOM_H >= 24 && TOM_H <= 60 && TOM_H < FULD_H, `${TOM_H} < ${FULD_H}`);
  tjek('FIX2 den tomme graf har stadig nullinjen og datoerne, og teksten under den er uændret på begge slags', [ro, ih].every(x => diagram(x, '#drift-graf').querySelector('svg line.vg-nul') && diagram(x, '#drift-graf').querySelectorAll('.dyk-x b').length === 7 && diagram(x, '#drift-graf').querySelectorAll('.dyk-soejle').length === 7) && ro.d.querySelector('#visning-drift #drift-fejl .drift-tom')?.textContent.trim() === 'Ingen fejl i perioden.' && ih.d.querySelector('#visning-drift #drift-fejl .drift-ikke-hentet')?.textContent === 'Tallene er ikke hentet for perioden endnu.', ro.d.querySelector('#visning-drift #drift-fejl .drift-tom')?.textContent + ' / ' + ih.d.querySelector('#visning-drift #drift-fejl .drift-ikke-hentet')?.textContent);
  tjek('FIX2 en graf med tal har uændret højde: 170 px i vagt.css, samme viewBox, og ingen graf med tal har klassen (fejl, cache, største tal 1)', FULD_H === 170 && (vagtCss.match(/dyk-diagram-tom/g) || []).length === 1 && [[s, '#drift-graf'], [us, '#drift-graf'], [c, '#drift-cache-graf'], [e1, '#drift-graf'], [e1, '#drift-cache-graf']].every(([x, k]) => !erTom(diagram(x, k)) && diagram(x, k).querySelector('svg').getAttribute('viewBox') === '0 0 1000 170') && diagram(ro, '#drift-graf').querySelector('svg').getAttribute('viewBox') === '0 0 1000 170', String(FULD_H));
  const SER = [{ felt: 'a', klasse: 'vg-soejle' }, { felt: 'b', klasse: 'vg-soejle' }], sOpt = { titel: 't', tekst: () => 't', maal: () => ({ gaa: 'drift' }) };
  const serier = dage => w.hmTegn.soejlerSerier(dage, SER, sOpt), enkelt = dage => w.hmTegn.soejler(dage, { titel: 't' });
  tjek('FIX2 begge tegnefunktioner (soejler og soejlerSerier, brugt af Drift, Besøgende, Login og Angreb): lav uden tal (alle 0, ikke hentet), fuld højde med tal', [enkelt([{ dag: '2026-11-01', n: 0 }, { dag: '2026-11-02', n: 0 }]), enkelt([{ dag: '2026-11-01', n: 0, hentet: false }]), enkelt([{ dag: '2026-11-01', n: 5, hentet: false }]), serier([{ dag: '2026-11-01', a: 0, b: 0 }]), serier([{ dag: '2026-11-01', hentet: false }])].every(erTom) && [enkelt([{ dag: '2026-11-01', n: 1 }, { dag: '2026-11-02', n: 0 }]), serier([{ dag: '2026-11-01', a: 0, b: 2 }])].every(g => !erTom(g) && g.classList.contains('dyk-diagram')));
  tjek('FIX2 kurverne (Robotter, Besøgendes indeks) er ikke rørt: de får aldrig klassen', !erTom(w.hmTegn.kurver([{ dag: '2026-11-01' }], [{ felt: 'v', klasse: 'vg-k-mit' }], { titel: 't', tekst: () => 't', maal: () => null })));
}

// ── V-README.1: skærmbilleder på forsiden ──
{
  /* Hvert billede står i et <picture> med en mørk kilde og et lyst <img>, så GitHub viser det, der passer til læserens tema. */
  const laes = f => { const t = fs.readFileSync(path.join(repo, f), 'utf8'), blokke = t.match(/<picture>[\s\S]*?<\/picture>/g) || [];
    return { f, t, billeder: blokke.map(b => ({ moerk: (/<source\s+media="\(prefers-color-scheme: dark\)"\s+srcset="([^"]+)"\s*\/?>/.exec(b) || [])[1], lys: (/<img\s[^>]*\bsrc="([^"]+)"/.exec(b) || [])[1], alt: (/<img\s[^>]*\balt="([^"]*)"/.exec(b) || [])[1], bredde: (/<img\s[^>]*\bwidth="(\d+)"/.exec(b) || [])[1] })) }; };
  const en = laes('README.md'), da = laes('README.da.md'), begge = [en, da], findes = s => !!s && !/^([a-z]+:|\/)|\.\./i.test(s) && fs.existsSync(path.join(repo, s));
  const stier = r => [...r.t.matchAll(/(?:src|srcset)="([^"]+)"|!\[[^\]]*\]\(([^)\s]+)\)/g)].map(m => m[1] || m[2]).filter(s => !/^https?:/.test(s));
  const mangler = begge.flatMap(r => stier(r).filter(s => !findes(s)).map(s => `${r.f}: ${s}`));
  tjek('V-README.1 hver billedsti i de to README-filer er relativ og findes i repoet', begge.every(r => stier(r).length >= 9) && mangler.length === 0, mangler.join(' | '));
  const halve = begge.flatMap(r => r.billeder.filter(b => !b.moerk || !b.lys || !b.alt || b.alt.trim().length < 20 || !(Number(b.bredde) > 0)).map(b => `${r.f}: ${b.lys || b.moerk || '?'}`));
  tjek('V-README.1 hvert <picture> har mørk kilde og lyst <img> med alt og width', begge.every(r => r.billeder.length > 0) && halve.length === 0, halve.join(' | '));
  tjek('V-README.1 de to README-filer har lige mange billeder (fire), og ingen <img> står uden for et <picture>', en.billeder.length === 4 && da.billeder.length === 4 && begge.every(r => (r.t.match(/<img\s/g) || []).length === r.billeder.length), `${en.billeder.length} og ${da.billeder.length}`);
  const forkert = begge.flatMap(r => r.billeder.filter(b => !new RegExp(`^docs/manual/img/readme-[a-z-]+--dark-${r.f === 'README.md' ? 'en' : 'da'}\\.webp$`).test(b.moerk || '') || (b.lys || '') !== (b.moerk || '').replace('--dark-', '--light-')).map(b => `${r.f}: ${b.lys}`));
  const OVERSKRIFTER = [['# Wi24rd Huginn and Muninn', '# Wi24rd Huginn and Muninn'], ['### [⬇ Download Huginn and Muninn 1.2.0 for macOS]', '### [⬇ Hent Huginn and Muninn 1.2.0 til macOS]'], ['## Privacy: what the app sends, and where', '## Privatliv: hvad programmet sender, og hvorhen'], ['## What you can see', '## Det kan du se'], ['## Install and requirements', '## Installation og krav'], ['## Verify your download', '## Verificér det, du har hentet'], ['## User guide, help and contributing', '## Brugervejledning, hjælp og bidrag'], ['## Licence', '## Licens']];
  const overskrifter = r => r.t.split('\n').filter(l => /^#{1,6} /.test(l)).map(l => l.replace(/\]\(.*$/, ']'));
  tjek('V-README.2 de to README-filer har de samme overskrifter i samme rækkefølge (parvis), og ingen overskrift med Build eller Byg', JSON.stringify(overskrifter(en)) === JSON.stringify(OVERSKRIFTER.map(p => p[0])) && JSON.stringify(overskrifter(da)) === JSON.stringify(OVERSKRIFTER.map(p => p[1])) && ![...overskrifter(en), ...overskrifter(da)].some(o => /build|byg/i.test(o)), overskrifter(en).join(' | ') + ' ‖ ' + overskrifter(da).join(' | '));
  tjek('V-README.1 engelske billeder i README.md og danske i README.da.md, og lys og mørk er samme visning', forkert.length === 0 && en.billeder.map(b => b.lys.replace('-en.webp', '')).join() === da.billeder.map(b => b.lys.replace('-da.webp', '')).join(), forkert.join(' | '));
}

// ── V-DOK.1: brugervejledningens billeder (docs/manual) ──
{
  const { createHash } = await import('node:crypto');
  const rod = path.join(repo, 'docs', 'manual'), manual = JSON.parse(fs.readFileSync(path.join(rod, 'manual.json'), 'utf8'));
  const imgMappe = path.join(rod, 'img'), relativ = (kapitel, url) => path.relative(rod, path.resolve(path.dirname(path.join(rod, kapitel)), url)).split(path.sep).join('/');
  /* Billederne, et kapitel henviser til, som stier fra docs/manual (img/…). */
  const billederI = kapitel => [...fs.readFileSync(path.join(rod, kapitel), 'utf8').matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map(m => relativ(kapitel, m[1]));
  const sider = manual.sider.map(s => ({ id: s.id, da: billederI(s.da.fil), en: billederI(s.en.fil), billeder: s.billeder }));
  const mangler = sider.flatMap(s => [...s.da, ...s.en].filter(f => !fs.existsSync(path.join(rod, f))).map(f => `${s.id}: ${f}`));
  tjek('V-DOK.1 hvert billede, et kapitel henviser til, findes under docs/manual/img (da, en)', sider.reduce((n, s) => n + s.da.length, 0) >= 60 && mangler.length === 0, mangler.join(' | '));
  const sha = f => createHash('sha256').update(fs.readFileSync(path.join(rod, f))).digest('hex');
  const forkertSha = sider.flatMap(s => s.billeder.filter(b => !fs.existsSync(path.join(rod, b.fil)) || sha(b.fil) !== b.sha256).map(b => `${s.id}: ${b.fil}`));
  tjek('V-DOK.1 hvert billede i manual.json findes med den rigtige sha256', sider.every(s => s.billeder.every(b => /^[0-9a-f]{64}$/.test(b.sha256))) && forkertSha.length === 0, forkertSha.join(' | '));
  /* manual.json lister netop de billeder, kapitlet viser: dansk og engelsk i deres sprog, Cloudflares egne billeder én gang som "begge". */
  const listet = sider.filter(s => JSON.stringify([...new Set([...s.da, ...s.en])].sort()) !== JSON.stringify([...new Set(s.billeder.map(b => b.fil))].sort())).map(s => s.id);
  tjek('V-DOK.1 manual.json lister de samme billeder, som kapitlet viser', listet.length === 0, listet.join(', '));
  const skaev = sider.filter(s => s.da.length !== s.en.length || s.da.filter(f => /-da-\d+x\d+\.webp$/.test(f)).length !== s.en.filter(f => /-en-\d+x\d+\.webp$/.test(f)).length || s.da.some(f => /-en-\d+x\d+\.webp$/.test(f)) || s.en.some(f => /-da-\d+x\d+\.webp$/.test(f))).map(s => `${s.id}: ${s.da.length}/${s.en.length}`);
  tjek('V-DOK.1 de to sprog har lige mange billeder pr. kapitel, og hvert sprog bruger sine egne', skaev.length === 0, skaev.join(' | '));
  const brugt = new Set(sider.flatMap(s => [...s.da, ...s.en]));
  const loese = fs.readdirSync(imgMappe).filter(f => !f.startsWith('readme-') && !brugt.has('img/' + f));
  tjek('V-DOK.1 ingen fil under docs/manual/img er uden henvisning fra et kapitel (ud over readme-*)', loese.length === 0, loese.join(', '));
  /* Fotobogens billeder i vejledningen har samme opbygning som de øvrige: én 'VP8 '-chunk, ingen metadata, 1200×860. */
  const fotobog = fs.readdirSync(imgMappe).filter(f => /--(light|dark)-(da|en)-1200x860\.webp$/.test(f));
  const daarlig = fotobog.filter(f => { const b = fs.readFileSync(path.join(imgMappe, f)), v = b.subarray(20); return b.toString('latin1', 0, 4) !== 'RIFF' || b.readUInt32LE(4) + 8 !== b.length || b.toString('latin1', 8, 16) !== 'WEBPVP8 ' || b.readUInt32LE(16) + 20 + (b.readUInt32LE(16) & 1) !== b.length || (v.readUInt16LE(6) & 0x3fff) !== 1200 || (v.readUInt16LE(8) & 0x3fff) !== 860; });
  tjek('V-DOK.1 fotobogens webp-billeder i vejledningen er 1200×860 med kun én VP8-chunk (ingen metadata)', fotobog.length >= 90 && daarlig.length === 0, `${fotobog.length} filer; ${daarlig.join(', ')}`);
}

/* ── Kloden (vg-klode.js): Angrebs kort i 3D. jsdom har ingen WebGL, så her testes knappen, reserven, regnestykkerne og dataene; selve tegningen
   (WebGL, klik, træk, piletaster, lyst og mørkt tema) er set i Chromium. ── */
{
  const kl = ui('assets/vg-klode.js'), hav = 'vaernet?zone=z1&navn=wi24rd.com&periode=30';
  const uden = side('#' + hav, DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null }));
  await sov(90);
  const knapper = d => [...d.querySelectorAll('#visning-vaernet .vg-zoom button')].map(b => b.dataset.vis).join();
  tjek('Klode: uden WebGL står kun Verden og Europa, og verdenskortet er tegnet', knapper(uden.d) === 'verden,europa' && Boolean(uden.d.querySelector('#visning-vaernet .vg-kortramme svg.vg-kort')), knapper(uden.d));
  tjek('Klode: uden WebGL giver klode() intet, så siden aldrig står uden kort', uden.w.hmKlode.kan() === false && uden.w.hmKlode.klode({ lande: [], colos: [], buer: [] }, { titel: 'x' }) === null);
  /* WebGL findes, men konteksten kan ikke laves (fx slået fra): knappen står, men et klik giver verdenskortet, og knappen forsvinder. */
  const brudt = side('#' + hav, DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null }), 'da', 'windows', w => { w.WebGLRenderingContext = function () { }; w.HTMLCanvasElement.prototype.getContext = () => null; });
  await sov(90);
  const bd = brudt.d, kb = bd.querySelector('#visning-vaernet .vg-zoom button[data-vis="klode"]');
  tjek('Klode: med WebGL står knappen som den tredje, med navnet Klode', knapper(bd) === 'verden,europa,klode' && kb && kb.textContent === 'Klode' && kb.getAttribute('aria-pressed') === 'false', knapper(bd));
  if (kb) kb.click();
  await sov(20);
  tjek('Klode: kan kloden ikke tegnes, står verdenskortet, Verden er trykket, og knappen er væk', knapper(bd) === 'verden,europa' && Boolean(bd.querySelector('#visning-vaernet .vg-kortramme svg.vg-kort')) && bd.querySelector('#visning-vaernet .vg-zoom button[data-vis="verden"]').getAttribute('aria-pressed') === 'true' && !bd.querySelector('.vg-klode'), knapper(bd));
  const en = side('#' + hav, DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null }), 'en', 'windows', w => { w.WebGLRenderingContext = function () { }; });
  await sov(90);
  tjek('Klode: knappen og noten på engelsk', en.d.querySelector('#visning-vaernet .vg-zoom button[data-vis="klode"]')?.textContent === 'Globe' && /klodeNote: 'Drag the globe/.test(ui('assets/sprog.js')) && /klodeNote: 'Træk i kloden/.test(ui('assets/sprog.js')));
  tjek('Klode: noten om træk og piletaster står kun, når kloden vises', !bd.querySelector('#visning-vaernet .vg-klode-note'));
  /* Regnestykkerne. */
  const K = uden.w.hmKlode, naer = (a, b, e = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) < e);
  tjek('Klode: kortdatas midte (500, 250) er bredde 0, længde 0, og hjørnerne er ±180/±90', naer(K.fraXY([500, 250]), [0, 0]) && naer(K.fraXY([1000, 0]), [90, 180]) && naer(K.fraXY([0, 500]), [-90, -180]));
  const cph = K.tilXYZ(55.6, 12.6), v = K.tilVinkler(cph);
  tjek('Klode: et sted drejes frem midt i billedet (yaw = −længde, pitch = bredde)', Math.abs(v.yaw + 12.6 * Math.PI / 180) < 1e-9 && Math.abs(v.pitch - 55.6 * Math.PI / 180) < 1e-9, JSON.stringify(v));
  const a = K.tilXYZ(52.2, 21.0), c = K.tilXYZ(40.7, -74.2), bue = K.buePunkter(a, c);
  tjek('Klode: en bue starter i landet, ender i datacentret og er løftet lidt over kloden midt på', bue && bue.length === 40 && naer(bue[0], a.map(x => x * 1.008), 1e-9) && naer(bue[39], c.map(x => x * 1.008), 1e-9) && Math.hypot(...bue[20]) > 1.05 && Math.hypot(...bue[20]) <= 1.109);
  tjek('Klode: et angreb stoppet samme sted, som det kom fra, giver ingen bue (som på det flade kort)', K.buePunkter(a, a) === null);
  /* Dataene i filen. */
  const D = K.data(), bits = Buffer.from(D.land, 'base64');
  tjek('Klode: landmasken har én bit pr. punkt, og omkring en tredjedel er land', D.n === 18000 && bits.length === Math.ceil(D.n / 8) && (n => n > 0.2 * D.n && n < 0.45 * D.n)([...bits].reduce((s, b) => s + b.toString(2).split('1').length - 1, 0)));
  tjek('Klode: over 300 datacentre, hver med en IATA-kode og en gyldig plads', Object.keys(D.colo).length >= 300 && Object.entries(D.colo).every(([k, [la, lo]]) => /^[A-Z]{3}$/.test(k) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) && naer(D.colo.CPH, [55.6, 12.6], 0.5));
  tjek('Klode: hvert datacenter på det flade kort har også en plads på kloden', Object.keys(KORT.verden.colo).every(k => k in D.colo || k in KORT.verden.net || k in KORT.verden.colo));
  /* Sikkerhed og stil: intet netværk, ingen innerHTML, ingen style-attributter, og farverne er kortets tokens. */
  const kode = udenKommentarer(kl).replace(/const KLODE = \{[^\n]*\};/, '');
  tjek('Klode: intet netværk og ingen adresse ud over SVG-navnerummet', !/\bfetch\(|XMLHttpRequest|WebSocket|import\(|https:\/\//.test(kl) && (kl.match(/http:\/\/[^'"]+/g) || []).every(x => x === 'http://www.w3.org/2000/svg'));
  tjek('Klode: ingen innerHTML og ingen style-attributter', !/innerHTML|outerHTML|insertAdjacentHTML|\.style\b|setAttribute\('style'/.test(kode));
  tjek('Klode: kloden står på sort med mint uanset tema, og forklaringen har Cloudflares datacentre', /const FARVER = \{/.test(kl) && !/getComputedStyle|data-tema/.test(kode) && /gl\.clearColor\(\.\.\.FARVER\.flade, 1\)/.test(kl) && /\.vg-leg-cf \{[^}]*var\(--accent\)/.test(ui('assets/vagt.css')) && /tavle\.classList\.toggle\('med-klode'/.test(ui('assets/visning-vaernet.js')));
  tjek('Klode: zoom med + og − er knapper med navn på begge sprog, deaktiveret ved grænsen, og knib er Ctrl + rul', /klodeInd: 'Zoom ind på kloden', klodeUd: 'Zoom ud fra kloden'/.test(ui('assets/sprog.js')) && /klodeInd: 'Zoom in on the globe', klodeUd: 'Zoom out from the globe'/.test(ui('assets/sprog.js')) && /zoomTekst: \[L\.klodeInd, L\.klodeUd\]/.test(ui('assets/visning-vaernet.js')) && /type: 'button', className: 'vg-klode-zoomknap'/.test(kl) && /kInd\.disabled = /.test(kl) && /kUd\.disabled = /.test(kl) && /if \(!e\.ctrlKey\) return;/.test(kl) && /AFSTAND_MAKS = 3\.6, AFSTAND_MIN = 2\.1/.test(kl));
  tjek('Klode: et mærke bag horisonten tager ikke musen, også tæt på (horisonten følger zoom)', /vend\(m\.xyz\) > Math\.max\(0\.12, 1 \/ afstand \+ 0\.02\)/.test(kl));
  tjek('Klode: Cloudflares egne datacentre står i forklaringen på begge sprog', /klodeCf: 'Cloudflares datacentre \(\{n\}/.test(ui('assets/sprog.js')) && /klodeCf: 'Cloudflare’s data centres \(\{n\}/.test(ui('assets/sprog.js')));
  tjek('Klode: reducér bevægelse respekteres (buerne står stille, kloden springer)', /prefers-reduced-motion: reduce/.test(kl) && /if \(stille\(\)\) \{ yaw = t\.yaw/.test(kl));
  tjek('Reducér bevægelse: ingen overgang (transition: none), ikke en overgang på .01 ms', /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ animation-duration: \.01ms !important; transition: none !important; \}/.test(fjernCssKommentarer(ui('assets/app.css'))) && !/transition-duration: \.01ms/.test(ui('assets/app.css')));
  tjek('Klode: WebGL-konteksten slippes, når kloden er fjernet fra siden', /WEBGL_lose_context/.test(kl) && /isConnected/.test(kl));
  tjek('Klode: mærkerne er links med data-dyk, og tegningen er ét Tab-stop', /setAttribute\('data-dyk'/.test(kl) && /setAttribute\('role', 'link'\)/.test(kl) && /orden\[0\]\.e\.setAttribute\('tabindex', '0'\)/.test(kl));
  tjek('Klode: et mærke på bagsiden tager ikke musen, og klikfladen er usynlig', /\.vg-klode-maerker \.vg-bag \{[^}]*pointer-events: none/.test(ui('assets/vagt.css')) && /\.vg-klode-maerker circle \{ fill: transparent; stroke: none; \}/.test(ui('assets/vagt.css')));
}

// ── V-KLODE.2: kloden i Besøgende (»Hvor besøgene kom fra«) ──
/* jsdom har ingen WebGL. En falsk kontekst (hvert kald gør intet) lader klode() bygge sine SVG-mærker og tegne én gang, så links, tekster og farven
   kan testes her; selve billedet er set i fotobogen (Chromium). log samler det, der lægges i bufferne (mærkernes farver), og lukkede kontekster. */
{
  const falskGL = (w, log) => {
    w.WebGLRenderingContext = function () { };
    const konst = new Map();
    const gl = new Proxy({}, {
      get(t, k) {
        if (typeof k !== 'string') return undefined;
        if (/^[A-Z0-9_]+$/.test(k)) { if (!konst.has(k)) konst.set(k, konst.size + 1); return konst.get(k); }
        if (k === 'getProgramParameter') return (p, x) => (x === gl.LINK_STATUS ? true : 0);
        if (k === 'getExtension') return navn => (navn === 'WEBGL_lose_context' ? { loseContext: () => { log.lukket++; } } : null);
        if (k === 'bufferSubData') return (m, o, data) => log.data.push(Float32Array.from(data));
        return () => ({});
      },
    });
    w.HTMLCanvasElement.prototype.getContext = () => gl;
    w.IntersectionObserver = class { observe() { } disconnect() { } };
    w.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() { setTimeout(() => this.cb([]), 5); } disconnect() { } };
  };
  const nyLog = () => ({ data: [], lukket: 0 });
  /* Landemærkernes farver (form 1 = land, se P i vg-klode.js): [r, g, b] pr. mærke fra den seneste tegning. */
  const landFarver = log => { for (const d of [...log.data].reverse()) { const f = []; for (let i = 0; i + 8 < d.length; i += 9) if (d[i + 8] === 1 && d[i + 3] > 5) f.push([d[i + 4], d[i + 5], d[i + 6]]); if (f.length) return f; } return []; };
  const ens = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-3);
  const KORAL = [1, 0.478, 0.439], BLAA = [0.435, 0.647, 1];
  const DOM = 'zone=z1&navn=wi24rd.com';
  const BES = x => DYK({ besoegende: a => (a.land ? BESOEG_LAND : BESOEG_UD), trafik_dag: B2C_TRAFIK, ...x });
  const lg = nyLog(), s = side('#besoegende?' + DOM, BES(), 'da', 'windows', w => falskGL(w, lg));
  const len = nyLog(), en = side('#besoegende?' + DOM, BES(), 'en', 'macos', w => falskGL(w, len));
  const uden = side('#besoegende?' + DOM, BES());
  const brudt = side('#besoegende?' + DOM, BES(), 'da', 'windows', w => { w.WebGLRenderingContext = function () { }; w.HTMLCanvasElement.prototype.getContext = () => null; });
  const ingen = side('#besoegende?' + DOM, BES({ besoegende: () => ({ ...BESOEG_UD, lande: [], lande_i_alt: 0 }) }), 'da', 'windows', w => falskGL(w, nyLog()));
  await sov(150);
  const q = (x, sel) => x.d.querySelector('#besoeg-lande ' + sel), qa = (x, sel) => [...x.d.querySelectorAll('#besoeg-lande ' + sel)];
  const kl = q(s, '.besoeg-klode'), tabel = q(s, '.vg-tabel-rul table'), maerker = qa(s, '.vg-klode-maerker circle.vg-klode-land');
  tjek('V-KLODE.2 Besøgende: kloden står over landetabellen, når der er lande og WebGL', Boolean(kl && kl.querySelector('.vg-klode canvas.vg-klode-flade') && tabel && (kl.compareDocumentPosition(tabel) & 4)), kl ? 'efter tabellen' : 'ingen klode');
  tjek('V-KLODE.2 Besøgende: ét mærke pr. land med en plads (14 lande, Tor og ukendt land har ingen)', maerker.length === 12, String(maerker.length));
  const gaaQ = e => new URLSearchParams((e.getAttribute('data-gaa') || '').replace(/^besoegende\?/, ''));
  tjek('V-KLODE.2 Besøgende: landemærket har data-gaa med land=XX (ikke data-dyk), role=link, og kloden er ét Tab-stop', maerker.every(e => e.getAttribute('data-gaa')?.startsWith('besoegende?') && gaaQ(e).get('land') && !e.hasAttribute('data-dyk') && e.getAttribute('role') === 'link') && maerker.filter(e => e.getAttribute('tabindex') === '0').length === 1 && maerker[0].getAttribute('tabindex') === '0' && q(s, '.vg-klode-maerker').getAttribute('role') === 'group', maerker[0] && maerker[0].getAttribute('data-gaa'));
  const tabelMaal = new Map(qa(s, 'table button[data-gaa]').map(b => [gaaQ(b).get('land'), b.getAttribute('data-gaa')]));
  tjek('V-KLODE.2 Besøgende: et land på kloden har samme mål som landet i tabellen', maerker.every(e => tabelMaal.get(gaaQ(e).get('land')) === e.getAttribute('data-gaa')), maerker.map(e => e.getAttribute('data-gaa')).slice(0, 2).join(' '));
  const dk = maerker.find(e => gaaQ(e).get('land') === 'DK'), dkEn = qa(en, '.vg-klode-maerker circle.vg-klode-land').find(e => gaaQ(e).get('land') === 'DK');
  tjek('V-KLODE.2 Besøgende: aria-label og værktøjstip er landets navn og besøg (ikke afvist), på begge sprog', dk?.getAttribute('aria-label') === 'Vis besøg fra Danmark pr. dag (2.200 besøg)' && dk?.querySelector('title').textContent === 'Danmark: 2.200 besøg' && dkEn?.getAttribute('aria-label') === 'Show visits from Denmark per day (2,200 visits)' && dkEn?.querySelector('title').textContent === 'Denmark: 2,200 visits' && !/afvist|refused/.test(kl.textContent + q(en, '.besoeg-klode').textContent), `${dk?.getAttribute('aria-label')} | ${dk?.querySelector('title').textContent} | ${dkEn?.getAttribute('aria-label')}`);
  for (let i = 0; i < 40 && !landFarver(lg).length; i++) await sov(20); // tegningen kommer med næste billede (requestAnimationFrame)
  const fb = landFarver(lg);
  tjek('V-KLODE.2 Besøgende: landemærkerne er blå (fanens blå på sort), ikke koral', fb.length === 12 && fb.every(c => ens(c, BLAA)) && !fb.some(c => ens(c, KORAL)), JSON.stringify(fb.slice(0, 2)));
  const leg = qa(s, '.besoeg-klode .vg-legende li').map(li => li.textContent), legEn = qa(en, '.besoeg-klode .vg-legende li').map(li => li.textContent);
  tjek('V-KLODE.2 Besøgende: forklaringen er blå = besøg pr. land, mint = Cloudflares datacentre, og noten om træk og zoom', leg.length === 3 && leg[0] === 'Besøg pr. land' && Boolean(q(s, '.vg-legende .vg-leg-besoeg')) && /^Cloudflares datacentre \(\d+, fra Cloudflares egen liste\)$/.test(leg[1]) && leg[2].startsWith('Træk i kloden') && legEn[0] === 'Visits per country' && legEn[1].startsWith('Cloudflare’s data centres') && /\.vg-leg-besoeg \{[^}]*var\(--info-mark\)/.test(ui('assets/vagt.css')), leg.join(' | '));
  const zk = qa(s, '.vg-klode-zoom button').map(b => b.getAttribute('aria-label')), zkEn = qa(en, '.vg-klode-zoom button').map(b => b.getAttribute('aria-label'));
  tjek('V-KLODE.2 Besøgende: zoomknapperne som under Angreb (da/en)', zk.join() === 'Zoom ind på kloden,Zoom ud fra kloden' && zkEn.join() === 'Zoom in on the globe,Zoom out from the globe', zk.join());
  tjek('V-KLODE.2 Besøgende: kloden har navn og periode, og rammen er en region', q(s, '.besoeg-klode .vg-kortramme').getAttribute('role') === 'region' && q(s, '.besoeg-klode .vg-kortramme').getAttribute('aria-label') === 'Klode over besøg pr. land · 30. okt. – 5. nov. 2026' && q(s, '.vg-klode-maerker').getAttribute('aria-label').startsWith('Klode over besøg pr. land · 30. okt. – 5. nov. 2026. Piletaster'), q(s, '.besoeg-klode .vg-kortramme').getAttribute('aria-label'));
  const ingenKlode = x => !q(x, '.besoeg-klode') && !q(x, '.vg-tavle') && !q(x, '.vg-legende') && !q(x, 'canvas');
  tjek('V-KLODE.2 Besøgende uden WebGL: kun tabellen, ingen tom ramme', ingenKlode(uden) && Boolean(q(uden, '.vg-tabel-rul table')) && q(uden, 'h2').textContent === 'Hvor besøgene kom fra');
  tjek('V-KLODE.2 Besøgende: kan kloden ikke tegnes, står kun tabellen', ingenKlode(brudt) && Boolean(q(brudt, '.vg-tabel-rul table')));
  tjek('V-KLODE.2 Besøgende uden lande: ingen klode, kun teksten som før', ingenKlode(ingen) && q(ingen, '.dyk-tom')?.textContent === 'Ingen besøg i perioden.', q(ingen, '.dyk-tom')?.textContent);
  /* Uden WebGL er afsnittet præcis som før: samme børn i samme rækkefølge (note, tabel, Vis alle). */
  tjek('V-KLODE.2 Besøgende uden WebGL: afsnittets dele er de samme som med kloden, minus kloden', JSON.stringify([...uden.d.querySelector('#besoeg-lande').children].map(c => c.className)) === JSON.stringify([...s.d.querySelector('#besoeg-lande').children].filter(c => !c.classList.contains('besoeg-klode')).map(c => c.className)));
  // Et klik på et land på kloden: samme filter som tabellen; med landet som filter står kloden ikke.
  dk.dispatchEvent(new s.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await sov(120);
  tjek('V-KLODE.2 Besøgende: et klik på et land på kloden lægger landet som filter (som i tabellen), og så står kloden ikke', s.w.location.hash === `#besoegende?${DOM}&land=DK` && Boolean(s.d.querySelector('.besoeg-land-chip')) && ingenKlode(s), s.w.location.hash);
  // Med et subdomæne som filter: mærket beholder værten.
  const lv = nyLog(), vs = side(`#besoegende?${DOM}&vaert=shop.wi24rd.com`, DYK({ besoegende: a => (a.vaert != null ? BES_SHOP : BES_VAERT), trafik_dag: B2C_TRAFIK, subdomaener: a => subSvar(a.fra, a.til, SUB_FIRE) }), 'da', 'windows', w => falskGL(w, lv));
  await sov(150);
  const vm = qa(vs, '.vg-klode-maerker circle.vg-klode-land'), vt = new Map(qa(vs, 'table button[data-gaa]').map(b => [gaaQ(b).get('land'), b.getAttribute('data-gaa')]));
  tjek('V-KLODE.2 Besøgende med et subdomæne: landemærket beholder vaert og har land=XX, som tabellen', vm.length > 0 && vm.every(e => gaaQ(e).get('vaert') === 'shop.wi24rd.com' && gaaQ(e).get('land') && vt.get(gaaQ(e).get('land')) === e.getAttribute('data-gaa')), vm[0] && vm[0].getAttribute('data-gaa'));
  // Angrebs klode er uændret: koral og data-dyk.
  const la = nyLog(), ang = side('#vaernet?' + DOM + '&periode=30', DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null, besoegende: BESOEG_UD, trafik_dag: B2C_TRAFIK }), 'da', 'windows', w => falskGL(w, la));
  await sov(120);
  ang.d.querySelector('#visning-vaernet .vg-zoom button[data-vis="klode"]').click();
  await sov(80);
  for (let i = 0; i < 40 && !landFarver(la).length; i++) await sov(20);
  const am = [...ang.d.querySelectorAll('#visning-vaernet .vg-klode-maerker circle.vg-klode-land')], fa = landFarver(la);
  tjek('V-KLODE.2 Angreb: kloden er uændret (landene er koral og har data-dyk, ingen data-gaa)', am.length > 0 && am.every(e => e.hasAttribute('data-dyk') && !e.hasAttribute('data-gaa')) && fa.length > 0 && fa.every(c => ens(c, KORAL)) && !ang.d.querySelector('#visning-vaernet [data-gaa^="besoegende"]'), JSON.stringify(fa.slice(0, 1)));
  tjek('V-KLODE.2 vg-klode.js: opt.dyk har forrang for opt.gaa, og farven er opt.farve eller koral', /gaa = dyk \? null : opt\.gaa \|\| null/.test(ui('assets/vg-klode.js')) && /const ringF = opt\.farve \|\| FARVER\.ring, bueF = opt\.farve \|\| FARVER\.bue;/.test(ui('assets/vg-klode.js')));
  // ryd(): rammen skjuler kun den gamle fane, så Angrebs klode bliver på siden (skjult, den tegner ikke) og lukkes ikke af Besøgendes klode.
  ang.w.location.hash = '#besoegende?' + DOM;
  await sov(150);
  const angKlode = ang.d.querySelector('#visning-vaernet .vg-klode');
  tjek('V-KLODE.2 ryd(): Besøgendes klode lukker ikke Angrebs skjulte klode (den står igen, når man går tilbage)', Boolean(angKlode && angKlode.isConnected && angKlode.closest('section[data-visning]').hidden && ang.d.querySelector('#visning-besoegende .besoeg-klode')) && la.lukket === 0, `lukket=${la.lukket}`);
  // da/en-paritet for de nye tekster.
  const Bda = s.w.hmSprog.T.bes, Ben = en.w.hmSprog.T.bes, pl = t => (t.match(/\{\w+\}/g) || []).sort().join();
  tjek('V-KLODE.2 da/en-paritet: klodeTitel, klodeDesc, nBesoeg og klodeLeg findes på begge sprog med samme pladsholdere', ['klodeTitel', 'klodeDesc', 'nBesoeg', 'klodeLeg'].every(k => typeof Bda[k] === 'string' && typeof Ben[k] === 'string' && Bda[k] !== Ben[k] && pl(Bda[k]) === pl(Ben[k])));
  tjek('V-KLODE.2 vejledningen nævner kloden i »Hvor besøgene kom fra« (da/en)', /Over tabellen står landene på en jordklode/.test(fs.readFileSync(path.join(repo, 'docs/manual/da/40-visninger/besoegende.md'), 'utf8')) && /Above the table the countries stand on a globe/.test(fs.readFileSync(path.join(repo, 'docs/manual/en/40-visninger/besoegende.md'), 'utf8')));

  // ── V-KLODE.3: ravnene som mærke i klodens ramme (samme falske WebGL; billedet selv er set i fotobogen) ──
  const angK = ang.d.querySelector('#visning-vaernet .vg-klode'), besK = ang.d.querySelector('#visning-besoegende .vg-klode'), enK = en.d.querySelector('#besoeg-lande .vg-klode');
  const kloder = [angK, besK, enK], ravne = kloder.map(k => k && [...k.children].filter(c => c.classList.contains('vg-klode-ravne')));
  tjek('V-KLODE.3 mærket: ét ravnemærke i rammen på begge kloder (Angreb og Besøgende, da og en)', kloder.every(Boolean) && ravne.every(r => r.length === 1) && kloder.every(k => k.querySelectorAll('.vg-klode-ravne').length === 1), ravne.map(r => r && r.length).join());
  const rv = ravne.filter(Boolean).flat();
  tjek('V-KLODE.3 mærket er ren pynt: aria-hidden, ingen tekst, ingen tooltip, intet link og ikke i Tab-rækken', rv.length === 3 && rv.every(r => r.tagName === 'SPAN' && r.getAttribute('aria-hidden') === 'true' && r.textContent === '' && r.children.length === 0 && !r.hasAttribute('title') && !r.hasAttribute('role') && !r.hasAttribute('aria-label') && !r.hasAttribute('tabindex') && r.tabIndex < 0 && !r.hasAttribute('data-dyk') && !r.hasAttribute('data-gaa') && !r.classList.contains('dyk-maerke')));
  /* Klodens Tab-stop er de samme som før: det første mærke og de to zoomknapper. */
  const stop = k => [...k.querySelectorAll('[tabindex="0"], button, a[href]')];
  tjek('V-KLODE.3 Tab-rækken på kloden er uændret: det første mærke og + og −, ikke mærket', [besK, enK].every(k => stop(k).length === 3 && stop(k).every(e => !e.closest('.vg-klode-ravne'))), [besK, enK].map(k => k && stop(k).length).join());
  tjek('V-KLODE.3 ingen style-attributter på kloden eller mærket, og vg-klode.js sætter ingen style og ingen innerHTML', kloder.every(k => k && !k.hasAttribute('style') && !k.querySelector('[style]')) && !/\.style\b|'style'|innerHTML/.test(udenKommentarer(ui('assets/vg-klode.js'))));
  const css3 = udenKommentarer(ui('assets/vagt.css')), regel = sel => (css3.match(new RegExp(sel.replace(/[.:]/g, '\\$&') + ' \\{([^}]*)\\}')) || [])[1] || '';
  const rR = regel('.vg-klode-ravne'), rF = regel('.vg-klode-ravne::before'), lille = css3.match(/@media \(max-height: (\d+)px\) \{ \.vg-klode-ravne \{([^}]*)\} \}/);
  tjek('V-KLODE.3 CSS: mærket tager ikke musen og står nederst til venstre (øverst står Verden/Europa/Klode til venstre og zoomknapperne til højre), ca. 34 px højt', /pointer-events: none/.test(rR) && /position: absolute/.test(rR) && /bottom: 10px/.test(rR) && /left: 12px/.test(rR) && /height: 34px/.test(rR) && !/right:|top:/.test(rR) && /\.vg-klode-zoom \{[^}]*top: 10px; right: 10px/.test(css3) && /\.vg-zoom \{[^}]*top: 10px; left: 10px/.test(css3), rR);
  tjek('V-KLODE.3 CSS: mindre i det lille vindue (1100 × 560)', Boolean(lille) && 560 <= Number(lille[1]) && /height: 26px/.test(lille[2]) && /bottom: 8px/.test(lille[2]) && !/top:/.test(lille[2]), lille && lille[0]);
  tjek('V-KLODE.3 CSS: ravnene er programmets hm-ravne.png som maske, mint med mint glød (kittets --accent-on-rail)', /mask: url\(hm-ravne\.png\) center \/ contain no-repeat/.test(rF) && /background: var\(--accent-on-rail\)/.test(rF) && /filter: drop-shadow\([^;]*var\(--accent-on-rail\)/.test(rR) && (rR + rF).match(/url\(/g).length === 2 && !/url\((?!hm-ravne\.png\))/.test(rR + rF), rF);
  /* Mint i begge temaer: tokenet er det samme i lyst, mørkt og system-mørkt, og ingen regel for mærket afhænger af temaet. */
  const aor = [...ui('assets/kit2/tokens.css').matchAll(/--accent-on-rail: (#[0-9A-Fa-f]{6});/g)].map(m => m[1]);
  tjek('V-KLODE.3 mærket følger ikke temaet: --accent-on-rail er den samme mint i alle temaer, og ingen temaregel rører mærket', aor.length === 3 && new Set(aor).size === 1 && !/data-tema[^{]*vg-klode-ravne/.test(css3), aor.join());
  const billeder = fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => /\.(png|jpe?g|gif|webp|svg|ico|avif)$/i.test(f)).sort();
  tjek('V-KLODE.3 ingen ny billedfil: ui/assets har stadig kun fliserne og hm-ravne.png', billeder.join() === 'flise-114.png,flise-168.png,flise-38.png,flise-56.png,flise-76.png,hm-ravne.png', billeder.join());
  // Kun på kloden: ikke på de flade kort Verden og Europa, og ikke uden WebGL.
  const fl = side('#vaernet?' + DOM + '&periode=30', DYK({ vaern_cache: vaernUd(), vaern_oversigt: vaernUd(), koe_prioritet: null, besoegende: BESOEG_UD, trafik_dag: B2C_TRAFIK }), 'da', 'windows', w => falskGL(w, nyLog()));
  await sov(120);
  const flRavne = () => fl.d.querySelectorAll('#visning-vaernet .vg-klode-ravne').length, flKnap = n => fl.d.querySelector(`#visning-vaernet .vg-zoom button[data-vis="${n}"]`);
  const flad = [];
  for (const n of ['verden', 'europa', 'klode', 'verden']) { flKnap(n).click(); await sov(40); flad.push(`${n}:${flRavne()}`); }
  tjek('V-KLODE.3 mærket står kun på kloden: Verden og Europa har intet ravnemærke', flad.join() === 'verden:0,europa:0,klode:1,verden:0' && Boolean(fl.d.querySelector('#visning-vaernet .vg-kortramme svg')), flad.join());
  tjek('V-KLODE.3 uden WebGL: ingen klode og intet mærke', !uden.d.querySelector('.vg-klode-ravne') && !brudt.d.querySelector('.vg-klode-ravne'));
  for (const x of [s, en, uden, brudt, ingen, vs, ang, fl]) x.w.close();
}

// ── V-OPDAT.1: »Søg efter opdatering« under Om. Kun på tryk; kommandoen er stubbet (ingen netværk). ──
{
  const UD = { nyeste: { tilstand: 'nyeste', ny: null, egen: '1.2.0' }, ny: { tilstand: 'ny', ny: '1.10.0', egen: '1.2.0' }, kunne: { tilstand: 'kunne_ikke', ny: null, egen: '1.2.0' } };
  const stub = mere => ({ ...svar, siden_sidst: { ...svar.siden_sidst, vis: false }, aabn_udgivelse: null, ...mere });
  const F = {
    da: { knap: 'Søg efter opdatering', soeger: 'Søger …', nyeste: 'Du har den nyeste udgave (1.2.0).', ny: 'Version 1.10.0 er ude. Du har 1.2.0.', kunne: 'Kunne ikke søge efter opdateringer lige nu. Prøv igen senere, eller åbn udgivelsessiden.',
      aabn: 'Åbn udgivelsen', aabnLabel: 'Åbn udgivelsessiden på GitHub i din browser', privat: 'Programmet spørger GitHub, hvilken udgave der er den nyeste. Det sker kun, når du trykker, og dit API Token sendes ikke.',
      trin: ['Hent Huginn-Muninn-1.10.0.zip fra udgivelsessiden, og åbn den.', 'Luk programmet helt: vælg Afslut i menuen ved ravne-ikonet (eller ⌘Q).', 'Træk Huginn and Muninn til Programmer, og vælg Erstat.', 'Åbn programmet igen.'],
      gammel: 'Den gamle udgave bliver erstattet. Din historik, dine indstillinger og dit API Token bliver, hvor de er.',
      andre: ['Hent den nye udgave fra udgivelsessiden.'], andreNote: 'Udgivelsesteksten på siden siger, hvordan du installerer den.' },
    en: { knap: 'Check for updates', soeger: 'Checking …', nyeste: 'You have the latest version (1.2.0).', ny: 'Version 1.10.0 is out. You have 1.2.0.', kunne: 'Could not check for updates right now. Try again later, or open the release page.',
      aabn: 'Open the release', aabnLabel: 'Open the release page on GitHub in your browser', privat: 'The program asks GitHub which version is the latest. This happens only when you press the button, and your API Token is not sent.',
      trin: ['Download Huginn-Muninn-1.10.0.zip from the release page, and open it.', 'Close the program completely: choose Quit in the menu at the raven icon (or ⌘Q).', 'Drag Huginn and Muninn to Applications, and choose Replace.', 'Open the program again.'],
      gammel: 'The old version is replaced. Your history, your settings and your API Token stay where they are.',
      andre: ['Download the new version from the release page.'], andreNote: 'The release notes on the page say how to install it.' },
  };
  const g = (x, id) => x.d.getElementById(id), n = (x, c) => x.kald.filter(k => k[0] === c).length;
  const tryk = async x => { x.d.getElementById('om-knap').click(); await sov(10); g(x, 'opdat-knap').click(); await sov(30); };
  const lister = x => [...g(x, 'opdat-trin').querySelectorAll('li')].map(li => li.textContent);
  /* Intet kald, før der trykkes: ikke ved start, ikke når Om åbner, ikke når køen melder sig, og ikke efter en tid. */
  const ro = side('#overblik', stub({ opdatering_soeg: UD.ny }), 'da', 'macos');
  await sov(120); ro.emit('koe', { tilstand: 'faerdig' }); ro.emit('visning', 'om'); await sov(60);
  tjek('V-OPDAT.1 intet kald til opdatering_soeg ved start, når Om åbner, eller af sig selv', n(ro, 'opdatering_soeg') === 0 && aaben(ro.d, 'om'), ro.kald.map(k => k[0]).join());
  tjek('V-OPDAT.1 før tryk: knappen står under versionen, privatlivslinjen står, svaret er tomt og resten skjult', g(ro, 'opdat').previousElementSibling === g(ro, 'om-version') && g(ro, 'opdat-knap').textContent === F.da.knap && g(ro, 'opdat-privat').textContent === F.da.privat && g(ro, 'opdat-svar').textContent === '' && g(ro, 'opdat-mere').hidden);
  /* Kun ét sted i webvisningen kalder kommandoen: klik-lytteren på knappen. */
  const js = fs.readdirSync(path.join(repo, 'ui', 'assets')).filter(f => f.endsWith('.js')).map(f => [f, udenKommentarer(ui('assets/' + f))]);
  const steder = js.flatMap(([f, k]) => [...k.matchAll(/opdatering_soeg/g)].map(() => f)), vi = udenKommentarer(ui('assets/visning-indstillinger.js'));
  const lytter = vi.indexOf("opdatKnap.addEventListener('click', async () => {"), kaldet = vi.indexOf("invoke('opdatering_soeg')");
  tjek('V-OPDAT.1 kun klik-lytteren på knappen kalder opdatering_soeg (én gang i al JS i ui/)', steder.join() === 'visning-indstillinger.js' && lytter > 0 && kaldet > lytter && kaldet - lytter < 400, steder.join());
  tjek('V-OPDAT.1 webvisningen kender ingen adresse hos GitHub; den står kun i Rust', !js.some(([, k]) => /github\.com/i.test(k)) && !/github\.com/i.test(ui('index.html')));
  ro.w.close();

  for (const sprog of ['da', 'en']) {
    const T = F[sprog];
    /* Mens der søges: deaktiveret med "Søger …". Svaret står under knappen i en aria-live-region. */
    let slip;
    const x = side('#overblik', stub({ opdatering_soeg: () => new Promise(r => { slip = r; }) }), sprog, 'macos');
    await sov(60);
    x.d.getElementById('om-knap').click(); await sov(10); g(x, 'opdat-knap').click(); await sov(10);
    tjek(`V-OPDAT.1 mens der søges: knappen er deaktiveret med »${T.soeger}« (${sprog})`, g(x, 'opdat-knap').disabled && g(x, 'opdat-knap').textContent === T.soeger && n(x, 'opdatering_soeg') === 1);
    g(x, 'opdat-knap').click(); await sov(10);
    tjek(`V-OPDAT.1 et tryk mere, mens der søges, kalder ikke igen (${sprog})`, n(x, 'opdatering_soeg') === 1);
    slip(UD.nyeste); await sov(20);
    const sv = g(x, 'opdat-svar');
    tjek(`V-OPDAT.1 nyeste: »${T.nyeste}«, knappen virker igen, intet andet vises (${sprog})`, sv.textContent === T.nyeste && sv.classList.contains('ok') && !g(x, 'opdat-knap').disabled && g(x, 'opdat-knap').textContent === T.knap && g(x, 'opdat-mere').hidden, sv.textContent);
    tjek(`V-OPDAT.1 svaret står i en aria-live="polite"-region lige under knappen og privatlivslinjen (${sprog})`, sv.getAttribute('aria-live') === 'polite' && sv.getAttribute('role') === 'status' && sv.previousElementSibling === g(x, 'opdat-privat') && g(x, 'opdat-privat').previousElementSibling.contains(g(x, 'opdat-knap')));
    tjek(`V-OPDAT.1 privatlivslinjen står altid (${sprog})`, g(x, 'opdat-privat').textContent === T.privat && !g(x, 'opdat-privat').hidden);
    x.w.close();

    /* Ny version: nummeret, knappen til udgivelsen, de fire trin og linjen om den gamle udgave. */
    const y = side('#overblik', stub({ opdatering_soeg: UD.ny }), sprog, 'macos');
    await sov(60); await tryk(y);
    tjek(`V-OPDAT.1 ny: »${T.ny}« (${sprog})`, g(y, 'opdat-svar').textContent === T.ny && !g(y, 'opdat-svar').classList.contains('advarsel'), g(y, 'opdat-svar').textContent);
    tjek(`V-OPDAT.1 ny: knappen »${T.aabn}« er en rigtig knap med aria-label (${sprog})`, !g(y, 'opdat-mere').hidden && g(y, 'opdat-udgivelse').tagName === 'BUTTON' && g(y, 'opdat-udgivelse').type === 'button' && g(y, 'opdat-udgivelse').className === 'btn' && g(y, 'opdat-udgivelse').textContent === T.aabn && g(y, 'opdat-udgivelse').getAttribute('aria-label') === T.aabnLabel);
    tjek(`V-OPDAT.1 ny: de fire trin i en nummereret liste med fed og kode (${sprog})`, g(y, 'opdat-trin').tagName === 'OL' && !g(y, 'opdat-trin').hidden && JSON.stringify(lister(y)) === JSON.stringify(T.trin) && g(y, 'opdat-trin').querySelector('li:first-child code')?.textContent === 'Huginn-Muninn-1.10.0.zip' && g(y, 'opdat-trin').querySelectorAll('strong').length === 3, JSON.stringify(lister(y)));
    tjek(`V-OPDAT.1 ny: linjen om den gamle udgave (${sprog})`, g(y, 'opdat-gammel').textContent === T.gammel && !g(y, 'opdat-gammel').hidden);
    g(y, 'opdat-udgivelse').click(); await sov(10);
    const u = y.kald.filter(k => k[0] === 'aabn_udgivelse');
    tjek(`V-OPDAT.1 »${T.aabn}« kalder aabn_udgivelse uden argumenter (adressen står kun i Rust) (${sprog})`, u.length === 1 && JSON.stringify(u[0][1]) === '{}', JSON.stringify(u));
    tjek(`V-OPDAT.1 ingen style-attributter i Om efter svaret (${sprog})`, !g(y, 'opdat').querySelector('[style]') && !g(y, 'opdat').hasAttribute('style'));
    /* Et nyt tryk tegner forfra: svaret fra før står ikke tilbage. */
    y.w.close();

    /* Kunne ikke: fejl fra kommandoen, et uventet svar eller ingen kommando. Knappen til udgivelsen står, trinene ikke. */
    for (const [navn, u2] of [['kunne_ikke', UD.kunne], ['kommandoen fejler', () => { throw { kode: 'intern' }; }], ['skævt nummer', { tilstand: 'ny', ny: '<img src=x onerror=alert(1)>', egen: '1.2.0' }], ['skæv egen version', { tilstand: 'nyeste', ny: null, egen: 'x' }], ['ukendt tilstand', { tilstand: 'måske', ny: '9.9.9', egen: '1.2.0' }], ['null', null]]) {
      const z = side('#overblik', stub({ opdatering_soeg: u2 }), sprog, 'macos');
      await sov(60); await tryk(z);
      tjek(`V-OPDAT.1 kunne ikke (${navn}): »${T.kunne}« med knappen til udgivelsen og uden trin (${sprog})`, g(z, 'opdat-svar').textContent === T.kunne && g(z, 'opdat-svar').classList.contains('advarsel') && !g(z, 'opdat-mere').hidden && g(z, 'opdat-trin').hidden && g(z, 'opdat-gammel').hidden && !g(z, 'opdat').querySelector('img') && !g(z, 'opdat-knap').disabled, g(z, 'opdat-svar').textContent);
      z.w.close();
    }

    /* Uden for macOS: trin 1 og en henvisning til udgivelsesteksten i stedet for trin 2–4. */
    const v = side('#overblik', stub({ opdatering_soeg: UD.ny }), sprog, 'windows');
    await sov(60); await tryk(v);
    tjek(`V-OPDAT.1 Windows: kun trin 1 og henvisningen til udgivelsesteksten (${sprog})`, g(v, 'opdat-svar').textContent === T.ny && JSON.stringify(lister(v)) === JSON.stringify(T.andre) && g(v, 'opdat-gammel').textContent === T.andreNote, JSON.stringify([lister(v), g(v, 'opdat-gammel').textContent]));
    v.w.close();
  }

  /* da/en-paritet: samme nøgler, samme slags værdi og lige mange trin. */
  const da = side('#overblik', stub({}), 'da'), en = side('#overblik', stub({}), 'en');
  const nk = T => Object.keys(T).filter(k => k.startsWith('opdat')).sort();
  const Tda = da.w.hmSprog.T, Ten = en.w.hmSprog.T;
  tjek('V-OPDAT.1 da/en-paritet: samme opdat-nøgler, samme slags værdi og lige mange trin', nk(Tda).length === 12 && nk(Tda).join() === nk(Ten).join() && nk(Tda).every(k => typeof Tda[k] === typeof Ten[k] && Array.isArray(Tda[k]) === Array.isArray(Ten[k]) && (!Array.isArray(Tda[k]) || Tda[k].length === Ten[k].length)) && Tda.opdatTrinMac.length === 4, nk(Tda).join());
  da.w.close(); en.w.close();

  /* Rettigheder, CSP og at teksterne om privatliv er sande. */
  const conf = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'tauri.conf.json'), 'utf8')), cap = JSON.parse(fs.readFileSync(path.join(repo, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
  const lib = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'lib.rs'), 'utf8'), bygge = fs.readFileSync(path.join(repo, 'src-tauri', 'build.rs'), 'utf8'), opd = fs.readFileSync(path.join(repo, 'src-tauri', 'src', 'opdatering.rs'), 'utf8');
  tjek('V-OPDAT.1 CSP er uændret: siden taler kun med programmet selv', conf.app.security.csp === "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src ipc: http://ipc.localhost; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" && !/github/i.test(JSON.stringify(conf.app.security)), conf.app.security.csp);
  tjek('V-OPDAT.1 de to kommandoer har hver sin allow- og er registreret; ingen http-, shell- eller opener-rettighed', ['opdatering_soeg', 'aabn_udgivelse'].every(c => cap.permissions.includes('allow-' + c.replace(/_/g, '-')) && bygge.includes(`"${c}",`) && new RegExp(`generate_handler![\\s\\S]*${c}`).test(lib)) && !cap.permissions.some(p => /^(http|shell|opener|updater):/.test(p)));
  tjek('V-OPDAT.1 adresserne hos GitHub står kun i opdatering.rs, og den faste udgivelsesside er den, der åbnes', opd.includes('"https://api.github.com/repos/wi24rd-com/huginn-muninn/releases/latest"') && opd.includes('"https://github.com/wi24rd-com/huginn-muninn/releases/latest"') && !lib.includes('github.com') && /aabn_i_browser\(opdatering::UDGIVELSEN\)/.test(lib));
  const fil = p => fs.readFileSync(path.join(repo, p), 'utf8');
  const rd = fil('README.da.md'), re = fil('README.md'), m85 = fil('docs/manual/da/85-opdatering.md'), e85 = fil('docs/manual/en/85-opdatering.md'), m10 = fil('docs/manual/da/10-foer-du-starter.md'), e10 = fil('docs/manual/en/10-foer-du-starter.md');
  tjek('V-OPDAT.1 README siger ikke længere "intet tjek for opdateringer" eller "én vært" uden forbeholdet, og nævner knappen og opdatering.rs (begge sprog)', !/intet tjek for opdateringer\./.test(rd) && !/no update check\./.test(re) && !/til én vært/.test(rd) && !/to one host only/.test(re) && !/den eneste adresse i koden/.test(rd) && !/the only address in the code/.test(re) && rd.includes('**Søg efter opdatering**') && re.includes('**Check for updates**') && rd.includes('src-tauri/src/opdatering.rs') && re.includes('src-tauri/src/opdatering.rs') && rd.includes('`api.github.com`') && re.includes('`api.github.com`'));
  tjek('V-OPDAT.1 vejledningen: Opdatering har ikke længere "ingen indbygget opdatering" eller "planlagt", og knappen er første trin (begge sprog)', !/ingen indbygget opdatering|er planlagt\./.test(m85) && !/no built-in updater|are planned\./.test(e85) && /ikke planlagt/.test(m85) && /not planned/.test(e85) && /\n1\. Tryk på \*\*i\*\*[^\n]*\*\*Søg efter opdatering\*\*/.test(m85) && /\n1\. Press \*\*i\*\*[^\n]*\*\*Check for updates\*\*/.test(e85));
  tjek('V-OPDAT.1 vejledningen: Før du starter nævner GitHub på knap (begge sprog)', /`api\.cloudflare\.com`, og med GitHub, når du selv trykker \*\*Søg efter opdatering\*\*/.test(m10) && /`api\.cloudflare\.com`, and to GitHub when you press \*\*Check for updates\*\*/.test(e10));
  /* Trinene i programmet og i vejledningen har samme ord ({ny} er <version> i vejledningen). */
  const somVejledning = t => t.replace('{ny}', '<version>');
  tjek('V-OPDAT.1 trinene og linjen om den gamle udgave står med samme ord i programmet og i 85-opdatering.md (begge sprog)', [[Tda, m85], [Ten, e85]].every(([T, m]) => T.opdatTrinMac.every(t => m.includes(somVejledning(t))) && m.includes(T.opdatGammel)), [Tda, Ten].map(T => T.opdatTrinMac.filter(t => !(T === Tda ? m85 : e85).includes(somVejledning(t)))).flat().join(' | '));
}

console.log(`\n${ok} bestået, ${fejl} fejlet`);
process.exit(fejl ? 1 : 0);
