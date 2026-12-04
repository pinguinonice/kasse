'use strict';

/* =========================================================
   Weihnachtsmarkt-Kasse – alles lokal im Browser (localStorage)
   ========================================================= */

const APP_VERSION = '1.1.0';
const LS = { products: 'kasse.products.v1', sales: 'kasse.sales.v1', cart: 'kasse.cart.v1', startCash: 'kasse.startCash.v1', withdrawals: 'kasse.withdrawals.v1' };

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const fmt = cents => eur.format((cents || 0) / 100);
const toCents = v => Math.round(parseFloat(String(v).replace(',', '.')) * 100);
const centsToInput = c => (c == null ? '' : (c / 100).toFixed(2).replace(/\.00$/, '').replace('.', ','));
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);

const DEFAULT_PRODUCTS = () => [
  {
    id: uid(), name: 'Kartoffelspirale', emoji: '🥔', color: '#e6a23c', price: 300, customPrice: false,
    options: [{ id: uid(), name: 'Ketchup', price: null }, { id: uid(), name: 'Mayo', price: null }, { id: uid(), name: 'Apfelmus', price: null }],
  },
  {
    id: uid(), name: 'Crêpes', emoji: '🥞', color: '#c8372d', price: 300, customPrice: false,
    options: [{ id: uid(), name: 'Käse', price: null }, { id: uid(), name: 'Käse-Schinken', price: 350 }, { id: uid(), name: 'Nutella', price: null }],
  },
  {
    id: uid(), name: 'Misteln', emoji: '🌿', color: '#2f8f57', price: 500, customPrice: true,
    options: [{ id: uid(), name: 'Klein', price: 300 }, { id: uid(), name: 'Mittel', price: 500 }, { id: uid(), name: 'Groß', price: 800 }],
  },
];

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}
function save(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { toast('⚠️ Speichern fehlgeschlagen'); }
}

const state = {
  products: load(LS.products, null) || DEFAULT_PRODUCTS(),
  sales: load(LS.sales, []),
  cart: load(LS.cart, []),
  startCash: load(LS.startCash, {}), // { 'YYYY-MM-DD': cents }
  withdrawals: load(LS.withdrawals, []), // [{ id, ts, amount, note }]
};
const isCard = s => s.method === 'karte'; // alte Verkäufe ohne method = bar
save(LS.products, state.products);

const saveProducts = () => save(LS.products, state.products);
const saveSales = () => save(LS.sales, state.sales);
const saveCart = () => save(LS.cart, state.cart);
const saveWithdrawals = () => save(LS.withdrawals, state.withdrawals);

/* ---------------- Toast ---------------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------------- Tabs ---------------- */
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => showView(btn.dataset.view)));
function showView(name) {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  if (name === 'kasse') renderGrid();
  if (name === 'stats') renderStats();
  if (name === 'products') renderEditor();
}

/* =========================================================
   KASSE
   ========================================================= */
function optPrice(p, o) { return o && o.price != null ? o.price : p.price; }

function cartQtyFor(productId, optionId) {
  return state.cart.filter(i => i.productId === productId && (optionId === undefined || i.optionId === optionId))
    .reduce((s, i) => s + i.qty, 0);
}

function renderGrid() {
  const grid = $('#productGrid');
  if (!state.products.length) {
    grid.innerHTML = '<div class="empty">Noch keine Produkte – unter „Produkte“ anlegen.</div>';
    return;
  }
  grid.innerHTML = state.products.map(p => {
    const opts = p.options || [];
    let buttons = '';
    if (!opts.length && !p.customPrice) {
      const q = cartQtyFor(p.id);
      buttons = `<button class="opt single" data-add="${p.id}">${esc(p.emoji)} ${esc(p.name)}<small>${fmt(p.price)}</small>${q ? `<span class="badge">${q}</span>` : ''}</button>`;
    } else {
      buttons = opts.map(o => {
        const q = cartQtyFor(p.id, o.id);
        return `<button class="opt" data-add="${p.id}" data-opt="${o.id}">${esc(o.name)}<small>${fmt(optPrice(p, o))}</small>${q ? `<span class="badge">${q}</span>` : ''}</button>`;
      }).join('');
      if (p.customPrice) buttons += `<button class="opt custom" data-custom="${p.id}">Freier<br>Preis</button>`;
    }
    const showPrice = opts.length && opts.every(o => o.price == null) ? fmt(p.price) : '';
    const n = (!opts.length && !p.customPrice) ? 1 : opts.length + (p.customPrice ? 1 : 0);
    const span = Math.max(1, Math.min(4, n));
    return `<div class="pcard span-${span}" style="--accent:${esc(p.color)}">
      <div class="pcard-head"><span class="pcard-emoji">${esc(p.emoji)}</span><span class="pcard-name">${esc(p.name)}</span><span class="pcard-price">${showPrice}</span></div>
      <div class="opts">${buttons}</div>
    </div>`;
  }).join('');
}

$('#productGrid').addEventListener('click', e => {
  const add = e.target.closest('[data-add]');
  if (add) {
    const p = state.products.find(x => x.id === add.dataset.add);
    if (!p) return;
    const o = add.dataset.opt ? p.options.find(x => x.id === add.dataset.opt) : null;
    addToCart(p, o, optPrice(p, o));
    add.classList.remove('flash'); void add.offsetWidth; add.classList.add('flash');
    return;
  }
  const custom = e.target.closest('[data-custom]');
  if (custom) {
    const p = state.products.find(x => x.id === custom.dataset.custom);
    if (!p) return;
    openAmount(`${p.emoji} ${p.name} – Preis`, cents => addToCart(p, { id: 'custom', name: 'Freier Preis' }, cents));
  }
});

function addToCart(p, o, price) {
  const key = `${p.id}|${o ? o.id : ''}|${price}`;
  const existing = state.cart.find(i => i.key === key);
  if (existing) existing.qty++;
  else state.cart.push({ key, productId: p.id, optionId: o ? o.id : null, name: p.name, emoji: p.emoji, option: o ? o.name : '', price, qty: 1 });
  saveCart();
  renderCart();
  renderGrid();
}

function cartTotal() { return state.cart.reduce((s, i) => s + i.price * i.qty, 0); }

function renderCart() {
  const list = $('#cartList');
  if (!state.cart.length) {
    list.innerHTML = '<li class="cart-empty">Produkt antippen zum Hinzufügen</li>';
  } else {
    list.innerHTML = state.cart.map((i, idx) => `
      <li class="citem">
        <div class="citem-left">
          <span class="citem-name">${esc(i.emoji)} ${esc(i.name)}</span>
          <span class="citem-opt">${esc(i.option)}${i.option ? ' · ' : ''}${fmt(i.price)} · <b>${fmt(i.price * i.qty)}</b></span>
        </div>
        <div class="qty">
          <button data-dec="${idx}" aria-label="weniger">−</button>
          <span>${i.qty}</span>
          <button data-inc="${idx}" aria-label="mehr">+</button>
        </div>
      </li>`).join('');
  }
  const total = cartTotal();
  $('#cartTotal').textContent = fmt(total);
  $('#payBtn').disabled = !state.cart.length;
  $('#payBtn').textContent = state.cart.length ? `Kassieren ${fmt(total)}` : 'Kassieren';
}

$('#cartList').addEventListener('click', e => {
  const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
  if (inc) state.cart[+inc.dataset.inc].qty++;
  else if (dec) {
    const i = +dec.dataset.dec;
    if (--state.cart[i].qty <= 0) state.cart.splice(i, 1);
  } else return;
  saveCart(); renderCart(); renderGrid();
});

$('#clearCart').addEventListener('click', () => {
  if (!state.cart.length) return;
  state.cart = []; saveCart(); renderCart(); renderGrid();
});

/* ---------------- Numpad ---------------- */
function makeNumpad(padEl, displayEl, onChange) {
  let str = '';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'];
  padEl.innerHTML = keys.map(k => `<button data-k="${k}">${k}</button>`).join('');
  const value = () => (str ? Math.round(parseFloat(str.replace(',', '.') || '0') * 100) || 0 : 0);
  const update = () => { displayEl.textContent = str ? `${str} €` : '0,00 €'; onChange && onChange(value()); };
  padEl.addEventListener('click', e => {
    const kb = e.target.closest('[data-k]');
    if (!kb) return;
    const k = kb.dataset.k;
    if (k === '⌫') str = str.slice(0, -1);
    else if (k === ',') { if (!str.includes(',')) str = (str || '0') + ','; }
    else {
      const dec = str.split(',')[1];
      if (dec !== undefined && dec.length >= 2) return;
      if (str === '0') str = '';
      if (str.replace(',', '').length >= 6) return;
      str += k;
    }
    update();
  });
  return { value, reset() { str = ''; update(); } };
}

/* ---------------- Freier Preis ---------------- */
let amountCb = null;
const amountPad = makeNumpad($('#amountPad'), $('#amountDisplay'));
function openAmount(title, cb, opts) {
  opts = opts || {};
  $('#amountTitle').textContent = title;
  $('#amountOk').textContent = opts.okLabel || 'Hinzufügen';
  $('#amountNote').hidden = !opts.note;
  $('#amountNote').value = '';
  amountCb = cb; amountPad.reset();
  $('#amountModal').hidden = false;
}
$('#amountOk').addEventListener('click', () => {
  const v = amountPad.value();
  if (v <= 0) { toast('Bitte Betrag eingeben'); return; }
  $('#amountModal').hidden = true;
  amountCb && amountCb(v, $('#amountNote').value.trim());
});

/* ---------------- Entnahme aus der Kasse ---------------- */
$('#withdrawBtn').addEventListener('click', () => {
  openAmount('💸 Entnahme aus Kasse', (cents, note) => {
    state.withdrawals.push({ id: uid(), ts: Date.now(), amount: cents, note: note || '' });
    saveWithdrawals();
    toast(`Entnahme ${fmt(cents)} gebucht`);
  }, { note: true, okLabel: 'Entnahme buchen' });
});

/* ---------------- Kassieren ---------------- */
const givenPad = makeNumpad($('#givenPad'), $('#givenDisplay'), v => {
  const total = cartTotal();
  const el = $('#changePreview');
  if (!v) el.innerHTML = '';
  else if (v < total) el.innerHTML = `Es fehlen <b>${fmt(total - v)}</b>`;
  else el.innerHTML = `Rückgeld <b>${fmt(v - total)}</b>`;
});

function quickAmounts(total) {
  const notes = [500, 1000, 2000, 5000, 10000];
  const set = new Set();
  // nächste glatte Beträge
  [100, 200, 500, 1000].forEach(step => { const v = Math.ceil(total / step) * step; if (v > total) set.add(v); });
  notes.forEach(n => { if (n > total) set.add(n); });
  return [...set].sort((a, b) => a - b).slice(0, 6);
}

$('#payBtn').addEventListener('click', () => {
  const total = cartTotal();
  if (!total && !state.cart.length) return;
  $('#payTotal').textContent = fmt(total);
  $('#quickGiven').innerHTML =
    `<button class="btn exact" data-given="${total}">Passend</button>` +
    quickAmounts(total).map(v => `<button class="btn" data-given="${v}">${fmt(v).replace(',00', '')}</button>`).join('');
  givenPad.reset();
  $('#changePreview').innerHTML = '';
  $('#payModal').hidden = false;
});

$('#quickGiven').addEventListener('click', e => {
  const b = e.target.closest('[data-given]');
  if (b) completeSale(+b.dataset.given);
});
$('#cardPay').addEventListener('click', () => completeSale(cartTotal(), 'karte'));
$('#givenOk').addEventListener('click', () => {
  const v = givenPad.value() || cartTotal();
  if (v < cartTotal()) { toast('Gegebener Betrag zu klein'); return; }
  completeSale(v);
});

let lastSaleId = null;
function completeSale(given, method) {
  method = method || 'bar';
  const total = cartTotal();
  const sale = {
    id: uid(), ts: Date.now(), total, given, method,
    items: state.cart.map(i => ({ productId: i.productId, name: i.name, option: i.option, price: i.price, qty: i.qty })),
  };
  state.sales.push(sale);
  saveSales();
  lastSaleId = sale.id;
  state.cart = []; saveCart();
  renderCart(); renderGrid();
  $('#payModal').hidden = true;
  if (method === 'karte') {
    $('#changeLabel').textContent = 'Kartenzahlung';
    $('#changeBig').textContent = '💳 ' + fmt(total);
    $('#doneSub').textContent = 'Bezahlt mit Karte (SumUp) – kein Rückgeld';
  } else {
    $('#changeLabel').textContent = 'Rückgeld';
    $('#changeBig').textContent = fmt(given - total);
    $('#doneSub').textContent = `Summe ${fmt(total)} · gegeben ${fmt(given)}`;
  }
  $('#doneModal').hidden = false;
}

$('#doneOk').addEventListener('click', () => { $('#doneModal').hidden = true; });
$('#undoSale').addEventListener('click', () => {
  const idx = state.sales.findIndex(s => s.id === lastSaleId);
  if (idx >= 0) {
    const [sale] = state.sales.splice(idx, 1);
    saveSales();
    // Bestellung wiederherstellen, damit man korrigieren kann
    state.cart = sale.items.map(i => {
      const p = state.products.find(x => x.id === i.productId);
      const found = p ? p.options.find(o => o.name === i.option) : null;
      const optionId = i.option === 'Freier Preis' ? 'custom' : (found ? found.id : null);
      return { key: `${i.productId}|${optionId || ''}|${i.price}`, productId: i.productId, optionId, name: i.name, emoji: p ? p.emoji : '', option: i.option, price: i.price, qty: i.qty };
    });
    saveCart(); renderCart(); renderGrid();
    toast('Verkauf storniert – Bestellung wiederhergestellt');
  }
  $('#doneModal').hidden = true;
});

document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { b.closest('.modal').hidden = true; }));
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => {
  if (e.target === m) m.hidden = true;
}));

/* =========================================================
   TAGESÜBERSICHT
   ========================================================= */
function salesDays() {
  const days = new Set(state.sales.map(s => dayKey(s.ts)).concat(state.withdrawals.map(w => dayKey(w.ts))));
  days.add(dayKey(Date.now()));
  return [...days].sort().reverse();
}

function renderStats() {
  const sel = $('#statsDay');
  const current = sel.value || dayKey(Date.now());
  const days = salesDays();
  sel.innerHTML = [`<option value="all">Alle Tage</option>`, ...days.map(d => {
    const [y, m, dd] = d.split('-');
    return `<option value="${d}">${dd}.${m}.${y}${d === dayKey(Date.now()) ? ' (heute)' : ''}</option>`;
  })].join('');
  sel.value = days.includes(current) || current === 'all' ? current : days[0];
  const day = sel.value;

  const sales = state.sales.filter(s => day === 'all' || dayKey(s.ts) === day);
  const revenue = sales.reduce((s, x) => s + x.total, 0);
  const cardRev = sales.filter(isCard).reduce((s, x) => s + x.total, 0);
  const cashRev = revenue - cardRev;
  const withdrawals = state.withdrawals.filter(w => day === 'all' || dayKey(w.ts) === day);
  const wSum = withdrawals.reduce((s, w) => s + w.amount, 0);
  const items = sales.reduce((s, x) => s + x.items.reduce((a, i) => a + i.qty, 0), 0);
  const start = day === 'all' ? 0 : (state.startCash[day] || 0);
  $('#startCash').value = day === 'all' ? '' : centsToInput(state.startCash[day] == null ? null : state.startCash[day]);
  $('#startCash').disabled = day === 'all';

  $('#kpis').innerHTML = `
    <div class="kpi main"><span>Umsatz</span><b>${fmt(revenue)}</b></div>
    <div class="kpi"><span>💶 davon Bar</span><b>${fmt(cashRev)}</b></div>
    <div class="kpi"><span>💳 davon Karte</span><b>${fmt(cardRev)}</b></div>
    <div class="kpi"><span>Verkäufe (Bar / Karte)</span><b>${sales.length} <small>(${sales.length - sales.filter(isCard).length} / ${sales.filter(isCard).length})</small></b></div>
    <div class="kpi"><span>Artikel</span><b>${items}</b></div>
    <div class="kpi"><span>Ø Bon</span><b>${fmt(sales.length ? Math.round(revenue / sales.length) : 0)}</b></div>
    <div class="kpi"><span>💸 Entnahmen</span><b>${fmt(wSum)}</b></div>
    ${day !== 'all' ? `<div class="kpi main"><span>Soll in der Kasse (Bar)</span><b>${fmt(start + cashRev - wSum)}</b></div>` : ''}`;

  // Gruppiert nach Produkt + Option
  const groups = new Map();
  for (const s of sales) for (const i of s.items) {
    if (!groups.has(i.name)) groups.set(i.name, { qty: 0, sum: 0, opts: new Map() });
    const g = groups.get(i.name);
    g.qty += i.qty; g.sum += i.qty * i.price;
    const ok = i.option || '–';
    const o = g.opts.get(ok) || { qty: 0, sum: 0 };
    o.qty += i.qty; o.sum += i.qty * i.price;
    g.opts.set(ok, o);
  }
  const rows = [...groups.entries()].sort((a, b) => b[1].sum - a[1].sum);
  $('#statsTable').innerHTML = rows.length
    ? `<tr><th>Produkt</th><th class="num">Stück</th><th class="num">Umsatz</th></tr>` +
      rows.map(([name, g]) => {
        const p = state.products.find(x => x.name === name);
        const subs = [...g.opts.entries()].sort((a, b) => b[1].qty - a[1].qty);
        const showSubs = !(subs.length === 1 && subs[0][0] === '–');
        return `<tr class="group"><td>${esc(p ? p.emoji : '')} ${esc(name)}</td><td class="num">${g.qty}</td><td class="num">${fmt(g.sum)}</td></tr>` +
          (showSubs ? subs.map(([on, o]) => `<tr class="sub"><td>${esc(on)}</td><td class="num">${o.qty}</td><td class="num">${fmt(o.sum)}</td></tr>`).join('') : '');
      }).join('')
    : '<tr><td class="empty">Noch keine Verkäufe</td></tr>';

  // Stunden
  const byHour = new Array(24).fill(0);
  sales.forEach(s => { byHour[new Date(s.ts).getHours()] += s.total; });
  let first = byHour.findIndex(v => v > 0), last = 23 - [...byHour].reverse().findIndex(v => v > 0);
  if (first < 0) { first = 14; last = 21; }
  const max = Math.max(...byHour, 1);
  let html = '';
  for (let h = first; h <= last; h++) {
    html += `<div class="hour"><span class="val">${byHour[h] ? Math.round(byHour[h] / 100) + '€' : ''}</span><div class="bar" style="height:${Math.max(0, byHour[h] / max) * 100}%"></div><small>${h}</small></div>`;
  }
  $('#hourChart').innerHTML = html;

  // Letzte Verkäufe
  const recent = [...sales].sort((a, b) => b.ts - a.ts).slice(0, 100);
  $('#salesList').innerHTML = recent.length ? recent.map(s => {
    const t = new Date(s.ts);
    const time = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
    const desc = s.items.map(i => `${i.qty}× ${i.name}${i.option ? ' ' + i.option : ''}`).join(', ');
    return `<li><span class="time">${time}</span><span class="desc">${esc(desc)}</span><span class="amt">${isCard(s) ? '💳 ' : ''}${fmt(s.total)}</span><button data-del-sale="${s.id}" aria-label="Stornieren">✕</button></li>`;
  }).join('') : '<li class="empty">–</li>';

  // Entnahmen
  $('#withdrawList').innerHTML = withdrawals.length ? [...withdrawals].sort((a, b) => b.ts - a.ts).map(w => {
    const t = new Date(w.ts);
    const time = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
    return `<li><span class="time">${day === 'all' ? dayKey(w.ts).slice(5).split('-').reverse().join('.') + ' ' : ''}${time}</span><span class="desc">${esc(w.note || 'Entnahme')}</span><span class="amt">−${fmt(w.amount)}</span><button data-del-w="${w.id}" aria-label="Löschen">✕</button></li>`;
  }).join('') : '<li class="empty">Keine Entnahmen</li>';
}

$('#statsDay').addEventListener('change', renderStats);
$('#startCash').addEventListener('change', e => {
  const day = $('#statsDay').value;
  if (day === 'all') return;
  const v = e.target.value === '' ? null : toCents(e.target.value);
  if (v == null || isNaN(v)) delete state.startCash[day]; else state.startCash[day] = v;
  save(LS.startCash, state.startCash);
  renderStats();
});
$('#salesList').addEventListener('click', e => {
  const b = e.target.closest('[data-del-sale]');
  if (!b) return;
  const s = state.sales.find(x => x.id === b.dataset.delSale);
  if (!s || !confirm(`Verkauf über ${fmt(s.total)} stornieren?`)) return;
  state.sales = state.sales.filter(x => x.id !== s.id);
  saveSales(); renderStats();
  toast('Verkauf storniert');
});

$('#withdrawList').addEventListener('click', e => {
  const b = e.target.closest('[data-del-w]');
  if (!b) return;
  const w = state.withdrawals.find(x => x.id === b.dataset.delW);
  if (!w || !confirm(`Entnahme über ${fmt(w.amount)} löschen?`)) return;
  state.withdrawals = state.withdrawals.filter(x => x.id !== w.id);
  saveWithdrawals(); renderStats();
});

$('#exportCsv').addEventListener('click', () => {
  const day = $('#statsDay').value;
  const sales = state.sales.filter(s => day === 'all' || dayKey(s.ts) === day);
  const lines = [['Datum', 'Uhrzeit', 'Bon', 'Zahlart', 'Produkt', 'Option', 'Menge', 'Einzelpreis', 'Summe'].join(';')];
  for (const s of sales) {
    const d = new Date(s.ts);
    for (const i of s.items) {
      lines.push([dayKey(s.ts), d.toLocaleTimeString('de-DE'), s.id, isCard(s) ? 'Karte' : 'Bar', i.name, i.option, i.qty,
        (i.price / 100).toFixed(2).replace('.', ','), (i.price * i.qty / 100).toFixed(2).replace('.', ',')]
        .map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'));
    }
  }
  for (const w of state.withdrawals.filter(x => day === 'all' || dayKey(x.ts) === day)) {
    const amt = (-w.amount / 100).toFixed(2).replace('.', ',');
    lines.push([dayKey(w.ts), new Date(w.ts).toLocaleTimeString('de-DE'), w.id, 'Bar', 'Entnahme', w.note || '', 1, amt, amt]
      .map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'));
  }
  download(`kasse-${day}.csv`, '﻿' + lines.join('\n'), 'text/csv');
});

function readFileText(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

// Alte iPads (iOS < 13) können keine Dateien herunterladen → Text zum Kopieren anzeigen
const OLD_IOS = /(iPad|iPhone|iPod).*OS (\d+)_/.test(navigator.userAgent) && +RegExp.$2 < 13;

function showText(filename, content) {
  $('#textTitle').textContent = filename;
  $('#textHint').textContent = 'Dieses iPad kann keine Dateien speichern. Text kopieren und z. B. in Notizen oder eine Mail einfügen:';
  $('#textArea').readOnly = true;
  $('#textArea').value = content.replace(/^\ufeff/, '');
  $('#copyText').hidden = false; $('#loadText').hidden = true;
  $('#textModal').hidden = false;
}
$('#importText').addEventListener('click', () => {
  $('#textTitle').textContent = 'Backup aus Text laden';
  $('#textHint').textContent = 'Gespeicherten Backup-Text (beginnt mit { ) hier einfügen:';
  $('#textArea').readOnly = false;
  $('#textArea').value = '';
  $('#copyText').hidden = true; $('#loadText').hidden = false;
  $('#textModal').hidden = false;
  $('#textArea').focus();
});
$('#loadText').addEventListener('click', () => {
  try {
    const txt = $('#textArea').value.trim();
    const data = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
    if (importData(data)) $('#textModal').hidden = true;
  } catch (err) { alert('Text konnte nicht gelesen werden: ' + err.message); }
});
$('#copyText').addEventListener('click', () => {
  const ta = $('#textArea');
  ta.focus(); ta.setSelectionRange(0, ta.value.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  toast(ok ? 'Kopiert ✓ – z. B. in Notizen oder Mail einfügen' : 'Bitte Text markieren und kopieren');
});

async function download(filename, content, type) {
  const blob = new Blob([content], { type });
  try {
    const file = new File([blob], filename, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return;
    }
  } catch (e) { if (e.name === 'AbortError') return; }
  if (OLD_IOS) { showText(filename, content); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* =========================================================
   PRODUKTE BEARBEITEN
   ========================================================= */
function renderEditor() {
  const el = $('#productEditor');
  el.innerHTML = state.products.map((p, idx) => `
    <div class="pe" data-pid="${p.id}" style="--accent:${esc(p.color)}">
      <div class="pe-row">
        <label>Symbol<input class="emoji" type="text" data-f="emoji" value="${esc(p.emoji)}"></label>
        <label class="grow">Name<input type="text" data-f="name" value="${esc(p.name)}"></label>
        <label>Grundpreis €<input class="price" type="text" inputmode="decimal" data-f="price" value="${centsToInput(p.price)}"></label>
        <label>Farbe<input type="color" data-f="color" value="${esc(p.color)}"></label>
        <label class="check"><input type="checkbox" data-f="customPrice" ${p.customPrice ? 'checked' : ''}> Freier Preis</label>
      </div>
      <div class="pe-opts">
        ${(p.options || []).map((o, oi) => `
          <div class="pe-opt" data-oid="${o.id}">
            <input type="text" data-of="name" value="${esc(o.name)}" placeholder="Option, z.B. Ketchup">
            <input class="price" type="text" inputmode="decimal" data-of="price" value="${centsToInput(o.price)}" placeholder="${centsToInput(p.price)} €">
            <button class="icon-btn" data-oup="${oi}" ${oi === 0 ? 'disabled' : ''}>↑</button>
            <button class="icon-btn danger" data-odel="${o.id}">🗑</button>
          </div>`).join('')}
      </div>
      <div class="pe-actions">
        <button class="btn small" data-oadd>+ Option</button>
        <span class="spacer"></span>
        <button class="btn ghost small" data-up ${idx === 0 ? 'disabled' : ''}>↑ nach oben</button>
        <button class="btn ghost small" data-down ${idx === state.products.length - 1 ? 'disabled' : ''}>↓ nach unten</button>
        <button class="btn ghost small danger" data-del>Produkt löschen</button>
      </div>
    </div>`).join('') || '<div class="empty">Keine Produkte</div>';
}

const editor = $('#productEditor');
editor.addEventListener('change', e => {
  const card = e.target.closest('[data-pid]');
  if (!card) return;
  const p = state.products.find(x => x.id === card.dataset.pid);
  const f = e.target.dataset.f, of = e.target.dataset.of;
  if (f) {
    if (f === 'price') { const v = toCents(e.target.value); p.price = isNaN(v) ? 0 : v; }
    else if (f === 'customPrice') p.customPrice = e.target.checked;
    else p[f] = e.target.value.trim();
  } else if (of) {
    const o = p.options.find(x => x.id === e.target.closest('[data-oid]').dataset.oid);
    if (of === 'price') { const v = toCents(e.target.value); o.price = e.target.value.trim() === '' || isNaN(v) ? null : v; }
    else o.name = e.target.value.trim();
  }
  saveProducts(); renderEditor(); toast('Gespeichert ✓');
});

editor.addEventListener('click', e => {
  const card = e.target.closest('[data-pid]');
  if (!card) return;
  const idx = state.products.findIndex(x => x.id === card.dataset.pid);
  const p = state.products[idx];
  const t = e.target.closest('button');
  if (!t) return;
  if (t.hasAttribute('data-oadd')) { p.options.push({ id: uid(), name: 'Neue Option', price: null }); }
  else if (t.dataset.odel) { p.options = p.options.filter(o => o.id !== t.dataset.odel); }
  else if (t.dataset.oup) { const i = +t.dataset.oup; [p.options[i - 1], p.options[i]] = [p.options[i], p.options[i - 1]]; }
  else if (t.hasAttribute('data-up') && idx > 0) { [state.products[idx - 1], state.products[idx]] = [state.products[idx], state.products[idx - 1]]; }
  else if (t.hasAttribute('data-down') && idx < state.products.length - 1) { [state.products[idx + 1], state.products[idx]] = [state.products[idx], state.products[idx + 1]]; }
  else if (t.hasAttribute('data-del')) { if (!confirm(`„${p.name}“ löschen? (Bisherige Verkäufe bleiben erhalten)`)) return; state.products.splice(idx, 1); }
  else return;
  saveProducts(); renderEditor();
});

$('#addProduct').addEventListener('click', () => {
  state.products.push({ id: uid(), name: 'Neues Produkt', emoji: '⭐', color: '#e6b450', price: 300, customPrice: false, options: [] });
  saveProducts(); renderEditor();
  if (editor.lastElementChild) editor.lastElementChild.scrollIntoView();
});

$('#resetProducts').addEventListener('click', () => {
  if (!confirm('Alle Produkte durch die Standard-Produkte ersetzen? (Verkäufe bleiben erhalten)')) return;
  state.products = DEFAULT_PRODUCTS(); saveProducts(); renderEditor();
});

$('#exportBackup').addEventListener('click', () => {
  const data = { version: 2, app: APP_VERSION, exported: new Date().toISOString(), products: state.products, sales: state.sales, startCash: state.startCash, withdrawals: state.withdrawals };
  download(`kasse-backup-${dayKey(Date.now())}.json`, JSON.stringify(data, null, 2), 'application/json');
});

$('#importBackup').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    importData(JSON.parse(await readFileText(file)));
  } catch (err) { alert('Datei konnte nicht gelesen werden: ' + err.message); }
});

// Liest Backups aller Versionen (v1 ohne Entnahmen/Zahlart, v2 mit)
function importData(data) {
  if (!data || !Array.isArray(data.products)) throw new Error('kein gültiges Backup (Produkte fehlen)');
  const products = data.products.filter(p => p && p.name).map(p => ({
    id: p.id || uid(), name: String(p.name), emoji: p.emoji || '⭐', color: p.color || '#e6b450',
    price: typeof p.price === 'number' ? p.price : 0, customPrice: !!p.customPrice,
    options: (Array.isArray(p.options) ? p.options : []).filter(o => o && o.name != null)
      .map(o => ({ id: o.id || uid(), name: String(o.name), price: typeof o.price === 'number' ? o.price : null })),
  }));
  const nSales = Array.isArray(data.sales) ? data.sales.length : 0;
  const nW = Array.isArray(data.withdrawals) ? data.withdrawals.length : 0;
  const merge = confirm(`Backup enthält ${products.length} Produkte, ${nSales} Verkäufe, ${nW} Entnahmen.\n\nOK = Produkte übernehmen UND Verkäufe/Entnahmen hinzufügen (doppelte werden übersprungen)\nAbbrechen = nur Produkte übernehmen`);
  state.products = products; saveProducts();
  let added = 0;
  if (merge) {
    if (nSales) {
      const ids = new Set(state.sales.map(s => s.id));
      const fresh = data.sales.filter(s => s && s.id && !ids.has(s.id) && Array.isArray(s.items));
      added = fresh.length;
      state.sales.push(...fresh);
      state.sales.sort((a, b) => a.ts - b.ts);
      saveSales();
    }
    if (nW) {
      const ids = new Set(state.withdrawals.map(w => w.id));
      state.withdrawals.push(...data.withdrawals.filter(w => w && w.id && !ids.has(w.id)));
      saveWithdrawals();
    }
    Object.assign(state.startCash, data.startCash || {}); save(LS.startCash, state.startCash);
  }
  renderEditor(); renderGrid();
  toast(merge ? `Backup geladen ✓ (${added} Verkäufe neu)` : 'Produkte geladen ✓');
  return true;
}

/* ---------------- Start ---------------- */
$('#version').textContent = 'Version ' + APP_VERSION;
renderGrid();
renderCart();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Speicher möglichst dauerhaft machen (schützt vor automatischem Löschen)
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

// iOS: :active-Effekte bei Touch aktivieren
document.addEventListener('touchstart', function () {}, { passive: true });
