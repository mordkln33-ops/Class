/* ============================================================
   Trig practice: the drawing
   Draws the `fig` of a question, on the screen or on paper. The
   labels, angle marks, right-angle squares and text measuring are
   the explorer's own (TrigExplorer.lend).

   A look says what the class may see right now:
     hl      sides and corners to make heavy: ['BC', 'A']
     roles   { BC: 'opp' }: sides that have their color
     names   sides that also say "opposite", "adjacent" or "hypotenuse"
     labels  { BC: '≈ 6.9' }: text that replaces what is printed
     angles  { A: '≈ 36.9°' }
     add     parts of fig.hidden that are out in the open
     picked  sides a student has pressed
     after   the triangle has changed (fig.after): solid now, dashed how it was
   Without a look every side is the same plain line: the drawing
   never gives away what the question asks.
   ============================================================ */
'use strict';

(function () {
  const X = window.TrigExplorer, ROLE = { opp: 'opposite', adj: 'adjacent', hyp: 'hypotenuse' };
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const FAR = 100000;      // labels are placed on an endless sheet first; then the whole thing is moved into view

  /** The points, mirrored and turned. y goes up. */
  function turned(fig, pts = fig.pts) {
    const { turn, flip } = fig.view, c = Math.cos(rad(turn)), s = Math.sin(rad(turn));
    return Object.fromEntries(Object.entries(pts).map(([k, [x, y]]) => { const m = flip ? -x : x; return [k, { x: m * c - y * s, y: m * s + y * c }]; }));
  }

  const mid = list => ({ x: list.reduce((t, p) => t + p.x, 0) / list.length, y: list.reduce((t, p) => t + p.y, 0) / list.length });
  const f1 = v => v.toFixed(1);

  /** The question's drawing, or the same one after its change. */
  const current = (fig, look) => (look.after && fig.after ? { ...fig, was: fig.pts, pts: fig.after.pts, labels: { ...fig.labels, ...fig.after.labels }, angles: fig.angles.map(a => ({ ...a, text: (fig.after.angles || {})[a.at] || a.text })) } : fig);

  /** One drawing at u pixels for a unit. Gives the svg, the box around everything, and how much had to be covered. */
  function sheet(e, asked, look, fs, u) {
    const fig = current(asked, look), place = pts => Object.fromEntries(Object.entries(turned(fig, pts)).map(([k, p]) => [k, { x: FAR / 2 + p.x * u, y: FAR / 2 - p.y * u }])), P = place(fig.pts);
    const back = [], lines = [], front = [], text = [], boxes = [], hidden = fig.hidden || {}, open = k => !(k in hidden) || (look.add || []).includes(k);
    const sides = fig.sides.filter(open), hl = look.hl || [], seg = k => [P[k[0]], P[k[1]]], heart = mid([...fig.fill].map(k => P[k]));
    let cost = 0;
    const keep = b => { boxes.push(b); return b; };

    if (fig.ground) back.push(scene(e, fig, P, fs, boxes));
    if (fig.was) {
      const Q = place(fig.was), old = [...fig.fill].map(k => Q[k]);
      back.push(`<path class="ghost" d="${e.path(old, true)}"/>`);
      old.forEach((p, i) => { const q = old[(i + 1) % old.length]; e.wall(p, q); boxes.push(e.box(p.x, p.y, 2, 2)); });
    }
    back.push(`<path class="tri" d="${e.path([...fig.fill].map(k => P[k]), true)}"/>`);
    const thin = (fig.thin || []).filter(open);
    thin.forEach(k => { lines.push(e.line(`thin${hl.includes(k) ? ' is-main' : ''}`, ...seg(k))); e.wall(...seg(k)); });

    /* the number of an angle goes inside it, short of the other side */
    const dir = (V, Q) => deg(Math.atan2(V.y - Q.y, Q.x - V.x));
    fig.angles.forEach(a => {
      const V = P[a.at], arms = (a.arms || [...fig.fill].filter(k => k !== a.at)).map(k => P[k]);
      let a1 = dir(V, arms[0]), a2 = dir(V, arms[1]);
      if (((a2 - a1) % 360 + 360) % 360 > 180) [a1, a2] = [a2, a1];
      a2 = a1 + ((a2 - a1) % 360 + 360) % 360;
      const label = (look.angles || {})[a.at] || a.text, out = rad((a1 + a2) / 2 + 180);
      const spare = [0, 40, -40, 75, -75].map(d => [1.5 * Math.cos(out + rad(d)), -1.1 * Math.sin(out + rad(d))]);
      const m = e.angleMark(V, a1, a2, label, '', arms, spare, a.on ? 'is-on' : 'is-off');
      back.push(hl.includes(a.at) ? m.arc.replace(/class="arc/g, 'class="is-hl arc') : m.arc);
      text.push(m.label);
    });

    sides.forEach(k => e.wall(...seg(k)));
    (fig.right || []).filter(open).forEach(k => front.push(e.square(P[k[0]], P[k[1]], P[k[2]]).replace('class="', `class="${hl.includes(k[0]) ? 'is-hl ' : ''}`)));

    const role = k => (look.roles || {})[k];
    sides.forEach(k => {
      const cls = ['side', role(k) ? 'c-' + role(k) : '', (fig.quiet || []).includes(k) ? 'is-quiet' : '', hl.includes(k) ? 'is-main' : '', (look.picked || []).includes(k) ? 'is-picked' : ''].filter(Boolean).join(' ');
      lines.push(e.line(cls, ...seg(k)));
    });
    [...sides, ...thin].forEach(k => seg(k).forEach(p => boxes.push(e.box(p.x, p.y, 2, 2))));

    /* a label sits level, beside its side, on the side's outside */
    [...sides, ...thin].forEach(k => {
      const value = (look.labels || {})[k] || fig.labels[k], name = (look.names || []).includes(k) && role(k) ? ROLE[role(k)] : '';
      const rows = [name, value].filter(Boolean);
      if (!rows.length) return;
      const [A, B] = seg(k), L = Math.hypot(B.x - A.x, B.y - A.y) || 1, w = Math.max(...rows.map(t => e.textWidth(t))) + 0.14 * fs, h = rows.length * e.LINE * fs * 0.94;
      let n = { x: -(B.y - A.y) / L, y: (B.x - A.x) / L };
      const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, inward = (heart.x - M.x) * n.x + (heart.y - M.y) * n.y;
      if (inward > 0) n = { x: -n.x, y: -n.y };
      const solid = k === fig.ground || (fig.wall && [...fig.wall].every(p => k.includes(p))) ? 0.42 : 0;       // beyond the short lines of a wall
      const at = (t, far, s = 1) => { const gap = s > 0 ? far + solid : far, d = Math.abs(n.x) * w / 2 + Math.abs(n.y) * h / 2 + gap * fs + 2; return e.box(A.x + (B.x - A.x) * t + s * n.x * d, A.y + (B.y - A.y) * t + s * n.y * d, w, h); };
      const along = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82], both = Math.abs(inward) < 1 || (fig.inside || []).includes(k);
      const places = [0.24, 0.45, 0.8, 1.3].flatMap(gap => along.flatMap(t => (both ? [at(t, gap), at(t, gap, -1)] : [at(t, gap)])));
      const b = keep(e.put(places));
      cost += e.last() < 1 ? 0 : 5 + e.last();
      text.push(e.textAt(b, rows, `side-name${role(k) ? ' c-' + role(k) : ''}`));
    });

    /* letters last: they are small and fit anywhere around their corner */
    [...(fig.letters === undefined ? Object.keys(P) : fig.letters)].filter(open).forEach(k => {
      const near = [...fig.sides, ...(fig.thin || [])].filter(s => s.includes(k)).map(s => P[s.replace(k, '')]).filter(Boolean);
      const away = near.reduce((t, q) => { const L = Math.hypot(q.x - P[k].x, q.y - P[k].y) || 1; return { x: t.x - (q.x - P[k].x) / L, y: t.y - (q.y - P[k].y) / L }; }, { x: 0, y: 0 });
      const base = Math.hypot(away.x, away.y) > 0.1 ? Math.atan2(away.y, away.x) : Math.PI / 2, w = e.textWidth(k);
      const b = keep(e.put([0.72, 0.95, 1.25].flatMap(r => [0, 25, -25, 50, -50, 80, -80, 110, -110, 140, -140].map(d => e.box(P[k].x + Math.cos(base + rad(d)) * r * fs, P[k].y + Math.sin(base + rad(d)) * r * fs, w, 0.96 * fs)))));
      cost += e.last() < 1 ? 0 : 3 + e.last();
      text.push(e.textAt(b, [k], `letter${hl.includes(k) ? ' is-hl' : ''}`));
    });

    const dots = Object.keys(P).filter(k => open(k) && !(fig.plain || []).includes(k)).map(k => `<circle class="dot" cx="${f1(P[k].x)}" cy="${f1(P[k].y)}" r="${f1(0.12 * fs)}"/>`).join('');
    boxes.push(...e.labels());
    const xs = boxes.flatMap(b => [b.cx - b.hw, b.cx + b.hw]), ys = boxes.flatMap(b => [b.cy - b.hh, b.cy + b.hh]);
    return { svg: back.join('') + lines.join('') + front.join('') + dots + text.join(''), x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), cost, segs: Object.fromEntries(sides.map(k => [k, seg(k)])) };
  }

  /** What stands around a word problem: level ground, a wall. Short slanted lines are the solid side of each. */
  function scene(e, fig, P, fs, boxes) {
    const more = 0.9 * fs, deep = 0.42 * fs, gap = 0.55 * fs, out = [];
    /* from a to b, with the solid side towards `side` */
    const solid = (a, b, side) => {
      const L = Math.hypot(b.x - a.x, b.y - a.y), d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
      out.push(e.line('scene', a, b));
      for (let t = gap / 2; t < L; t += gap) out.push(e.line('scene is-hatch', { x: a.x + d.x * t, y: a.y + d.y * t }, { x: a.x + d.x * (t - deep * 0.7) + side.x * deep, y: a.y + d.y * (t - deep * 0.7) + side.y * deep }));
      [a, b].forEach(p => { boxes.push(e.box(p.x, p.y, 1, 1)); boxes.push(e.box(p.x + side.x * deep, p.y + side.y * deep, 1, 1)); });
      e.wall({ x: a.x + side.x * deep / 2, y: a.y + side.y * deep / 2 }, { x: b.x + side.x * deep / 2, y: b.y + side.y * deep / 2 });
    };
    const [a, b] = [P[fig.ground[0]], P[fig.ground[1]]], way = Math.sign(b.x - a.x);
    solid({ x: a.x - way * more, y: a.y }, { x: b.x + way * more, y: b.y }, { x: 0, y: 1 });
    if (fig.wall) { const [foot, top] = [P[fig.wall[0]], P[fig.wall[1]]]; solid(foot, { x: top.x, y: top.y - more }, { x: way, y: 0 }); }
    return out.join('');
  }

  /**
   * The biggest scale at which every look fits, and one place for all of them: nothing jumps when a step is revealed.
   * size: { W, H, fs }
   */
  function plan(fig, looks, size) {
    const { W, H, fs } = size, pts = [...Object.values(turned(fig)), ...(fig.after ? Object.values(turned(fig, fig.after.pts)) : [])], pad = 0.35 * fs;
    const w = Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)), h = Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y));
    const most = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h);
    let best = null;
    for (let k = 0.97; k > 0.25; k *= 0.93) {
      const all = looks.map(look => X.lend({ W: FAR, H: FAR, fs }, e => sheet(e, fig, look, fs, most * k)));
      const x0 = Math.min(...all.map(s => s.x0)), x1 = Math.max(...all.map(s => s.x1)), y0 = Math.min(...all.map(s => s.y0)), y1 = Math.max(...all.map(s => s.y1));
      const over = Math.max(0, x1 - x0 - W + 2 * pad) + Math.max(0, y1 - y0 - H + 2 * pad), cost = 10 * over + Math.max(...all.map(s => s.cost));
      if (!best || cost < best.cost - 0.5) best = { u: most * k, dx: (W - x0 - x1) / 2, dy: (H - y0 - y1) / 2, cost, over };
      if (best.cost < 1) break;
    }
    return best;
  }

  /** The inside of the svg, and where each side is, for a finger. */
  function draw(fig, look, size, at) {
    const s = X.lend({ W: FAR, H: FAR, fs: size.fs }, e => sheet(e, fig, look, size.fs, at.u));
    const move = p => ({ x: p.x + at.dx, y: p.y + at.dy });
    return { svg: `<g transform="translate(${f1(at.dx)} ${f1(at.dy)})">${s.svg}</g>`, segs: Object.fromEntries(Object.entries(s.segs).map(([k, [a, b]]) => [k, [move(a), move(b)]])), cost: s.cost };
  }

  window.TrigFigure = { plan, draw };
})();
