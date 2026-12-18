'use strict';
// prettier-ignore
const data=__DATA__;
const $ = (s) => document.getElementById(s);
const e = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const glyphs = {
  down: 'm6 9 6 6 6-6',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
  flag: 'M5 21V4m0 1c5-5 9 4 15-1v10c-6 5-10-4-15 1',
  wait: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  case: 'M3 6h18v14H3ZM9 6V3h6v3M3 12h18M10 12v2h4v-2',
  menu: 'M4 6h16M4 12h16M4 18h16',
  x: 'M6 6l12 12M6 18 18 6',
  download: 'M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4M12 3v12m-5-5 5 5 5-5',
  calendar: 'M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3ZM3 10h18M8 3v4m8-4v4',
  bill: 'M6 3h8l5 5v13H5V3h1ZM14 3v6h5M9 13h6m-6 4h4',
  log: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9.4 9a2.6 2.6 0 1 1 4.1 2.1Q12 12 12 13.5m0 3h.01',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  prev: 'm15 6-6 6 6 6',
  next: 'm9 6 6 6-6 6',
  asc: 'M12 20V4m-6 6 6-6 6 6',
  desc: 'M12 4v16m-6-6 6 6 6-6',
  check: 'm4 12 5 5L20 6',
  done: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-13 0 3 3 5-6',
  note: 'M15 5H5v15h15V10M10 15l.5-3.5L19 3l2 2-8.5 8.5-2.5 1Z',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM8 10V7a4 4 0 1 1 8 0v3M12 15v2',
};
const ico = (k) =>
  `<svg class="s" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[k]}"/></svg>`;
document.querySelectorAll('[data-img]').forEach((n) => (n.innerHTML = ico(n.dataset.img)));
const iconBtn = (a, t, img) =>
  `<button class="icon" data-act="${a}" title="${t}" aria-label="${t}">${ico(img)}</button>`;
const mini = (a, label) => `<button class="link" data-act="${a}">${label}</button>`;
const pair = (label, value, extra = '') =>
  `<div class="between ${extra}"><span>${e(label)}</span><span>${e(value)}</span></div>`;
const day = (s) =>
  new Date(s + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const stamp = (s) => s.slice(0, 16).replace('T', ' ') + ' UTC';
const profiles = new Map(data.files.map((f) => [f.settings.client, f.settings]));
const original = data.files.flatMap((f) => f.rows);
const key = (r) => r.bank.client + '/' + r.bank.id;
const invKey = (i) => i.client + '/' + i.id;
const lookup = new Map(original.map((r) => [key(r), r]));
const settings = (r) => profiles.get(r.bank.client);
const cents = (v) => BigInt(v);
function amount(v, c, withCode = false) {
  const n = cents(v),
    abs = n < 0n ? -n : n;
  const symbol = { USD: '$', GBP: '£', EUR: '€', CAD: 'C$', AUD: 'A$' }[c];
  return (
    (n < 0n ? '−' : '') +
    symbol +
    (abs / 100n).toLocaleString('en-US') +
    '.' +
    String(abs % 100n).padStart(2, '0') +
    (withCode ? ' ' + c : '')
  );
}
function delta(r) {
  const a = r.items.reduce((z, i) => z + cents(i.amount), 0n);
  return cents(r.bank.amount) - a + cents(r.payout?.fees || 0) + cents(r.payout?.refunds || 0);
}
const storageKey = 'once-ledger-1/' + data.key;
let entries = [],
  last = new Map(),
  sessionOnly = false,
  reviewer = data.synthetic ? 'Demo reviewer' : '';
let screen = 0,
  client = '',
  filter = 'All',
  chosen = '',
  order = 'desc',
  visible = [],
  fromY = 0,
  timer;
const slim = matchMedia('(min-width:900px) and (max-width:1020px)');
const mobile = matchMedia('(max-width:899px)');
const isInspecting = () => document.body.classList.contains('inspect');
const fullDay = (s) => day(s) + ' ' + s.slice(0, 4);
const plural = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');
const forClient = (x) => !client || client === x;
const getActive = (k) => (last.get(k)?.revised ? data.revisions[k] : lookup.get(k));
const activeFiles = () => data.files.filter((f) => forClient(f.settings.client));
const status = (r) => (r.reason ? 'Exception' : last.get(key(r))?.approved ? 'Approved' : 'Ready');
// Distinguish references on the source record from suggestions and actual allocations.
const uncertain = (r) =>
  [
    'No explicit invoice reference',
    'Unknown or non-unique reference',
    'Conflicting payout claims',
    'Missing processor settlement',
  ].includes(r.reason);
function shortReason(r) {
  if (r.reason === 'Net amount differs') {
    const diff = delta(r);
    return amount(diff < 0n ? -diff : diff, r.bank.currency) + (diff < 0n ? ' short' : ' over');
  }
  if (r.reason === 'No explicit invoice reference' && r.items.length > 1)
    return plural(r.items.length, 'candidate');
  return (
    {
      'Invoice claimed more than once': 'Duplicate claim',
      'No explicit invoice reference': 'Missing reference',
      'Customer name differs': 'Payer mismatch',
      'Unknown or non-unique reference': 'Check reference',
      'Conflicting payout claims': 'Payout conflict',
      'Missing processor settlement': 'Missing settlement',
      'Outside date window': 'Outside window',
      'Gross amount differs': 'Gross mismatch',
      'Processor name differs': 'Wrong processor',
    }[r.reason] || r.reason
  );
}
const badge = (r) =>
  `<span class="state ${status(r).toLowerCase()}">${ico(r.reason ? 'flag' : status(r) === 'Approved' ? 'done' : 'wait')}${e(shortReason(r) || status(r))}</span>`;
const hasCorrection = (k) => Object.hasOwn(data.revisions, k);
function step(m, item) {
  if (!item || typeof item.k !== 'string' || typeof item.action !== 'string')
    throw Error('Invalid event type');
  const k = item.k,
    previous = m.get(k),
    base = lookup.get(k);
  if (
    !base ||
    !['Note', 'Approve', 'Reopen', 'Apply', 'Restore'].includes(item.action) ||
    typeof item.who !== 'string' ||
    !item.who.trim() ||
    item.who.length > 44 ||
    typeof item.at !== 'string' ||
    !Number.isFinite(Date.parse(item.at)) ||
    new Date(item.at).toISOString() !== item.at ||
    typeof item.note !== 'string' ||
    item.note.length > 800
  )
    throw Error('Invalid event');
  let revised = previous?.revised || false,
    approved = previous?.approved || false;
  const was = revised ? data.revisions[k] : base;
  if (item.action !== 'Note' && item.note !== (previous?.note || '')) throw Error('Unexpected note change');
  switch (item.action) {
    case 'Approve':
      if (approved || was.reason || !was.items.length || delta(was) !== 0n) throw Error('Review blocked');
      approved = true;
      break;
    case 'Reopen':
      if (!approved) throw Error('No approval');
      approved = false;
      break;
    case 'Restore':
    case 'Apply':
      if (!hasCorrection(k) || approved || revised === (item.action === 'Apply')) throw Error('Unavailable');
      revised = !revised;
      break;
  }
  const approval = approved
    ? item.action === 'Approve'
      ? { who: item.who, at: item.at }
      : previous.approval
    : null;
  m.set(k, { approved, approval, revised, note: item.note, who: item.who, at: item.at, action: item.action });
}
function restore() {
  let raw;
  try {
    raw = localStorage.getItem(storageKey);
  } catch {
    sessionOnly = true;
    $('storage').textContent = 'Session only. Export before closing.';
    return;
  }
  try {
    const log = JSON.parse(raw || '[]'),
      m = new Map();
    if (!Array.isArray(log)) throw Error();
    log.forEach((h) => step(m, h));
    last = m;
    entries = log;
  } catch {
    sessionOnly = true;
    $('storage').textContent =
      'Saved session invalid. Started a clean, temporary review. Export before closing.';
  }
}
function flash(s) {
  $('toast').textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').textContent = ''), 2900);
}
function record(action, note) {
  if (!reviewer.trim()) return identity();
  const next = new Map(last),
    k = chosen;
  const event = {
    k,
    who: reviewer,
    action,
    note: note ?? last.get(k)?.note ?? '',
    at: new Date().toISOString(),
  };
  try {
    step(next, event);
  } catch {
    return flash('Action blocked. Check the current decision.');
  }
  if (!sessionOnly) {
    try {
      if ((localStorage.getItem(storageKey) || '[]') !== JSON.stringify(entries)) {
        $('modal').close();
        $('storage').textContent = 'This review changed in another window. Reload before continuing.';
        return;
      }
      localStorage.setItem(storageKey, JSON.stringify([...entries, event]));
    } catch {
      sessionOnly = true;
      $('storage').textContent = 'Session only. Export before closing.';
    }
  }
  last = next;
  entries.push(event);
  $('modal').close();
  render();
  if (mobile.matches && chosen !== k) exitDetail();
  revealSelection();
  flash(
    {
      Approve: 'Approved locally',
      Reopen: 'Approval reopened',
      Apply: 'Revised statement applied. Approval still required.',
      Restore: 'Original statement restored',
      Note: 'Review note saved',
    }[action],
  );
}
const screens = ['Bank reconciliation', 'Open invoices', 'Activity log', 'Client status'];
const menuButton = () => document.querySelector('.mast [data-act=menu]');
function navigation() {
  const links = screens
    .map(
      (s, j) =>
        `<button data-screen="${j}" class="${screen === j ? 'current' : ''}" aria-pressed="${screen === j}">${j ? s : 'Reconciliation'}</button>`,
    )
    .join('');
  $('nav').innerHTML = links;
  $('mobileNav').innerHTML = links;
  $('mode').textContent = data.synthetic ? 'Offline sample' : 'Offline review';
  const list = ['', ...profiles.keys()]
    .map(
      (c) =>
        `<button class="${client === c ? 'current' : ''}" aria-pressed="${client === c}" data-client="${e(c)}"><span>${e(c || 'All clients')}</span><small>${c ? e(profiles.get(c).provider) : plural(profiles.size, 'file')}</small>${client === c ? ico('check') : ''}</button>`,
    )
    .join('');
  $('clients').innerHTML = list;
  $('mobileClients').innerHTML = list;
  $('clientLabel').innerHTML = ico('case') + '<span>' + e(client || 'All clients') + '</span>' + ico('down');
  const who = ico('user') + '<span>' + e(reviewer || 'Set reviewer') + '</span>';
  $('user').innerHTML = who;
  $('user').setAttribute('aria-label', 'Reviewer: ' + (reviewer || 'set name'));
  $('mobileUser').innerHTML = who;
}
function toggleClients(flag) {
  $('clients').hidden = !flag;
  $('clientLabel').setAttribute('aria-expanded', String(flag));
  if (flag) $('clients').querySelector('.current').focus();
}
function revealSelection() {
  if (screen || mobile.matches) return;
  const row = document.querySelector('tr.picked'),
    board = $('board');
  if (!row) return;
  const b = board.getBoundingClientRect(),
    a = row.getBoundingClientRect();
  const head = board.querySelector('thead').offsetHeight;
  if (a.top < b.top + head) board.scrollTop -= b.top + head - a.top;
  if (a.bottom > b.bottom) board.scrollTop += a.bottom - b.bottom;
}
function choose(k) {
  if (mobile.matches && !isInspecting()) {
    fromY = scrollY;
    document.body.classList.add('inspect');
  }
  chosen = k;
  render();
  $('panel').scrollTop = 0;
  if (mobile.matches) {
    window.scrollTo(0, 0);
    $('panel').focus({ preventScroll: true });
  } else {
    revealSelection();
    document.querySelector('tr.picked button')?.focus({ preventScroll: true });
  }
}
function exitDetail() {
  if (document.body.classList.contains('inspect')) {
    document.body.classList.remove('inspect');
    window.scrollTo(0, fromY);
  }
}
function showMenu(flag) {
  $('drawer').hidden = !flag;
  $('shade').classList.toggle('show', flag);
  menuButton().setAttribute('aria-expanded', String(flag));
  document.querySelector('main').inert = flag;
  document.querySelector('.mast').inert = flag;
  if (flag) $('drawer').querySelector('button').focus();
}
function clientSummary(f) {
  const rows = f.rows.map((r) => getActive(key(r)));
  const approved = rows.filter((r) => status(r) === 'Approved');
  const allocated = new Set(approved.flatMap((r) => r.items.map(invKey)));
  const exceptions = rows.filter((r) => r.reason).length;
  return {
    client: f.settings.client,
    provider: f.settings.provider,
    credits: rows.length,
    ready: rows.length - approved.length - exceptions,
    exceptions,
    approved: approved.length,
    open: f.invoices.filter((i) => !allocated.has(invKey(i))).length,
    alerts: f.alerts.length + f.unused.length,
    run: data.run,
  };
}
function filteredRows(rows, found) {
  return rows
    .filter((r) => {
      const b = r.bank;
      return (
        (filter === 'All' || status(r) === filter) &&
        found(
          ...Object.values(b),
          r.rule,
          r.reason,
          shortReason(r),
          status(r),
          settings(r).provider,
          amount(b.amount, b.currency),
          ...r.items.flatMap(Object.values),
          last.get(key(r))?.note,
        )
      );
    })
    .sort((a, b) => a.bank.date.localeCompare(b.bank.date) * (order === 'desc' ? -1 : 1));
}
function paymentRow(r, year) {
  const b = r.bank,
    k = key(r),
    picked = chosen === k;
  const title =
    r.payout && r.reason !== 'Processor name differs'
      ? b.payer + ' payout'
      : b.payer || 'Unidentified credit';
  const desc =
    b.payout ||
    (b.references.includes('|')
      ? plural(b.references.split('|').length, 'invoice')
      : b.references || 'No reference');
  const date = year ? fullDay(b.date) : day(b.date);
  return `<tr data-k="${e(k)}" class="${picked ? 'picked' : ''}">
  <td class="payment"><button class="cellbutton" aria-pressed="${picked}" aria-label="Review ${e(k)} · ${e(title)}">
   <strong title="${e(title)}">${e(title)}</strong>
   <small title="${e(desc)}">${e(desc)}<span class="shortDate"> · ${date}</span></small></button>${last.get(k)?.note ? '<span class="hasnote" title="Has review note">' + ico('note') + '</span>' : ''}</td>
  <td class="clientcol"><span>${e(b.client)}</span><small>${e(settings(r).provider)}</small></td>
  <td class="datecol">${date}</td>
  <td class="num"><strong>${amount(b.amount, b.currency)}</strong><small>${b.currency}</small></td>
  <td class="statecol">${badge(r)}</td>
 </tr>`;
}
function navigate(i, c) {
  screen = i;
  client = c;
  filter = 'All';
  $('query').value = '';
  chosen = '';
  toggleClients(false);
  showMenu(false);
  exitDetail();
  $('board').scrollTop = 0;
  $('panel').scrollTop = 0;
  render();
  window.scrollTo(0, 0);
}
function render() {
  navigation();
  const files = activeFiles(),
    rows = files.flatMap((f) => f.rows.map((r) => getActive(key(r))));
  const matched = new Set(rows.filter((r) => status(r) === 'Approved').flatMap((r) => r.items.map(invKey)));
  const open = files.flatMap((f) => f.invoices.filter((i) => !matched.has(invKey(i))));
  const activity = entries
    .filter((h) => forClient(lookup.get(h.k).bank.client))
    .slice()
    .reverse();
  const alerts = files.flatMap((f) => [
    ...f.alerts.map((x) => f.settings.client + ' ' + x),
    ...f.unused.map((x) => x.client + ' unmatched payout ' + x.id),
  ]);
  $('alerts').textContent = alerts.join(' · ');

  $('query').placeholder = slim.matches
    ? 'Search'
    : ['Search credits', 'Search invoices', 'Search activity', 'Search clients'][screen];
  $('pageTitle').textContent = screens[screen];
  const dates = new Set(rows.map((r) => r.bank.date.slice(0, 7)));
  const dateLabel =
    dates.size === 1
      ? new Date([...dates][0] + '-01T12:00Z').toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : 'Snapshot details';
  $('period').innerHTML = ico('calendar') + dateLabel;
  $('period').title = 'View snapshot details';
  $('work').classList.toggle('wide', screen !== 0);
  $('tabs').innerHTML = screen
    ? `<h2>${screen === 1 ? plural(open.length, 'open invoice') : screen === 2 ? plural(activity.length, 'event') : plural(files.length, 'client file')}</h2>`
    : ['All', 'Exception', 'Ready', 'Approved']
        .map(
          (t) =>
            `<button aria-pressed="${filter === t}" data-filter="${t}" class="${filter === t ? 'chosen' : ''}">${t === 'Exception' ? 'Exceptions' : t}<b class="${t === 'Exception' ? 'orange' : ''}">${t === 'All' ? rows.length : rows.filter((r) => status(r) === t).length}</b></button>`,
        )
        .join('');
  const q = $('query').value.trim().toLowerCase();
  const found = (...a) => !q || a.join(' ').toLowerCase().includes(q);
  const header = (labels) =>
    '<thead><tr>' + labels.map((x) => '<th scope="col">' + x + '</th>').join('') + '</tr></thead>';
  const tableRow = (labels, values) =>
    '<tr>' +
    values
      .map(
        (x, j) =>
          '<td class="' +
          (j === values.length - 1 && screen === 2 ? 'wrap' : '') +
          '" data-label="' +
          labels[j] +
          '">' +
          e(x) +
          '</td>',
      )
      .join('') +
    '</tr>';
  let heads = '',
    list = [],
    legend = '';
  if (screen === 0) {
    visible = filteredRows(rows, found);
    if (!visible.some((r) => key(r) === chosen)) chosen = visible.length ? key(visible[0]) : '';
    const year = new Set(rows.map((r) => r.bank.date.slice(0, 4))).size > 1;
    heads = `<thead><tr><th>Payment</th><th>Client file</th><th class="datecol" aria-sort="${order === 'desc' ? 'descending' : 'ascending'}"><button data-act="sort">Date ${ico(order)}</button></th><th class="num">Bank credit</th><th>Review</th></tr></thead>`;
    list = visible.map((r) => paymentRow(r, year));
    legend = `${list.length} of ${plural(rows.length, 'credit')} across ${plural(files.length, 'file')}`;
    details();
  } else if (screen === 1) {
    const labels = ['Client', 'Invoice', 'Customer', 'Issued', 'Open balance'];
    heads = header(labels);
    list = open
      .filter((i) => found(...Object.values(i), amount(i.amount, i.currency)))
      .map((i) =>
        tableRow(labels, [i.client, i.reference, i.payer, i.date, amount(i.amount, i.currency, true)]),
      );
    legend = 'Excludes locally approved items';
  } else if (screen === 2) {
    const labels = ['Client', 'Credit', 'Rule', 'Action', 'Reviewer', 'UTC', 'Note'];
    heads = header(labels);
    list = activity
      .filter((h) => found(...Object.values(h), lookup.get(h.k).rule, actionName(h.action)))
      .map((h) => {
        const r = lookup.get(h.k),
          b = r.bank;
        return tableRow(labels, [
          b.client,
          b.id,
          r.rule,
          actionName(h.action),
          h.who,
          h.at.slice(0, 19).replace('T', ' '),
          h.action === 'Note' ? h.note : '',
        ]);
      });
    legend = 'Local decisions, newest first';
  } else {
    const labels = [
      'Client',
      'Ledger',
      'Credits',
      'Ready',
      'Exceptions',
      'Approved',
      'Open invoices',
      'Alerts',
    ];
    heads = header(labels);
    list = files
      .map(clientSummary)
      .filter((f) => found(f.client, f.provider))
      .map((f) =>
        tableRow(labels, [
          f.client,
          f.provider,
          f.credits,
          f.ready,
          f.exceptions,
          f.approved,
          f.open,
          f.alerts,
        ]),
      );
    legend = 'Last run ' + stamp(data.run) + '. Approvals are local.';
  }
  const empty = q
    ? 'No results'
    : screen === 2
      ? 'No review activity yet'
      : screen === 1
        ? 'No open invoices'
        : 'No credits in this view';
  const info = q
    ? 'Try another name or reference.'
    : screen === 2
      ? 'Decisions and notes will appear here with the reviewer’s name.'
      : 'Choose another view or client file.';
  $('board').innerHTML = list.length
    ? `<table class="view${screen}" aria-label="${screens[screen]}">${heads}<tbody>${list.join('')}</tbody></table>`
    : `<div class="empty"><h3>${empty}</h3><p>${info}</p><button data-act="clear">${q ? 'Clear search' : 'All credits'}</button></div>`;
  $('tail').innerHTML = `<span>${legend}</span><span class="flex">${ico('lock')} No ledger writes</span>`;
  $('summaryNote').hidden = screen !== 3;
}

function explanation(r) {
  const b = r.bank;
  switch (r.reason) {
    case 'No explicit invoice reference':
      return r.items.length > 1
        ? 'Each invoice fits on its own. Ask for the payment reference before choosing one.'
        : 'Request a remittance reference. A matching amount alone cannot identify the invoice.';
    case 'Invoice claimed more than once': {
      const ids = original
        .filter(
          (z) =>
            z.bank.client === b.client &&
            key(z) !== key(r) &&
            z.reason !== 'No explicit invoice reference' &&
            z.items.some((i) => r.items.some((j) => j.id === i.id)),
        )
        .map((z) => z.bank.id);
      return (
        (ids.length ? 'Also claimed by ' + ids.join(', ') + '. ' : '') +
        'Check the bank statement and remittance before allocating this receipt.'
      );
    }
    case 'Net amount differs':
      return hasCorrection(key(r))
        ? 'The bank received $1.00 less than expected. Check the revised Stripe fees before approving.'
        : r.payout
          ? 'Check the settlement fees and refunds against the amount received.'
          : 'Check the remittance for partial payment or an overpayment.';
    case 'Gross amount differs':
      return 'The invoice total differs from the gross receipts on the settlement. Check which payments belong to this batch.';
    case 'Processor name differs':
      return (
        'The bank lists ' +
        (b.payer || 'no payer') +
        ' for a ' +
        r.payout.provider +
        ' settlement. Check the payout ID.'
      );
    case 'Customer name differs':
      return (
        'Check whether ' +
        (b.payer || 'the sender') +
        ' paid on behalf of ' +
        [...new Set(r.items.map((i) => i.payer))].join(', ') +
        '.'
      );
    case 'Outside date window':
      return 'Check the source dates against the ' + settings(r).days + '-day limit on each leg.';
    case '':
      return r.payout
        ? 'The net amount agrees. If the invoices are already paid, check the clearing account before you proceed.'
        : 'The payer, references, dates and amount agree.';
    default:
      return 'Check the source records. Approval is blocked until the inputs are corrected.';
  }
}
function details() {
  if (!chosen) {
    $('panel').innerHTML =
      '<div class="empty"><h3>No credit selected</h3><p>Change your filters to see a bank credit.</p></div>';
    return;
  }
  const k = chosen,
    r = getActive(k),
    b = r.bank,
    p = r.payout,
    cur = b.currency,
    fmt = (n) => amount(n, cur);
  const pos = visible.findIndex((x) => key(x) === k);
  const h = last.get(k),
    ok = status(r) === 'Approved',
    revised = h?.revised;
  const ambiguous = uncertain(r);
  const gross = r.items.reduce((z, i) => z + cents(i.amount), 0n);
  const total = p ? cents(p.amount) - cents(p.fees) - cents(p.refunds) : gross;
  const variance = cents(b.amount) - total;
  const title =
    p && r.reason !== 'Processor name differs' ? p.provider + ' payout' : b.payer || 'Unidentified credit';
  const label = ambiguous ? 'Possible invoices' : p ? 'Payout calculation' : 'Invoice details';
  const detailRows = r.items
    .map((i) => pair(i.reference + '   ' + i.payer, fmt(i.amount), 'invoice'))
    .join('');
  const facts = p
    ? (gross !== cents(p.amount) && !ambiguous ? pair('Invoice total', fmt(gross), 'warn') : '') +
      pair('Reported gross', fmt(p.amount), 'subtotal') +
      pair(revised ? 'Revised fees' : 'Processing fees', fmt(-cents(p.fees))) +
      pair('Refunds', fmt(-cents(p.refunds)))
    : '';
  const math = ambiguous
    ? ''
    : pair(p ? 'Expected net' : 'Invoice total', fmt(total), 'ruleline') +
      pair('Bank credit', fmt(b.amount)) +
      pair('Difference', fmt(variance), variance ? 'variance' : 'variance zero');
  const note = h?.note || '';
  const heading = r.reason
    ? hasCorrection(k)
      ? 'Approval on hold'
      : r.reason
    : ok
      ? 'Approved locally'
      : 'Ready for approval';
  const context = ok ? 'Approved by ' + h.approval.who + ' on ' + stamp(h.approval.at) + '.' : explanation(r);
  const action = r.reason
    ? hasCorrection(k)
      ? '<button class="block cta primary" data-act="revision">Compare fee statements</button>'
      : '<button class="block cta" data-act="request">' + ico('bill') + ' Draft evidence request</button>'
    : '<button class="block cta ' +
      (ok ? '' : 'primary') +
      '" data-act="approve">' +
      ico(ok ? 'log' : 'check') +
      (ok ? 'Reopen review' : 'Approve locally') +
      '</button>';
  $('panel').innerHTML = `<div class="paneltop">
  <div class="flex"><button aria-label="Back to list" class="icon onlySmall" data-act="back">${ico('prev')}</button>
   <h2>${e(b.client)} <span class="slash">/</span> ${e(b.id)}</h2>
  </div>
  <div class="flex"><span class="fine">${pos + 1} of ${visible.length}</span>${iconBtn('prev', 'Previous credit', 'prev')}${iconBtn('next', 'Next credit', 'next')}</div>
 </div>
 <div class="inside">
  <div class="receipt"><div><h2>${e(title)}</h2><div class="brow">${e(b.payout || b.references.replaceAll('|', ', ') || 'No reference')}</div></div>
  <div class="cash">${fmt(b.amount)}<div class="brow">${fullDay(b.date)} &nbsp; ${cur}</div></div></div>
  <div class="reconcile"><div class="between sectionHead"><h3>${label}</h3>${mini('source', 'View source')}</div>
   ${detailRows || '<p class="small">No matching invoice available.</p>'}${facts}${math}
  </div>
  <div class="verdict ${r.reason ? '' : 'good'}"><strong>${ico(r.reason ? 'flag' : 'done')}${e(heading)}</strong><p>${e(context)}</p></div>
  ${note ? '<p class="memo">' + e(note) + '</p>' : ''}
  ${h && !ok ? '<div class="detailSub">' + e(actionName(h.action) + ' by ' + h.who + ' at ' + stamp(h.at)) + '</div>' : ''}
 </div>
 <div class="decision">
  <div class="notes">${mini('note', ico('note') + (note ? 'Edit note' : 'Add note'))}${revised && !ok ? mini('undoRevision', 'Restore original') : ''}${mini('rules', 'Match rules')}</div>
  ${action}
 </div>`;
  $('panel').querySelector('[data-act=prev]').disabled = !pos;
  $('panel').querySelector('[data-act=next]').disabled = pos >= visible.length - 1;
}

const actionName = (x) =>
  ({
    Note: 'Note saved',
    Apply: 'Revised fees applied',
    Restore: 'Original fees restored',
    Approve: 'Approved',
    Reopen: 'Reopened',
  })[x];
function show(title, content, button, callback) {
  const d = $('modal');
  d.innerHTML = `<div class="between"><h2 id="modalHeading">${e(title)}</h2>${iconBtn('close', 'Close dialog', 'x')}</div>${content}<footer><button data-act="close">${button ? 'Cancel' : 'Done'}</button>${button ? '<button id="submit" class="primary">' + e(button) + '</button>' : ''}</footer>`;
  if (button) $('submit').onclick = callback;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
function identity() {
  show(
    'Reviewer name',
    `<p>Names are self-declared and recorded in the local activity log.</p><label>Display name<input id="identity" value="${e(reviewer)}" maxlength="44" autocomplete="off"></label>`,
    'Set reviewer',
    () => {
      const x = $('identity').value.trim();
      if (!x) {
        $('identity').focus();
        return;
      }
      reviewer = x;
      navigation();
      $('modal').close();
      flash('Reviewer set. Repeat the action to record it.');
    },
  );
  $('identity').focus();
  $('identity').select();
}
function showSource(r) {
  const b = r.bank,
    p = r.payout,
    k = key(r),
    fmt = (v) => amount(v, b.currency, true);
  show(
    'Source records',
    `<p>${e(b.client)} · ${e(settings(r).provider)} · ${data.synthetic ? 'Sample records' : 'Imported records'}</p><div class="expansion"><h3>Bank statement</h3>${pair(b.id, b.date)}${pair(b.payer, fmt(b.amount))}${pair('Reference', b.payout || b.references || 'Not supplied')}</div>
 ${p ? '<div class="expansion"><h3>' + e(p.provider) + ' settlement</h3>' + pair(p.id, p.date) + pair('Gross', fmt(p.amount)) + pair('Fees', fmt(p.fees)) + pair('Refunds', fmt(p.refunds)) + pair('Invoice references', p.references) + '</div>' : ''}
 <h3>${r.reason ? 'Related invoices' : 'Invoices'}</h3>
 ${r.items.map((i) => '<div class="expansion">' + pair(i.reference, i.date) + pair(i.id + ' · ' + i.payer, fmt(i.amount)) + '</div>').join('') || '<p>No invoices found.</p>'}
 <p>Rule · ${e(r.rule)} · ${settings(r).days} days per leg</p>${last.get(k)?.revised ? '<p>Using the revised sample statement.</p>' : ''}`,
  );
}
function revise(undo) {
  const k = chosen,
    before = lookup.get(k),
    after = data.revisions[k];
  if (!after || last.get(k)?.approved) return;
  const b = before.bank,
    fmt = (x) => amount(x, b.currency);
  const net = (r) => cents(r.payout.amount) - cents(r.payout.fees) - cents(r.payout.refunds);
  const lines = [
    ['Gross receipts', (r) => cents(r.payout.amount)],
    ['Processing fees', (r) => -cents(r.payout.fees)],
    ['Refunds', (r) => -cents(r.payout.refunds)],
    ['Expected net', net],
    ['Bank credit', (r) => cents(r.bank.amount)],
    ['Difference', (r) => cents(r.bank.amount) - net(r)],
  ];
  const table = lines
    .map(
      ([label, value], j) =>
        `<tr class="line${j}"><th scope="row">${label}</th><td>${fmt(value(before))}</td><td>${fmt(value(after))}</td></tr>`,
    )
    .join('');
  show(
    undo ? 'Restore original fees' : 'Compare fee statements',
    `<p>${e(b.client)} &nbsp; / &nbsp; ${e(b.payout)} &nbsp; / &nbsp; ${b.currency}</p>
 <table class="comparison"><thead><tr><th>Stripe payout</th><th>Original</th><th>Revised</th></tr></thead><tbody>${table}</tbody></table>
 <p>${undo ? 'Restoring the original brings back the $1.00 exception.' : 'The revised fees explain the $1.00 difference. Applying them leaves the match ready for your approval.'}</p>
 <p class="fine">Both statements are samples. The activity log records each decision.</p>`,
    undo ? 'Restore original' : 'Use revised statement',
    () => {
      filter = 'All';
      $('query').value = '';
      record(undo ? 'Restore' : 'Apply');
      if (chosen) choose(chosen);
    },
  );
}
function exportRows(files) {
  const keys = new Set(files.flatMap((f) => f.rows.map(key)));
  const picks = Array.from(keys, getActive);
  const history = new Map();
  const events = entries
    .filter((h) => keys.has(h.k))
    .map((h) => {
      step(history, h);
      const state = history.get(h.k),
        r = state.revised ? data.revisions[h.k] : lookup.get(h.k);
      return {
        ...h,
        client: r.bank.client,
        credit: r.bank.id,
        invoiceIds: r.items.map((i) => i.id),
        rule: r.rule,
        revised: state.revised,
        approved: state.approved,
        exception: r.reason,
        feesCents: r.payout?.fees ?? null,
      };
    });
  const pack = {
    version: data.version,
    synthetic: data.synthetic,
    run: data.run,
    exportedAt: new Date().toISOString(),
    scope: files.map((f) => f.settings.client),
    summary: files.map(clientSummary),
    original: files,
    revisions: Object.fromEntries(Object.entries(data.revisions).filter(([k]) => keys.has(k))),
    review: picks.map((r) => ({
      row: r,
      status: status(r),
      approval: last.get(key(r))?.approval ?? null,
      revised: last.get(key(r))?.revised || false,
    })),
    events,
  };
  const matrix = [
    [
      'Client',
      'Ledger',
      'Bank ID',
      'Date',
      'Payer',
      'Currency',
      'Amount cents',
      'Rule',
      'Status',
      'Exception',
      'Bank references',
      'Payout',
      'Settlement references',
      'Candidate invoices',
      'Approved invoices',
      'Revised',
      'Fees cents',
      'Refunds cents',
      'Difference cents',
      'Approved by',
      'Approval UTC',
      'Last action by',
      'Last event UTC',
      'Note',
    ],
    ...picks.map((r) => {
      const b = r.bank,
        h = last.get(key(r)),
        refs = r.items.map((i) => i.reference).join('|');
      return [
        b.client,
        settings(r).provider,
        b.id,
        b.date,
        b.payer,
        b.currency,
        b.amount,
        r.rule,
        status(r),
        r.reason,
        b.references,
        b.payout,
        r.payout?.references || '',
        r.reason ? refs : '',
        h?.approved ? refs : '',
        h?.revised ? 'Yes' : 'No',
        r.payout?.fees || '',
        r.payout?.refunds || '',
        uncertain(r)
          ? ''
          : r.payout
            ? cents(b.amount) - cents(r.payout.amount) + cents(r.payout.fees) + cents(r.payout.refunds)
            : delta(r),
        h?.approval?.who || '',
        h?.approval?.at || '',
        h?.who || '',
        h?.at || '',
        h?.note || '',
      ];
    }),
  ];
  return { pack, matrix };
}

function exportModal() {
  const files = activeFiles();
  const only = client || 'All clients';
  show(
    'Export review',
    `<p><b>${e(only)}</b> · ${files.length} client file${files.length === 1 ? '' : 's'}</p>
 <p>Includes the full selected client scope, regardless of tab, status or search.</p>
 <label class="pick"><input name="fmt" type="radio" value="csv" checked><span><b>Review register · CSV</b><small>One row per credit with the rule, the approver, the latest note and amounts in cents.</small></span></label>
 <label class="pick"><input name="fmt" type="radio" value="json"><span><b>Evidence package · JSON</b><small>Source records, proposed matches, revisions and decision history.</small></span></label><p class="fine">The export contains client information. Store it privately.</p>`,
    'Download',
    () => {
      const fmt = document.querySelector('input[name=fmt]:checked').value;
      const { pack, matrix } = exportRows(files);
      function csv(x) {
        if (typeof x === 'bigint') return String(x);
        const value = /^[\s]*[=+@\-＝＋＠－]|^[\t\r\n]/.test(x) ? "'" + x : x;
        return '"' + value.replaceAll('"', '""') + '"';
      }
      const text =
        fmt === 'json'
          ? JSON.stringify(pack, null, 2)
          : '\ufeff' + matrix.map((row) => row.map(csv).join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([text], { type: fmt === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }),
      );
      a.download = 'ONCE-' + (client || 'All') + '-' + data.run.slice(0, 10) + '.' + fmt;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      $('modal').close();
    },
  );
}
function scope() {
  show(
    'Snapshot details',
    `<p>Generated ${stamp(data.run)} from ${data.synthetic ? 'sample data' : 'CSV files'}.</p><p>Credit dates set the period. Approvals only affect this review.</p>`,
  );
}
function guide() {
  const test = data.synthetic;
  show(
    'Review guide',
    `<p>${test ? 'This offline sample contains three QuickBooks Online files and two Xero files.' : 'This offline snapshot contains imported bank credits and balances.'}</p>
 ${test ? '<h3>Try a one-dollar exception</h3><p>Open Linden’s Stripe payout. Compare its two sample fee statements, apply the revision, then approve locally. Activity log records both decisions.</p><h3>Try an ambiguous payment</h3><p>In Aster, South Lab has two possible invoices. Neither can be approved without a payment reference.</p>' : ''}
 <h3>Start with the evidence</h3><p>View source shows the records behind a proposal. Client status shows each file’s open items. Export before closing. Browser storage may be unavailable or cleared.</p>
 <p class="fine">Reviewers are self-declared. This file makes no network requests and never writes to the ledger. ELLIGATOR / ONCE</p>
 ${test ? mini('reset', 'Reset sample decisions') : ''}`,
    test ? 'Open Stripe case' : '',
    () => {
      $('modal').close();
      $('query').value = '';
      navigate(0, '');
      choose(Object.keys(data.revisions)[0]);
    },
  );
}

function act(a) {
  const k = chosen,
    r = getActive(k),
    h = last.get(k),
    ix = visible.findIndex((x) => key(x) === k);
  switch (a) {
    case 'user':
      return identity();
    case 'menu':
      return showMenu($('drawer').hidden);
    case 'clients':
      return toggleClients($('clients').hidden);
    case 'back':
      return exitDetail();
    case 'guide':
      return guide();
    case 'scope':
      return scope();
    case 'close':
      return $('modal').close();
    case 'clear':
      if ($('query').value.trim()) {
        $('query').value = '';
        render();
        $('query').focus();
        return;
      }
      return navigate(0, client);
    case 'sort':
      order = order === 'asc' ? 'desc' : 'asc';
      chosen = '';
      $('board').scrollTop = 0;
      return render();
    case 'prev':
    case 'next': {
      const next = visible[ix + (a === 'next' ? 1 : -1)];
      if (next) choose(key(next));
      return;
    }
    case 'source':
      return showSource(r);
    case 'revision':
    case 'undoRevision':
      return revise(a === 'undoRevision');
    case 'approve':
      return record(h?.approved ? 'Reopen' : 'Approve');
    case 'note':
      if (!reviewer.trim()) return identity();
      show(
        'Review note',
        `<p>${e(k)} · ${e(r.bank.payer)}</p><label>Note<textarea id="memo" rows="5" maxlength="800" placeholder="Record your check or the missing evidence.">${e(h?.note || '')}</textarea></label><p class="fine">Saved under ${e(reviewer || 'your reviewer name')} in this browser.</p>`,
        'Save note',
        () => record('Note', $('memo').value.trim()),
      );
      $('memo').focus();
      return;
    case 'request': {
      if (!reviewer.trim()) return identity();
      const b = r.bank;
      const ask =
        {
          'No explicit invoice reference':
            'Which invoice does this credit settle? Please include a remittance reference.',
          'Customer name differs': 'Could you confirm the payer’s relationship to the invoiced customer?',
          'Invoice claimed more than once':
            'Could you provide separate bank references for the competing credits and confirm how to allocate them?',
        }[r.reason] || 'Please provide the matching remittance and settlement detail.';
      const txt =
        'Please confirm the ' +
        amount(b.amount, b.currency, true) +
        ' receipt dated ' +
        b.date +
        ' from ' +
        b.payer +
        ' (' +
        b.id +
        '). ' +
        ask;
      show(
        'Evidence request',
        `<p>No message will be sent.${h?.note ? ' This draft will be added to your note.' : ''}</p><textarea id="draft" aria-label="Draft request" rows="6" maxlength="800">${e(txt)}</textarea>`,
        'Save as note',
        () => {
          const combined = [h?.note, $('draft').value.trim()].filter(Boolean).join('\n');
          if (combined.length > 800) {
            $('draft').setCustomValidity('Shorten the draft to fit the 800 character note.');
            $('draft').reportValidity();
            return;
          }
          record('Note', combined);
        },
      );
      $('draft').oninput = () => $('draft').setCustomValidity('');
      return;
    }
    case 'rules':
      return show(
        'Match rules',
        `<p>${e(r.bank.client)} · ${e(settings(r).provider)} · ${settings(r).currency}</p>
   <h3>Bank credit</h3><p>Require a unique reference per invoice, matching payer and exact amount in cents. Group only explicitly listed invoices.</p>
   <h3>Processor payout</h3><p>Require a unique payout ID, processor name and itemized gross. Subtract documented fees and refunds. Any difference blocks approval.</p>
   <h3>Timing</h3><p>Allow 0 to ${settings(r).days} days per leg. Cross-client matches are excluded.</p>`,
      );
    case 'export':
      return exportModal();
    case 'reset':
      if (!data.synthetic) return;
      return show(
        'Reset this demo?',
        '<p>All local sample decisions and notes in this snapshot will be cleared for every client. Export first if needed.</p>',
        'Reset demo',
        () => {
          try {
            if (!sessionOnly && (localStorage.getItem(storageKey) || '[]') !== JSON.stringify(entries)) {
              $('modal').close();
              $('storage').textContent = 'This review changed in another window. Reload before resetting.';
              return;
            }
            localStorage.removeItem(storageKey);
            sessionOnly = false;
            $('storage').textContent = '';
          } catch {
            sessionOnly = true;
            $('storage').textContent =
              'Browser storage could not be cleared. Reset applies only to this session.';
          }
          entries = [];
          last = new Map();
          reviewer = 'Demo reviewer';
          $('modal').close();
          order = 'desc';
          navigate(0, '');
        },
      );
  }
}
document.addEventListener('click', (ev) => {
  if (!ev.target.closest('#clientSwitch')) toggleClients(false);
  const t = ev.target.closest('[data-screen],[data-act],[data-client],[data-filter],[data-k]');
  if (!t) return;
  const d = t.dataset;
  if (d.act === 'approve' && ev.detail > 1) return;
  if (d.screen !== undefined) return navigate(+d.screen, client);
  if (d.client !== undefined) {
    navigate(screen, d.client);
    $('clientLabel').focus({ preventScroll: true });
    return;
  }
  if (d.k) return choose(d.k);
  if (d.filter) {
    filter = d.filter;
    $('board').scrollTop = 0;
    $('panel').scrollTop = 0;
    render();
    revealSelection();
    $('tabs').querySelector('.chosen').focus({ preventScroll: true });
    return;
  }
  if (d.act) {
    if (d.act !== 'menu' && t.closest('#drawer')) showMenu(false);
    return act(d.act);
  }
});
$('shade').onclick = () => showMenu(false);
$('query').oninput = () => {
  $('board').scrollTop = 0;
  render();
  revealSelection();
};
document.addEventListener('keydown', (ev) => {
  if ($('modal').open || ev.ctrlKey || ev.altKey || ev.metaKey) return;
  if (!$('drawer').hidden) {
    if (ev.key === 'Escape') {
      showMenu(false);
      menuButton().focus();
    }
    return;
  }
  if (!$('clients').hidden) {
    if (ev.key === 'Escape') {
      toggleClients(false);
      $('clientLabel').focus();
    }
    return;
  }
  if (ev.key === 'Escape') {
    exitDetail();
    return;
  }
  if (ev.target.tagName === 'INPUT') return;
  if (ev.key === '/' && !document.body.classList.contains('inspect')) {
    ev.preventDefault();
    $('query').focus();
  }
  if (!screen && !mobile.matches && ['ArrowDown', 'ArrowUp'].includes(ev.key)) {
    ev.preventDefault();
    act(ev.key === 'ArrowDown' ? 'next' : 'prev');
  }
});
slim.addEventListener('change', render);
mobile.addEventListener('change', () => {
  exitDetail();
  showMenu(false);
});
document.addEventListener('focusin', (ev) => {
  if (!ev.target.closest('#clientSwitch')) toggleClients(false);
});
restore();
render();
if (document.body.hasAttribute('data-field') && data.synthetic) {
  navigate(0, 'Field');
  filter = 'Exception';
  chosen = 'Field/B104';
  render();
}
