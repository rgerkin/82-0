const SHEET_CSV_URL =
  "https://docs.google.com/spreadsheets/d/1CQEDTOP2Iu9oi7RowutCuYlnTmXqt2siVWzvcuAerfE/export?format=csv&gid=0";

const ROUNDS = 5;
const POSITIONS = ["PG", "SG", "SF", "PF", "C"];
const state = {
  rows: [],
  combos: [],
  currentCombo: null,
  round: 1,
  lineup: {},
  selectedPlayer: null,
};

const els = {
  loadingView: document.getElementById("loadingView"),
  spinView: document.getElementById("spinView"),
  draftView: document.getElementById("draftView"),
  completeView: document.getElementById("completeView"),
  roundLabel: document.getElementById("roundLabel"),
  teamLabel: document.getElementById("teamLabel"),
  yearLabel: document.getElementById("yearLabel"),
  wheelTeam: document.getElementById("wheelTeam"),
  wheelYear: document.getElementById("wheelYear"),
  spinButton: document.getElementById("spinButton"),
  resetButton: document.getElementById("resetButton"),
  playerList: document.getElementById("playerList"),
  searchInput: document.getElementById("searchInput"),
  sortSelect: document.getElementById("sortSelect"),
  lineupList: document.getElementById("lineupList"),
  liveOvr: document.getElementById("liveOvr"),
  dataNote: document.getElementById("dataNote"),
  recordValue: document.getElementById("recordValue"),
  ovrValue: document.getElementById("ovrValue"),
  shareCanvas: document.getElementById("shareCanvas"),
  downloadButton: document.getElementById("downloadButton"),
  buildAgainButton: document.getElementById("buildAgainButton"),
  positionDialog: document.getElementById("positionDialog"),
  positionPlayerName: document.getElementById("positionPlayerName"),
  positionButtons: document.getElementById("positionButtons"),
};

init().catch((error) => {
  console.error(error);
  els.loadingView.innerHTML = `<p>Could not load the RAMMS sheet: ${escapeHtml(error.message)}</p>`;
});

async function init() {
  const sheetUrl = new URL(SHEET_CSV_URL);
  sheetUrl.searchParams.set("cacheBust", String(Date.now()));
  const response = await fetch(sheetUrl, { cache: "no-store" });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const csv = await response.text();
  state.rows = parseCsv(csv)
    .map(normalizeRow)
    .filter((row) => row.team && row.year && row.player && row.positions.length > 0);
  state.combos = uniqueCombos(state.rows);

  if (state.combos.length === 0) throw new Error("No Team/Year rows found");

  els.spinButton.addEventListener("click", spin);
  els.resetButton.addEventListener("click", reset);
  els.searchInput.addEventListener("input", renderPlayers);
  els.sortSelect.addEventListener("change", renderPlayers);
  els.downloadButton.addEventListener("click", downloadJpeg);
  els.buildAgainButton.addEventListener("click", reset);
  els.positionDialog.addEventListener("close", () => {
    state.selectedPlayer = null;
  });

  const imputed = state.rows.filter((row) => row.imputed.length > 0).length;
  els.dataNote.textContent = `${state.rows.length} sheet rows loaded. ${imputed} rows use seeded placeholder stats where values are blank.`;
  els.loadingView.classList.add("hidden");
  els.spinView.classList.remove("hidden");
  render();
}

function parseCsv(csv) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < csv.length; i += 1) {
    const char = csv[i];
    const next = csv[i + 1];
    if (quoted) {
      if (char === '"' && next === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n") {
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else if (char !== "\r") {
      value += char;
    }
  }

  row.push(value);
  rows.push(row);
  const headers = rows.shift().map((header) => header.trim().toLowerCase());
  return rows
    .filter((values) => values.some((cell) => cell.trim()))
    .map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function normalizeRow(row) {
  const base = {
    team: clean(row.team),
    year: clean(row.year),
    player: clean(row.player),
    positions: parsePositions(row.position),
  };
  const imputed = [];
  for (const key of ["points", "rebounds", "assists", "steals", "blocks"]) {
    const rawValue = clean(row[key]);
    const value = Number(rawValue);
    if (rawValue !== "" && Number.isFinite(value)) {
      base[key] = value;
    } else {
      base[key] = imputeStat(base, key);
      imputed.push(key);
    }
  }
  base.imputed = imputed;
  return base;
}

function parsePositions(value) {
  return clean(value)
    .split(",")
    .map((position) => position.trim().toUpperCase().replace(/\s+/g, ""))
    .filter((position) => POSITIONS.includes(position));
}

function uniqueCombos(rows) {
  const seen = new Set();
  const combos = [];
  for (const row of rows) {
    const key = `${row.team}|||${row.year}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combos.push({ team: row.team, year: row.year });
  }
  return combos;
}

function spin() {
  const available = state.combos.filter((combo) => availablePlayers(combo).length > 0);
  if (available.length === 0) return;
  const finalCombo = available[Math.floor(Math.random() * available.length)];
  let tick = 0;
  els.spinButton.disabled = true;

  const timer = setInterval(() => {
    const combo = available[tick % available.length];
    els.wheelTeam.textContent = combo.team;
    els.wheelYear.textContent = combo.year;
    tick += 1;
    if (tick >= 18) {
      clearInterval(timer);
      state.currentCombo = finalCombo;
      els.wheelTeam.textContent = finalCombo.team;
      els.wheelYear.textContent = finalCombo.year;
      els.spinButton.disabled = false;
      showDraft();
    }
  }, 55);
}

function availablePlayers(combo = state.currentCombo) {
  if (!combo) return [];
  const used = new Set(Object.values(state.lineup).map((row) => row.player));
  const openPositions = POSITIONS.filter((position) => !state.lineup[position]);
  return state.rows.filter(
    (row) =>
      row.team === combo.team &&
      row.year === combo.year &&
      !used.has(row.player) &&
      row.positions.some((position) => openPositions.includes(position)),
  );
}

function showDraft() {
  els.spinView.classList.add("hidden");
  els.completeView.classList.add("hidden");
  els.draftView.classList.remove("hidden");
  els.searchInput.value = "";
  render();
  renderPlayers();
}

function renderPlayers() {
  if (!state.currentCombo) return;
  const search = els.searchInput.value.trim().toLowerCase();
  const sort = els.sortSelect.value;
  const players = availablePlayers()
    .filter((row) => row.player.toLowerCase().includes(search))
    .sort((a, b) => {
      if (sort === "name") return a.player.localeCompare(b.player);
      return b[sort] - a[sort];
    });

  if (players.length === 0) {
    els.playerList.innerHTML = '<p class="empty">No available players for this Team/Year.</p>';
    return;
  }

  els.playerList.replaceChildren(
    ...players.map((row) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "player-row";
      button.innerHTML = `
          <span>
          <span class="player-name">${escapeHtml(row.player)}</span>
          <span class="player-meta">${escapeHtml(row.team)} · ${escapeHtml(row.year)} · ${row.positions.join(" / ")}${row.imputed.length ? " · placeholders" : ""}</span>
        </span>
        <span class="player-stats">
          <span>${row.points.toFixed(1)} PTS</span>
          <span>${row.rebounds.toFixed(1)} REB</span>
          <span>${row.assists.toFixed(1)} AST</span>
          <span>${row.steals.toFixed(1)} STL</span>
          <span>${row.blocks.toFixed(1)} BLK</span>
        </span>
      `;
      button.addEventListener("click", () => openPositionDialog(row));
      return button;
    }),
  );
}

function openPositionDialog(row) {
  state.selectedPlayer = row;
  els.positionPlayerName.textContent = row.player;
  els.positionButtons.replaceChildren(
    ...POSITIONS.map((position) => {
      const button = document.createElement("button");
      button.type = "button";
      button.value = position;
      button.className = "position-button";
      button.textContent = position;
      button.disabled = Boolean(state.lineup[position]) || !row.positions.includes(position);
      button.addEventListener("click", () => choosePlayer(position));
      return button;
    }),
  );
  els.positionDialog.showModal();
}

function choosePlayer(position) {
  if (!state.selectedPlayer) return;
  state.lineup[position] = state.selectedPlayer;
  state.selectedPlayer = null;
  els.positionDialog.close();

  if (Object.keys(state.lineup).length === ROUNDS) {
    showComplete();
    return;
  }
  state.round += 1;
  state.currentCombo = null;
  els.wheelTeam.textContent = "----";
  els.wheelYear.textContent = "----";
  els.draftView.classList.add("hidden");
  els.spinView.classList.remove("hidden");
  render();
}

function showComplete() {
  const result = calculateResult(Object.values(state.lineup));
  els.recordValue.textContent = `${result.wins}-${result.losses} ${result.grade}`;
  els.ovrValue.textContent = String(Math.round(result.teamOvr));
  els.draftView.classList.add("hidden");
  els.spinView.classList.add("hidden");
  els.completeView.classList.remove("hidden");
  drawShareCanvas(result);
  render();
}

function reset() {
  state.currentCombo = null;
  state.round = 1;
  state.lineup = {};
  state.selectedPlayer = null;
  els.wheelTeam.textContent = "----";
  els.wheelYear.textContent = "----";
  els.draftView.classList.add("hidden");
  els.completeView.classList.add("hidden");
  els.loadingView.classList.add("hidden");
  els.spinView.classList.remove("hidden");
  render();
}

function render() {
  els.roundLabel.textContent = `${Math.min(state.round, ROUNDS)} / ${ROUNDS}`;
  els.teamLabel.textContent = state.currentCombo?.team || "--";
  els.yearLabel.textContent = state.currentCombo?.year || "--";
  els.liveOvr.textContent = calculateResult(Object.values(state.lineup)).teamOvr.toFixed(1);
  renderLineup();
}

function renderLineup() {
  els.lineupList.replaceChildren(
    ...POSITIONS.map((position, index) => {
      const row = state.lineup[position] || null;
      const slot = document.createElement("div");
      slot.className = "lineup-slot";
      slot.innerHTML = `
        <span class="pick-badge">${position}</span>
        <span>
          ${
            row
              ? `<span class="player-name">${escapeHtml(row.player)}</span><span class="player-meta">${escapeHtml(row.team)} · ${escapeHtml(row.year)}</span>`
              : '<span class="empty">Open pick</span>'
          }
        </span>
      `;
      return slot;
    }),
  );
}

function calculateResult(lineup) {
  if (lineup.length === 0) {
    return { teamOvr: 0, wins: 0, losses: 82, grade: "F" };
  }
  const points = sum(lineup, "points");
  const rebounds = sum(lineup, "rebounds");
  const assists = sum(lineup, "assists");
  const steals = sum(lineup, "steals");
  const blocks = sum(lineup, "blocks");

  const teamOvr =
    Math.round(
      100 *
        (points / 120 * 0.46 +
          rebounds / 45 * 0.24 +
          assists / 28 * 0.18 +
          steals / 8 * 0.07 +
          blocks / 5 * 0.05) *
        10,
    ) / 10;
  const wins = Math.round(82 * Math.pow(Math.min(teamOvr / 110, 1), 1.15));
  return { teamOvr, wins, losses: 82 - wins, grade: gradeForWins(wins), points, rebounds, assists, steals, blocks };
}

function gradeForWins(wins) {
  if (wins >= 80) return "S";
  if (wins >= 72) return "A+";
  if (wins >= 62) return "A";
  if (wins >= 57) return "B";
  if (wins >= 50) return "C";
  if (wins >= 40) return "D";
  return "F";
}

function sum(lineup, key) {
  return lineup.reduce((total, row) => total + row[key], 0);
}

function imputeStat(row, key) {
  const ranges = {
    points: [4, 22],
    rebounds: [1, 10],
    assists: [0, 7],
    steals: [0, 4],
    blocks: [0, 3],
  };
  const [min, max] = ranges[key];
  const seed = hash(`${row.team}|${row.year}|${row.player}|${key}`);
  return Math.round((min + (seed / 0xffffffff) * (max - min)) * 10) / 10;
}

function hash(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function drawShareCanvas(result) {
  const canvas = els.shareCanvas;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0b1020";
  ctx.fillRect(0, 0, 720, 900);
  ctx.fillStyle = "#d71920";
  ctx.fillRect(0, 0, 720, 7);
  ctx.fillStyle = "#9aa4b8";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.fillText("P R O J E C T E D   R E C O R D", 40, 60);
  ctx.textAlign = "right";
  ctx.fillText("TEAM OVR", 680, 60);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 88px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`${result.wins}-${result.losses}`, 40, 148);
  ctx.fillStyle = "#f5b335";
  ctx.fillText(result.grade, 285, 148);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 58px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(String(Math.round(result.teamOvr)), 680, 128);
  ctx.textAlign = "left";

  ctx.fillStyle = "#17345f";
  roundRect(ctx, 40, 168, 150, 32, 16);
  ctx.fill();
  ctx.fillStyle = "#f5b335";
  ctx.font = "800 16px system-ui, sans-serif";
  ctx.fillText("RAMMS", 64, 190);
  ctx.strokeStyle = "#2c3547";
  ctx.beginPath();
  ctx.moveTo(40, 218);
  ctx.lineTo(680, 218);
  ctx.stroke();

  POSITIONS.forEach((position, index) => {
    const row = state.lineup[position];
    const y = 244 + index * 122;
    ctx.fillStyle = "#151b2d";
    roundRect(ctx, 64, y, 616, 94, 14);
    ctx.fill();
    ctx.fillStyle = ["#2461a8", "#d71920", "#16875d", "#a855f7", "#f5b335"][index % 5];
    roundRect(ctx, 64, y + 18, 68, 58, 10);
    ctx.fill();
    ctx.fillStyle = index === 4 ? "#130902" : "#ffffff";
    ctx.font = "900 25px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(position, 98, y + 56);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 31px system-ui, sans-serif";
    ctx.fillText(row.player, 160, y + 44);
    ctx.fillStyle = "#a8b0c4";
    ctx.font = "700 21px system-ui, sans-serif";
    ctx.fillText(`${row.team} · ${row.year}`, 160, y + 76);
  });

  ctx.fillStyle = "#9aa4b8";
  ctx.font = "700 18px system-ui, sans-serif";
  ctx.fillText("RAMMS local edition", 40, 858);
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function downloadJpeg() {
  const link = document.createElement("a");
  link.download = "ramms-82-0.jpg";
  link.href = els.shareCanvas.toDataURL("image/jpeg", 0.95);
  link.click();
}

function clean(value) {
  return String(value ?? "").trim();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
