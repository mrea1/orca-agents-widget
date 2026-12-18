// Orca agents on each machine: who needs you, who works, and how many PRs each machine sent to review and merged today. Each machine serves its own status inside the tailnet.
const VERSION = "0.0.2";   // shown in the widget; each change is a release
const MACHINES = [
  { name: "Dox laptop", short: "Dox", url: "https://matts-macbook-pro-2.tail292421.ts.net/orca-agents", logo: "https://icons.duckduckgo.com/ip3/doximity.com.ico" },
  { name: "Radar laptop", short: "Radar", url: "https://matts-macbook-pro-16-inch-m5-pro.tail292421.ts.net/orca-agents", logo: "https://icons.duckduckgo.com/ip3/goradar.com.ico" },
  { name: "Beelink", short: "Beelink", url: "https://beelink-1.tail292421.ts.net/orca-agents", icon: "desktop-tower" },
];   // each machine's company icon, as the site serves it, or an icon
const EVERY = 5, STEP = 10, STALE = 35 * 60000, KEEP = 24 * 3600000, TITLE = 50, MOST = Math.floor(20 / MACHINES.length);   // the script sends the urgent ones first
// The status script's PR counts for today, under any of these keys: a number, or a list of PRs
const REVIEW = ["today.review", "today.inReview", "today.sentToReview", "prs.review", "prsToday.review", "reviewToday"];
const MERGED = ["today.merged", "prs.merged", "prsToday.merged", "mergedToday"];
// from start.js, as it is
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;                                           // month: 1 to 12. dayAt(2026, 11, 31) is Dec 1
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };   // each format is made 1 time: to make one is slow
const dayOf = (when, zone) => {   // NaN when there is no date: null, "", a text that is no date. Guard it, and show a dash
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;   // a day already
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};   // 1e9 to 4e9 are the seconds of 2001 to 2096. As ms they would be 5 weeks of 1970
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));   // the weekday and the date from 1 number: "Sat, Nov 14"
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

// A white card by day, near black by night. Color only says the state.
const GROUND = { light: "#FFFFFF", dark: "#121316" }, WELL = { light: "#F2F3F6", dark: "#202227" }, INK = { light: "#14161A", dark: "#F4F5F7" }, GRAY = { light: "#626873", dark: "#A0A6B1" };
const ORANGE = { light: "#C2410C", dark: "#FF9F4A" }, BLUE = { light: "#2459E0", dark: "#78A9FF" }, GREEN = { light: "#1B7F46", dark: "#58CF8C" }, RED = { light: "#C81E3A", dark: "#FF7D8A" };
const LEFT = { textAlign: "leading", maxWidth: "infinity", frameAlign: "leading" };
const t = (text, font, weight, o = {}) => Text(String(text), { font, weight, color: INK, lineLimit: 1, ...o }), second = (text, font = 13, o = {}) => t(text, font, "regular", { color: GRAY, ...o });
const ORDER = ["needs", "failed", "working"], KINDS = [...ORDER, "done"];   // done workspaces show in the list, but are not counted
const LOOK = {
  needs: { word: "Needs you", icon: "hand-palm", color: ORANGE }, failed: { word: "Failed", icon: "x", color: RED },
  working: { word: "Working", icon: "circle-notch", color: BLUE }, done: { word: "Done", icon: "check", color: GREEN }, away: { word: "Away", icon: "cloud-slash", color: GRAY },
};
const str = v => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
// A short name in whole words. Orca's own title can be the cut-off start of a prompt: then the worktree says more.
const nameOf = a => {
  const tree = str(a.worktree), title = str(a.title), cut = /(…|\.{3})$/.test(title);
  let s = title && !(cut && tree && !/^(master|main|primary|develop)$/i.test(tree)) ? title : tree || title;
  s = s.replace(/https?:\S*/g, "").replace(/(…|\.{3})$/, "").trim();
  if (cut && /[.?!] /.test(s)) s = s.slice(0, s.search(/[.?!] /) + 1);
  if (s.length > TITLE) { const part = s.slice(0, TITLE + 1), at = Math.max(part.lastIndexOf(" "), part.lastIndexOf("-"), part.lastIndexOf("/")); s = s.slice(0, at > 12 ? at : TITLE); }
  return s.replace(/(\s+(a|an|the|to|of|for|in|on|and|or|with|from|by|is))+$/i, "").replace(/[\s,;:(\-\/]+$/, "") || str(a.repo).slice(0, TITLE) || "Agent";
};
// The agent's pull request, under whichever key the status script sends it, cut to the PR's own address
const prOf = a => {
  const p = a.pr ?? a.pullRequest ?? a.pull_request;
  for (const u of [p?.url, p?.html_url, p?.htmlUrl, p, a.prUrl, a.pr_url, a.prURL]) {
    const m = typeof u === "string" && u.trim().match(/^https:\/\/github\.com\/[\w.\-]+\/[\w.\-]+\/pull\/\d+/);
    if (m) return m[0];
  }
  return "";
};
const prNum = a => (a.pr ? " · #" + a.pr.split("/").pop() : "");
const count = (d, paths) => {
  for (const p of paths) { const v = p.split(".").reduce((o, k) => (o == null ? undefined : o[k]), d);
    if (Array.isArray(v)) return v.length;
    if (typeof v === "number" && isFinite(v)) return Math.max(0, Math.round(v)); }
  return null;
};
const reasonOf = e => (e === "not_allowed" ? "Not allowed" : e === "orca_not_running" ? "Orca is closed" : "Orca not answering");
const readMachine = async m => {
  try {
    const r = await fetch(m.url);
    if (!r.ok) return { why: "Not sharing", agents: [] };
    const d = await r.json();
    if (!d || !d.ok || !Array.isArray(d.agents)) return { why: reasonOf(d && d.error), agents: [] };
    return { why: "", review: count(d, REVIEW), merged: count(d, MERGED), agents: d.agents.filter(a => a && KINDS.includes(a.group)).slice(0, MOST).map((a, i) => ({
      id: str(a.id) || String(i), group: a.group, name: nameOf(a), repo: str(a.repo).slice(0, 30), since: Number(a.since) || 0,
      pr: prOf(a) })) };
  } catch (e) { return { why: "Not reachable", agents: [] }; }   // asleep, off, or no Tailscale
};
const time = (ctx, at) => {
  const day = dayOf(at, ctx.timeZone), ago = dayOf(ctx.now, ctx.timeZone) - day;
  return ago <= 0 ? formatOf(ctx.locale, { timeZone: ctx.timeZone, hour: "numeric", minute: "2-digit", hour12: ctx.units?.hours !== 24 }).format(new Date(at))
    : sayDay(day, ctx.locale, ago < 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
};
const lasted = ms => { const m = Math.max(0, Math.floor(ms / 60000)), h = Math.floor(m / 60); return m < 1 ? "now" : h < 1 ? m + "m" : h < 10 ? h + "h " + (m % 60 ? m % 60 + "m" : "") : h < 48 ? h + "h" : Math.floor(h / 24) + "d"; };
// What to show now: the recent workspaces, active or done in the last day. Those that need you first, then the newest. And each machine's PRs of today.
const newest = (a, b) => (b.group === "needs") - (a.group === "needs") || b.since - a.since;
const view = ctx => {
  const today = dayOf(ctx.now, ctx.timeZone);
  const lanes = MACHINES.map((m, i) => { const r = ctx.state.machines[i] || { why: "", agents: [] }, ok = r.prDay === today;
    return { ...m, why: r.why, ok, review: ok ? r.review ?? 0 : null, merged: ok ? r.merged ?? 0 : null, noCounts: r.prDay === -1,
      agents: r.agents.filter(a => a.group === "needs" || a.group === "working" || ctx.now - a.since < KEEP).sort(newest) }; });
  const all = lanes.flatMap(l => l.agents.map(a => ({ ...a, machine: l }))).sort(newest), live = all.filter(a => a.group !== "done");
  const n = g => all.filter(a => a.group === g).length, away = lanes.filter(l => l.why);
  const needs = n("needs"), failed = n("failed"), working = n("working");
  const head = needs ? needs + (needs === 1 ? " needs you" : " need you") : failed ? failed + " failed" : working ? working + " working" : !ctx.state.at ? "Opening" : away.length === MACHINES.length ? "No reports" : "All quiet";
  const rest = [needs && failed ? failed + " failed" : "", (needs || failed) && working ? working + " working" : ""].filter(Boolean).join(", ");
  return { lanes, all, live, away, needs, failed, working, head, rest, old: ctx.state.at && ctx.now - ctx.state.at > STALE };
};

widget = {
  layout: 2,
  initialState: { machines: [], at: 0 },
  refreshMinutes: EVERY,
  async load(ctx) {
    const today = dayOf(ctx.now, ctx.timeZone), before = ctx.state.machines;
    ctx.state.machines = (await Promise.all(MACHINES.map(readMachine))).map((r, i) => { const o = before[i] || {};
      if (r.review != null || r.merged != null) return { ...r, prDay: today };
      if (r.why && o.prDay === today) return { ...r, review: o.review, merged: o.merged, prDay: today };   // away now: keep what it said today
      return { ...r, prDay: r.why ? 0 : -1 }; });   // -1: it answers, but sends no PR counts
    ctx.state.at = ctx.now;
  },
  timeline(ctx) { return [...(ctx.state.at ? [{ at: ctx.state.at + STALE + 1000, state: {} }] : []), ...Array.from({ length: 9 }, (_, i) => ({ at: ctx.now + (i + 1) * STEP * 60000, state: {} })), ...midnights(ctx.now, 2)].filter(e => e.at > ctx.now).sort((a, b) => a.at - b.at); },
  relevantNow(ctx) { const v = view(ctx); return v.needs > 0 && !v.old; },
  leftOut: { small: ["refresh"] },
  actions: { async refresh(ctx) { await widget.load(ctx); } },

  render(ctx) {
    const f = ctx.family, W = ctx.width, H = ctx.height, small = f === "small", medium = f === "medium", wide = f === "extraWide", xl = f === "extraLarge", v = view(ctx);
    const gone = v.away.map(l => ({ id: l.name, group: "away", name: l.name, why: l.why, machine: l })), rows = v.all.length ? [...v.all, ...gone] : [];
    const quiet = !ctx.state.at ? "One moment" : v.away.length === MACHINES.length ? "Check Tailscale" : v.away.length ? v.away.map(l => l.short).join(" and ") + " away" : "No agents running";
    const top = v.needs ? "needs" : v.failed ? "failed" : v.working ? "working" : "", number = top ? v[top] : 0;
    const rest = v.rest || quiet;
    const base = { align: "leading", spacing: 0, padding: 4, ...FULL, containerBackground: { linear: [GROUND, GROUND] }, tint: BLUE, color: INK, lineGap: 2 };
    const again = (o = {}) => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: "trailing", ...o }));
    const age = (font, o = {}) => HStack({ spacing: 4, height: 20, ...LEFT, ...o }, second("Last seen", font, { fixedSize: true }), Text({ date: ctx.state.at, style: "relative" }, { font, color: GRAY, lineLimit: 1 }));

    // The motif: a ring with 1 segment for each agent, in the color of its state.
    const ring = (d, line, font) => {
      const groups = ORDER.filter(g => v[g]), each = d > 60 && v.live.length <= 16, n = v.live.length, gap = (each ? n : groups.length) > 1 ? (line * 1.75) / (Math.PI * (d - line)) : 0;
      let at = 0;
      const parts = each ? v.live.map((a, i) => ({ group: a.group, from: i / n, to: (i + 1) / n })) : groups.map(group => ({ group, from: at, to: (at += v[group] / n) }));
      return ZStack({ width: d, height: d, label: v.head + (v.rest ? ", " + v.rest : "") }, n ? parts.map(a => Circle({ trim: [a.from + gap / 2, Math.max(a.from + gap / 2 + 0.01, a.to - gap / 2)], stroke: LOOK[a.group].color, lineWidth: line, lineCap: "round", rotation: -90, width: d - line, height: d - line, opacity: v.old ? 0.4 : 1, accentable: a.group === "needs" }))
        : Circle({ stroke: WELL, lineWidth: line, width: d - line, height: d - line }),
        !font ? null : number ? t(d > 60 ? v.live.length : number, font, "bold", { color: d > 60 ? INK : LOOK[top].color, contentTransition: "numericText" }) : Icon(v.away.length === MACHINES.length ? "cloud-slash" : "moon", { font: d < 80 ? 17 : 34, style: "fill", color: GRAY, label: quiet }));
    };
    const busy = l => l.agents.find(a => a.group !== "done");
    const open = (a, kid) => (a.pr ? Link(a.pr, kid) : kid), live = a => a.group === "needs" || a.group === "working";
    // The company icon of the machine, with a dot in the color of its state.
    const logo = (l, d, dim) => l.logo ? Image(l.logo, { mode: "fit", width: d, height: d, cornerRadius: d / 4, background: WELL, opacity: dim ? 0.4 : 1, label: l.short })
      : ZStack({ width: d, height: d, cornerRadius: d / 4, background: WELL, opacity: dim ? 0.4 : 1, label: l.short }, Icon(l.icon, { font: d >= 26 ? 17 : 13, color: INK }));
    const dot = (g, d) => ZStack({ hidden: !g, label: g ? LOOK[g].word : "" }, Circle({ fill: GROUND, width: d + 4, height: d + 4 }), Circle({ fill: g ? LOOK[g].color : GRAY, width: d, height: d, accentable: g === "needs" }));
    const tile = a => ZStack({ align: "bottomTrailing", width: 36, height: 36 }, ZStack({ width: 36, height: 36, frameAlign: "topLeading" }, logo(a.machine, 32, a.group === "away")), dot(a.group, 10));
    const mark = (l, d) => ZStack({ align: "bottomTrailing", width: d + 4, height: d + 4 }, ZStack({ width: d + 4, height: d + 4, frameAlign: "topLeading" }, logo(l, d, !!l.why)), dot(l.why ? "away" : busy(l)?.group, 8));
    const since = a => (a.why || !a.since ? "" : live(a) ? lasted(ctx.now - a.since) : time(ctx, a.since));
    const long = v.all.some(a => a.name.length > 36);
    const when = a => since(a) ? t(since(a), 13, "semibold", { color: live(a) ? LOOK[a.group].color : GRAY, fixedSize: true }) : null;
    // tight: the name on 2 lines and its time, with no second line
    const row = (w, h, compact) => a => open(a, HStack({ spacing: 12, height: h, width: w }, tile(a), compact === "tight" ? HStack({ spacing: 8, ...LEFT }, t(a.name, 13, "semibold", { privacy: !a.why, lineLimit: 2, ...LEFT }), a.why ? second(a.why, 13, { fixedSize: true }) : when(a)) : VStack({ align: "leading", spacing: 4, ...LEFT },
      t(a.name, 13, "semibold", { privacy: !a.why, lineLimit: long || compact ? 2 : 1, ...LEFT }), compact ? null : HStack({ spacing: 8, ...LEFT }, second(a.why || LOOK[a.group].word + " · " + a.machine.name + prNum(a), 13, LEFT), since(a) ? t(since(a), 13, "semibold", { color: live(a) ? LOOK[a.group].color : GRAY, fixedSize: true }) : null))));
    const fit = (room, least) => room / Math.max(1, Math.floor(room / least));

    // The tally of today, as in small: each machine's icon, then PRs sent to review and PRs merged. A machine at 0 shows its zeros in orange.
    const num = (l, n, w, font, label) => t(n == null ? "–" : n, font, "bold", { width: w, textAlign: "center", monospacedDigit: true, contentTransition: "numericText", minScale: 0.6, label: l.short + ", " + label + ", " + (n == null ? "not known" : n),
      color: n == null ? GRAY : l.review + l.merged === 0 ? ORANGE : INK });
    const heads = w => [Icon("git-pull-request", { font: 17, color: GRAY, width: w, label: "Sent to review" }), Icon("git-merge", { font: 17, color: GRAY, width: w, label: "Merged" })];
    const ver = () => second("v" + VERSION, 13, { minScale: 0.7, ...LEFT });
    const half = (l, w, i) => { const c = Math.min(44, Math.floor((w - 30) / 2)), font = c >= 40 ? 28 : 24;
      return VStack({ spacing: 0, width: w }, HStack({ spacing: 0, height: 24 }, i === 0 ? ver() : Spacer({ minLength: 0 }), heads(c)),
        HStack({ spacing: 0, height: 40 }, HStack({ ...LEFT }, mark(l, c >= 40 ? 28 : 24)), num(l, l.review, c, font, "sent to review"), num(l, l.merged, c, font, "merged"))); };
    const gapX = MACHINES.length > 2 ? 12 : 24;
    const strip = w => HStack({ spacing: gapX, height: 64, width: w }, v.lanes.map((l, i) => half(l, (w - gapX * (MACHINES.length - 1)) / MACHINES.length, i)));
    const many = MACHINES.length > 2;

    if (small) {
      const h = (H - 40 - 24 - 4 * MACHINES.length) / MACHINES.length;
      return VStack({ ...base, spacing: 4 }, HStack({ spacing: 0, height: 24 }, ver(), many ? second("PRs today", 13, { fixedSize: true }) : Group(Icon("git-pull-request", { font: 17, color: GRAY, width: 42, label: "Sent to review" }), Icon("git-merge", { font: 17, color: GRAY, width: 42, label: "Merged" }))),
        v.lanes.map(l => HStack({ spacing: 0, height: h }, HStack({ ...LEFT }, logo(l, many ? 22 : 28, !!l.why)), many ? num(l, l.review == null ? null : l.review + l.merged, 64, 20, "PRs sent to review and merged")   // 3 machines: 1 sum each
          : Group(num(l, l.review, 42, 28, "sent to review"), num(l, l.merged, 42, 28, "merged")))));
    }
    const title = (font, o = {}) => t(v.old ? "Not up to date" : v.head, font, "bold", { contentTransition: "numericText", ...LEFT, ...o });
    const hero = (d, w) => HStack({ spacing: 16, height: d, width: w }, ring(d, d > 100 ? 12 : 10, d > 100 ? 48 : 34), VStack({ align: "leading", spacing: 2, ...LEFT }, second("Orca agents", 15, LEFT), title(28, { minScale: 0.7 }), v.old ? age(15) : second(rest, 15, { minScale: 0.8, ...LEFT })));
    const empty = () => VStack({ spacing: 12, ...FULL }, Icon("robot", { font: 48, style: "duotone", color: INK, fill: BLUE, label: quiet }), second(quiet, 15));
    const agents = (w, room, least, head, side, compact) => List({ id: "agents", spacing: 0 }, Header({ height: 32, padding: { trailing: side ? 32 : 0 } }, head ? ring(24, 4, 0) : null, t(head ? (v.old ? "Not up to date" : v.head) : "Recent", 17, "semibold", { minScale: 0.8, ...LEFT })), rows.map(row(w, fit(room, least), compact)));
    if (wide) { const w = (W - 72) / 2;
      return HStack({ ...base, align: "top", spacing: 32 }, VStack({ align: "leading", spacing: 0, width: w, maxHeight: "infinity" }, hero(124, w), Spacer(), strip(w)),
        ZStack({ align: "topTrailing", ...FULL }, rows.length ? agents(w, H - 72, long ? 62 : 52, false, true) : empty(), again())); }
    if (medium) { const side = 88;
      const mini = VStack({ spacing: 0, width: side }, HStack({ spacing: 0, height: 32 }, ver(), heads(28)),
        v.lanes.map(l => HStack({ spacing: 0, height: (H - 40 - 32) / MACHINES.length }, HStack({ ...LEFT }, mark(l, many ? 20 : 22)), num(l, l.review, 28, many ? 20 : 24, "sent to review"), num(l, l.merged, 28, many ? 20 : 24, "merged"))));
      return HStack({ ...base, align: "top", spacing: 12 }, mini, ZStack({ align: "topTrailing", ...FULL }, rows.length ? agents(W - 40 - side - 12, H - 40 - 32, 44, false, true, true) : empty(), again())); }
    const list = (room, head, mode) => ZStack({ align: "topTrailing", ...FULL }, rows.length ? agents(W - 40, room, mode ? 44 : long ? 56 : 44, head, true, mode) : empty(), again());
    if (xl) return VStack(base, hero(84, W - 40), VStack({ height: 12 }), strip(W - 40), VStack({ height: 12 }), list(H - 40 - 84 - 12 - 64 - 12 - 32, false));
    return VStack(base, strip(W - 40), VStack({ height: 12 }), list(H - 40 - 64 - 12 - 32, true, many ? "tight" : ""));
  },

  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const v = view(ctx), n = v.needs || v.failed || v.working;
      return n ? VStack({ spacing: 0 }, Text(n, { font: 20, weight: "semibold" }), Text(v.needs ? "wait" : v.failed ? "failed" : "busy", { font: 13 })) : Icon("robot", { font: 28, label: v.head }); },
    rectangular: ctx => { const v = view(ctx); return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text(v.needs || v.failed || v.working ? v.head : "Orca agents", { font: 15, weight: "semibold", lineLimit: 1 }),
      Text(v.all.length ? v.all[0].name : v.head, { font: 15, lineLimit: 1, minScale: 0.6, privacy: v.all.length > 0 }),
      v.old ? Text({ date: ctx.state.at, style: "relative" }, { font: 15, lineLimit: 1 }) : v.all.length ? Text(v.all[0].machine.name, { font: 15, lineLimit: 1 }) : null); },
    inline: ctx => { const v = view(ctx); return Text(v.needs ? v.needs + (v.needs === 1 ? " agent needs you" : " agents need you") : v.working ? v.working + (v.working === 1 ? " agent working" : " agents working") : "Orca: " + v.head.toLowerCase()); },
  },
};
