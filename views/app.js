/* app.js — 여리냥 관제실 7개 화면. data.json 하나를 fetch해 실제 값으로 그린다.
   · 숫자는 전부 data.json(실제 state/evaluator)에서 나온다. 없으면 "데이터 없음".
   · 움직임은 CSS + 가벼운 setInterval(2~3초) 위주. 60fps 상시 루프 없음.
   · 5분마다 data.json을 다시 읽어 화면을 갱신한다(페이지 새로고침 없이). */
(function () {
  "use strict";

  var PAGE = Number(document.body.getAttribute("data-page") || 1);
  var REFRESH_MS = 5 * 60 * 1000;
  var D = null;
  var MC = null;
  var timers = [];
  var reduceMotion = false;
  try { reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}

  /* ---------------------------------------------------------------- 공통 */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }
  function num(v, d) {
    if (v == null || !isFinite(Number(v))) return "–";
    d = (d == null) ? 2 : d;
    return Number(v).toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function money(v, d) {
    if (v == null || !isFinite(Number(v))) return "데이터 없음";
    d = (d == null) ? 2 : d;
    var x = Number(v);
    return (x < 0 ? "-$" : "$") + Math.abs(x).toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function signedR(v, d) {
    if (v == null || !isFinite(Number(v))) return "–";
    d = (d == null) ? 2 : d;
    var x = Number(v);
    return (x > 0 ? "+" : "") + x.toFixed(d) + "R";
  }
  function pct(v, d) {
    if (v == null || !isFinite(Number(v))) return "–";
    d = (d == null) ? 2 : d;
    var x = Number(v);
    return (x > 0 ? "+" : "") + x.toFixed(d) + "%";
  }
  function cls(v) { return Number(v) > 0 ? "pos" : (Number(v) < 0 ? "neg" : ""); }
  function dt(s) {
    if (!s) return "–";
    var x = new Date(s);
    if (isNaN(x)) return String(s).slice(0, 16).replace("T", " ");
    return x.toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  }
  function ago(s) {
    if (!s) return "–";
    var x = new Date(s).getTime();
    if (!isFinite(x)) return "–";
    var sec = Math.max(0, (Date.now() - x) / 1000);
    if (sec < 90) return Math.round(sec) + "초 전";
    if (sec < 3600) return Math.round(sec / 60) + "분 전";
    if (sec < 86400) return (sec / 3600).toFixed(1) + "시간 전";
    return Math.round(sec / 86400) + "일 전";
  }
  function emptyBox(text) { return '<div class="empty">' + text + "</div>"; }
  function setHTML(id, html) { var e = $(id); if (e) e.innerHTML = html; }
  function setText(id, t) { var e = $(id); if (e) e.textContent = t; }
  function every(fn, ms) { var t = setInterval(fn, ms); timers.push(t); return t; }
  function clearTimers() { timers.forEach(clearInterval); timers = []; }
  function isVisible() { return document.visibilityState !== "hidden"; }

  /* ---------------------------------------------------------------- 팀 선택 */
  var SEL = 0;                       // 0 = 전체(50팀 합산)
  function teamById(id) {
    var list = D.teams || [];
    for (var i = 0; i < list.length; i++) { if (Number(list[i].id) === Number(id)) return list[i]; }
    return null;
  }
  function mets(trades, seed) {
    var n = trades.length, wins = 0, losses = 0, gw = 0, gl = 0, pnl = 0, fees = 0, mae = [], mfe = [], rs = [], hold = [];
    var cum = 0, peak = 0, mdd = 0, teams = {};
    trades.forEach(function (t) {
      var p = Number(t.p || 0);
      pnl += p; fees += Number(t.fe || 0);
      if (p > 0) { wins++; gw += p; } else if (p < 0) { losses++; gl -= p; }
      if (t.mae != null) mae.push(Number(t.mae));
      if (t.mfe != null) mfe.push(Number(t.mfe));
      if (t.r != null) rs.push(Number(t.r));
      if (t.h != null) hold.push(Number(t.h));
      teams[t.t] = (teams[t.t] || 0) + p;
      cum += p; peak = Math.max(peak, cum); mdd = Math.max(mdd, peak - cum);
    });
    var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    var tp = 0;
    Object.keys(teams).forEach(function (k) { if (teams[k] > 0) tp++; });
    return {
      n: n, pnl: pnl, fees: fees, wins: wins, losses: losses,
      win_rate: n ? wins / n * 100 : null,
      r_avg: rs.length ? sum(rs) / rs.length : null,
      r_sum: rs.length ? sum(rs) : null,
      pf: gl > 0 ? gw / gl : (gw > 0 ? 99 : null),
      mdd: mdd, roi: seed ? pnl / seed * 100 : null,
      mae_avg: mae.length ? sum(mae) / mae.length : null,
      mfe_avg: mfe.length ? sum(mfe) / mfe.length : null,
      excursion_n: mae.length, hold_avg: hold.length ? sum(hold) / hold.length : null,
      teams: Object.keys(teams).length, teams_profit: tp, seed: seed
    };
  }
  function distOf(trades) {
    var bins = [[-99, -2], [-2, -1], [-1, -0.5], [-0.5, 0], [0, 0.5], [0.5, 1], [1, 2], [2, 99]];
    var labels = bins.map(function (b) {
      if (b[0] <= -99) return "≤" + b[1] + "R";
      if (b[1] >= 99) return "≥" + b[0] + "R";
      return b[0] + "~" + b[1] + "R";
    });
    var rs = trades.map(function (t) { return t.r; }).filter(function (r) { return r != null; });
    var counts = bins.map(function (b) { return rs.filter(function (r) { return r >= b[0] && r < b[1]; }).length; });
    var avg = rs.length ? rs.reduce(function (a, b) { return a + b; }, 0) / rs.length : null;
    var sorted = rs.slice().sort(function (a, b) { return a - b; });
    return { labels: labels, counts: counts, n: rs.length, avg: avg,
             median: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null };
  }
  function wfOf(trades, windows) {
    windows = windows || 6;
    if (trades.length < windows * 4) return [];
    var size = Math.floor(trades.length / windows), out = [];
    for (var w = 0; w < windows; w++) {
      var part = (w < windows - 1) ? trades.slice(w * size, (w + 1) * size) : trades.slice(w * size);
      var cut = Math.max(1, Math.floor(part.length * 0.7));
      var ins = part.slice(0, cut), oos = part.slice(cut);
      if (!oos.length) continue;
      var avg = function (a) { var v = a.map(function (t) { return t.r; }).filter(function (x) { return x != null; }); return v.length ? v.reduce(function (x, y) { return x + y; }, 0) / v.length : null; };
      var pnl = 0, cum = 0, peak = 0, dd = 0;
      oos.forEach(function (t) { pnl += Number(t.p || 0); cum += Number(t.p || 0); peak = Math.max(peak, cum); dd = Math.max(dd, peak - cum); });
      out.push({ w: w + 1, is_n: ins.length, oos_n: oos.length, is_r: avg(ins), oos_r: avg(oos),
                 oos_pnl: pnl, oos_dd: dd, pass: pnl > 0, from: part[0].at, to: part[part.length - 1].at });
    }
    return out;
  }
  function surfaceOf(trades) {
    var hold = ["≤15m", "≤30m", "≤1h", "≤4h", ">4h"], hour = ["00-04", "04-08", "08-12", "12-16", "16-20", "20-24"];
    var hi = function (h) { return h <= 15 ? 0 : h <= 30 ? 1 : h <= 60 ? 2 : h <= 240 ? 3 : 4; };
    var cells = [];
    for (var r = 0; r < 5; r++) {
      var row = [];
      for (var c = 0; c < 6; c++) {
        var v = trades.filter(function (t) {
          return t.h != null && t.hr != null && t.r != null && hi(Number(t.h)) === r && Math.min(5, Math.max(0, Math.floor(Number(t.hr) / 4))) === c;
        }).map(function (t) { return Number(t.r); });
        row.push({ n: v.length, r: v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null });
      }
      cells.push(row);
    }
    return { hold: hold, hour: hour, cells: cells };
  }
  function scoresFor(key) {
    var ts = (D.team_scores || {})[key] || {};
    var row = ts[String(SEL)];
    if (row && row.scores) return { scores: row.scores, overall: row.overall || {}, aggregate: row.aggregate || {} };
    return { scores: [] };
  }
  function radarOf(m, scoreObj) {
    var clamp = function (v) { return Math.max(0, Math.min(100, v)); };
    var get = function (k) {
      var arr = (scoreObj.scores || []).filter(function (x) { return x.key === k; });
      return arr.length ? arr[0].score : null;
    };
    var pf = m.pf, wr = m.win_rate, mdd = m.mdd;
    return [
      { k: "perf", label: "수익성", value: get("performance") == null ? null : get("performance"), display: m.r_avg == null ? "데이터 없음" : "기대값 " + signedR(m.r_avg, 2) },
      { k: "pf", label: "손익비", value: pf == null ? null : clamp(pf / 1.5 * 100), display: pf == null ? "데이터 없음" : "PF " + pf.toFixed(2) },
      { k: "wr", label: "승률", value: wr == null ? null : clamp((wr - 20) / 45 * 100), display: wr == null ? "데이터 없음" : wr.toFixed(1) + "%" },
      { k: "dd", label: "낙폭제어", value: mdd == null ? null : clamp(100 - mdd * 20), display: mdd == null ? "데이터 없음" : "MDD $" + num(mdd, 2) },
      { k: "risk", label: "리스크", value: get("risk") == null ? null : get("risk"), display: get("risk") == null ? "데이터 없음" : "B. Risk " + num(get("risk"), 0) },
      { k: "spread", label: "팀 확산", value: m.teams ? clamp(m.teams / 50 * 100) : 0, display: (m.teams || 0) + "팀 참여" }
    ];
  }
  function emptyDataset(ds) {
    var o = {};
    Object.keys(ds || {}).forEach(function (k) { o[k] = ds[k]; });
    o.trades = []; o.metrics = mets([], (ds || {}).seed || 0); o.dist = distOf([]);
    o.wf = []; o.surface = surfaceOf([]); o.radar = []; o.scores = { scores: [] }; o.rs = [];
    return o;
  }
  /* 데이터 선택 — 2차 청산 기록이 없으면 1차 아카이브(실제 기록)로 명시해 보여준다.
     팀을 고르면 그 팀 거래만으로 같은 계산을 다시 한다. */
  function pickDS() {
    var p2 = D.ds.p2 || {}, p1 = D.ds.p1 || {};
    var n2 = (p2.metrics || {}).n || 0, n1 = (p1.metrics || {}).n || 0;
    var key = n2 > 0 ? "p2" : (n1 > 0 ? "p1" : "none");
    var base = (key === "p1") ? p1 : p2;
    var note = key === "p1" ? ("1차 아카이브 " + n1 + "건 · 2차 청산 0건") : (key === "p2" ? ("2차 실거래 " + n2 + "건") : "청산 기록 없음");
    if (!SEL) return { ds: base, key: key, note: note };
    var order = (key === "p1") ? [[p1, "p1"], [p2, "p2"]] : [[p2, "p2"], [p1, "p1"]];
    for (var i = 0; i < order.length; i++) {
      var d = order[i][0], k = order[i][1];
      var tr = (d.trades || []).filter(function (t) { return Number(t.t) === Number(SEL); });
      if (tr.length) {
        var m = mets(tr, d.seed || 0);
        var sc = scoresFor(k);
        var team = teamById(SEL) || {};
        return { ds: { label: k, seed: d.seed, trades: tr, equity: d.equity, metrics: m,
                       scores: (sc.scores || []).length ? sc : { scores: [] },
                       radar: radarOf(m, sc), dist: distOf(tr), wf: wfOf(tr), surface: surfaceOf(tr),
                       rs: tr.map(function (t) { return t.r; }).filter(function (x) { return x != null; }) },
                 key: k, note: (team.name || ("Team " + SEL)) + " · " + tr.length + "건" };
      }
    }
    return { ds: emptyDataset(base), key: key, note: (teamById(SEL) || {}).name + " · 청산 0건", empty: true };
  }
  function selTickets() {
    var list = D.tickets || [];
    if (!SEL) return list;
    return list.filter(function (t) {
      return (t.team_ids || []).map(Number).indexOf(Number(SEL)) >= 0;
    });
  }
  function lastTradeFor(sel) {
    var all = ((D.ds.p2 || {}).trades || []).concat((D.ds.p1 || {}).trades || []);
    if (sel) all = all.filter(function (t) { return Number(t.t) === Number(sel); });
    if (!all.length) return null;
    all.sort(function (a, b) { return (b.atm || 0) - (a.atm || 0); });
    return all[0];
  }

  /* ---------------------------------------------------------------- SVG 도우미 */
  function svg(w, h, inner, cls2) {
    return '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="xMidYMid meet" class="' + (cls2 || "") + '">' + inner + "</svg>";
  }
  function path(points, close) {
    var d = points.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ");
    return d + (close ? " Z" : "");
  }
  function sparkline(vals, w, h, color) {
    w = w || 150; h = h || 26;
    if (!vals || vals.length < 2) return '<div style="height:' + h + 'px"></div>';
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    if (mx === mn) { mx = mn + 1; }
    var pts = vals.map(function (v, i) {
      return [i / (vals.length - 1) * w, h - 3 - (v - mn) / (mx - mn) * (h - 6)];
    });
    return svg(w, h, '<path d="' + path(pts) + '" fill="none" stroke="' + color + '" stroke-width="1.5"/><path d="' + path(pts.concat([[w, h], [0, h]]), true) + '" fill="' + color + '" opacity=".10"/>');
  }

  /* ---------------------------------------------------------------- 헤더/메타 */
  function renderTeamPicker() {
    var meta = document.querySelector(".herometa");
    if (!meta || document.getElementById("teamPick")) return;
    var wrap = document.createElement("span");
    wrap.className = "teampick";
    wrap.innerHTML = '<label for="teamPick">팀</label><select id="teamPick"></select>';
    meta.insertBefore(wrap, meta.firstChild);
    var sel = wrap.querySelector("select");
    var opts = ['<option value="0">전체 (50팀 합산)</option>'];
    (D.teams || []).forEach(function (t) {
      var extra = t.open ? (" · 보유 " + t.coin) : (t.pending ? " · 지정가" : (t.n ? " · " + t.n + "건" : ""));
      opts.push('<option value="' + t.id + '">' + esc(t.name) + " [" + esc(t.p || "") + "]" + esc(extra) + "</option>");
    });
    sel.innerHTML = opts.join("");
    sel.value = String(SEL);
    sel.addEventListener("change", function () {
      SEL = Number(sel.value) || 0;
      try { localStorage.setItem("yr_team_sel", String(SEL)); } catch (e) {}
      var u = new URL(location.href);
      if (SEL) u.searchParams.set("team", String(SEL)); else u.searchParams.delete("team");
      history.replaceState(null, "", u.toString());
      renderPage();
    });
  }

  function renderMeta() {
    var m = D.meta || {};
    renderTeamPicker();
    setText("mGen", "마지막 갱신 " + (m.gen ? dt(m.gen) : "–"));
    setText("mCycle", "cycle " + (m.cycle == null ? "–" : "#" + m.cycle));
    var pill = $("livePill"), txt = $("liveText");
    if (pill && txt) {
      pill.className = "livepill";
      var upd = m.updated ? new Date(m.updated).getTime() : 0;
      var mins = upd ? (Date.now() - upd) / 60000 : 9999;
      if ((m.errors || []).length) { pill.className = "livepill warn"; txt.textContent = "WARN"; }
      else if (mins > 45) { pill.className = "livepill stale"; txt.textContent = "STALE"; }
      else { txt.textContent = "PAPER LIVE"; }
    }
    var e = $("dataWarn");
    if (e) { e.hidden = true; }
    if (D.__warn && e) { e.hidden = false; e.textContent = D.__warn; }
    // 다음 갱신 카운트다운(5분 주기)
    var nextAt = Date.now() + REFRESH_MS;
    function tick() {
      var left = Math.max(0, nextAt - Date.now());
      var mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
      setText("mNext", "다음 갱신 " + mm + ":" + String(ss).padStart(2, "0"));
    }
    tick(); every(tick, 1000);
    window.__nextRefresh = function () { nextAt = Date.now() + REFRESH_MS; };
  }

  /* ---------------------------------------------------------------- 1. 허브 */
  function loopFor() {
    var steps = (D.loop || []).map(function (x) { return { key: x.key, label: x.label, note: x.note, value: x.value, status: x.status, detail: x.detail, spark: x.spark }; });
    if (!SEL) return steps;
    var team = teamById(SEL) || {};
    var pk = pickDS();
    var m = pk.ds.metrics || {};
    var tk = selTickets();
    var byKey = function (k) { return steps.filter(function (x) { return x.key === k; })[0]; };
    var set = function (k, v, status, detail, label, note) {
      var st = byKey(k); if (!st) return;
      if (v != null) st.value = v;
      if (status) st.status = status;
      if (detail != null) st.detail = detail;
      if (label) st.label = label;
      if (note) st.note = note;
    };
    set("data", m.n ? m.n + "건" : "표본 없음", m.n ? "ok" : "waiting",
        m.n ? ("이 팀 청산 기록 " + m.n + "건 · MAE/MFE " + (m.excursion_n || 0) + "건") : "이 팀은 아직 청산 기록이 없습니다",
        team.name || ("Team " + SEL), (team.strat || "").slice(0, 40));
    set("teams", team.name || ("Team " + SEL), "ok",
        [team.p ? team.p + "프로젝트" : "", team.strat || "", team.open ? "보유 " + team.coin : (team.pending ? "지정가 대기" : "관망")].filter(Boolean).join(" · "),
        "팀 실행", team.p ? team.p + "프로젝트" : "");
    set("execution", (team.open ? "보유 " + team.open + "건" : (team.pending ? "지정가 " + team.pending : "포지션 없음")), "ok",
        team.paused ? "이 팀은 정지 중" : "이 팀만의 주문·체결", "실행", "");
    var sc = (pk.ds.scores && (pk.ds.scores.overall || {}).score);
    var scDisp = (pk.ds.scores && (pk.ds.scores.scores || []).filter(function (x) { return x.display && x.display !== "–"; })[0]);
    set("evaluator", m.n ? (sc != null ? "점수 " + num(sc, 1) : (scDisp ? scDisp.display + "/100" : "채점 대기")) : "표본 없음",
        m.n ? "ok" : "waiting",
        m.n ? ("이 팀 기준 채점 — 기대값 " + (m.r_avg == null ? "데이터 없음" : signedR(m.r_avg, 2))) : "청산 기록이 쌓이면 채점합니다");
    set("tickets", tk.length ? tk.length + "건" : "0건", "ok",
        tk.length ? tk[0].title : "이 팀에 해당하는 약점 티켓 없음");
    var need = 20, have = m.n || 0;
    set("validation", have >= need ? "검증 가능" : "표본 " + have + "/" + need, have >= need ? "ok" : "waiting",
        "이 팀 표본 " + have + "건 — " + need + "건이 쌓여야 전/후 비교");
    return steps;
  }

  function renderHub() {
    var box = $("hubNodes");
    if (!box) return;
    var steps = loopFor();
    var narrow = window.innerWidth < 780;
    var pos = narrow ? [[50, 11], [80, 32], [80, 68], [50, 89], [20, 68], [20, 32]]
                     : [[50, 11], [88, 31], [88, 69], [50, 89], [12, 69], [12, 31]];
    var icons = ["▤", "◇", "⚡", "▮", "✧", "◎"];
    box.innerHTML = steps.slice(0, 6).map(function (s, i) {
      var p = pos[i] || [50, 50];
      var k = s.status === "warn" ? " warn" : (s.status === "waiting" || s.status === "idle" ? " waiting" : "");
      return '<div class="hubnode' + k + '" data-step="' + i + '" style="left:' + p[0] + '%;top:' + p[1] + '%">' +
        '<span class="st"></span><div class="nh"><span class="ni">' + icons[i] + "</span>" + esc(s.label) + "</div>" +
        '<div class="ns">' + esc(s.note || "") + "</div>" +
        '<div class="nv">' + esc(s.value || "–") + "</div>" +
        '<div class="nsp">' + sparkline(s.spark || [], 160, 22, i % 2 ? "#ff9a2e" : "#3b9bff") + "</div></div>";
    }).join("");
    // 중앙 코어 점수
    var pk0 = pickDS();
    var ov = ((pk0.ds || {}).scores || {}).overall || {};
    var sc = (ov.score == null) ? null : ov.score;
    if (sc == null) {
      var m2 = pickDS().ds.metrics || {};
      setText("hubScore", (m2.r_avg == null) ? "–" : signedR(m2.r_avg, 2));
      setText("hubGrade", "AI CORE · 기대값");
    } else {
      setText("hubScore", num(sc, 1));
      setText("hubGrade", "AI CORE · " + (ov.grade || "–"));
    }
    var eng = $("engineState");
    var errs = (D.meta.errors || []).length;
    if (eng) {
      eng.textContent = "● ENGINE " + (errs ? "WARN" : "RUNNING");
      eng.className = "engpill" + (errs ? " warn" : "");
    }
    var last = D.loop && D.loop[5];
    setText("engineVer", "v" + (D.meta.version || "–") + " · " + (last && last.status === "waiting" ? "VALIDATION 대기" : "LIVE"));
    setText("engineMode", "PAPER MODE");
    setText("engineCycle", "cycle #" + (D.meta.cycle == null ? "–" : D.meta.cycle));

    // 스텝 스트립
    setHTML("stepStrip", steps.slice(0, 6).map(function (s, i) {
      return '<li data-step="' + i + '"><div class="sn">' + String(i + 1).padStart(2, "0") + "</div>" +
        '<div class="sl">' + esc(s.label) + "</div>" +
        '<div class="sv">' + esc(s.value || "–") + "</div>" +
        '<div class="snote">' + esc(s.note || "") + "</div></li>";
    }).join(""));
    setText("loopBadge", steps.length + " STEPS");

    // 순환 하이라이트 — 실제 단계 순서대로
    var idx = Math.max(0, steps.findIndex(function (s) { return s.status && s.status !== "ok"; }));
    function step() {
      if (!isVisible()) return;
      document.querySelectorAll(".hubnode").forEach(function (e) { e.classList.remove("active"); });
      document.querySelectorAll(".stepstrip li").forEach(function (e) { e.classList.remove("active"); });
      var cur = document.querySelector('.hubnode[data-step="' + idx + '"]');
      var cur2 = document.querySelector('.stepstrip li[data-step="' + idx + '"]');
      if (cur) cur.classList.add("active");
      if (cur2) cur2.classList.add("active");
      var s = steps[idx] || {};
      setText("loopNote", (s.detail ? s.label + ": " + s.detail : "") +
        " · 평가기는 표본이 모이기 전에는 규칙을 바꾸지 않습니다.");
      idx = (idx + 1) % Math.max(1, steps.length);
    }
    if (!reduceMotion) { step(); every(step, 2600); } else { step(); }

    // 좌우 틱커(실제 보유 포지션 시세)
    var tk = D.ticker || [];
    if (tk.length) {
      var left = tk.slice(0, 4).map(function (t) { return "<span>" + esc(t.c) + " " + num(t.px, 4) + "</span>"; }).join("");
      var right = tk.slice(4).concat(tk.slice(0, 2)).map(function (t) {
        return "<span>" + esc(t.side || "") + " " + num(t.entry, 4) + " → " + num(t.px, 4) + "</span>";
      }).join("");
      setHTML("tickL", left); setHTML("tickR", right);
    }
  }

  /* ---------------------------------------------------------------- 2. 레이어 */
  function renderLayers() {
    var box = $("layerStack");
    if (!box) return;
    var rows = (D.layers || []).slice().reverse(); // L6 위 → L1 아래
    box.innerHTML = rows.map(function (l, i) {
      return '<div class="layer" data-i="' + (i + 1) + '"><div class="lh"><span class="ln">' + esc(l.id) + "</span>" +
        esc(l.name) + '<span class="lv">' + esc(l.value || "–") + "</span></div>" +
        '<div class="ls">' + esc(l.sub || "") + "</div></div>";
    }).join("");
    setText("gateLine", (D.exec || {}).gate || "–");
    setHTML("execList", ((D.exec || {}).rows || []).map(function (r) {
      return '<li class="' + (r.state === "warn" ? "warn" : "") + '"><div class="en">' + esc(r.name) + "</div>" +
        '<div class="es">' + esc(r.sub) + "</div><div class=\"ev\">" + esc(r.value) + "</div></li>";
    }).join(""));
    setHTML("techList", (D.stack || []).map(function (s, i) {
      var colors = ["#3b9bff", "#ff9a2e", "#18c98c", "#8b6cf0", "#3b9bff", "#ff9a2e"];
      return '<li><span class="td" style="background:' + colors[i % 6] + '"></span><div><div class="tn">' +
        esc(s.name) + '</div><div class="ts">' + esc(s.sub) + "</div></div></li>";
    }).join(""));
    // 하단 루프 바 — 실제 6단계
    var steps = loopFor();
    var names = ["원본 데이터", "분석", "제안", "테스트", "승인", "배포"];
    var subs = ["거래 기록", "약점 탐색", "변경 1건", "백테스트 + OOS", "조건 충족분만", "PAPER 먼저"];
    setHTML("loopBar", steps.slice(0, 6).map(function (s, i) {
      return '<div class="lb" data-i="' + i + '"><div class="lnm">' + esc(names[i] || s.label) + "</div>" +
        '<div class="lsb">' + esc(subs[i] || "") + '</div><div class="sv" style="font-family:var(--mono);font-size:10px;color:#9dc2f0;margin-top:4px">' +
        esc(s.value || "–") + "</div></div>";
    }).join(""));
    setText("loopbarBadge", steps.length + " STEPS");
    setText("loopbarNote", "배포는 PAPER 먼저 — 승인(표본 검증) 전에는 어떤 변경도 실전 규칙에 들어가지 않습니다.");
    var li = 0;
    function flow() {
      if (!isVisible()) return;
      document.querySelectorAll(".layer").forEach(function (e) { e.classList.remove("flow"); });
      document.querySelectorAll(".loopbar .lb").forEach(function (e) { e.classList.remove("on"); });
      var a = document.querySelectorAll(".layer")[li % Math.max(1, document.querySelectorAll(".layer").length)];
      if (a) a.classList.add("flow");
      var b = document.querySelectorAll(".loopbar .lb")[li % Math.max(1, steps.length)];
      if (b) b.classList.add("on");
      li++;
    }
    if (!reduceMotion) { flow(); every(flow, 2200); } else { flow(); }
  }

  /* ---------------------------------------------------------------- 3. 파이프/텐서 */
  function renderMemory() {
    var pipe = $("memoryPipe");
    if (!pipe) return;
    var colors = ["", "", "", " orange", " green"];
    pipe.innerHTML = (D.mem || []).map(function (s, i) {
      return '<div class="pn' + (colors[i] || "") + '" data-i="' + i + '"><div class="pt">' + esc(s.step) + "</div>" +
        '<div class="ps">' + esc(s.sub) + "</div><div class=\"pv\">" + esc(s.value) + "</div></div>";
    }).join("");
    var k = 0;
    function cycle() {
      if (!isVisible()) return;
      document.querySelectorAll(".pipe .pn").forEach(function (e) { e.classList.remove("on"); });
      var all = document.querySelectorAll(".pipe .pn");
      if (all[k % Math.max(1, all.length)]) all[k % all.length].classList.add("on");
      k++;
    }
    if (!reduceMotion) { cycle(); every(cycle, 2000); } else { cycle(); }

    // 거래 기록 JSON — 2차 청산이 없으면 선택된 데이터셋(1차 아카이브)의 최근 청산
    var pkRec = pickDS();
    var rec = D.rec || {};
    var recArchive = false;
    if (!rec.id) {
      var lastTr = (pkRec.ds.trades || []).slice(-1)[0];
      if (lastTr) {
        rec = { id: lastTr.i, team: lastTr.n, coin: lastTr.c, strategy: lastTr.st, side: lastTr.s,
                entry: lastTr.en, exit: lastTr.ex, exit_reason: lastTr.x, hold_min: lastTr.h,
                mae_r: lastTr.mae, mfe_r: lastTr.mfe, r: lastTr.r, pnl: lastTr.p, fees: lastTr.fe,
                regime: lastTr.rg, entry_reason: lastTr.er, at: lastTr.at, hour: lastTr.hr };
        recArchive = (pkRec.key === "p1");
      }
    }
    if (SEL) {
      var lt = lastTradeFor(SEL);
      rec = lt ? { id: lt.i, team: lt.n, coin: lt.c, strategy: lt.st, side: lt.s, entry: lt.en, exit: lt.ex,
        exit_reason: lt.x, hold_min: lt.h, mae_r: lt.mae, mfe_r: lt.mfe, r: lt.r, pnl: lt.p, fees: lt.fe,
        regime: lt.rg, entry_reason: lt.er, at: lt.at, hour: lt.hr } : {};
    }
    var badge = $("recBadge");
    if (!rec.id) {
      setHTML("tradeRecord", '<span class="cm">// 아직 청산된 거래가 없습니다 — 데이터 없음</span>\n' +
        '<span class="cm">// ' + (SEL ? "이 팀은 청산 기록이 없습니다. 1차·2차 청산 기록이 쌓이면 여기에 실제 JSON이 채워집니다." : "엔진이 청산을 기록하면 여기에 실제 JSON이 채워집니다.") + '</span>');
      if (badge) badge.textContent = "데이터 없음";
    } else {
      if (badge) badge.textContent = rec.id + " · " + dt(rec.at) + (recArchive ? " · 1차 아카이브" : "");
      var rows = [
        ["id", JSON.stringify(rec.id)],
        ["symbol", JSON.stringify(rec.coin)],
        ["team", JSON.stringify(rec.team)],
        ["strategy", JSON.stringify(rec.strategy)],
        ["side", JSON.stringify(rec.side)],
        ["session", JSON.stringify((rec.hour == null ? "–" : (rec.hour < 8 ? "asia" : rec.hour < 16 ? "london" : "newyork")))],
        ["regime", JSON.stringify(rec.regime || "미분류")],
        ["entry_reason", JSON.stringify(rec.entry_reason || "기록 없음")],
        ["entry", String(rec.entry)],
        ["exit", String(rec.exit)],
        ["mae_R", rec.mae_r == null ? "null" : Number(rec.mae_r).toFixed(3)],
        ["mfe_R", rec.mfe_r == null ? "null" : Number(rec.mfe_r).toFixed(3)],
        ["realized_R", rec.r == null ? "null" : Number(rec.r).toFixed(3)],
        ["exit_reason", JSON.stringify(rec.exit_reason)],
        ["hold_min", String(rec.hold_min == null ? "–" : rec.hold_min)],
        ["pnl", Number(rec.pnl || 0).toFixed(4)],
        ["fees", Number(rec.fees || 0).toFixed(4)]
      ];
      setHTML("tradeRecord", "<span class=\"cm\">trade = {</span>\n" + rows.map(function (r, i) {
        return '  <span class="k">"' + esc(r[0]) + '"</span>: <span class="s">' + esc(r[1]) + "</span>" + (i < rows.length - 1 ? "," : "");
      }).join("\n") + "\n<span class=\"cm\">}</span>");
    }

    // 3D 텐서
    var cubes = D.tensor || [];
    var box = $("tensor");
    if (!box) return;
    setText("tensorBadge", cubes.length + " CUBES");
    if (!cubes.length) { box.innerHTML = emptyBox("텐서를 만들 거래 기록이 없습니다 — <b>데이터 없음</b>"); return; }
    var W = 520, H = 300;
    var cx = 70, cy = 210, dx = 26, dy = 13, dz = 30;
    function proj(g, t, r) {
      var x = cx + g * dx + t * dx * 0.9;
      var y = cy - g * dy + t * dy * 0.9 - (r + 3) / 6 * 150;
      return [x, y];
    }
    var g2 = "";
    // 바닥 격자
    for (var i = 0; i <= 5; i++) {
      var a = proj(i, 0, -3), b = proj(i, 10, -3);
      g2 += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="rgba(120,160,220,.10)"/>';
    }
    for (var j = 0; j <= 10; j++) {
      var c = proj(0, j, -3), d = proj(5, j, -3);
      g2 += '<line x1="' + c[0] + '" y1="' + c[1] + '" x2="' + d[0] + '" y2="' + d[1] + '" stroke="rgba(120,160,220,.10)"/>';
    }
    // 축 라벨
    g2 += '<text x="' + proj(0, 0, -3)[0] + '" y="' + (proj(0, 0, -3)[1] + 22) + '" fill="#5b6c86" font-size="9" font-family="monospace">팀 그룹 →</text>';
    g2 += '<text x="' + (proj(5.2, 0, -3)[0] - 10) + '" y="' + (proj(5.2, 0, -3)[1] + 34) + '" fill="#5b6c86" font-size="9" font-family="monospace" text-anchor="end">시간 →</text>';
    g2 += '<text x="46" y="46" fill="#5b6c86" font-size="9" font-family="monospace">결과 R ↑</text>';
    // 큐브(결과에 따라 크기·색)
    var seen = {};
    cubes.forEach(function (cb, idx) {
      var g = cb[0], t = cb[1], r = cb[2], id = cb[3];
      var p = proj(g, t, r);
      var size = 4 + Math.min(6, Math.abs(r) * 3);
      var col = r > 0 ? "#18c98c" : (r < 0 ? "#ff4d5e" : "#8b93a8");
      var op = 0.55 + Math.min(0.4, Math.abs(r) * 0.18);
      var delay = ((idx * 37) % 4600) / 1000;
      g2 += '<g class="cube' + (reduceMotion ? "" : " bob") + '" style="animation-delay:-' + delay + 's">' +
        '<title>' + esc(id + " · " + signedR(r, 2)) + "</title>" +
        '<polygon points="' + p[0] + "," + (p[1] - size) + " " + (p[0] + size) + "," + (p[1] - size / 2) + " " + p[0] + "," + p[1] + " " + (p[0] - size) + "," + (p[1] - size / 2) + '" fill="' + col + '" opacity="' + op + '"/>' +
        '<polygon points="' + p[0] + "," + (p[1] - size) + " " + (p[0] + size) + "," + (p[1] - size / 2) + " " + (p[0] + size) + "," + (p[1] + size / 2) + " " + p[0] + "," + p[1] + '" fill="' + col + '" opacity="' + (op * 0.7) + '"/>' +
        "</g>";
    });
    box.innerHTML = svg(W, H, g2);
    setText("tensorCap", cubes.length + "개 실거래 · 팀 10개 단위 × 시간 순서 × 결과(R)");

    // MAE/MFE 산점도
    var pk = pickDS();
    var pts = (pk.ds.trades || []).filter(function (t) { return t.mae != null && t.mfe != null && t.mae >= 0; });
    var sb = $("scatter");
    if (sb) {
      setText("scatterBadge", pts.length + " pts · " + pk.note);
      if (!pts.length) {
        sb.innerHTML = emptyBox("MAE/MFE가 기록된 거래가 없습니다 — <b>데이터 없음</b><br>엔진이 보유 중 기록을 시작하면 점이 찍힙니다.");
      } else {
        var maxR = 2;
        pts.forEach(function (p) { maxR = Math.max(maxR, Math.min(6, p.mae), Math.min(6, p.mfe)); });
        maxR = Math.min(6, Math.ceil(maxR));
        var W2 = 620, H2 = 300, pl = 40, pr = 14, pt2 = 12, pb = 34;
        var iw = W2 - pl - pr, ih = H2 - pt2 - pb;
        function X(v) { return pl + Math.min(maxR, Math.max(0, v)) / maxR * iw; }
        function Y(v) { return pt2 + (1 - Math.min(maxR, Math.max(0, v)) / maxR) * ih; }
        var g3 = '<rect x="' + X(0) + '" y="' + Y(maxR) + '" width="' + (X(1) - X(0)) + '" height="' + (Y(1) - Y(maxR)) + '" fill="rgba(24,201,140,.06)"/>' +
          '<rect x="' + X(1) + '" y="' + Y(maxR) + '" width="' + (X(maxR) - X(1)) + '" height="' + (Y(1) - Y(maxR)) + '" fill="rgba(59,155,255,.06)"/>' +
          '<rect x="' + X(1) + '" y="' + Y(1) + '" width="' + (X(maxR) - X(1)) + '" height="' + (Y(0) - Y(1)) + '" fill="rgba(255,77,94,.06)"/>';
        for (var i2 = 0; i2 <= maxR; i2++) {
          g3 += '<line x1="' + X(i2) + '" y1="' + pt2 + '" x2="' + X(i2) + '" y2="' + (pt2 + ih) + '" stroke="rgba(148,163,184,.10)"/>' +
            '<line x1="' + pl + '" y1="' + Y(i2) + '" x2="' + (pl + iw) + '" y2="' + Y(i2) + '" stroke="rgba(148,163,184,.10)"/>' +
            '<text x="' + X(i2) + '" y="' + (H2 - 14) + '" fill="#5b6c86" font-size="9" text-anchor="middle" font-family="monospace">' + i2 + "R</text>" +
            '<text x="' + (pl - 6) + '" y="' + (Y(i2) + 3) + '" fill="#5b6c86" font-size="9" text-anchor="end" font-family="monospace">' + i2 + "R</text>";
        }
        g3 += '<line x1="' + X(0) + '" y1="' + Y(0) + '" x2="' + X(maxR) + '" y2="' + Y(maxR) + '" stroke="rgba(255,255,255,.16)" stroke-dasharray="4 5"/>';
        g3 += '<text x="' + (pl + iw / 2) + '" y="' + (H2 - 1) + '" fill="#8ea6bd" font-size="10" text-anchor="middle">MAE — 최대 역행 (R)</text>';
        g3 += '<text x="12" y="' + (pt2 + ih / 2) + '" fill="#8ea6bd" font-size="10" text-anchor="middle" transform="rotate(-90 12 ' + (pt2 + ih / 2) + ')">MFE — 최대 순행 (R)</text>';
        pts.forEach(function (p, k2) {
          var win = (p.r != null && p.r > 0);
          g3 += '<circle cx="' + X(p.mae) + '" cy="' + Y(p.mfe) + '" r="3.6" fill="' + (win ? "#18c98c" : "#ff4d5e") + '" fill-opacity=".9" stroke="#050a12" stroke-width=".6" opacity="0">' +
            '<title>' + esc(p.i + " " + p.n + " · " + p.c + " " + p.s + " · MAE " + num(p.mae, 2) + "R / MFE " + num(p.mfe, 2) + "R · 결과 " + signedR(p.r, 2)) + "</title>" +
            (reduceMotion ? "" : '<animate attributeName="opacity" from="0" to=".9" dur=".5s" begin="' + (k2 * 0.04) + 's" fill="freeze"/>') +
            "</circle>";
        });
        sb.innerHTML = svg(W2, H2, g3);
      }
    }

    // 결과 분포
    var dist = pk.ds.dist || { labels: [], counts: [], n: 0 };
    var db = $("dist");
    if (db) {
      setText("distBadge", dist.n + " trades");
      if (!dist.n) {
        db.innerHTML = emptyBox("R로 환산할 청산 기록이 없습니다 — <b>데이터 없음</b>");
        setText("distCap", "");
      } else {
        var W3 = 560, H3 = 260, p3 = 30, b3 = 34;
        var mx = Math.max.apply(null, dist.counts.concat([1]));
        var bw = (W3 - p3 - 10) / dist.counts.length;
        var g4 = "";
        var pts3 = [];
        dist.counts.forEach(function (c, i3) {
          var h = Math.max(2, c / mx * (H3 - p3 - b3 - 20));
          var x = p3 + i3 * bw + 5, w2 = bw - 10;
          var col = i3 < 4 ? "url(#gradRed)" : "url(#gradGreen)";
          g4 += '<rect x="' + x + '" y="' + (H3 - b3 - h) + '" width="' + w2 + '" height="' + h + '" fill="' + col + '" rx="2" opacity=".92"><title>' +
            esc(dist.labels[i3] + " · " + c + "건") + "</title></rect>";
          g4 += '<text x="' + (x + w2 / 2) + '" y="' + (H3 - b3 - h - 5) + '" fill="#8ea6bd" font-size="9" text-anchor="middle" font-family="monospace">' + (c || "") + "</text>";
          g4 += '<text x="' + (x + w2 / 2) + '" y="' + (H3 - b3 + 14) + '" fill="#5b6c86" font-size="8.5" text-anchor="middle" font-family="monospace">' + esc(dist.labels[i3]) + "</text>";
          pts3.push([x + w2 / 2, H3 - b3 - h]);
        });
        g4 += '<path d="' + path(pts3) + '" fill="none" stroke="#ffc178" stroke-width="1.6" opacity=".8"/>';
        g4 += '<line x1="' + p3 + '" y1="' + (H3 - b3) + '" x2="' + (W3 - 10) + '" y2="' + (H3 - b3) + '" stroke="rgba(148,163,184,.3)"/>';
        g4 = '<defs><linearGradient id="gradRed" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ff4d5e"/><stop offset="100%" stop-color="#7f1220"/></linearGradient>' +
          '<linearGradient id="gradGreen" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#18c98c"/><stop offset="100%" stop-color="#0a5c40"/></linearGradient></defs>' + g4;
        db.innerHTML = svg(W3, H3, g4);
        setText("distCap", "표본 " + dist.n + "건 · 평균 " + signedR(dist.avg, 2) + " · 중앙값 " + signedR(dist.median, 2) + " · " + pk.note);
      }
    }
  }

  /* ---------------------------------------------------------------- 4. 평가 */
  function renderScores() {
    // Equity 1차 vs 2차 (ROI%)
    var p1 = D.ds.p1 || {}, p2 = D.ds.p2 || {};
    var eb = $("equityChart");
    if (eb) {
      function roi(ds) {
        var seed = ds.seed || 0;
        return (ds.equity || []).filter(function (p) { return seed > 0; }).map(function (p) {
          return [p[0], (p[1] / seed - 1) * 100];
        });
      }
      var s1 = roi(p1), s2 = roi(p2);
      var all = s1.concat(s2);
      if (all.length < 2) {
        eb.innerHTML = emptyBox("자산 곡선이 아직 없습니다 — <b>데이터 없음</b>");
      } else {
        var t0 = Math.min.apply(null, all.map(function (p) { return p[0]; }));
        var t1 = Math.max.apply(null, all.map(function (p) { return p[0]; }));
        if (t1 === t0) { t1 = t0 + 1; }
        var vals = all.map(function (p) { return p[1]; });
        var lo = Math.min.apply(null, vals.concat([0])), hi = Math.max.apply(null, vals.concat([0]));
        if (hi - lo < 1) { hi = lo + 1; }
        var pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
        var W = 620, H = 330, pl = 44, pr = 12, pt2 = 14, pb = 62;
        var iw = W - pl - pr, ih = H - pt2 - pb;
        function X(t) { return pl + (t - t0) / (t1 - t0) * iw; }
        function Y(v) { return pt2 + (1 - (v - lo) / (hi - lo)) * ih; }
        var g = "";
        for (var i = 0; i <= 4; i++) {
          var v = lo + (hi - lo) * i / 4;
          g += '<line x1="' + pl + '" y1="' + Y(v) + '" x2="' + (pl + iw) + '" y2="' + Y(v) + '" stroke="rgba(148,163,184,.10)"/>' +
            '<text x="' + (pl - 6) + '" y="' + (Y(v) + 3) + '" fill="#5b6c86" font-size="9" text-anchor="end" font-family="monospace">' + v.toFixed(1) + "%</text>";
        }
        g += '<line x1="' + pl + '" y1="' + Y(0) + '" x2="' + (pl + iw) + '" y2="' + Y(0) + '" stroke="rgba(255,255,255,.22)" stroke-dasharray="4 5"/>';
        [["#3b9bff", s1, "1차"], ["#ff9a2e", s2, "2차"]].forEach(function (pair) {
          var pts = pair[1].map(function (p) { return [X(p[0]), Y(p[1])]; });
          if (pts.length > 1) g += '<path d="' + path(pts) + '" fill="none" stroke="' + pair[0] + '" stroke-width="1.7" stroke-opacity=".95"/>';
        });
        // 2차 낙폭
        if (s2.length > 1) {
          var peak = -1e9, dpts = [];
          s2.forEach(function (p) { peak = Math.max(peak, p[1]); dpts.push([X(p[0]), p[1] - peak]); });
          var dmin = Math.min.apply(null, dpts.map(function (p) { return p[1]; }));
          var dscale = Math.max(1, Math.abs(dmin));
          g += '<path d="' + path(dpts.map(function (p) { return [p[0], pt2 + ih + 12 + (-p[1] / dscale) * 40]; })) +
            '" fill="none" stroke="#ff4d5e" stroke-width="1.3" stroke-opacity=".8"/>';
          g += '<line x1="' + pl + '" y1="' + (pt2 + ih + 12) + '" x2="' + (pl + iw) + '" y2="' + (pt2 + ih + 12) + '" stroke="rgba(255,77,94,.3)"/>';
          g += '<text x="' + pl + '" y="' + (H - 4) + '" fill="#ff8d99" font-size="9" font-family="monospace">낙폭(2차, 최대 ' + dmin.toFixed(2) + "%p)</text>";
        }
        if (s1.length) {
          g += '<text x="' + X(s1[s1.length - 1][0]) + '" y="' + (Y(s1[s1.length - 1][1]) - 6) + '" fill="#3b9bff" font-size="9" font-family="monospace" text-anchor="end">1차 ' + pct(s1[s1.length - 1][1]) + "</text>";
        }
        if (s2.length) {
          var last2 = s2[s2.length - 1];
          g += '<text x="' + X(last2[0]) + '" y="' + (Y(last2[1]) - 9) + '" fill="#ff9a2e" font-size="9" font-family="monospace" text-anchor="end">2차 ' + pct(last2[1]) + "</text>";
        }
        eb.innerHTML = svg(W, H, g);
      }
      setText("eqBadge", "1차 " + ((p1.metrics || {}).n || 0) + "건 · 2차 " + ((p2.metrics || {}).n || 0) + "건");
    }

    // Fingerprint 레이더
    var rb = $("radar");
    if (rb) {
      var axes = [{ k: "perf", label: "수익성" }, { k: "pf", label: "손익비" }, { k: "wr", label: "승률" },
        { k: "dd", label: "낙폭제어" }, { k: "risk", label: "리스크" }, { k: "spread", label: "팀 확산" }];
      var A = {}, B = {};
      (p1.radar || []).forEach(function (r) { A[r.k] = r; });
      (p2.radar || []).forEach(function (r) { B[r.k] = r; });
      var W2 = 460, H2 = 330, cxx = W2 / 2, cyy = H2 / 2 + 6, R = 108;
      function pt(i, v) {
        var ang = -Math.PI / 2 + i * Math.PI * 2 / 6;
        var r = R * Math.max(0.04, Math.min(1, (v || 0) / 100));
        return [cxx + Math.cos(ang) * r, cyy + Math.sin(ang) * r * 0.92];
      }
      var g2 = "";
      for (var ring = 1; ring <= 4; ring++) {
        var ringPts = [];
        for (var i2 = 0; i2 < 6; i2++) ringPts.push(pt(i2, ring * 25));
        g2 += '<polygon points="' + ringPts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + '" fill="none" stroke="rgba(120,160,220,.14)"/>';
      }
      for (var i3 = 0; i3 < 6; i3++) {
        var a2 = pt(i3, 100);
        g2 += '<line x1="' + cxx + '" y1="' + cyy + '" x2="' + a2[0] + '" y2="' + a2[1] + '" stroke="rgba(120,160,220,.14)"/>';
        var lb = pt(i3, 124);
        g2 += '<text x="' + lb[0] + '" y="' + (lb[1] + 3) + '" fill="#8798b4" font-size="9.5" text-anchor="middle" font-family="monospace">' + axes[i3].label + "</text>";
      }
      [["#3b9bff", A, "1차"], ["#ff9a2e", B, "2차"]].forEach(function (pair) {
        var arr = pair[1], ok = axes.every(function (ax) { return arr[ax.k] && arr[ax.k].value != null; });
        if (!ok) return;
        var pts = axes.map(function (ax, i4) { return pt(i4, arr[ax.k].value); });
        g2 += '<polygon points="' + pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") +
          '" fill="' + pair[0] + '" fill-opacity=".14" stroke="' + pair[0] + '" stroke-width="1.6"/>';
        pts.forEach(function (p, i5) {
          g2 += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.6" fill="' + pair[0] + '"><title>' +
            esc(axes[i5].label + " " + num(arr[axes[i5].k].value, 1) + " · " + arr[axes[i5].k].display) + "</title></circle>";
        });
      });
      rb.innerHTML = svg(W2, H2, g2);
      var hasB = axes.every(function (ax) { return B[ax.k] && B[ax.k].value != null; });
      var hasA = axes.every(function (ax) { return A[ax.k] && A[ax.k].value != null; });
      var src = hasB ? B : (hasA ? A : null);
      var who = hasB ? "2차 실거래" : (hasA ? "1차 아카이브" : "");
      setText("radarCap", src ? who + ": " + axes.map(function (ax) { return ax.label + " " + src[ax.k].display; }).join(" · ") :
        "비교할 점수가 없습니다 — 데이터 없음 (청산 표본 부족)");
    }

    // A/B/C 점수 카드
    var pk = pickDS();
    var scores = ((pk.ds.scores || {}).scores) || [];
    var map = { performance: ["scorePerf", "scorePerfBadge"], risk: ["scoreRisk", "scoreRiskBadge"], robustness: ["scoreRob", "scoreRobBadge"] };
    var order = ["performance", "risk", "robustness"];
    order.forEach(function (k, i2) {
      var s = scores.filter(function (x) { return x.key === k; })[0];
      var box = $(map[k][0]);
      if (!box) return;
      if (!s) { box.innerHTML = emptyBox("표본이 쌓이면 채점됩니다 — <b>데이터 없음</b>"); setText(map[k][1], "–"); return; }
      setText(map[k][1], (s.display || "–") + "/100");
      var head = '<div class="scorehead"><span class="big">' + esc(s.display || "–") + '</span><span class="lbl">/100</span>' +
        '<span class="hl">' + esc(s.headline || "") + "</span></div>";
      box.innerHTML = head + (s.components || []).map(function (c) {
        var w = (c.score == null) ? 0 : Math.max(0, Math.min(100, c.score));
        var cc = k === "risk" ? " o" : (k === "robustness" ? " v" : "");
        return '<div class="scorerow' + cc + '" title="' + esc(c.note || "") + '"><span class="rn">' + esc(c.name) + "</span>" +
          '<span class="bar"><i style="width:' + w + '%"></i></span><b>' + esc(c.display || "–") + "</b></div>";
      }).join("");
    });

    // Parameter Surface — 보유시간 × 진입시각 → 평균 R (등각 기둥, 실거래)
    var sb = $("surface");
    if (sb) {
      var surf = pk.ds.surface || { cells: [], hold: [], hour: [] };
      var cells = surf.cells || [];
      var filled = 0;
      cells.forEach(function (row) { row.forEach(function (c) { if (c && c.n) filled++; }); });
      setText("surfaceBadge", filled + "/30 CELLS");
      if (!filled) {
        sb.innerHTML = emptyBox("격자를 채울 거래가 없습니다 — <b>데이터 없음</b><br>청산 거래가 쌓이면 칸마다 평균 R이 세워집니다.");
        setText("surfaceCap", "");
      } else {
        var W3 = 580, H3 = 300, ox = 108, oy = 236, dx = 56, drx = 17, dry = 34;
        function base(r, c) { return [ox + c * dx + r * drx, oy - r * dry]; }
        function hOf(v) { return -Math.max(-2, Math.min(2, v || 0)) * 16; }
        var g3 = "";
        // 바닥 격자
        for (var r0 = 0; r0 <= 4; r0++) {
          for (var c0 = 0; c0 < 6; c0++) {
            var p0 = base(r0, c0);
            g3 += '<polygon points="' + (p0[0]) + ',' + (p0[1] - 11) + ' ' + (p0[0] + 26) + ',' + p0[1] + ' ' + p0[0] + ',' + (p0[1] + 11) + ' ' + (p0[0] - 26) + ',' + p0[1] + '" fill="none" stroke="rgba(120,160,220,.11)"/>';
          }
        }
        // 기둥(뒤 → 앞 순서로 그려 겹침 자연스럽게)
        for (var r1 = 4; r1 >= 0; r1--) {
          for (var c1 = 0; c1 < 6; c1++) {
            var cur = cells[r1][c1];
            if (!cur || !cur.n) continue;
            var p1 = base(r1, c1);
            var h1 = hOf(cur.r);
            var col = (cur.r >= 0) ? "#18c98c" : "#ff4d5e";
            var op = 0.28 + Math.min(0.5, Math.abs(cur.r || 0) * 0.3);
            g3 += '<polygon points="' + p1[0] + ',' + (p1[1] + h1 - 11) + ' ' + (p1[0] + 26) + ',' + (p1[1] + h1) + ' ' + p1[0] + ',' + (p1[1] + h1 + 11) + ' ' + (p1[0] - 26) + ',' + (p1[1] + h1) + '" fill="' + col + '" fill-opacity="' + op + '" stroke="rgba(255,255,255,.22)"/>';
            g3 += '<polygon points="' + (p1[0] - 26) + ',' + (p1[1] + h1) + ' ' + p1[0] + ',' + (p1[1] + h1 + 11) + ' ' + p1[0] + ',' + (p1[1] + 11) + ' ' + (p1[0] - 26) + ',' + p1[1] + '" fill="' + col + '" fill-opacity="' + (op * 0.45) + '"/>';
            g3 += '<polygon points="' + p1[0] + ',' + (p1[1] + h1 + 11) + ' ' + (p1[0] + 26) + ',' + (p1[1] + h1) + ' ' + (p1[0] + 26) + ',' + p1[1] + ' ' + p1[0] + ',' + (p1[1] + 11) + '" fill="' + col + '" fill-opacity="' + (op * 0.30) + '"/>';
            g3 += '<title>' + esc(surf.hold[r1] + " · " + surf.hour[c1] + " · 평균 " + signedR(cur.r, 2) + " (" + cur.n + "건)") + "</title>";
          }
        }
        // 축 라벨
        for (var c2 = 0; c2 < 6; c2++) {
          var pa = base(0, c2);
          g3 += '<text x="' + pa[0] + '" y="' + (pa[1] + 26) + '" fill="#6b7d99" font-size="9" text-anchor="middle" font-family="monospace">' + surf.hour[c2] + "</text>";
        }
        for (var r2 = 0; r2 < 5; r2++) {
          var pb = base(r2, 0);
          g3 += '<text x="' + (pb[0] - 30) + '" y="' + (pb[1] + 3) + '" fill="#6b7d99" font-size="9" text-anchor="end" font-family="monospace">' + surf.hold[r2] + "</text>";
        }
        g3 += '<text x="18" y="24" fill="#6b7d99" font-size="9" font-family="monospace">평균 R — 초록 +, 빨강 −</text>';
        g3 += '<text x="18" y="40" fill="#4c5d75" font-size="8.5" font-family="monospace">세로: 보유시간 · 가로: 진입 시각</text>';
        sb.innerHTML = svg(W3, H3, g3);
        setText("surfaceCap", "채워진 칸 " + filled + "/30 · " + pk.note + " · 빈 칸은 그 구간 표본 없음");
      }
      setText("surfaceBadge", filled + "/30 CELLS");
    }

    // Weakness Detected
    var wb = $("weakness");
    if (wb) {
      var tk = selTickets()[0];
      if (!tk) {
        wb.innerHTML = emptyBox((SEL ? "이 팀에서 " : "") + "수치로 확인되는 약점이 없습니다 — <b>데이터 없음</b><br>" +
          "평가기가 수수료·기대값·깊은 MAE·국면 편중 기준을 넘는 약점을 찾지 못했습니다. 표본이 더 쌓이면 자동으로 채워집니다.");
        setText("weakBadge", "0 OPEN");
      } else {
        setText("weakBadge", esc(tk.severity || "open") + " · " + esc(tk.code || ""));
        var rows = [
          ["Regime", (tk.team_ids || []).length ? "팀 " + tk.team_ids.slice(0, 6).join("·") + ((tk.team_ids || []).length > 6 ? " 외" : "") : "전체 범위", ""],
          ["Symptom", tk.title, "bad"],
          ["Cause", (tk.evidence || [])[0] || "데이터 없음", "warn"],
          ["Next", tk.change || "–", "ok"]
        ];
        wb.innerHTML = rows.map(function (r) {
          return '<div class="wr"><div class="wk">' + r[0] + '</div><div class="wv ' + r[2] + '">' + esc(r[1]) + "</div></div>";
        }).join("");
        var cta = $("weakCta");
        if (cta) cta.href = "5-weakness-to-hypothesis.html#" + encodeURIComponent(tk.id);
      }
    }
  }

  /* ---------------------------------------------------------------- 5. 티켓 */
  var selTicket = 0;
  function renderTickets() {
    var list = selTickets();
    setText("ticketCount", list.length + " OPEN" + (SEL ? " · " + ((teamById(SEL) || {}).name || "") : ""));
    var chips = $("ticketChips");
    if (chips) {
      if (!list.length) chips.innerHTML = emptyBox((SEL ? "이 팀에는 " : "") + "현재 약점 티켓이 0건입니다 — <b>데이터 없음</b><br>" +
        "평가기가 수수료·저승률·깊은 MAE·국면 편중 기준을 넘는 약점을 찾지 못했습니다. 거래 표본이 더 쌓이면 자동으로 채워집니다.");
      else chips.innerHTML = list.map(function (t, i) {
        return '<button class="chip' + (i === selTicket ? " on" : "") + '" data-i="' + i + '"><b>' + esc(t.id) + "</b>" +
          esc((t.title || "").slice(0, 26)) + "</button>";
      }).join("");
      chips.querySelectorAll(".chip").forEach(function (b) {
        b.addEventListener("click", function () {
          selTicket = Number(b.getAttribute("data-i"));
          renderTicketDetail();
          chips.querySelectorAll(".chip").forEach(function (x) { x.classList.remove("on"); });
          b.classList.add("on");
        });
      });
    }
    renderTicketDetail();
    // 버전 트리
    var vt = $("versionTree");
    if (vt) {
      var vs = D.versions || [];
      setText("verBadge", vs.length + " VERSIONS");
      vt.innerHTML = vs.length ? vs.map(function (v) {
        return '<div class="vnode ' + esc(v.status || "") + '"><div class="vi">' + esc(v.id) + " · " + esc(v.status || "") + "</div>" +
          '<div class="vt">' + esc(v.title) + '</div><div class="vmeta">' + esc(v.at || "") + " " + esc(v.note || "") + "</div></div>";
      }).join("") : emptyBox("버전 기록이 없습니다 — 데이터 없음");
    }
  }
  function renderTicketDetail() {
    var list = selTickets();
    var t = list[selTicket] || list[0];
    setText("ticketId", t ? t.id : "#");
    setText("ticketSev", t ? (t.severity || "–") + " · " + (t.code || "") : "–");
    var ag = $("researchLoop");
    if (ag) {
      var ev0 = t ? (t.evidence || [])[0] : "";
      ag.innerHTML =
        '<div class="agent wide" data-a="0"><div class="an">▮ Evaluation engine</div><div class="as">약점을 찾는다</div>' +
        '<div class="av">' + esc(ev0 || "채점할 기록이 없습니다 (데이터 없음)") + "</div></div>" +
        '<div class="agent full" data-a="1"><div class="an">✧ AI research lead</div><div class="as">진단 → 가설 → 코드 → 리뷰</div>' +
        '<div class="av">' + esc(t ? (t.hypothesis || "가설 없음") : "–") + "</div></div>" +
        '<div class="agent" data-a="2"><div class="an">🔍 Diagnose</div><div class="as">근거를 읽는다</div><div class="av">' +
        esc((t && (t.evidence || [])[1]) || (t && (t.evidence || [])[0]) || "데이터 없음") + "</div></div>" +
        '<div class="agent" data-a="3"><div class="an">💡 Hypothesize</div><div class="as">하나의 가설</div><div class="av">' +
        esc(t ? (t.hypothesis || "–") : "–") + "</div></div>" +
        '<div class="agent" data-a="4"><div class="an">‹› Code</div><div class="as">검증 가능한 변경 1건</div><div class="av">' +
        esc(t ? (t.change || "–") : "–") + "</div></div>" +
        '<div class="agent" data-a="5"><div class="an">🛡 Review</div><div class="as">논리 · 리스크 확인</div><div class="av">' +
        esc(t ? (t.verify || "–") : "–") + "</div></div>" +
        '<div class="agent wide" style="border-color:rgba(255,154,46,.45)"><div class="an">↻ New candidate</div>' +
        '<div class="as">검증 대기 — 승인 전에는 규칙에 적용되지 않음</div><div class="av">' +
        esc(t ? ("대상: " + (t.target || "–") + " · 레이어: " + (t.layer || "–")) : "–") + "</div></div>";
      var seq = 0;
      function light() {
        if (!isVisible()) return;
        ag.querySelectorAll(".agent").forEach(function (e) { e.classList.remove("on"); });
        var all = ag.querySelectorAll(".agent");
        if (all[seq % all.length]) all[seq % all.length].classList.add("on");
        seq++;
      }
      if (!reduceMotion) { light(); every(light, 2100); } else { light(); }
    }
    var steps = $("ticketSteps");
    if (steps) {
      if (!t) steps.innerHTML = emptyBox("검증할 후보가 없습니다 — <b>데이터 없음</b><br>약점 티켓이 만들어지면 진단 → 가설 → 코드 → 리뷰 순서로 이 카드가 채워집니다.");
      else steps.innerHTML = [
        ["Issue", t.title || "–", "심각도 " + (t.severity || "–") + " · " + (t.code || "")],
        ["Hypothesis", t.hypothesis || "–", (t.evidence || []).join(" · ")],
        ["Implementation", t.change || "–", "대상 " + (t.target || "–") + " · " + (t.layer || "–")],
        ["Review & test", t.verify || "–", "상태 " + ((t.validation || {}).status || t.status || "–")]
      ].map(function (r, i) {
        return '<li><span class="tn">' + (i + 1) + '</span><div><div class="tt">' + r[0] + '</div><div class="tv">' +
          esc(r[1]) + '</div><div class="tv" style="color:#5b6c86;font-size:10px">' + esc(r[2]) + "</div></div></li>";
      }).join("");
    }
    var diff = $("changeDiff");
    if (diff) {
      if (!t) diff.innerHTML = '<span class="cm">// 티켓 없음 — 데이터 없음</span>';
      else {
        diff.innerHTML =
          '<span class="cm"># target: ' + esc(t.target || "–") + "  · layer: " + esc(t.layer || "–") + "  · ticket " + esc(t.id) + "</span>\n" +
          '<span class="cm">- 기존 규칙: ' + esc((t.evidence || [])[0] || "기록 없음") + "</span>\n" +
          '<span class="add">+ 변경(1건): ' + esc(t.change || "–") + "</span>\n" +
          '<span class="add">+ 검증: ' + esc(t.verify || "–") + "</span>\n" +
          '<span class="cm"># 적용 조건: 같은 조건 표본 ' + ((t.validation || {}).need || 20) + "건 전/후 비교 후에만</span>";
      }
      setText("changeBadge", t ? ((t.validation || {}).status || "DIFF") : "–");
    }
  }

  /* ---------------------------------------------------------------- 6. 검증 */
  function renderValidation() {
    var pk = pickDS();
    var trades = pk.ds.trades || [];
    var rs = trades.map(function (t) { return t.r; }).filter(function (r) { return r != null; });
    var m = pk.ds.metrics || {};
    var cut = Math.max(1, Math.floor(trades.length * 0.7));
    var ins = trades.slice(0, cut), oos = trades.slice(cut);
    function avgR(arr) {
      var v = arr.map(function (t) { return t.r; }).filter(function (x) { return x != null; });
      return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null;
    }
    function sumP(arr) { return arr.reduce(function (a, b) { return a + (b.p || 0); }, 0); }
    var isR = avgR(ins), oosR = avgR(oos), oosPnl = sumP(oos), isPnl = sumP(ins);
    var wf = pk.ds.wf || [];
    var wfPass = wf.filter(function (w) { return w.pass; }).length;
    var fees = m.fees || 0, pnl = m.pnl || 0;
    var stress = pnl - fees;
    var ticket = selTickets()[0] || {};
    var need = (ticket.validation || {}).need || 20;

    // 파이프라인 단계 상태
    var stages = [
      { k: "Candidate", sub: "후보 · 변경 1건", v: ticket ? ticket.id + " " + (ticket.severity || "") : "후보 없음", s: ticket ? "run" : "wait" },
      { k: "In-sample", sub: "앞 70% 구간", v: (ins.length + "건 · " + signedR(isR, 2)), s: ins.length ? (isR > 0 ? "done" : "fail") : "wait" },
      { k: "Out-of-sample", sub: "뒤 30% 구간", v: (oos.length + "건 · " + signedR(oosR, 2)), s: oos.length ? (oosPnl > 0 ? "done" : "fail") : "wait" },
      { k: "Walk-forward", sub: "창별 70/30", v: (wf.length ? wfPass + "/" + wf.length + " 창 통과" : "표본 부족"), s: wf.length ? (wfPass >= Math.ceil(wf.length / 2) ? "done" : "fail") : "wait" },
      { k: "Robustness", sub: "비용 ×2 · 몬테카를로", v: "수수료 2배 " + (stress > 0 ? "흑자" : "적자"), s: trades.length ? (stress > 0 ? "done" : "fail") : "wait" },
      { k: "Approve", sub: "승인분만 실전", v: (D.final || {}).label || "–", s: (D.final || {}).status === "APPROVED" ? "done" : (D.final || {}).status === "REJECTED" ? "fail" : "wait" }
    ];
    var pipe = $("valPipe");
    if (pipe) {
      pipe.innerHTML = stages.map(function (s, i) {
        return '<div class="pn ' + s.s + '" data-i="' + i + '"><div class="pt">' + esc(s.k) + "</div>" +
          '<div class="ps">' + esc(s.sub) + "</div><div class=\"pv\">" + esc(s.v) + "</div></div>";
      }).join("");
      var si = 0;
      function step() {
        if (!isVisible()) return;
        var all = pipe.querySelectorAll(".pn");
        all.forEach(function (e) { e.classList.remove("on"); });
        if (all[si % all.length]) all[si % all.length].classList.add("on");
        si++;
      }
      if (!reduceMotion) { step(); every(step, 1800); } else { step(); }
    }
    setText("pipeBadge", "6 STAGES · " + pk.note);
    setText("valNote", (ticket ? "후보: " + ticket.id + " — " + (ticket.change || "") : "검증할 후보가 없습니다 — 약점 티켓 0건이라 지금은 아무것도 승인 대기 상태가 아닙니다.") +
      " · 각 단계 결과는 아래 실거래 계산값입니다. 표본이 부족하면 통과시키지 않습니다.");

    // Walk-Forward 창 막대
    var wb = $("walkforward");
    if (wb) {
      setText("wfBadge", wf.length ? wfPass + "/" + wf.length + " PASS" : "데이터 없음");
      if (!wf.length) {
        wb.innerHTML = emptyBox("워크포워드를 나눌 거래가 부족합니다 — <b>데이터 없음</b><br>창마다 in-sample 70% + out-of-sample 30%가 필요합니다.");
      } else {
        var W = 620, H = 330, pl = 64, pr = 76, pt2 = 12, pb = 40;
        var ih = (H - pt2 - pb) / wf.length;
        var maxAbs = 0.5;
        wf.forEach(function (w) { maxAbs = Math.max(maxAbs, Math.abs(w.is_r || 0), Math.abs(w.oos_r || 0)); });
        var x0 = pl + 150;
        function len(v) { return Math.abs(v) / maxAbs * 130; }
        var g = "";
        g += '<line x1="' + x0 + '" y1="' + pt2 + '" x2="' + x0 + '" y2="' + (H - pb) + '" stroke="rgba(148,163,184,.3)"/>';
        wf.forEach(function (w, i) {
          var y = pt2 + i * ih + ih * 0.22;
          var isr = w.is_r || 0, oosr = w.oos_r || 0;
          g += '<text x="' + (pl - 6) + '" y="' + (y + 9) + '" fill="#8798b4" font-size="9.5" text-anchor="end" font-family="monospace">W' + w.w + " (" + w.is_n + "+" + w.oos_n + ")</text>";
          g += '<rect x="' + (isr >= 0 ? x0 : x0 - len(isr)) + '" y="' + y + '" width="' + Math.max(1, len(isr)) + '" height="7" fill="#3b9bff" opacity=".85"><title>' +
            esc("W" + w.w + " in-sample 평균 " + signedR(w.is_r, 3)) + "</title></rect>";
          g += '<rect x="' + (oosr >= 0 ? x0 : x0 - len(oosr)) + '" y="' + (y + 10) + '" width="' + Math.max(1, len(oosr)) + '" height="7" fill="#ff9a2e" opacity=".9"><title>' +
            esc("W" + w.w + " out-of-sample 평균 " + signedR(w.oos_r, 3) + " · 손익 $" + num(w.oos_pnl, 2)) + "</title></rect>";
          g += '<text x="' + (x0 + 136) + '" y="' + (y + 11) + '" fill="#ff8d99" font-size="8.5" font-family="monospace">DD $' + num(w.oos_dd, 2) + "</text>";
          g += w.pass
            ? '<text x="' + (W - 18) + '" y="' + (y + 11) + '" fill="#18c98c" font-size="13" text-anchor="end">✓</text>'
            : '<text x="' + (W - 18) + '" y="' + (y + 11) + '" fill="#ff4d5e" font-size="13" text-anchor="end">✕</text>';
        });
        g += '<text x="' + (x0 + 120) + '" y="' + (H - 14) + '" fill="#5b6c86" font-size="9" font-family="monospace">평균 R →</text>';
        g += '<text x="' + pl + '" y="' + (H - 14) + '" fill="#5b6c86" font-size="9" font-family="monospace">' + esc(pk.note) + "</text>";
        wb.innerHTML = svg(W, H, g);
      }
    }

    // 몬테카를로 팬 — 실거래 R 재표집(브라우저에서 실제 계산)
    startMonteCarlo(rs, pk);
    renderValTable({ ins: ins, oos: oos, isR: isR, oosR: oosR, oosPnl: oosPnl, isPnl: isPnl, wf: wf, wfPass: wfPass, stress: stress, fees: fees, pnl: pnl, m: m });

    // 통과 조건
    var cl = $("criteriaList");
    if (cl) {
      cl.innerHTML = ((D.criteria) || []).map(function (c) {
        return '<li class="' + (c.pass ? "ok" : "bad") + '"><span class="ci">' + (c.pass ? "✓" : "✕") + "</span>" +
          '<div><div class="cn">' + esc(c.name) + '</div><div class="cw">' + esc(c.why) + '</div></div>' +
          '<div class="cv">' + esc(c.value) + "</div></li>";
      }).join("");
    }
    var fin = D.final || {};
    var fe = $("finalStatus");
    if (fe) {
      fe.className = "final " + String(fin.status || "").toLowerCase();
      fe.innerHTML = '<span class="fs">' + esc(fin.label || "–") + '</span><span class="fw">' + esc(fin.why || "") +
        ((D.criteria || []).length ? " · " + (D.criteria || []).filter(function (c) { return !c.pass; }).length + "개 조건 미충족" : "") + "</span>";
    }
    setText("candBadge", ticket ? ticket.id + " · " + pk.note : pk.note);
  }

  function renderValTable(X) {
    var box = $("valTable");
    if (!box) return;
    var rows = [
      ["In-sample (앞 70%)", X.ins.length ? (signedR(X.isR, 3) + " · $" + num(X.isPnl, 2)) : "데이터 없음",
        X.ins.length ? (X.isR > 0 ? "pass" : "fail") : "na", X.ins.length ? (X.isR > 0 ? "PASS" : "FAIL") : "–"],
      ["Out-of-sample (뒤 30%)", X.oos.length ? (signedR(X.oosR, 3) + " · $" + num(X.oosPnl, 2)) : "데이터 없음",
        X.oos.length ? (X.oosPnl > 0 ? "pass" : "fail") : "na", X.oos.length ? (X.oosPnl > 0 ? "PASS" : "FAIL") : "–"],
      ["Walk-forward", X.wf.length ? (X.wfPass + " / " + X.wf.length + " 창") : "창 부족",
        X.wf.length ? (X.wfPass >= Math.ceil(X.wf.length / 2) ? "pass" : "fail") : "na",
        X.wf.length ? (X.wfPass >= Math.ceil(X.wf.length / 2) ? "PASS" : "FAIL") : "–"],
      ["Parameter stability", "파라미터 변형 기록 없음 — 측정 안 함", "na", "데이터 없음"],
      ["Costs ×2 stress", "$" + num(X.pnl, 2) + " → $" + num(X.stress, 2), X.pnl === 0 ? "na" : (X.stress > 0 ? "pass" : "fail"),
        X.pnl === 0 ? "–" : (X.stress > 0 ? "PASS" : "FAIL")],
      ["Monte Carlo drawdown", "계산 중…", "wait", "–"]
    ];
    box.innerHTML = rows.map(function (r) {
      return '<div class="valrow" data-k="' + esc(r[0]) + '"><span class="vn">' + esc(r[0]) + " · " + esc(r[1]) +
        '</span><span class="vv ' + r[2] + '">' + esc(r[3]) + "</span></div>";
    }).join("");
  }

  /* ---------------------------------------------------------------- 몬테카를로 */
  var MC_DEFAULT = 2000, MC_MAX = 10000, MC_STEPS_CAP = 200;
  function startMonteCarlo(rs, pk) {
    var box = $("monteCarlo");
    if (!box) return;
    if (MC && MC.timer) { clearInterval(MC.timer); }
    if (!rs || rs.length < 10) {
      box.innerHTML = emptyBox("몬테카를로를 돌릴 거래 표본이 부족합니다 — <b>데이터 없음</b><br>R이 기록된 청산 거래 " +
        (rs ? rs.length : 0) + "건 (최소 10건 필요) · 표본이 쌓이면 자동으로 계산됩니다.");
      setText("mcBadge", "표본 부족");
      setText("mcStat", "표본 부족 — 리샘플 결과는 의미가 없습니다. 이유: R 기록이 " + (rs ? rs.length : 0) + "건뿐입니다.");
      var fill0 = $("mcFill"); if (fill0) fill0.style.width = "0%";
      return;
    }
    var steps = Math.min(MC_STEPS_CAP, rs.length);
    var base = rs.slice(0, steps);
    var target = MC_DEFAULT;
    var done = 0;
    var values = new Float32Array(0);   // Float32Array(done * steps)
    var dd = [];            // 각 경로 최대낙폭(R)
    var samples = [];       // 화면에 그릴 표본 경로
    var rnd = mulberry32(20261129);
    function mulberry32(a) {
      return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        var t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }
    function runChunk(n) {
      var chunk = Math.min(n, 250);
      var add = new Float32Array(chunk * steps);
      for (var p = 0; p < chunk; p++) {
        var cum = 0, peak = 0, mdd = 0;
        var keep = (samples.length < 40 && p % 3 === 0);
        var pathVals = keep ? [] : null;
        for (var s2 = 0; s2 < steps; s2++) {
          cum += base[Math.floor(rnd() * base.length)];
          add[p * steps + s2] = cum;
          if (keep) pathVals.push(cum);
          peak = Math.max(peak, cum);
          mdd = Math.max(mdd, peak - cum);
        }
        dd.push(mdd);
        if (keep) samples.push(pathVals);
      }
      var old = values;
      values = new Float32Array(old.length + add.length);
      values.set(old); values.set(add, old.length);
      done += chunk;
      return done;
    }
    function draw() {
      if (steps < 2) { return; }
      var runs = Math.max(1, done);
      // 백분위(각 스텝) — 정렬은 40ms 예산 안에서 나눠서
      var p5 = new Float32Array(steps), p50 = new Float32Array(steps), p95 = new Float32Array(steps);
      var col = new Float32Array(runs);
      for (var s3 = 0; s3 < steps; s3++) {
        for (var r3 = 0; r3 < runs; r3++) col[r3] = values[r3 * steps + s3];
        col.sort();
        p5[s3] = col[Math.floor(runs * 0.05)];
        p50[s3] = col[Math.floor(runs * 0.5)];
        p95[s3] = col[Math.floor(runs * 0.95)];
      }
      var W = 620, H = 330, pl = 40, pr = 12, pt2 = 14, pb = 34;
      var iw = W - pl - pr, ih = H - pt2 - pb;
      var lo = 1e9, hi = -1e9;
      for (var i4 = 0; i4 < steps; i4++) { lo = Math.min(lo, p5[i4]); hi = Math.max(hi, p95[i4]); }
      if (hi - lo < 1) { hi = lo + 1; }
      function X(i5) { return pl + i5 / (steps - 1) * iw; }
      function Y(v) { return pt2 + (1 - (v - lo) / (hi - lo)) * ih; }
      var g = "";
      g += '<line x1="' + pl + '" y1="' + Y(0) + '" x2="' + (pl + iw) + '" y2="' + Y(0) + '" stroke="rgba(255,255,255,.2)" stroke-dasharray="4 5"/>';
      // 개별 경로(표본)
      samples.forEach(function (sp) {
        var pts = sp.map(function (v, i6) { return [X(i6), Y(v)]; });
        g += '<path d="' + path(pts) + '" fill="none" stroke="#ff9a2e" stroke-width=".6" opacity=".18"/>';
      });
      // 5~95 밴드
      var up = [], dn = [];
      for (var i7 = 0; i7 < steps; i7++) { up.push([X(i7), Y(p95[i7])]); dn.unshift([X(i7), Y(p5[i7])]); }
      g += '<path d="' + path(up.concat(dn), true) + '" fill="#ff9a2e" opacity=".13" stroke="#ff9a2e" stroke-opacity=".35"/>';
      g += '<path d="' + path(p50.map ? Array.from(p50).map(function (v, i8) { return [X(i8), Y(v)]; }) : []) + '" fill="none" stroke="#fff" stroke-width="1.6" opacity=".9"/>';
      g += '<text x="' + pl + '" y="' + (H - 12) + '" fill="#5b6c86" font-size="9" font-family="monospace">거래 순서 → 0 ~ ' + steps + "건</text>";
      g += '<text x="' + (pl + 4) + '" y="' + (pt2 + 10) + '" fill="#8798b4" font-size="9" font-family="monospace">누적 R · 5/50/95%</text>';
      box.innerHTML = svg(W, H, g);
      // DD 통계
      var ddSorted = dd.slice().sort(function (a, b) { return a - b; });
      var ddMed = ddSorted[Math.floor(ddSorted.length * 0.5)] || 0;
      var dd95 = ddSorted[Math.floor(ddSorted.length * 0.95)] || 0;
      var medFinal = p50[steps - 1];
      setText("mcStat", "리샘플 " + done.toLocaleString() + "회 · 표본 " + rs.length + "건의 R을 복원추출 · " +
        "중앙 최종 " + signedR(medFinal, 2) + " · 5~95% " + signedR(p5[steps - 1], 1) + " ~ " + signedR(p95[steps - 1], 1) +
        " · 최대낙폭 중앙 " + num(ddMed, 2) + "R / 95% " + num(dd95, 2) + "R");
      // 검증 표의 몬테카를로 행 갱신
      var row = null;
      document.querySelectorAll(".valrow").forEach(function (e) { if ((e.getAttribute("data-k") || "").indexOf("Monte") === 0) row = e; });
      if (row) {
        var pass = dd95 <= 10;
        row.querySelector(".vn").textContent = "Monte Carlo drawdown · 95% " + num(dd95, 2) + "R";
        var vv = row.querySelector(".vv");
        vv.className = "vv " + (pass ? "pass" : "fail");
        vv.textContent = pass ? "PASS" : "FAIL";
      }
      setText("mcBadge", done.toLocaleString() + " RUNS");
      var fill = $("mcFill");
      if (fill) fill.style.width = Math.min(100, done / target * 100) + "%";
    }
    box.innerHTML = emptyBox("몬테카를로 계산 중… 0 / " + target.toLocaleString() + "회");
    MC = { timer: setInterval(function () {
      if (!isVisible()) return;
      if (done < target) {
        runChunk(target - done);
        draw();
        if (done >= target) {
          clearInterval(MC.timer); MC.timer = null;
        }
      }
    }, 60) };
    // 첫 조각은 바로
    runChunk(250); draw();
  }

  /* ---------------------------------------------------------------- 7. 시스템 */
  function renderSystem() {
    var box = $("systemMap");
    if (!box) return;
    var finalLabel = (D.final || {}).label || "–";
    var passOK = (D.final || {}).status === "APPROVED";
    var W = 1000, H = 470;
    var nodes = [
      { x: 250, y: 90, t: "Market data", s: "OHLCV · 호가 · 12봉", c: "#3b9bff" },
      { x: 390, y: 140, t: "Strategy", s: "37개 전략 · 50팀", c: "#8b6cf0" },
      { x: 410, y: 270, t: "Backtest", s: "실시간 모의 체결", c: "#3b9bff" },
      { x: 300, y: 360, t: "Evaluate", s: "A/B/C 채점", c: "#ff9a2e" },
      { x: 150, y: 310, t: "AI agents", s: (D.tickets || []).length + "개 티켓", c: "#18c98c" },
      { x: 130, y: 170, t: "Validate", s: "표본 · 워크포워드", c: "#ff9a2e" }
    ];
    var g = "";
    // 순환 링크
    for (var i = 0; i < nodes.length; i++) {
      var a = nodes[i], b = nodes[(i + 1) % nodes.length];
      g += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="rgba(120,160,220,.28)" stroke-width="1.2" stroke-dasharray="5 6"/>';
    }
    // 게이트 다이아몬드
    g += '<polygon points="620,235 700,300 620,365 540,300" fill="rgba(255,154,46,.07)" stroke="#ff9a2e" stroke-width="1.4"/>';
    g += '<text x="620" y="292" fill="#ffd9ac" font-size="12" text-anchor="middle" font-weight="700">Pass</text>';
    g += '<text x="620" y="308" fill="#ff9a2e" font-size="9.5" text-anchor="middle" font-family="monospace">validation?</text>';
    g += '<line x1="700" y1="300" x2="760" y2="300" stroke="#18c98c" stroke-width="1.6"/>';
    g += '<text x="728" y="292" fill="#6ee7bb" font-size="10" text-anchor="middle" font-family="monospace">YES</text>';
    g += '<line x1="620" y1="365" x2="620" y2="420" stroke="#ff4d5e" stroke-width="1.4" stroke-dasharray="4 4"/>';
    g += '<text x="628" y="392" fill="#ff9aa4" font-size="10" font-family="monospace">NO</text>';
    g += '<text x="620" y="438" fill="#ff9aa4" font-size="9" text-anchor="middle" font-family="monospace">' +
      esc((D.tickets || [])[0] ? "→ " + D.tickets[0].id + " 연구 에이전트로" : "→ 연구 에이전트로") + "</text>";
    // 왼쪽 노드
    nodes.forEach(function (nd) {
      g += '<rect x="' + (nd.x - 78) + '" y="' + (nd.y - 26) + '" width="156" height="52" rx="10" fill="rgba(10,20,36,.95)" stroke="' + nd.c + '" stroke-opacity=".6"/>';
      g += '<text x="' + nd.x + '" y="' + (nd.y - 6) + '" fill="#e9eefc" font-size="11.5" text-anchor="middle" font-weight="700">' + esc(nd.t) + "</text>";
      g += '<text x="' + nd.x + '" y="' + (nd.y + 11) + '" fill="#5b6c86" font-size="8.5" text-anchor="middle" font-family="monospace">' + esc(nd.s) + "</text>";
    });
    g += '<line x1="488" y1="270" x2="540" y2="292" stroke="rgba(120,160,220,.4)" stroke-width="1.2"/>';
    // 실전 시스템 박스
    var live = [
      ["Execution engine", "모의 주문 · 체결"],
      ["Risk manager", "건당 위험 · 정지"],
      ["Live monitor", "포지션 · 오류"],
      ["Trade & model registry", "기록 · 버전"]
    ];
    g += '<rect x="770" y="60" width="212" height="330" rx="14" fill="rgba(8,22,18,.6)" stroke="rgba(24,201,140,.5)"/>';
    g += '<text x="786" y="86" fill="#6ee7bb" font-size="10" font-family="monospace" letter-spacing="1.5">LIVE SYSTEM</text>';
    g += '<text x="966" y="86" fill="#6ee7bb" font-size="8" text-anchor="end" font-family="monospace">PAPER ONLY</text>';
    live.forEach(function (l, i2) {
      var y = 108 + i2 * 66;
      g += '<rect x="786" y="' + y + '" width="180" height="46" rx="9" fill="rgba(10,30,24,.75)" stroke="rgba(24,201,140,.35)"/>';
      g += '<text x="800" y="' + (y + 19) + '" fill="#c9f4e4" font-size="10.5" font-weight="700">' + esc(l[0]) + "</text>";
      g += '<text x="800" y="' + (y + 33) + '" fill="#5b6c86" font-size="8.5" font-family="monospace">' + esc(l[1]) + "</text>";
      if (i2 < live.length - 1) g += '<line x1="876" y1="' + (y + 46) + '" x2="876" y2="' + (y + 66) + '" stroke="rgba(24,201,140,.4)"/>';
    });
    g += '<line x1="760" y1="300" x2="770" y2="300" stroke="#18c98c" stroke-width="1.6"/>';
    g += '<text x="700" y="330" fill="#6ee7bb" font-size="9" font-family="monospace">' + esc(passOK ? "APPROVED" : finalLabel) + "</text>";
    box.innerHTML = svg(W, H, g);
    setText("sysBadge", "PAPER LIVE");

    // Paper Monitor — 실운용 결과
    var acct = D.acct || {};
    var stats = [
      ["시작 잔고", money(acct.seed), "2차 모드 초기", ""],
      ["운용 잔고", money(acct.equity), "지금 계좌", cls((acct.equity || 0) - (acct.seed || 0))],
      ["총자산", money(acct.total_assets), "잔고 + 적립", "pos"],
      ["ROI", pct(acct.roi), "누적 손익 / 시드", cls(acct.roi)],
      ["누적 손익", money(acct.pnl), "확정 + 평가", cls(acct.pnl)],
      ["확정 P&L", money(acct.confirmed), "청산분", cls(acct.confirmed)],
      ["미실현", money(acct.unreal), "보유분", cls(acct.unreal)],
      ["적립(출금)", acct.redacted ? "비공개" : (acct.withdrawn == null ? "데이터 없음" : money(acct.withdrawn)),
       acct.redacted ? "공개 게시본에서 금액 비공개" : "수익금 절반 전략", ""]
    ];
    setHTML("paperStats", stats.map(function (s3) {
      return '<div class="st ' + s3[3] + '"><div class="k">' + s3[0] + '</div><div class="v">' + esc(s3[1]) + '</div><div class="s">' + esc(s3[2]) + "</div></div>";
    }).join(""));
    var pm = $("paperMonitor");
    if (pm) {
      var eq = (D.ds.p2 || {}).equity || [];
      if (eq.length < 2) {
        pm.innerHTML = emptyBox("2차 자산 곡선이 아직 1점입니다 — <b>데이터 없음</b><br>사이클이 쌓이면 곡선이 그려집니다.");
      } else {
        var vals = eq.map(function (p) { return p[1]; });
        var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
        if (hi - lo < 1) { hi = lo + 1; }
        var Wp = 560, Hp = 250, plp = 46, prp = 10, ptp = 12, pbp = 26;
        var iwp = Wp - plp - prp, ihp = Hp - ptp - pbp;
        function Xp(t, i3) { return plp + i3 / (eq.length - 1) * iwp; }
        function Yp(v) { return ptp + (1 - (v - lo) / (hi - lo)) * ihp; }
        var gp = '<defs><linearGradient id="pmg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3b9bff" stop-opacity=".45"/><stop offset="100%" stop-color="#3b9bff" stop-opacity="0"/></linearGradient></defs>';
        for (var i4 = 0; i4 <= 3; i4++) {
          var v4 = lo + (hi - lo) * i4 / 3;
          gp += '<line x1="' + plp + '" y1="' + Yp(v4) + '" x2="' + (plp + iwp) + '" y2="' + Yp(v4) + '" stroke="rgba(148,163,184,.1)"/>';
          gp += '<text x="' + (plp - 5) + '" y="' + (Yp(v4) + 3) + '" fill="#5b6c86" font-size="8.5" text-anchor="end" font-family="monospace">' + v4.toFixed(0) + "</text>";
        }
        var pp = eq.map(function (p, i5) { return [Xp(p[0], i5), Yp(p[1])]; });
        gp += '<path d="' + path(pp.concat([[pp[pp.length - 1][0], ptp + ihp], [pp[0][0], ptp + ihp]]), true) + '" fill="url(#pmg)"/>';
        gp += '<path d="' + path(pp) + '" fill="none" stroke="#3b9bff" stroke-width="1.8"/>';
        gp += '<text x="' + (plp + iwp) + '" y="' + (ptp + 10) + '" fill="#9dc2f0" font-size="9" text-anchor="end" font-family="monospace">$' + num(eq[eq.length - 1][1], 2) + "</text>";
        pm.innerHTML = svg(Wp, Hp, gp);
      }
    }
    setText("paperBadge", "PAPER ONLY · 실계좌 아님");
    setText("paperNote", "주문 API에 접속하지 않은 모의매매입니다. 숫자는 state.json의 실제 모의 체결 기록이며, 실계좌 손익이 아닙니다. 실전 전환 시 같은 화면이 실전 기록으로 채워집니다(데이터 소스만 교체).");

    // 프로젝트 표 + 팀 상하위
    var pt = $("paperTable");
    if (pt) {
      var rows = (D.projects || []).map(function (r) {
        return "<tr><td>" + esc(r.p) + "프로젝트</td><td>" + r.teams + "팀</td><td>" + money(r.initial) + "</td><td>" +
          money(r.balance) + '</td><td class="' + (r.pnl > 0 ? "p" : r.pnl < 0 ? "n" : "") + '">' + money(r.pnl) +
          "</td><td>" + pct(r.roi) + "</td><td>" + money(r.withdrawn) + "</td></tr>";
      }).join("");
      var top = (acct.top_teams || []), bot = (acct.bottom_teams || []);
      function teamRow(t) {
        return "<tr><td>Team " + esc(t.id) + "</td><td>" + (t.n || 0) + "건</td><td class=\"" +
          (t.pnl > 0 ? "p" : t.pnl < 0 ? "n" : "") + "\">" + money(t.pnl) + "</td></tr>";
      }
      pt.innerHTML = '<table><thead><tr><th>프로젝트</th><th>팀</th><th>초기</th><th>운용 잔고</th><th>손익</th><th>ROI</th><th>적립</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="7">데이터 없음</td></tr>') + "</tbody></table>" +
        '<div class="row2" style="margin-top:12px">' +
        '<div><div class="cap">팀별 상위 (청산 손익)</div><table><thead><tr><th>팀</th><th>건수</th><th>손익</th></tr></thead><tbody>' +
        ((top.length ? top.map(teamRow).join("") : '<tr><td colspan="3">청산 기록 없음 — 데이터 없음</td></tr>')) + "</tbody></table></div>" +
        '<div><div class="cap">팀별 하위</div><table><thead><tr><th>팀</th><th>건수</th><th>손익</th></tr></thead><tbody>' +
        ((bot.length ? bot.map(teamRow).join("") : '<tr><td colspan="3">청산 기록 없음 — 데이터 없음</td></tr>')) + "</tbody></table></div></div>";
    }

    // Why it works — 실제 수치로
    var wl = $("whyList");
    if (wl) {
      var m2 = (pickDS().ds.metrics) || {};
      var items = [
        ["실제 기록에서 배운다", (m2.n || 0) + "건 청산 · 기대값 " + (m2.r_avg == null ? "데이터 없음" : signedR(m2.r_avg, 2))],
        ["모든 변경을 먼저 증명한다", "티켓 " + (D.tickets || []).length + "건 · 표본 20건 검증 대기"],
        ["실전을 연구와 분리한다", "PAPER ONLY · 승인 전 규칙 불변"],
        ["매 루프마다 조금씩 단단해진다", "버전 " + ((D.versions || []).length) + "개 · 최신 v" + (D.meta.version || "–")]
      ];
      wl.innerHTML = items.map(function (it) { return "<li><span><b>" + it[0] + "</b> — " + esc(it[1]) + "</span></li>"; }).join("");
    }

    // 마지막 거래 여정
    var jr = $("journey");
    var last = D.last || {};
    if (SEL) {
      var lt2 = lastTradeFor(SEL);
      last = { trade: lt2 ? { id: lt2.i, team: lt2.n, coin: lt2.c, status: "closed", exit_reason: lt2.x, pnl: lt2.p } : null,
               stage: lt2 ? 2 : 0, stages: last.stages || [] };
    }
    if (jr) {
      setText("journeyBadge", last.trade ? last.trade.id : "기록 없음");
      var st = last.stages || [];
      if (!st.length) jr.innerHTML = emptyBox("거래 기록이 없습니다 — 데이터 없음");
      else {
        jr.innerHTML = st.map(function (s4, i6) {
          var cls2 = i6 < last.stage ? "done" : (i6 === last.stage ? "now" : "");
          var extra = "";
          if (i6 === 0 && last.trade) extra = last.trade.team + " · " + (last.trade.coin || "") + " · " + (last.trade.status || "");
          if (i6 === 1 && last.trade) extra = last.trade.exit_reason ? ("청산 " + last.trade.exit_reason) : "보유 중";
          return '<li class="' + cls2 + '">' + s4.label + '<span class="js">' + esc(extra) + "</span></li>";
        }).join("");
      }
    }
  }

  /* ---------------------------------------------------------------- 라우팅 */
  function renderPage() {
    clearTimers();
    if (MC && MC.timer) { clearInterval(MC.timer); MC = null; }
    renderMeta();
    if (PAGE === 1) renderHub();
    if (PAGE === 2) renderLayers();
    if (PAGE === 3) renderMemory();
    if (PAGE === 4) renderScores();
    if (PAGE === 5) renderTickets();
    if (PAGE === 6) renderValidation();
    if (PAGE === 7) renderSystem();
  }

  function load(cb) {
    var url = "data.json?t=" + Date.now();
    fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      D = j;
      cb(null);
    }).catch(function (e) {
      if (D) { D.__warn = "새 데이터를 읽지 못했습니다(" + e.message + ") — 마지막으로 받은 값으로 표시 중"; }
      cb(e);
    });
  }

  function boot() {
    try {
      var q = new URL(location.href).searchParams.get("team");
      SEL = Number(q || localStorage.getItem("yr_team_sel") || 0) || 0;
      if (q) { try { localStorage.setItem("yr_team_sel", String(SEL)); } catch (e2) {} }
    } catch (e) { SEL = 0; }
    load(function (err) {
      if (err && !D) {
        var w = $("dataWarn");
        if (w) {
          w.hidden = false;
          w.innerHTML = "data.json을 읽지 못했습니다. 이 폴더를 웹 서버로 열어야 데이터가 표시됩니다 " +
            "(예: <code>python -m http.server</code>) · 오류: " + esc(err.message);
        }
        return;
      }
      renderPage();
      var btn = $("refreshBtn");
      if (btn) btn.addEventListener("click", function () {
        btn.disabled = true;
        load(function () { btn.disabled = false; renderPage(); if (window.__nextRefresh) window.__nextRefresh(); });
      });
      setInterval(function () {
        if (!isVisible()) return;
        load(function () { renderPage(); if (window.__nextRefresh) window.__nextRefresh(); });
      }, REFRESH_MS);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
