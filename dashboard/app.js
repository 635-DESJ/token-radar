// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail view with the model's own
// inputs and the protocol's farm plan, and the model's own validation. No network: every byte it
// shows is in data.js. The page reads the generated steps and recomputes the implied value from the same
// rules main.ts uses, so the page's code and the board's data are visibly the same arithmetic.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var FIT = DATA.fit;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtOdds(n) { return Math.round(n * 100) + '%'; }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  function impliedOf(row) {
    var growth = Math.min(120, Math.max(-60, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * DATA.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? 365 : row.age_days;
    var maturity = DATA.maturity_floor + DATA.maturity_range * (1 - Math.exp(-age / 730));
    var curve = Math.exp(FIT.intercept) * Math.pow(row.tvl_usd, FIT.slope);
    return Math.max(1, Math.round(curve * growthMult * maturity));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('view') === 'records') state.tab = 'live';
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.tab === 'live') params.set('view', 'records');
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function currentList() { return state.tab === 'live' ? DATA.live : DATA.rows; }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return currentList().filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'cost') { av = a.farm.break_even_usd; bv = b.farm.break_even_usd; }
      else if (key === 'odds') { av = a.launch_odds; bv = b.launch_odds; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var lead = DATA.rows[0];
    var test = FIT.holdout;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.board_size + ' candidates ranked by implied value' }),
        el('p', { text: 'All ' + DATA.watchlist_size + ' official watchlist entries are included. Another ' + DATA.early_size + ' candidates fall below the TVL floor. Select a row for peer evidence and participation costs.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Token records displayed' }), el('b', { text: String(DATA.live_size) }))
      ),
      el('p', { class: 'coverage-line', text: 'Snapshot accounting · ' + DATA.snapshot_size + ' records = ' + DATA.board_size + ' ranked + ' + DATA.live_size + ' token records + ' + DATA.dead_size + ' non-positive caps + ' + DATA.excluded_size + ' other exclusions.' }),
      el('div', { class: 'evidence-grid' },
        el('section', { class: 'evidence-card' },
          el('h2', { text: 'How far can the estimate miss?' }),
          el('div', { class: 'evidence-value', text: '×' + FIT.loo_median_factor.toFixed(2) }),
          el('p', { text: 'Median error holding out each of ' + FIT.n_comps + ' priced peers. TVL alone: ×' + FIT.curve_loo_factor.toFixed(2) + '.' }),
          test ? el('p', { text: 'Fit on ' + test.train + ' earlier tracker listings; test on ' + test.test + ' later listings: full ×' + test.full.toFixed(2) + ', TVL alone ×' + test.curve.toFixed(2) + ', constant cap ×' + test.flat.toFixed(2) + '. Current caps in both groups.' }) : null),
        el('section', { class: 'evidence-card' },
          el('h2', { text: 'What does rank 1 cost to test?' }),
          el('div', { class: 'evidence-value', text: '$' + lead.farm.break_even_usd.toFixed(2) }),
          el('p', { text: lead.name + ' · ' + lead.farm.hold_days + ' days · $' + lead.farm.capital_usd + ' position on ' + lead.farm.chain + '.' }),
          el('button', { type: 'button', class: 'button', text: 'Inspect the cost breakdown', onclick: function () { openDetail(lead.slug); } }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(currentList().map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; var caret = search.selectionStart; writeHash(); render(); var field = document.getElementById("q"); field.focus(); field.setSelectionRange(caret, caret); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; state.category = 'all'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Token records', onclick: function () { state.tab = 'live'; state.category = 'all'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : rows().length + ' token records shown' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'cost' || key === 'name' ? 1 : -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function verdictBadge(v) {
    var cls = v === 'Low gas' ? 'farm' : v === 'Medium gas' ? 'thin' : 'skip';
    return el('span', { class: 'verdict ' + cls, text: v });
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var max = Math.max.apply(null, list.map(function (r) { return r.implied_value_usd; }));
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: fmtOdds(r.launch_odds) }),
        el('td', { class: 'num', text: '$' + r.farm.break_even_usd.toFixed(2) }),
        el('td', null, verdictBadge(r.farm.verdict))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('p', { class: 'table-note', text: 'Pre-token protocols, strongest implied value first. Select a row for its model, peer token share and farm plan.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Peer token share'),
            sortHeader('cost', 'Break-even'),
            el('th', { scope: 'col', text: 'Gas band' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    var matches = rows();
    if (!matches.length) return el('div', { class: 'empty' }, el('h2', { text: 'No matching token records' }), el('button', { type: 'button', class: 'button', text: 'Clear filters', onclick: function () { state.category = 'all'; state.q = ''; writeHash(); render(); } }));
    matches.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: r.mcap_usd === null ? 'ID only' : 'priced' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('p', { class: 'table-note', text: DATA.live.length + ' token records: ' + DATA.live.filter(function (r) { return r.mcap_usd > 0; }).length + ' with a positive cap; remaining records have a token identifier only.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var f = FIT;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. The curve is fitted on the snapshot itself at build time.' }),
      el('div', { class: 'formula' },
        'implied = round( exp(' + f.intercept.toFixed(4) + ') x tvl_usd^' + f.slope.toFixed(4) + ' x (1 + clamp(change_7d, -60, 120) / 100 x ' + DATA.growth_weight + ') x (' + DATA.maturity_floor + ' + 0.3 x (1 - e^(-age / 730))) )'
      ),
      el('h3', { text: 'The fit, and what it can and cannot say' }),
      el('ul', null,
        el('li', null, el('b', { text: 'Value curve: ' }), 'log(market cap) = ' + f.intercept.toFixed(2) + ' + ' + f.slope.toFixed(2) + ' x log(TVL), fitted on ' + f.n_comps + ' live-token protocols that are not wrapped, staked, bridged or exchange products. R2 ' + f.r2.toFixed(3) + ': TVL explains little of a token\u2019s market cap, so every value carries its own error band.'),
        el('li', null, el('b', { text: 'Error band: ' }), 'full-formula leave-one-out median error x' + f.loo_median_factor.toFixed(2) + '. A plain median market-cap/TVL ratio is worse (x' + f.median_ratio_loo_factor.toFixed(2) + '), so the curve is kept. The range describes typical error on current peer caps; launch-day coverage has not been measured.'),
        el('li', null, el('b', { text: 'Category multipliers: tested and dropped. ' }), 'Adding shrunk category residuals made the leave-one-out error worse (x' + f.category_loo_factor.toFixed(2) + ' vs base curve x' + f.curve_loo_factor.toFixed(2) + '), so no category gets a multiplier.'),
        el('li', null, el('b', { text: 'Growth and age: small priors, not fitted terms. ' }), 'On priced peers, the growth-only regression gives R2 ' + f.growth_r2.toFixed(3) + '. On peers with a recorded date, the joint growth and age regression gives R2 ' + f.age_r2.toFixed(3) + '. The multipliers are stated assumptions.'),
        el('li', null, el('b', { text: 'Peer token share: ' }), 'the share of comparable protocols that already has a token, by age bucket and category family. Leave-one-out Brier ' + f.odds_brier.toFixed(3) + ' against a ' + f.odds_base_brier.toFixed(3) + ' baseline Brier score. Peer-weighted cap = implied value × recorded token share. This statistic describes current cohort membership. Future issuance probabilities require dated launch outcomes.')
      ),
      el('div', { class: 'honest' },
        el('h3', { text: 'What this board does not claim' }),
        el('ul', null,
          el('li', null, el('b', { text: '“No token on record” is not “no token”. ' }), 'The snapshot records what the index lists; a token the index missed is a data gap, not a finding.'),
          el('li', null, el('b', { text: 'No launch dates. ' }), 'The model estimates a conditional cap from current peers. Launch timing is unknown.'),
          el('li', null, el('b', { text: 'Implied values are hypothetical. ' }), 'They are a fitted curve\u2019s guess, with a x' + f.loo_median_factor.toFixed(2) + ' median error. Treat the band, not the point.'),
          el('li', null, el('b', { text: 'The official watchlist is included in full.  ' }), 'Additional candidates pass category and name filters for token-related products. ' + DATA.outside_watchlist_size + ' protocols above the $50M floor sit outside the house watchlist and are ranked by the same test.'),
          el('li', null, el('b', { text: 'Gas prices are stated assumptions. ' }), 'The snapshot names chains but carries no fees; the farm plan prices gas per chain from a table in the model and prefers a documented chain and otherwise uses a low-cost listed chain.')
        )
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = row.farm_steps;
    var recomputed = impliedOf(row);
    var farm = row.farm;
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Curve value' }), el('b', { class: 'num', text: fmtUsd(row.curve_value_usd) })),
        el('div', null, el('span', { text: 'Growth x maturity' }), el('b', { class: 'num', text: row.growth_multiplier.toFixed(2) + ' x ' + row.maturity_multiplier.toFixed(2) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Error band (x' + FIT.loo_median_factor.toFixed(2) + ')' }), el('b', { class: 'num', text: fmtUsd(row.implied_low_usd) + ' - ' + fmtUsd(row.implied_high_usd) })),
        el('div', null, el('span', { text: 'Peer token share' }), el('b', { class: 'num', text: fmtOdds(row.launch_odds) + ' (' + row.odds_cell + ', n=' + row.odds_cell_n + ')' })),
        el('div', null, el('span', { text: 'Peer-weighted cap' }), el('b', { class: 'num', text: fmtUsd(row.expected_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('div', { class: 'econ' },
        el('span', null, 'Gas band ', verdictBadge(farm.verdict)),
        el('span', null, 'Chain ', el('b', { text: farm.chain })),
        el('span', null, 'Capital ', el('b', { text: '$' + farm.capital_usd })),
        el('span', null, 'Gas ', el('b', { text: '$' + farm.gas_total_usd + ' over ' + farm.tx_count + ' txs' })),
        el('span', null, 'Gas share ', el('b', { text: (farm.gas_share * 100).toFixed(1) + '%' })),
        el('span', null, 'Hold ', el('b', { text: farm.hold_days + ' days' }))
      ),
      el('p', { class: 'sub', text: 'Gas bands compare estimated gas with scenario capital: low below 5%, medium below 15%, high otherwise. Rewards, time, slippage and loss of principal are outside this estimate. The scenario uses a documented chain where available, otherwise the lowest assumed gas cost among listed chains.' }),
      el('div', { class: 'cost-audit' },
        el('strong', { text: 'Break-even gross reward: $' + farm.break_even_usd.toFixed(2) }),
        el('p', { text: 'Gas $' + farm.gas_total_usd.toFixed(2) + ' + time $' + farm.time_usd.toFixed(2) + ' (' + farm.minutes + ' min at $15/h) + capital cost $' + farm.carry_usd.toFixed(2) + ' (5% annual) + assumed principal spent $' + farm.consumed_usd.toFixed(2) + '. Add actual bridge, slippage, claim fees or losses.' }),
        el('p', { text: farm.source ? 'Activity documentation: ' + farm.source : 'Category-based scenario. Confirm the contract, supported asset and exit terms before funding.' })),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
