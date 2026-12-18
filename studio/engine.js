/* ONCE/1, offline browser implementation. Amounts remain BigInt throughout. */
const Once = (() => {
  const require = (ok, why) => {
    if (!ok) throw Error(why);
  };
  const id = (s) => /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(s);
  function number(s, zero = false) {
    if (zero && s === '0') return 0n;
    require(/^[1-9][0-9]{0,80}$/.test(s), 'Invalid atomic amount.');
    return BigInt(s);
  }
  function rows(text) {
    require(typeof text === 'string' &&
      text.length <= 1048576 &&
      text.endsWith('\n') &&
      !/[^\x20-\x7e\n]/.test(text), 'Use plain ASCII with LF line endings, up to 1 MiB.');
    return text
      .slice(0, -1)
      .split('\n')
      .map((line, i) => {
        require(line && line === line.trim() && !line.includes('  '), 'Spacing error on line ' +
          (i + 1) +
          '.');
        return line.split(' ');
      });
  }
  const sum = (seq) => {
    let n = 0n;
    for (const x of seq) n += x;
    return n;
  };
  const getSum = (map, keys) => sum([...keys].map((k) => map.get(k)));
  async function parse(text) {
    const [head, ...items] = rows(text);
    const [tag, scope, asset, precision] = head;
    require(tag === 'ONCE/1' &&
      head.length === 4 &&
      id(scope) &&
      id(asset) &&
      number(precision, true) <= 18n, 'Invalid ONCE/1 header.');
    const credits = new Map(),
      claims = new Map(),
      links = new Map();
    let edges = 0;
    for (const [kind, k, n, ...refs] of items) {
      require(k && n && id(k) && !credits.has(k) && !claims.has(k), 'Bad or repeated identifier.');
      require(n.length <= 78, 'Amount exceeds 78 digits.');
      if (kind === 'credit') {
        require(!claims.size && !refs.length, 'List credits first, without references.');
        credits.set(k, number(n));
      } else {
        require(kind === 'claim', 'Unknown entry.');
        require(new Set(refs).size === refs.length &&
          refs.every((c) => credits.has(c)), 'Missing or repeated credit reference.');
        claims.set(k, number(n));
        links.set(k, new Set(refs.sort()));
        edges += refs.length;
      }
      require(credits.size <= 256 &&
        claims.size <= 256 &&
        edges <= 8192, 'Limit of 256 credits, 256 claims and 8192 links.');
    }
    require(claims.size, 'A book needs at least one claim.');
    require(globalThis.crypto?.subtle, 'Open the downloaded file locally or use HTTPS for Web Crypto.');
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const digest = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return {
      text,
      digest,
      credits,
      claims,
      links,
      scope,
      asset,
      scale: Number(precision),
      demand: sum(claims.values()),
      supply: sum(credits.values()),
    };
  }

  // First establish the best flow on one side of the partition, then open
  // the remaining source gates. Reverse arcs allow earlier assignments to move.
  function phase(b, target, first) {
    const s = 0,
      t = 1,
      cap = b.demand + 1n,
      adj = new Map(),
      gates = new Map(),
      routes = [];
    for (const k of [s, t, ...b.claims.keys(), ...b.credits.keys()]) adj.set(k, []);
    function add(u, v, n) {
      const fw = { v, n },
        back = { v: u, n: 0n, back: fw };
      fw.back = back;
      adj.get(u).push(fw);
      adj.get(v).push(back);
      return fw;
    }
    for (const [q, n] of b.claims) {
      gates.set(q, add(s, q, (q === target) === first ? n : 0n));
      for (const c of b.links.get(q)) routes.push([q, c, add(q, c, cap)]);
    }
    for (const [c, n] of b.credits) add(c, t, n);
    function run() {
      for (;;) {
        const level = new Map([[s, 0]]),
          queue = [s],
          index = new Map();
        for (const u of queue) {
          index.set(u, 0);
          for (const a of adj.get(u))
            if (a.n && !level.has(a.v)) {
              level.set(a.v, level.get(u) + 1);
              queue.push(a.v);
            }
        }
        if (!level.has(t)) return [...b.claims.keys()].filter((q) => level.has(q));
        function send(u, n) {
          if (u === t) return n;
          const list = adj.get(u);
          for (let i = index.get(u); i < list.length; index.set(u, ++i)) {
            const a = list[i];
            if (a.n && level.get(a.v) === level.get(u) + 1) {
              const sent = send(a.v, a.n < n ? a.n : n);
              if (sent) {
                a.n -= sent;
                a.back.n += sent;
                return sent;
              }
            }
          }
          return 0n;
        }
        while (send(s, cap) > 0n) {}
      }
    }
    const before = run();
    for (const [q, n] of b.claims) if ((q === target) !== first) gates.get(q).n = n;
    const after = run();
    return {
      before,
      after,
      gap: sum([...gates.values()].map((a) => a.n)),
      miss: gates.get(target).n,
      lines: routes
        .filter(([, , a]) => a.back.n)
        .map(([q, c, a]) => [first ? 'low' : 'high', q, c, a.back.n].join(' ')),
    };
  }
  function solve(b, q) {
    require(b.claims.has(q), 'Unknown focus claim.');
    const best = phase(b, q, true),
      worst = phase(b, q, false);
    return [
      ['ONCE-PROOF/1', b.digest, q, best.gap, best.miss, worst.miss].join(' '),
      ['bound', ...best.after].join(' '),
      ['others', ...worst.before].join(' '),
      ...best.lines,
      ...worst.lines,
      '',
    ].join('\n');
  }

  // The verifier only sums integer balances and checks submitted subsets.
  function verify(b, text, expected) {
    const [hdr, cut, others, ...lines] = rows(text);
    const [tag, pin, target, d, mn, mx] = hdr;
    require(tag === 'ONCE-PROOF/1' && hdr.length === 6, 'Invalid certificate header.');
    require(pin === b.digest, 'Book fingerprint differs.');
    require(b.claims.has(target) && (expected === undefined || target === expected), 'Wrong focus claim.');
    const [gap, low, high] = [d, mn, mx].map((x) => number(x, true));
    require(low <= high && high <= gap, 'Invalid interval.');
    function checkSet(row, name, excluded) {
      require(row?.[0] === name, 'Missing ' + name + ' line.');
      const set = row.slice(1),
        nbr = new Set();
      require(new Set(set).size === set.length &&
        set.every((q) => b.claims.has(q) && q !== excluded), 'Invalid bound set.');
      for (const q of set) for (const c of b.links.get(q)) nbr.add(c);
      return getSum(b.claims, set) - getSum(b.credits, nbr);
    }
    require(checkSet(cut, 'bound') === gap, 'Shortfall bound differs.');
    require(checkSet(others, 'others', target) === gap - high, 'Upper endpoint lacks a bound.');
    const own = b.claims.get(target) - getSum(b.credits, b.links.get(target));
    require(low === (own > 0n ? own : 0n), 'Lower endpoint differs.');
    const plan = () => ({ cash: new Map(b.credits), due: new Map(b.claims), alloc: new Map() });
    const plans = { low: plan(), high: plan() };
    for (const row of lines) {
      const [side, q, c, a] = row;
      require(row.length === 4 &&
        ['low', 'high'].includes(side) &&
        b.links.get(q)?.has(c), 'Ineligible allocation.');
      const { cash, due, alloc } = plans[side],
        key = q + ' ' + c,
        n = number(a);
      require(!alloc.has(key), 'Repeated allocation.');
      alloc.set(key, n);
      cash.set(c, cash.get(c) - n);
      due.set(q, due.get(q) - n);
      require(cash.get(c) >= 0n && due.get(q) >= 0n, 'Credit reused or claim overfilled.');
    }
    for (const [side, limit] of [
      ['low', low],
      ['high', high],
    ]) {
      const p = plans[side];
      require(sum(p.due.values()) === gap && p.due.get(target) === limit, 'Allocation misses its bound.');
    }
    return { target, gap, low, high, cut: cut.slice(1), others: others.slice(1), plans, proof: text };
  }

  // A bundle is two or more complete books, concatenated in file order.
  // Use one total capacity per credit, regardless of how often it is cited.
  async function open(text) {
    require(text.length <= 1048576, 'Bundle exceeds 1 MiB.');
    const parts = text.split(/(?=^ONCE\/1 )/m, 17);
    if (parts.length === 1) return parse(text);
    require(parts.length <= 16, 'At most 16 books.');
    const books = await Promise.all(parts.map(parse)),
      owner = new Map(),
      cash = new Map(),
      first = books[0];
    const claims = [];
    for (const [i, b] of books.entries()) {
      require(first.scope === b.scope &&
        first.asset === b.asset &&
        first.scale === b.scale, 'Scope, asset or scale differs.');
      for (const [c, n] of b.credits) {
        require(!cash.has(c) || cash.get(c) === n, 'Credit amount differs.');
        cash.set(c, n);
      }
      for (const [q, n] of b.claims) {
        require(!owner.has(q), 'Repeated claim across books.');
        owner.set(q, i + 1);
        claims.push(['claim', q, n, ...b.links.get(q)].join(' '));
      }
    }
    const combined = [
      'ONCE/1 ' + first.scope + ' ' + first.asset + ' ' + first.scale,
      ...[...cash].map(([c, n]) => 'credit ' + c + ' ' + n),
      ...claims,
      '',
    ].join('\n');
    const b = await parse(combined);
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const pin = [...new Uint8Array(bytes)].map((v) => v.toString(16).padStart(2, '0')).join('');
    return { ...b, bundle: { books, owner, pin, text } };
  }

  function audit(b, q) {
    const full = solve(b, q);
    if (!b.bundle) return full;
    const { books, owner, pin } = b.bundle;
    const prefix = ['ONCE-AUDIT/1 ' + pin];
    let core = books.map((_, i) => i + 1),
      cut = full.split('\n')[1].split(' ').slice(1);
    const plans = new Map();
    if (cut.length) {
      for (const i of [...core]) {
        const rest = core.filter((j) => j !== i);
        if (!rest.length) {
          plans.set(i, []);
          break;
        }
        const subset = { ...b, claims: new Map([...b.claims].filter(([k]) => rest.includes(owner.get(k)))) };
        subset.demand = sum(subset.claims.values());
        const candidate = phase(subset, subset.claims.keys().next().value, true);
        if (candidate.gap) {
          core = rest;
          cut = candidate.after;
        } else
          plans.set(
            i,
            candidate.lines.map((s) => s.split(' ').slice(1)),
          );
      }
      prefix.push(['conflict', ...cut].join(' '));
      for (const i of core) {
        prefix.push('omit ' + i);
        for (const row of plans.get(i)) {
          if (core.includes(owner.get(row[0]))) prefix.push('pay ' + row.join(' '));
        }
      }
    } else prefix.push('conflict');
    return prefix.join('\n') + '\n' + full;
  }

  function check(b, proof, focus) {
    if (!b.bundle) return verify(b, proof, focus);
    const { owner, pin } = b.bundle;
    const boundary = proof.indexOf('\nONCE-PROOF/1 ');
    require(proof.length <= 1048576 && boundary >= 0, 'Expected a joint audit for these files.');
    const result = verify(b, proof.slice(boundary + 1), focus);
    const [header, subset, ...rest] = rows(proof.slice(0, boundary + 1));
    require(header.join(' ') === 'ONCE-AUDIT/1 ' + pin, 'Bundle fingerprint differs.');
    require(subset?.[0] === 'conflict', 'Missing conflict line.');
    const ids = subset.slice(1),
      nbr = new Set();
    require(new Set(ids).size === ids.length && ids.every((q) => owner.has(q)), 'Invalid conflict set.');
    for (const q of ids) for (const c of b.links.get(q)) nbr.add(c);
    const core = [...new Set(ids.map((q) => owner.get(q)))].sort((a, b) => a - b);
    const deficit = getSum(b.claims, ids) - getSum(b.credits, nbr);
    require(result.gap ? deficit > 0n : !core.length, 'Missing or spurious conflict.');
    let idx = 0;
    for (const i of core) {
      require(rest[idx++]?.join(' ') === 'omit ' + i, 'Missing or misplaced omission.');
      const due = new Map([...b.claims].filter(([q]) => core.includes(owner.get(q)) && owner.get(q) !== i));
      const cash = new Map(b.credits),
        seen = new Set();
      while (rest[idx]?.[0] === 'pay') {
        const row = rest[idx++],
          [, q, c, value] = row,
          key = q + ' ' + c;
        require(row.length === 4 &&
          due.has(q) &&
          b.links.get(q).has(c) &&
          !seen.has(key), 'Invalid omission allocation.');
        seen.add(key);
        const n = number(value);
        cash.set(c, cash.get(c) - n);
        due.set(q, due.get(q) - n);
        require(cash.get(c) >= 0n && due.get(q) >= 0n, 'Omission overspends.');
      }
      require(sum(due.values()) === 0n, 'Omission leaves unpaid claims.');
    }
    require(idx === rest.length, 'Unexpected audit rows.');
    return { ...result, core, proof };
  }
  return { parse, solve, verify, getSum, open, audit, check };
})();
if (typeof module !== 'undefined') module.exports = Once;
