"use strict";

const shiftStart = 8 * 60 + 30;
const shiftEnd = 18 * 60;
const shiftProgress = document.getElementById("shift-progress");
const shiftPercent = document.getElementById("shift-percent");
const shiftStatus = document.getElementById("shift-status");
const neonDate = document.getElementById("neon-date");
const weekdayFormat = new Intl.DateTimeFormat("zh-CN", { weekday: "long" });

function updateShift(now = new Date()) {
  const date = localDate(now);
  if (neonDate.dateTime !== date) {
    neonDate.dateTime = date;
    document.getElementById("date-digits").textContent = date.slice(5).replace("-", " / ");
    document.getElementById("date-weekday").textContent = weekdayFormat.format(now);
  }
  const minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const elapsed = Math.min(shiftEnd, Math.max(shiftStart, minutes)) - shiftStart;
  const ratio = elapsed / (shiftEnd - shiftStart);
  shiftProgress.value = ratio;
  shiftPercent.textContent = Math.floor(ratio * 100) + "%";
  if (minutes < shiftStart) {
    shiftStatus.textContent = "尚未开始";
  } else if (minutes >= shiftEnd) {
    shiftStatus.textContent = "今日已下班";
  } else {
    const remaining = Math.ceil(shiftEnd - minutes);
    shiftStatus.textContent = "距下班 " + Math.floor(remaining / 60) + " 小时 " + remaining % 60 + " 分";
  }
}

updateShift();
setInterval(updateShift, 1000);

function updateDailyStats() {
  const totals = new Map();
  const now = new Date();
  for (let offset = 6; offset >= 0; offset--) {
    const date = new Date(now);
    date.setDate(date.getDate() - offset);
    totals.set(localDate(date), 0);
  }
  let lifetime = 0;
  for (const item of allItems()) {
    if (!item.earnedOn) continue;
    lifetime += item.reward;
    if (totals.has(item.earnedOn)) totals.set(item.earnedOn, totals.get(item.earnedOn) + item.reward);
  }
  const amounts = [...totals.values()];
  const peak = Math.max(1, ...amounts);
  document.getElementById("total-tokens").textContent = "◆ " + lifetime;
  document.getElementById("today-tokens").textContent = "◆ " + amounts.at(-1);
  document.getElementById("week-tokens").textContent = "◆ " + amounts.reduce((sum, value) => sum + value, 0);
  const history = document.getElementById("token-history");
  history.replaceChildren(...Array.from(totals, ([date, amount]) => {
    const entry = element("li", "token-day");
    entry.title = date + " · " + amount + " 枚金币";
    const bar = element("span", "token-bar");
    bar.style.height = 100 * amount / peak + "%";
    const track = element("span", "token-track");
    track.append(bar);
    const day = element("time", "", date.slice(-2));
    day.dateTime = date;
    entry.append(element("span", "token-value", String(amount)), track, day);
    return entry;
  }));
}

const boardList = document.getElementById("task-list");
new MutationObserver(updateDailyStats).observe(boardList, { childList: true });
boardList.addEventListener("change", updateDailyStats);
setInterval(updateDailyStats, 15000);
updateDailyStats();

const shortcutStatus = document.getElementById("shortcut-status");
const host = window.chrome?.webview;
document.getElementById("open-shortcuts").addEventListener("click", () => {
  shortcutStatus.textContent = "";
  if (host) host.postMessage("apps:folder");
  else shortcutStatus.textContent = "请在 Windows 工作台中打开快捷方式文件夹。";
});

function renderApps(apps) {
  const list = document.getElementById("apps-list");
  list.replaceChildren(...apps.map(({ Id, Name }) => {
    const row = element("li", "app-row");
    row.append(
      control("", Name + " ↗", "打开 " + Name, () => {
        shortcutStatus.textContent = "";
        host.postMessage("apps:open:" + Id);
      })
    );
    return row;
  }));
  document.getElementById("apps-empty").hidden = apps.length !== 0;
}

host?.addEventListener("message", (event) => {
  if (event.data === "launch-error") shortcutStatus.textContent = "启动失败，请确认应用可用。";
  if (event.data?.type === "apps") renderApps(event.data.items);
  if (event.data?.type === "app-error") shortcutStatus.textContent = event.data.message;
});
if (host) {
  const refreshShortcuts = () => host.postMessage("apps:list");
  refreshShortcuts();
  window.addEventListener("focus", refreshShortcuts);
  setInterval(refreshShortcuts, 3000);
}
