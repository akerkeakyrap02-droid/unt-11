// "My Progress" page and "Retry my mistakes" mode (students only).
import { WEAK_BELOW, STRONG_FROM, MIN_TOPIC_ANSWERS } from "./config.js";

const LETTERS = "ABCDEFGH";

// Rating shown for a topic. Always icon + words, never colour alone.
function rating(t) {
  if (!t.graded) return { cls: "grey", label: "○ Not started" };
  if (t.graded < MIN_TOPIC_ANSWERS) return { cls: "grey", label: "… Not enough answers yet" };
  if (t.percent < WEAK_BELOW) return { cls: "red", label: "! Needs revision" };
  if (t.percent < STRONG_FROM) return { cls: "yellow", label: "◐ Almost there" };
  return { cls: "green", label: "✓ Strong" };
}

// Line chart of score % over time, drawn as SVG (no library).
function lineChart(points, fmtDate) {
  const W = 320, H = 160, L = 30, R = 8, T = 8, B = 22;
  const x = (i) => (points.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (points.length - 1));
  const y = (p) => T + ((100 - p) * (H - T - B)) / 100;
  const grid = [0, 50, 100].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/>
    <text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${v}%</text>`).join("");
  const line = points.map((p, i) => `${x(i)},${y(p.percent ?? 0)}`).join(" ");
  const dots = points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.percent ?? 0)}" r="3"><title>${fmtDate(p.submitted_at)}: ${p.percent}%</title></circle>`).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Score by date">${grid}
    <polyline points="${line}"/>${dots}
    <text x="${L}" y="${H - 6}">${fmtDate(points[0].submitted_at)}</text>
    ${points.length > 1 ? `<text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtDate(points.at(-1).submitted_at)}</text>` : ""}</svg>`;
}

export async function renderProgress(ctx) {
  const { supabase, esc, showPage, fmtDate, stem, matchItems, showAns } = ctx;
  const head = `<a class="back" href="#/">&larr; All topics</a><h1>My Progress</h1>`;
  showPage(`${head}<p class="empty">Loading...</p>`, false);

  const res = await Promise.all([
    supabase.from("my_summary").select("*").single(),
    supabase.from("my_test_scores").select("*").order("submitted_at", { ascending: false }),
    supabase.from("my_history").select("*").order("submitted_at"),
    supabase.from("my_topic_accuracy").select("*").order("sort_order"),
    supabase.rpc("my_mistakes", { p_limit: 20 }),
  ]);
  const failed = res.find((r) => r.error);
  if (failed) return showPage(`${head}<p class="msg error">Could not load your progress: ${esc(failed.error.message)}</p>`, false);
  const [sum, scores, history, topics, mistakes] = res.map((r) => r.data);

  if (!history.length) {
    return showPage(`${head}<div class="card"><p>Take your first test to see your progress here.</p>
      <a class="btn" href="#/">Choose a test</a></div>`, false);
  }

  const latest = scores[0];
  const stat = (label, value, sub = "") => `<div class="card stat"><span class="hint">${label}</span><b>${value}</b><span class="hint">${sub}</span></div>`;
  const rated = topics.filter((t) => t.graded >= MIN_TOPIC_ANSWERS);
  const weakest = rated.filter((t) => t.percent < STRONG_FROM).sort((a, b) => a.percent - b.percent).slice(0, 5);
  const topicRow = (t, button) => {
    const r = rating(t);
    return `<li><span class="grow">${esc(t.title)}${t.graded ? ` <span class="hint">${t.percent}% of ${t.graded}</span>` : ""}</span>
      <span class="tag ${r.cls}">${r.label}</span>
      ${button ? `<a class="btn small" href="#/topic/${esc(t.topic_id)}">Practice this topic</a>` : ""}</li>`;
  };
  const answerOf = (m) => showAns({ type: m.type, options: m.options }, m.correct_answer);

  showPage(`${head}
    <div class="stat-grid">
      ${stat("Average score", `${sum.average_percent ?? 0}%`, "best result of each test")}
      ${stat("Tests completed", `${sum.completed} / ${sum.available}`)}
      ${stat("Questions answered", sum.answered, `${sum.accuracy ?? 0}% accuracy`)}
      ${latest ? stat("Latest test", `${Number(latest.score)}/${Number(latest.max_score)}`, esc(latest.title)) : ""}
    </div>
    <div class="card"><h2>Progress over time</h2>${lineChart(history, fmtDate)}</div>
    <div class="card"><h2>Score per test</h2>
      <label class="hint">Sort by <select id="sort"><option value="date">Date</option><option value="score">Score</option><option value="topic">Topic</option></select></label>
      <div class="tablewrap"><table class="results"><thead><tr><th>Test</th><th>Latest score</th><th>Topic</th><th>Date</th><th>Attempts</th></tr></thead>
      <tbody id="rows"></tbody></table></div></div>
    <div class="card"><h2>What to revise</h2>
      <h3>Revise these first</h3>
      ${weakest.length ? `<ul class="topics-rated">${weakest.map((t) => topicRow(t, true)).join("")}</ul>`
        : `<p class="empty">${rated.length ? "No weak topics. Well done!" : "Answer a few more questions to see your weak topics."}</p>`}
      <details><summary>All topics</summary><ul class="topics-rated">${topics.map((t) => topicRow(t, false)).join("")}</ul></details>
    </div>
    <div class="card"><h2>Questions you miss most</h2>
      ${mistakes.length ? `<p><a class="btn" href="#/retry">Retry my mistakes</a></p>` + mistakes.map((m) => {
        const s = stem({ text: m.q_text, type: m.type });
        return `<details class="mistake"><summary>${esc(m.q_text.split("\n").join(" "))} <span class="hint">wrong ${m.times_wrong}&times; &middot; ${esc(m.topic)}</span></summary>
          ${m.passage ? `<div class="passage">${esc(m.passage)}</div>` : ""}${s.body}
          ${m.type === "matching" ? `<ol>${matchItems({ text: m.q_text }).map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
            <p class="hint">${(m.options || []).map((o, i) => `${LETTERS[i]}) ${esc(o)}`).join("&nbsp; ")}</p>` : ""}
          <p class="ans">Correct answer: <b>${answerOf(m)}</b></p>
          ${m.explanation ? `<p class="hint">${esc(m.explanation)}</p>` : ""}</details>`;
      }).join("") : `<p class="empty">No mistakes yet.</p>`}
    </div>`, false);

  const sorters = {
    date: (a, b) => new Date(b.submitted_at) - new Date(a.submitted_at),
    score: (a, b) => b.percent - a.percent,
    topic: (a, b) => a.topic.localeCompare(b.topic),
  };
  const draw = () => {
    const by = document.getElementById("sort").value;
    document.getElementById("rows").innerHTML = [...scores].sort(sorters[by]).map((r) => `<tr>
      <td>${esc(r.title)}</td>
      <td><b>${Number(r.score)}/${Number(r.max_score)}</b> (${r.percent}%)
        <span class="meter" aria-hidden="true"><i style="width:${r.percent}%"></i></span></td>
      <td>${esc(r.topic)}</td><td>${fmtDate(r.submitted_at)}</td>
      <td>${r.attempts}</td></tr>`).join("");
  };
  document.getElementById("sort").addEventListener("change", draw);
  draw();
}

export async function renderRetry(ctx) {
  const { supabase, esc, showPage, stem, matchItems, showAns } = ctx;
  const head = `<a class="back" href="#/progress">&larr; My Progress</a><h1>Retry my mistakes</h1>`;
  showPage(`${head}<p class="empty">Loading...</p>`, false);
  const { data: list, error } = await supabase.rpc("my_mistakes", { p_limit: 10 });
  if (error) return showPage(`${head}<p class="msg error">${esc(error.message)}</p>`, false);
  if (!list.length) return showPage(`${head}<p class="empty">No mistakes to retry. Well done!</p>`, false);

  const choice = (m, i, o, j) => `<label class="retry-opt"><input type="${m.type === "multiple" ? "checkbox" : "radio"}" name="r${i}" value="${LETTERS[j]}"> ${LETTERS[j]}) ${esc(o)}</label>`;
  const inputs = (m, i) => {
    if (m.type === "matching") {
      return matchItems({ text: m.q_text }).map((t, n) => `<label class="retry-opt">${n + 1}. ${esc(t)}
          <select data-i="${n}"><option value="">?</option>${m.options.map((_, j) => `<option>${LETTERS[j]}</option>`).join("")}</select></label>`).join("")
        + `<p class="hint">${m.options.map((o, j) => `${LETTERS[j]}) ${esc(o)}`).join("&nbsp; ")}</p>`;
    }
    if (m.type === "single" || m.type === "multiple") return m.options.map((o, j) => choice(m, i, o, j)).join("");
    return `<input class="qinput" type="text" autocomplete="off" autocapitalize="none" placeholder="Your answer">`;
  };
  const read = (m, el) => {
    if (m.type === "matching") return [...el.querySelectorAll("select")].map((s) => s.value || null);
    if (m.type === "single") return el.querySelector("input:checked")?.value ?? null;
    if (m.type === "multiple") return [...el.querySelectorAll("input:checked")].map((b) => b.value);
    return el.querySelector(".qinput").value;
  };

  showPage(`${head}<p class="hint">Practice only. Your official scores do not change.</p>
    ${list.map((m, i) => {
      const s = stem({ text: m.q_text, type: m.type });
      return `<section class="qcard" id="r-${i}"><div class="qhead"><span class="qnum">${i + 1}</span>${s.head}</div>
        ${m.passage ? `<div class="passage">${esc(m.passage)}</div>` : ""}${s.body}${inputs(m, i)}<div class="verdict-box" role="status"></div></section>`;
    }).join("")}
    <p id="msg" class="msg" role="alert"></p><button class="btn" id="check" type="button">Check answers</button>`, false);

  document.getElementById("check").addEventListener("click", async (e) => {
    e.target.disabled = true;
    const out = await Promise.all(list.map((m, i) =>
      supabase.rpc("check_retry", { p_question: m.question_id, p_answer: read(m, document.getElementById(`r-${i}`)) })));
    const bad = out.find((r) => r.error);
    if (bad) { e.target.disabled = false; document.getElementById("msg").textContent = bad.error.message; return; }
    list.forEach((m, i) => {
      const card = document.getElementById(`r-${i}`);
      const ok = out[i].data === true;
      card.classList.add(ok ? "right" : "wrong");
      card.querySelectorAll("input,select").forEach((x) => (x.disabled = true));
      card.querySelector(".verdict-box").innerHTML = `<p class="ans"><b>${ok ? "&#10003; Correct" : "&#10007; Wrong"}</b>${
        ok ? "" : ` &middot; Correct answer: ${showAns({ type: m.type, options: m.options }, m.correct_answer)}`}</p>
        ${m.explanation ? `<p class="hint">${esc(m.explanation)}</p>` : ""}`;
    });
    document.getElementById("msg").className = "msg ok";
    document.getElementById("msg").textContent = `You got ${out.filter((r) => r.data === true).length} of ${list.length} correct.`;
  });
}
