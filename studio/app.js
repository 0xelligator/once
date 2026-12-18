'use strict';
const examples = __EXAMPLES__;
const $ = (s) => document.getElementById(s);
const fieldFrame = $('bookFrame');
const mobile = matchMedia('(max-width:640px)');
const focusDefault = { three: 'A', overlap: 'B', field: 'B104', sepolia: 'demo-2' };
const views = new Map();
let selection = '123';
let current,
  report,
  active = 'overlap',
  side = 'high',
  released = false,
  mode,
  revision = 0,
  fileVersion = 0;
const text = (id, value) => {
  $(id).textContent = value;
};
const short = (s, max = 28) => (s.length > max ? s.slice(0, max - 6) + '…' + s.slice(-5) : s);
const amount = (n, full = false) => {
  const { scale, asset } = current;
  const unit = 10n ** BigInt(scale);
  const decimals = (n % unit).toString().padStart(scale, '0');
  let s = (n / unit).toLocaleString('en-US');
  if (scale && (full || n % unit)) s += '.' + (full ? decimals : decimals.replace(/0+$/, ''));
  const symbols = new Map([
    ['USD', '$'],
    ['GBP', '£'],
    ['EUR', '€'],
  ]);
  return symbols.has(asset) ? symbols.get(asset) + s : s + ' ' + asset;
};
const graphAmt = (n) => amount(n).split(' ')[0];
function order(q, index) {
  if (active === 'three') return q + ' / File ' + (q === 'A' ? 1 : q === 'B' ? 2 : 3);
  return active === 'sepolia' ? 'Demo ' + (index + 1) : short(q, 12);
}
function picture() {
  $('trace').hidden = true;
  const previous = $('drawing').querySelector('svg');
  const oldPaths = previous
    ? new Map(
        [...previous.querySelectorAll('path[data-pair]')].map((path) => [
          path.dataset.pair + path.classList[0],
          path.getAttribute('d'),
        ]),
      )
    : new Map();
  const b = current,
    r = report,
    p = r.plans[side],
    small = mobile.matches;
  const credits = [...b.credits],
    claims = [...b.claims];
  const widest = small ? 9 : 11;
  const ceiling = [...credits, ...claims].reduce((z, [, n]) => (n > z ? n : z), 1n);
  // If a nonzero amount would disappear at screen resolution, use exact rows.
  const faint = [...p.alloc.values(), ...p.due.values(), ...p.cash.values()].some(
    (n) => n > 0n && n * 24n < ceiling,
  );
  const complex =
    faint ||
    credits.length > 4 ||
    claims.length > 4 ||
    credits.length * claims.length > 12 ||
    [...credits, ...claims].some(
      ([k, n]) => graphAmt(n).length > widest || (k.length > widest && active !== 'sepolia'),
    );
  $('legend').hidden = complex;
  if (complex) {
    const block = (label, items, left, other) =>
      `<h4>${label}</h4><table><thead><tr><th>ID</th><th>Amount</th><th>${other}</th></tr></thead><tbody>${items.map(([k, n]) => `<tr><td>${k}</td><td>${amount(n)}</td><td>${amount(left.get(k))}</td></tr>`).join('')}</tbody></table>`;
    $('drawing').innerHTML =
      '<div class="scroll" tabindex="0">' +
      block('Credits', credits, p.cash, 'Unused') +
      block('Claims', claims, p.due, 'Uncovered') +
      '</div>';
    return;
  }
  const w = small ? 400 : 660,
    h = small ? 292 : 276,
    x = small ? 105 : 145,
    x2 = w - x,
    mid = w / 2;
  const top = 38,
    inner = h - top - 5;
  const pos = (i, n) => top + (inner * (i + 0.5)) / n;
  const max = ceiling;
  const scale = Math.min(small ? 69 : 78, inner / Math.max(credits.length, claims.length) - 15);
  const height = (n) => (Number((n * 1000000n) / max) / 1000000) * scale;
  const head =
    active === 'field'
      ? ['Invoice', 'Bank credits']
      : active === 'sepolia'
        ? ['Test transfer', 'Demo claims']
        : ['Payments', 'Claims'];
  const line = (xx, y, s, cls = '', anchor = 'start') =>
    `<text x="${xx}" y="${y}" class="${cls}" text-anchor="${anchor}">${s}</text>`;
  let title =
    line(1, 19, head[0].toUpperCase(), 'ghead') + line(w - 1, 19, head[1].toUpperCase(), 'ghead', 'end');
  if (amount(b.demand - r.gap).length < (small ? 7 : 20))
    title += line(mid, 19, amount(b.demand - r.gap) + ' allocated', 'ghead', 'middle');
  const left = new Map(),
    right = new Map();
  function nodes(items, isLeft) {
    items.forEach(([k, n], i) => {
      const y = pos(i, items.length),
        xx = isLeft ? x : x2,
        at = isLeft ? 'start' : 'end',
        tx = isLeft ? 1 : w - 1;
      const label = isLeft ? (active === 'sepolia' ? 'Log 2' : short(k, 12)) : order(k, i);
      const start = y - height(n) / 2;
      (isLeft ? left : right).set(k, start);
      const f = !isLeft && k === r.target;
      title +=
        line(tx, y - 6, label, f ? 'gkey focus' : 'gkey', at) + line(tx, y + 18, graphAmt(n), 'gamount', at);
      title += `<rect x="${xx - (isLeft ? 6 : 0)}" y="${start}" width="6" height="${Math.max(1, height(n))}" fill="#191917"/>`;
      const rem = isLeft ? p.cash.get(k) : p.due.get(k);
      if (rem) {
        const size = height(rem),
          a = isLeft ? 'unused' : 'short';
        const bar = small ? 38 : 72,
          base = isLeft ? xx : xx - bar;
        title += `<rect x="${base}" y="${start + height(n) - size}" width="${bar}" height="${size}" fill="url(#${a})"/>`;
        if (size > 17 && graphAmt(rem).length <= (small ? 5 : 8))
          title += line(
            base + bar / 2,
            start + height(n) - size / 2 + 4,
            graphAmt(rem),
            'ghatch ' + a,
            'middle',
          );
      }
    });
  }
  nodes(credits, true);
  nodes(claims, false);
  let bands = '';
  const describe = [];
  for (const [c] of credits)
    for (const [q] of claims) {
      const value = p.alloc.get(q + ' ' + c) || 0n;
      if (!value) continue;
      const a = left.get(c),
        z = right.get(q),
        n = height(value);
      const desc = short(c) + ' to ' + q + ' ' + amount(value);
      describe.push(desc);
      const cuts = Math.floor(n / (small ? 4.4 : 3.5));
      let engraving = '';
      for (let j = 1; j < cuts; j++) {
        const offset = (n * j) / cuts;
        engraving += `M${x} ${a + offset} C${mid + 15} ${a + offset} ${mid - 15} ${z + offset} ${x2} ${z + offset} `;
      }
      const note = `${short(c, 16)} → ${short(q, 16)}   ·   ${amount(value)}`;
      bands += `<g class="route" tabindex="0" role="img" aria-label="${desc}" data-note="${note}"><path d="M${x} ${a} C${mid + 15} ${a} ${mid - 15} ${z} ${x2} ${z} v${n} C${mid - 15} ${z + n} ${mid + 15} ${a + n} ${x} ${a + n} Z" data-pair="${q} ${c}" class="band ${r.target === q ? 'selected' : ''}"></path><path class="engraving" data-pair="${q} ${c}" d="${engraving}"/></g>`;
      left.set(c, a + n);
      right.set(q, z + n);
    }
  $('drawing').innerHTML =
    `<svg role="group" aria-label="Allocation. ${describe.join('. ')}. Uncovered in total ${amount(r.gap)}." viewBox="0 0 ${w} ${h}">
  <defs><pattern id="unused" patternUnits="userSpaceOnUse" width="6" height="6"><path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="#a19e94" stroke-width="1"/></pattern>
  <pattern id="short" patternUnits="userSpaceOnUse" width="6" height="6"><rect width="6" height="6" fill="#f3e5dc"/><path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="#b12b1e" stroke-width="1.45"/></pattern></defs>
  <line x1="0" x2="${w}" y1="33" y2="33" stroke="#c6c2b9"/>${bands}${title}</svg>`;
  for (const route of $('drawing').querySelectorAll('.route')) {
    const reveal = () => {
      text('trace', route.dataset.note);
      $('trace').hidden = false;
      $('legend').hidden = true;
    };
    const restore = () => {
      $('trace').hidden = true;
      $('legend').hidden = false;
    };
    route.onpointerenter = route.onfocus = reveal;
    route.onpointerleave = route.onblur = restore;
  }
  if (
    previous?.dataset.pin === b.digest &&
    previous.viewBox.baseVal.width === w &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    for (const band of $('drawing').querySelectorAll('path[data-pair]')) {
      const old = oldPaths.get(band.dataset.pair + band.classList[0]),
        end = band.getAttribute('d');
      if (!old || !end || old === end || old.split('M').length !== end.split('M').length) continue;
      const anim = document.createElementNS('http://www.w3.org/2000/svg', 'animate');
      for (const [k, v] of Object.entries({
        attributeName: 'd',
        from: old,
        to: end,
        dur: '180ms',
        calcMode: 'spline',
        keyTimes: '0;1',
        keySplines: '0.16 1 0.3 1',
      }))
        anim.setAttribute(k, v);
      band.append(anim);
      anim.beginElement();
    }
  }
  $('drawing').querySelector('svg').dataset.pin = b.digest;
}
function render() {
  const b = current,
    r = report,
    cost = amount(r.gap, active !== 'sepolia');
  $('error').textContent = '';
  for (const tab of document.querySelectorAll('[data-case]')) {
    tab.hidden = tab.dataset.case === 'custom' && !examples.custom;
    tab.setAttribute('aria-pressed', String(tab.dataset.case === active));
  }
  const show = active === 'three';
  $('compare').hidden = !show;
  if (show)
    for (const button of $('compare').querySelectorAll('button')) {
      const pair = button.dataset.pair,
        value = views.get((released ? 'fixed' : 'three') + pair).gap;
      button.setAttribute('aria-pressed', String(pair === selection));
      button.querySelector('span').textContent = amount(value);
      button.classList.toggle('deficit', value > 0n);
    }
  text('saveBook', b.bundle ? 'Save bundle' : 'Save book');
  text('saveProof', b.bundle ? 'Save audit' : 'Save proof');
  text('kind', (b.bundle ? 'ONCE-AUDIT/1' : 'ONCE-PROOF/1') + '  ·  ' + r.proof.length + ' bytes');
  $('independent').hidden = !b.bundle;
  if (b.bundle) {
    text(
      'independent',
      r.core.length
        ? r.core.length === 1
          ? 'File ' + r.core[0] + ' already fails on its own.'
          : 'Files ' +
            r.core.join(', ') +
            ' form a minimal conflict. Remove any one of these files and the rest of this group fit. Each omit section below shows one way to do it.'
        : 'All ' + b.bundle.books.length + ' files fit together. Each shared payment was counted once.',
    );
  }
  const lead = {
    three: released
      ? 'B can now draw from either payment. Compare the same three files again.'
      : 'Every pair passes. All three are $50 short.',
    overlap: 'Two payments total $200. Three invoices total $200. Can every invoice be paid?',
    field: 'Two bank credits of £882 name the same invoice. How much can we apply to it?',
    sepolia: 'Two fictional claims use the same 0.01 test USDC transfer from the WITNESS archive.',
    custom: `${b.scope} / ${amount(b.supply)} in credits against ${amount(b.demand)} in claims.`,
  };
  text('lead', lead[active]);
  text('verify', b.bundle ? 'Verify audit' : 'Verify a proof');
  text('gap', cost);
  const totalIn = amount(b.supply, true),
    totalOut = amount(b.demand, true);
  $('sums').hidden = Math.max(totalIn.length, totalOut.length) > 12;
  text('incoming', active === 'field' ? 'Invoice' : active === 'custom' ? 'Credits' : 'Payments');
  text('outgoing', active === 'field' ? 'Bank credits' : 'Claims');
  text('totalIn', totalIn);
  text('totalOut', totalOut);
  $('gap').classList.toggle('clear', !r.gap);
  $('gap').classList.toggle('long', cost.length > 12);
  const why = {
    three:
      selection !== '123'
        ? 'Files ' +
          [...selection].join(' and ') +
          ' fit together. Select all three to check the entire batch.'
        : released
          ? 'B draws $50 from P2. All four invoices are covered with the same $200.'
          : 'A, B and C each need $50 from P1. It holds $100. Only D can use P2, and D needs just $50.',
    overlap: released
      ? 'B can now use $20 from P1 and $40 from P2. All three invoices fit.'
      : 'A and B can only use P1. They need $140 between them. P1 holds $100.',
    field: 'B104 and B105 both point to INV-106. The invoice can absorb £882 only once.',
    sepolia: 'Both claims cite log 2 of the same transaction. The transfer can cover one of them.',
    custom: b.bundle
      ? r.core.length
        ? 'Minimal conflict in ' +
          (r.core.length === 1 ? 'file ' : 'files ') +
          r.core.join(', ') +
          '. Inspect the audit for the removal tests.'
        : 'All ' + b.bundle.books.length + ' files fit. Each shared payment is counted once.'
      : r.gap
        ? `At least ${amount(r.gap)} stays uncovered with these links. Inspect the proof to see which claims force the gap.`
        : 'At least one allocation covers every claim using the links in this file.',
  };
  text('why', why[active]);
  text(
    'change',
    {
      three: selection !== '123' ? 'Check all three' : released ? 'Restore the rule' : 'Let B use P2',
      overlap: released ? 'Remove the extra link' : 'Let B use P2',
      field: 'Open the bank records',
      sepolia: 'Inspect the test transfer',
      custom: 'Edit records',
    }[active],
  );
  $('focus').replaceChildren(...Array.from(b.claims.keys(), (k) => new Option(k, k, false, k === r.target)));
  const tgt = short(r.target, 14);
  text('first', tgt + ' first');
  text('last', tgt + ' last');
  $('plans').hidden = r.low === r.high;
  $('first').setAttribute('aria-pressed', String(side === 'low'));
  $('last').setAttribute('aria-pressed', String(side === 'high'));
  text(
    'explain',
    r.low === r.high
      ? r.low
        ? `${amount(r.low)} stays uncovered on ${tgt} in every best allocation.`
        : `Every best allocation covers ${tgt} in full.`
      : `${tgt} can be short by ${amount(r.low)} to ${amount(r.high)}. The total gap stays at ${amount(r.gap)}.`,
  );
  picture();
  const nbr = new Set();
  for (const q of r.cut) for (const c of b.links.get(q)) nbr.add(c);
  text(
    'math',
    r.gap
      ? `${r.cut.join(', ')} ${r.cut.length === 1 ? 'needs' : 'need'} ${amount(Once.getSum(b.claims, r.cut))}. Only ${amount(Once.getSum(b.credits, nbr))} is available. That leaves at least ${amount(r.gap)} uncovered. Both plans reach this minimum.`
      : 'All claims are covered. A feasible allocation with no shortfall is enough to prove the minimum is zero.',
  );
  text(
    'range',
    !r.gap
      ? 'Each claim receives its full amount. Check the sums for each credit in either plan.'
      : r.low === r.high
        ? `Every allocation that reaches this minimum leaves exactly ${amount(r.low)} uncovered on ${r.target}.`
        : `In one plan, ${r.target} is short by ${amount(r.low)}. In the other, it is short by ${amount(r.high)}. ` +
          (r.high === r.gap
            ? 'The second plan puts the entire shortfall on that claim.'
            : `The other claims need at least ${amount(r.gap - r.high)} of the shortfall between them.`),
  );
  text('certificate', r.proof);
  $('certificate').scrollTop = 0;
  text('reject', '');
  $('breakPlan').hidden = !r.plans.low.alloc.size;
  text('alter', b.scale === 2 ? 'Change one cent' : 'Change one unit');
}
function pickFocus(q) {
  const p = Once.audit(current, q);
  report = Once.check(current, p, q);
  side = 'high';
  render();
}
async function prepareViews() {
  for (const name of ['three', 'fixed']) {
    const parts = examples[name].split(/(?=^ONCE\/1 )/m);
    for (const pair of ['12', '13', '23', '123']) {
      const raw = [...pair].map((i) => parts[Number(i) - 1]).join('');
      const book = await Once.open(raw);
      const first = book.claims.keys().next().value;
      const checked = Once.check(book, Once.audit(book, first), first);
      views.set(name + pair, { book, gap: checked.gap });
    }
  }
}
async function loadCase(name, extra = false, q = null, group = '123') {
  const turn = ++revision;
  const raw = examples[extra ? 'released' : name];
  const next = name === 'three' ? views.get((extra ? 'fixed' : 'three') + group).book : await Once.open(raw);
  if (turn !== revision) return;
  selection = group;
  const preferred = q ?? focusDefault[name];
  const target = next.claims.has(preferred) ? preferred : next.claims.keys().next().value;
  const proof = Once.audit(next, target);
  const checked = Once.check(next, proof, target);
  current = next;
  active = name;
  released = extra;
  side = 'high';
  report = checked;
  render();
}
function showProof(open) {
  $('proof').hidden = !open;
  $('proofView').setAttribute('aria-expanded', String(open));
  $('proofView').innerHTML = open ? 'Hide proof ↑' : 'Inspect proof ↓';
  if (open) $('proof').scrollIntoView({ block: 'nearest' });
}
function download(name, content) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=us-ascii' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function ledger(field) {
  $('archive').hidden = false;
  document.querySelector('main').hidden = true;
  const body = field ? '<body data-field>' : '<body>';
  fieldFrame.srcdoc = new TextDecoder()
    .decode(Uint8Array.from(atob('__LEDGER__'), (ch) => ch.charCodeAt(0)))
    .replace('<body>', body);
  $('back').focus();
}
function dialog(action) {
  mode = action;
  fileVersion++;
  const proof = mode === 'verify',
    source = mode === 'event';
  text(
    'modalName',
    source
      ? 'Base Sepolia / log 2'
      : proof
        ? 'Verify a proof'
        : mode === 'edit'
          ? 'Edit records'
          : 'Open records',
  );
  text(
    'help',
    source
      ? 'WITNESS v0.5.1 recorded one transfer on Base Sepolia. Only the credit comes from that archive. Both claims are invented.'
      : proof
        ? 'Check a proof for ' +
          report.target +
          ' against this book. To verify a different claim, select it under Focus first.'
        : 'Choose a .bundle or up to 16 .once files for one pool of funds. Shared credit IDs must agree. Each claim needs a unique ID. Files stay on this device.',
  );
  $('pick').value = '';
  $('pick').multiple = !proof;
  $('pick').accept = proof ? '.proof,.audit,.txt' : '.once,.bundle,.txt';
  $('filePick').hidden = source;
  $('syntax').hidden = proof || source;
  $('sample').hidden = source;
  text('sample', proof ? 'Use current proof' : 'Use example');
  text('prompt', proof ? 'Proof' : source ? 'Recorded event identifier' : 'Book');
  $('input').value = source
    ? `WITNESS / challenge 7742902699\nChain 84532\nLog 2\nTransaction\n${[...current.credits.keys()][0].split(':')[1]}\n\n10,000 atomic units\n0.01 test USDC`
    : mode === 'edit'
      ? (current.bundle?.text ?? current.text)
      : '';
  $('input').readOnly = source;
  text('submit', source ? 'Done' : proof ? 'Verify' : 'Calculate');
  text('feedback', '');
  $('modal').showModal();
  $('modal').scrollTop = 0;
}
$('close').onclick = () => $('modal').close();
$('modal').onclose = () => {
  fileVersion++;
};
$('pick').onchange = async () => {
  const files = [...$('pick').files],
    ticket = ++fileVersion;
  if (!files.length) return;
  $('input').value = '';
  text('feedback', '');
  try {
    if (files.length > 16 || files.reduce((s, f) => s + f.size, 0) > 1048576)
      throw Error('At most 16 files and 1 MiB in total.');
    const chunks = [];
    for (const file of files) {
      const raw = new Uint8Array(await file.arrayBuffer());
      if (raw.some((x) => x > 127 || x === 13) || raw[raw.length - 1] !== 10)
        throw Error('Choose a printable ASCII file with LF line endings.');
      const chunk = new TextDecoder().decode(raw);
      if (files.length > 1) await Once.parse(chunk);
      chunks.push(chunk);
    }
    if (ticket !== fileVersion) return;
    $('input').value = chunks.join('');
    if (files.length > 1) text('feedback', files.map((f, i) => i + 1 + ' · ' + f.name).join('   /   '));
  } catch (e) {
    if (ticket === fileVersion) text('feedback', e.message);
  }
};
$('sample').onclick = () => {
  fileVersion++;
  $('input').value = mode === 'verify' ? report.proof : examples.overlap;
  text('feedback', '');
};
$('input').oninput = () => {
  fileVersion++;
  text('feedback', '');
};
$('submit').onclick = async () => {
  if (mode === 'event') return $('modal').close();
  const ticket = ++fileVersion;
  try {
    const s = $('input').value,
      raw = s.endsWith('\n') ? s : s + '\n';
    if (mode === 'verify') {
      const v = Once.check(current, raw, report.target);
      text(
        'feedback',
        `Verified for ${v.target}. Minimum shortfall ${amount(v.gap)}. Claim shortfall ${amount(v.low)} to ${amount(v.high)}.`,
      );
    } else {
      const next = await Once.open(raw);
      if (ticket !== fileVersion) return;
      const target = next.claims.has(report?.target) ? report.target : next.claims.keys().next().value;
      const checked = Once.check(next, Once.audit(next, target), target);
      ++revision;
      current = next;
      report = checked;
      examples.custom = raw;
      active = 'custom';
      released = false;
      side = 'high';
      render();
      $('modal').close();
    }
  } catch (e) {
    text('feedback', 'Rejected. ' + e.message);
  }
};
$('back').onclick = () => {
  $('archive').hidden = true;
  document.querySelector('main').hidden = false;
  fieldFrame.removeAttribute('srcdoc');
  $('ledger').focus({ preventScroll: true });
};
$('ledger').onclick = () => ledger(false);
$('load').onclick = () => dialog('load');
$('edit').onclick = () => dialog('edit');
$('verify').onclick = () => dialog('verify');
$('focus').onchange = (ev) => pickFocus(ev.target.value);
$('first').onclick = () => {
  side = 'low';
  render();
};
$('last').onclick = () => {
  side = 'high';
  render();
};
$('saveBook').onclick = () =>
  current.bundle ? download('records.bundle', current.bundle.text) : download('book.once', current.text);
$('saveProof').onclick = () => download(current.bundle ? 'records.audit' : 'book.proof', report.proof);
$('proofView').onclick = () => showProof($('proof').hidden);
$('change').onclick = () => {
  if (active === 'three') return loadCase('three', selection === '123' ? !released : released, report.target);
  if (active === 'overlap') return loadCase(active, !released, report.target);
  if (active === 'field') return ledger(true);
  dialog(active === 'sepolia' ? 'event' : 'edit');
};
$('breakPlan').onclick = () => {
  const [pair, value] = report.plans.low.alloc.entries().next().value;
  const credit = pair.split(' ')[1];
  const extra = report.plans.low.cash.get(credit) + 1n;
  const old = 'low ' + pair + ' ' + value;
  const altered = report.proof.replace(old, 'low ' + pair + ' ' + (value + extra));
  try {
    Once.check(current, altered);
    text('reject', 'Unexpected acceptance.');
  } catch (e) {
    text(
      'reject',
      'Rejected. This plan spends more than ' + short(credit) + ' holds. The book fingerprint still matches.',
    );
  }
};
$('alter').onclick = async () => {
  const b = current,
    r = report;
  const altered = (b.bundle?.text ?? b.text).replace(
    /^(credit|claim) (\S+) (\d+)/m,
    (_, kind, k, n) =>
      kind + ' ' + k + ' ' + (BigInt(n) === 10n ** 78n - 1n ? BigInt(n) - 1n : BigInt(n) + 1n),
  );
  try {
    const other = await Once.open(altered);
    if (current !== b || r !== report) return;
    Once.check(other, r.proof);
    text('reject', 'Unexpected acceptance.');
  } catch (e) {
    if (current !== b || r !== report) return;
    text('reject', 'Rejected. ' + e.message + ' The original records are unchanged.');
  }
};
$('tabs').addEventListener('click', (ev) => {
  const tab = ev.target.closest('button[data-case]');
  if (tab && views.size === 8) loadCase(tab.dataset.case);
});
mobile.addEventListener('change', () => {
  if (report) picture();
});
$('compare').onclick = (e) => {
  const btn = e.target.closest('button');
  if (btn) loadCase('three', released, null, btn.dataset.pair);
};
prepareViews()
  .then(() => loadCase('three'))
  .catch((e) => text('error', e.message));
