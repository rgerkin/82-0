const DECADES = ["1960s", "1970s", "1980s", "1990s", "2000s", "2010s", "2020s"];
const POSITIONS = ["PG", "SG", "SF", "PF", "C"];

const state = {
  players: [],
  currentEra: null,
  currentRound: 1,
  roster: {},
  selectedPlayer: null,
};

const els = {
  roundLabel: document.getElementById("roundLabel"),
  eraLabel: document.getElementById("eraLabel"),
  slotEra: document.getElementById("slotEra"),
  spinButton: document.getElementById("spinButton"),
  spinView: document.getElementById("spinView"),
  draftView: document.getElementById("draftView"),
  completeView: document.getElementById("completeView"),
  playerList: document.getElementById("playerList"),
  rosterGrid: document.getElementById("rosterGrid"),
  liveOvr: document.getElementById("liveOvr"),
  searchInput: document.getElementById("searchInput"),
  sortSelect: document.getElementById("sortSelect"),
  resetButton: document.getElementById("resetButton"),
  positionDialog: document.getElementById("positionDialog"),
  positionPlayerName: document.getElementById("positionPlayerName"),
  positionButtons: document.getElementById("positionButtons"),
  recordValue: document.getElementById("recordValue"),
  ovrValue: document.getElementById("ovrValue"),
  shareCanvas: document.getElementById("shareCanvas"),
  downloadButton: document.getElementById("downloadButton"),
  buildAgainButton: document.getElementById("buildAgainButton"),
};

init().catch((error) => {
  els.playerList.innerHTML = `<p class="slot-empty">Failed to load Suns data: ${escapeHtml(error.message)}</p>`;
  console.error(error);
});

async function init() {
  const response = await fetch("../../data/players_flat.json");
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const rawPlayers = await response.json();
  state.players = rawPlayers
    .filter((player) => player.team === "PHX" && DECADES.includes(player.era))
    .map(normalizePlayer)
    .filter((player) => player.positions.length > 0)
    .filter((player) => ["ppg", "rpg", "apg", "spg", "bpg"].every((key) => !Number.isNaN(player[key] ?? 0)));

  els.spinButton.addEventListener("click", spin);
  els.searchInput.addEventListener("input", renderPlayerList);
  els.sortSelect.addEventListener("change", renderPlayerList);
  els.resetButton.addEventListener("click", reset);
  els.buildAgainButton.addEventListener("click", reset);
  els.downloadButton.addEventListener("click", downloadJpeg);

  render();
}

function normalizePlayer(player) {
  const positions = Array.isArray(player.positions)
    ? player.positions.filter((position) => position && position !== "nan")
    : [player.pos].filter((position) => position && position !== "nan");

  return {
    ...player,
    team: "PHX",
    decade: player.era,
    positions: positions.filter((position) => POSITIONS.includes(position)),
  };
}

function spin() {
  const validDecades = DECADES.filter((decade) => availablePlayersForEra(decade).length > 0);
  if (validDecades.length === 0) return;
  const finalEra = validDecades[Math.floor(Math.random() * validDecades.length)];
  let ticks = 0;
  els.spinButton.disabled = true;

  const timer = setInterval(() => {
    els.slotEra.textContent = DECADES[ticks % DECADES.length];
    ticks += 1;
    if (ticks >= 16) {
      clearInterval(timer);
      state.currentEra = finalEra;
      els.slotEra.textContent = finalEra;
      els.spinButton.disabled = false;
      showDraft();
    }
  }, 55);
}

function availablePlayersForEra(decade) {
  const usedNames = new Set(Object.values(state.roster).map((player) => player.player));
  const openPositions = POSITIONS.filter((position) => !state.roster[position]);
  return state.players.filter(
    (player) =>
      player.decade === decade &&
      !usedNames.has(player.player) &&
      player.positions.some((position) => openPositions.includes(position)),
  );
}

function showDraft() {
  els.spinView.classList.add("hidden");
  els.completeView.classList.add("hidden");
  els.draftView.classList.remove("hidden");
  els.eraLabel.textContent = state.currentEra;
  els.searchInput.value = "";
  renderPlayerList();
  renderStatus();
}

function renderPlayerList() {
  if (!state.currentEra) return;
  const search = els.searchInput.value.trim().toLowerCase();
  const sort = els.sortSelect.value;
  const players = availablePlayersForEra(state.currentEra)
    .filter((player) => player.player.toLowerCase().includes(search))
    .sort((a, b) => {
      if (sort === "name") return a.player.localeCompare(b.player);
      return (b[sort] || 0) - (a[sort] || 0);
    });

  if (players.length === 0) {
    els.playerList.innerHTML = '<p class="slot-empty">No valid Suns players available for the open positions.</p>';
    return;
  }

  els.playerList.replaceChildren(
    ...players.map((player) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "player-row";
      button.innerHTML = `
        <span>
          <span class="player-name">${escapeHtml(player.player)}</span>
          <span class="player-meta">PHX · ${player.decade} · ${player.positions.join(" / ")}</span>
        </span>
        <span class="player-stats">
          <span>${formatStat(player.ppg)} PPG</span>
          <span>${formatStat(player.rpg)} RPG</span>
          <span>${formatStat(player.apg)} APG</span>
          <span>${formatStat(player.spg)} SPG</span>
          <span>${formatStat(player.bpg)} BPG</span>
        </span>
      `;
      button.addEventListener("click", () => openPositionDialog(player));
      return button;
    }),
  );
}

function openPositionDialog(player) {
  state.selectedPlayer = player;
  els.positionPlayerName.textContent = player.player;
  els.positionButtons.replaceChildren(
    ...POSITIONS.map((position) => {
      const button = document.createElement("button");
      button.type = "button";
      button.value = position;
      button.className = "position-button";
      button.textContent = position;
      button.disabled = Boolean(state.roster[position]) || !player.positions.includes(position);
      button.addEventListener("click", () => placePlayer(position));
      return button;
    }),
  );
  els.positionDialog.showModal();
}

function placePlayer(position) {
  if (!state.selectedPlayer) return;
  state.roster[position] = state.selectedPlayer;
  state.selectedPlayer = null;
  els.positionDialog.close();

  if (Object.keys(state.roster).length === POSITIONS.length) {
    showComplete();
    return;
  }

  state.currentRound += 1;
  state.currentEra = null;
  els.eraLabel.textContent = "--";
  els.slotEra.textContent = "----";
  els.draftView.classList.add("hidden");
  els.spinView.classList.remove("hidden");
  render();
}

function showComplete() {
  const result = calculateTeamResult(Object.values(state.roster));
  els.recordValue.textContent = `${result.wins}-${result.losses} ${result.grade}`;
  els.ovrValue.textContent = String(Math.round(result.teamOvr));
  els.draftView.classList.add("hidden");
  els.spinView.classList.add("hidden");
  els.completeView.classList.remove("hidden");
  drawShareCanvas(result);
  render();
}

function reset() {
  state.currentEra = null;
  state.currentRound = 1;
  state.roster = {};
  state.selectedPlayer = null;
  els.eraLabel.textContent = "--";
  els.slotEra.textContent = "----";
  els.draftView.classList.add("hidden");
  els.completeView.classList.add("hidden");
  els.spinView.classList.remove("hidden");
  render();
}

function render() {
  renderStatus();
  renderRoster();
  els.liveOvr.textContent = calculateTeamResult(Object.values(state.roster)).teamOvr.toFixed(1);
}

function renderStatus() {
  els.roundLabel.textContent = `${Math.min(state.currentRound, 5)} / 5`;
  els.eraLabel.textContent = state.currentEra || "--";
}

function renderRoster() {
  els.rosterGrid.replaceChildren(
    ...POSITIONS.map((position) => {
      const player = state.roster[position];
      const row = document.createElement("div");
      row.className = "roster-slot";
      row.innerHTML = `
        <span class="position-badge ${position.toLowerCase()}">${position}</span>
        <span>
          ${
            player
              ? `<span class="player-name">${escapeHtml(player.player)}</span><span class="player-meta">PHX · ${player.decade}</span>`
              : '<span class="slot-empty">Open slot</span>'
          }
        </span>
      `;
      return row;
    }),
  );
}

function calculateTeamResult(players) {
  if (players.length === 0) {
    return { teamOvr: 0, wins: 0, losses: 82, grade: "F", label: "TANKING", color: "#ef4444" };
  }
  const { adjustedSpg, adjustedBpg } = adjustSpgBpg(players);
  const ppg = players.reduce((sum, player) => sum + (player.ppg || 0), 0);
  const rpg = players.reduce((sum, player) => sum + (player.rpg || 0), 0);
  const apg = players.reduce((sum, player) => sum + (player.apg || 0), 0);
  const teamOvr =
    Math.round(
      100 *
        (ppg / 133.4 * 0.46 +
          rpg / 39.7 * 0.25 +
          apg / 29.3 * 0.18 +
          adjustedSpg / 6.1 * 0.07 +
          adjustedBpg / 3.2 * 0.04) *
        10,
    ) / 10;
  const wins = Math.round(82 * Math.pow(Math.min(teamOvr / 110, 1), 1.15));
  return { teamOvr, wins, losses: 82 - wins, ...gradeForWins(wins) };
}

function adjustSpgBpg(players) {
  const spg = players.filter((player) => player.spg > 0).map((player) => player.spg);
  const bpg = players.filter((player) => player.bpg > 0).map((player) => player.bpg);
  return {
    adjustedSpg: spg.reduce((sum, value) => sum + value, 0) * (spg.length > 0 ? 5 / spg.length : 1),
    adjustedBpg: bpg.reduce((sum, value) => sum + value, 0) * (bpg.length > 0 ? 5 / bpg.length : 1),
  };
}

function gradeForWins(wins) {
  const grades = [
    { minWins: 80, grade: "S", label: "PERFECT", color: "#a855f7" },
    { minWins: 72, grade: "A+", label: "HISTORIC", color: "#22c55e" },
    { minWins: 62, grade: "A", label: "DYNASTY", color: "#22c55e" },
    { minWins: 57, grade: "B", label: "CONTENDER", color: "#3b82f6" },
    { minWins: 50, grade: "C", label: "PLAYOFF", color: "#f59e0b" },
    { minWins: 40, grade: "D", label: "LOTTERY", color: "#64748b" },
    { minWins: 0, grade: "F", label: "TANKING", color: "#ef4444" },
  ];
  return grades.find((grade) => wins >= grade.minWins) || grades.at(-1);
}

function drawShareCanvas(result) {
  const canvas = els.shareCanvas;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0b1020";
  ctx.fillRect(0, 0, 720, 900);
  ctx.fillStyle = "#e56020";
  ctx.fillRect(0, 0, 720, 7);
  ctx.fillStyle = "#9ca3b7";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.fillText("P R O J E C T E D   R E C O R D", 40, 60);
  ctx.textAlign = "right";
  ctx.fillText("TEAM OVR", 680, 60);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 92px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`${result.wins}-${result.losses}`, 40, 150);
  ctx.fillStyle = "#a855f7";
  ctx.fillText(result.grade, 300, 150);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 60px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(String(Math.round(result.teamOvr)), 680, 130);
  ctx.textAlign = "left";

  ctx.fillStyle = "#1f3c72";
  roundRect(ctx, 40, 168, 180, 32, 16);
  ctx.fill();
  ctx.fillStyle = "#f9a01b";
  ctx.font = "800 16px system-ui, sans-serif";
  ctx.fillText("SUNS ONLY", 62, 190);
  ctx.strokeStyle = "#283149";
  ctx.beginPath();
  ctx.moveTo(40, 218);
  ctx.lineTo(680, 218);
  ctx.stroke();

  POSITIONS.forEach((position, index) => {
    const player = state.roster[position];
    const y = 244 + index * 122;
    ctx.fillStyle = "#151b2d";
    roundRect(ctx, 64, y, 616, 94, 14);
    ctx.fill();
    ctx.fillStyle = position === "SG" || position === "PF" ? "#d11242" : position === "PG" ? "#3d1a78" : "#e56020";
    roundRect(ctx, 64, y + 18, 68, 58, 10);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 25px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(position, 98, y + 56);
    ctx.textAlign = "left";
    ctx.font = "900 32px system-ui, sans-serif";
    ctx.fillText(player.player, 160, y + 44);
    ctx.fillStyle = "#a8b0c4";
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.fillText(`PHX · ${player.decade}`, 160, y + 76);
  });

  ctx.fillStyle = "#9ca3b7";
  ctx.font = "700 18px system-ui, sans-serif";
  ctx.fillText("82-0 Suns local edition", 40, 858);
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
  link.download = "suns-82-0.jpg";
  link.href = els.shareCanvas.toDataURL("image/jpeg", 0.95);
  link.click();
}

function formatStat(value) {
  return value === null || value === undefined || Number.isNaN(value) ? "0.0" : Number(value).toFixed(1);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
