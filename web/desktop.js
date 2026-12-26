"use strict";

const byId = (id) => document.getElementById(id);
const storageKey = "qiyu.desktop.quests.v1";
const taskList = byId("task-list");
const taskDialog = byId("task-dialog");
const deleteDialog = byId("delete-dialog");
const taskForm = byId("task-form");
const panels = document.querySelectorAll("[data-panel]");
let filter = "all";
let completionFilter = "all";
let pendingDelete;
let activePanel;
let demoVolume = 65;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function control(className, value, label, handleClick) {
  const button = element("button", className, value);
  button.type = "button";
  if (label) {
    button.setAttribute("aria-label", label);
    button.title = label;
  }
  button.addEventListener("click", handleClick);
  return button;
}

function localDate(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
}

function sampleDeadline(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return localDate(date);
}

function rewardFor(kind) {
  const base = kind === "main" ? 30 : kind === "side" ? 15 : 5;
  return base + Math.floor(Math.random() * 5) - 2;
}

function point(title, done = false, children = [], kind) {
  const id = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return { id, title, done, children, reward: rewardFor(kind) };
}

function seedTasks() {
  return [
    { ...point("完成桌面工作台原型", false, [
      point("确定界面布局与玻璃样式", true),
      point("完成任务看板交互", false, [
        point("补齐层级与完成状态", true),
        point("验证编辑与本地保存")
      ]),
      point("整理 Windows 接入方案")
    ], "main"), kind: "main", due: sampleDeadline(2) },
    { ...point("整理常用应用入口", false, [
      point("挑选 Dock 固定应用", true),
      point("记录应用启动路径")
    ], "side"), kind: "side", due: sampleDeadline(5) }
  ];
}

function showSaveState(message, failed) {
  const state = byId("save-state");
  state.textContent = message;
  if (state.hasAttribute("data-errors-only")) state.hidden = !failed;
}

function readTasks() {
  try {
    const value = localStorage.getItem(storageKey);
    if (value !== null) {
      const saved = JSON.parse(value);
      if (Array.isArray(saved)) return saved;
    }
  } catch {
    showSaveState("无法读取本地数据", true);
  }
  return seedTasks();
}

let tasks = readTasks();

function allItems() {
  const items = [];
  function visit(item) {
    items.push(item);
    item.children.forEach(visit);
  }
  tasks.forEach(visit);
  return items;
}

function fillMissingRewards() {
  let changed = false;
  for (const item of allItems()) {
    if (Number.isInteger(item.reward) && item.reward > 0) continue;
    item.reward = rewardFor(item.kind);
    changed = true;
  }
  if (changed) save();
}

fillMissingRewards();

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(tasks));
    showSaveState("已保存到本地", false);
  } catch {
    showSaveState("保存失败，改动仅在当前页面有效", true);
  }
}

function isDone(item) {
  return item.children.length ? item.children.every(isDone) : item.done;
}

function setDone(item, checked) {
  item.done = checked;
  item.children.forEach((child) => setDone(child, checked));
}

function trackCompletion(change) {
  const completed = new Set(allItems().filter(isDone));
  change();
  const date = localDate();
  for (const item of allItems()) {
    if (!isDone(item)) delete item.earnedOn;
    else if (!completed.has(item)) item.earnedOn = date;
  }
}

function rewardLabel(item) {
  const label = element("span", "reward", "◆ " + item.reward);
  label.title = item.reward + " 枚金币";
  label.setAttribute("aria-label", label.title);
  label.classList.toggle("earned", !!item.earnedOn);
  return label;
}

function leaves(item) {
  return item.children.length ? item.children.flatMap(leaves) : [item];
}

const timeFormat = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dateFormat = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" });
const shortDateFormat = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", weekday: "short" });
const deadlineFormat = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" });
let today = localDate();

function tickClock() {
  const now = new Date();
  const clock = byId("clock");
  if (clock) {
    clock.textContent = timeFormat.format(now);
    byId("clock-date").textContent = dateFormat.format(now);
    const menuDate = byId("menu-date");
    if (menuDate) menuDate.textContent = shortDateFormat.format(now);
  }
  const currentDate = localDate(now);
  if (currentDate !== today) {
    today = currentDate;
    updateOverview();
    document.querySelectorAll(".date-field").forEach(updateDateStyle);
    if (activePanel?.dataset.panel === "calendar") renderPanel("calendar");
  }
}

function updateOverview() {
  if (!byId("overall-progress")) return;
  const finished = tasks.filter(isDone).length;
  const percent = tasks.length ? Math.round(100 * finished / tasks.length) : 0;
  byId("overview-caption").textContent = `${finished} / ${tasks.length} 项任务已完成`;
  byId("overview-number").textContent = `${percent}%`;
  byId("overall-progress").value = percent / 100;
  const nearest = tasks.filter((task) => task.due && !isDone(task)).sort((a, b) => a.due.localeCompare(b.due))[0];
  const link = byId("due-link");
  link.hidden = !nearest;
  byId("due-caption").textContent = nearest
    ? (nearest.due < today ? "已逾期 · " : "") + deadlineFormat.format(new Date(nearest.due + "T00:00:00"))
    : "没有待截止的任务";
  link.textContent = nearest?.title ?? "";
  link.title = nearest?.title ?? "";
  link.onclick = nearest ? () => {
    setFilter("all", "all");
    const target = byId("title-" + nearest.id);
    target.scrollIntoView({ block: "nearest" });
    target.focus();
  } : null;
}

function titleField(item, className) {
  const input = element("input", "editable " + className);
  input.id = "title-" + item.id;
  input.value = item.title;
  input.maxLength = 120;
  input.autocomplete = "off";
  input.setAttribute("aria-label", className === "task-title" ? "任务名称" : "进度点名称");
  input.classList.toggle("done", isDone(item));
  input.addEventListener("change", () => {
    item.title = input.value.trim() || item.title;
    input.value = item.title;
    const checkbox = byId("tick-" + item.id);
    checkbox.setAttribute("aria-label", "完成：" + item.title);
    save();
    updateOverview();
  });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") input.value = item.title;
    if (event.key === "Enter" || event.key === "Escape") input.blur();
  });
  return input;
}

function checkboxFor(item) {
  const input = element("input", "tick");
  input.type = "checkbox";
  input.id = "tick-" + item.id;
  input.checked = isDone(item);
  input.indeterminate = !input.checked && leaves(item).some(isDone);
  input.setAttribute("aria-label", "完成：" + item.title);
  input.addEventListener("change", () => {
    trackCompletion(() => setDone(item, input.checked));
    save();
    renderTasks(input.id);
  });
  return input;
}

function addPoint(parent) {
  const child = point("新进度点");
  trackCompletion(() => parent.children.push(child));
  save();
  if (completionFilter === "done") completionFilter = "all";
  renderTasks("title-" + child.id, true);
}

function removeControl(item, siblings) {
  return control("small-action", "×", "删除此项及其下级", () => {
    pendingDelete = { item, siblings };
    deleteDialog.showModal();
  });
}

function pointList(items) {
  const list = element("ul", "points");
  for (const item of items) {
    const entry = element("li");
    const row = element("div", "point-row");
    row.append(
      checkboxFor(item),
      titleField(item, "point-title"),
      rewardLabel(item),
      control("small-action", "＋", "添加下级进度点", () => addPoint(item)),
      removeControl(item, items)
    );
    entry.append(row);
    if (item.children.length) entry.append(pointList(item.children));
    list.append(entry);
  }
  return list;
}

function updateDateStyle(input) {
  input.classList.toggle("overdue", !!input.value && input.value < today && !input.dataset.done);
}

const taskStatuses = [
  ["", "未设置"],
  ["pending", "未开始"],
  ["active", "进行中"],
  ["waiting", "等待中"],
  ["review", "等待验收"],
  ["paused", "已暂停"],
  ["cancelled", "已取消"]
];

function statusSelector(value = "") {
  const select = element("select");
  select.setAttribute("aria-label", "任务状态");
  for (const [key, label] of taskStatuses) select.append(new Option(label, key));
  select.value = value;
  if (select.selectedIndex < 0) select.value = "";
  return select;
}

const newTaskStatus = statusSelector();
newTaskStatus.name = "status";
const statusLabel = element("label", "", "任务状态");
statusLabel.append(newTaskStatus);
const creationDate = element("output", "creation-date");
const creationLabel = element("label", "", "添加日期");
creationLabel.append(creationDate);
taskForm.elements.due.closest("label").before(statusLabel, creationLabel);

function taskCard(task) {
  const card = element("article", "task");
  const header = element("div", "task-header");
  const kind = element("select", "tag editable" + (task.kind === "side" ? " side" : ""));
  kind.setAttribute("aria-label", "任务类型");
  kind.append(new Option("主线", "main"), new Option("支线", "side"));
  kind.value = task.kind;
  kind.addEventListener("change", () => {
    task.kind = kind.value;
    save();
    renderTasks();
  });
  const status = statusSelector(task.status);
  status.className = "editable task-status";
  status.dataset.status = status.value;
  status.addEventListener("change", () => {
    task.status = status.value;
    status.dataset.status = status.value;
    save();
  });
  const date = element("input", "date-field");
  date.type = "date";
  date.value = task.due;
  date.dataset.done = isDone(task) ? "yes" : "";
  date.setAttribute("aria-label", "截止日期");
  updateDateStyle(date);
  date.addEventListener("change", () => {
    task.due = date.value;
    updateDateStyle(date);
    save();
    updateOverview();
  });
  const dates = element("div", "task-dates");
  const added = element("span", "added-date", "添加日期 " + (task.createdAt || "未知"));
  const deadline = element("label", "deadline", "截止日期");
  deadline.append(date);
  dates.append(added, deadline);
  header.append(checkboxFor(task), kind, titleField(task, "task-title"), rewardLabel(task), status, removeControl(task, tasks));
  card.append(header, dates);
  if (task.children.length) card.append(pointList(task.children));
  const bottom = element("div", "task-bottom");
  bottom.append(control("", "＋ 添加进度点", null, () => addPoint(task)));
  if (task.children.length) {
    const items = leaves(task);
    bottom.append(element("span", "", `${items.filter(isDone).length}/${items.length} 进度点完成`));
  }
  card.append(bottom);
  return card;
}

function renderTasks(focusId, selectText = false) {
  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
  });
  document.querySelectorAll("[data-completion]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.completion === completionFilter));
  });
  const visible = tasks.filter((task) =>
    (filter === "all" || task.kind === filter) &&
    (completionFilter === "all" || isDone(task) === (completionFilter === "done"))
  );
  const previousScroll = taskList.scrollTop;
  taskList.replaceChildren(...visible.map(taskCard));
  if (!visible.length) taskList.append(element("p", "empty",
    tasks.length ? "当前筛选下没有任务。" : "暂无任务，可点击「新建任务」添加。"));
  taskList.scrollTop = previousScroll;
  byId("board-count").textContent = `${visible.length} 项任务`;
  updateOverview();
  if (focusId) {
    const target = byId(focusId);
    target?.focus();
    if (selectText) target?.select();
  }
}

function setFilter(next, completion = completionFilter) {
  filter = next;
  completionFilter = completion;
  renderTasks();
}

const completionGroup = element("div", "segments completion-filters");
completionGroup.setAttribute("role", "group");
completionGroup.setAttribute("aria-label", "按完成情况筛选");
for (const [key, label] of [["all", "全部"], ["open", "未完成"], ["done", "已完成"]]) {
  const button = control("", label, null, () => setFilter(filter, key));
  button.dataset.completion = key;
  button.setAttribute("aria-pressed", String(key === completionFilter));
  completionGroup.append(button);
}
byId("board-count").before(completionGroup);

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => setFilter(button.dataset.filter));
});

byId("new-task").addEventListener("click", () => {
  taskForm.reset();
  creationDate.textContent = localDate();
  if (filter !== "all") taskForm.elements.kind.value = filter;
  taskDialog.showModal();
  taskForm.elements.title.focus();
});
byId("cancel-task").addEventListener("click", () => taskDialog.close());
taskForm.elements.title.addEventListener("input", () => taskForm.elements.title.setCustomValidity(""));
taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = new FormData(taskForm);
  const title = fields.get("title").trim();
  if (!title) {
    taskForm.elements.title.setCustomValidity("请输入任务名称");
    taskForm.elements.title.reportValidity();
    return;
  }
  const task = {
    ...point(title, false, [], fields.get("kind")), kind: fields.get("kind"), status: fields.get("status"),
    createdAt: localDate(), due: fields.get("due")
  };
  tasks.unshift(task);
  save();
  taskDialog.close();
  if (filter !== "all" && filter !== task.kind) filter = task.kind;
  if (completionFilter === "done") completionFilter = "open";
  renderTasks("title-" + task.id);
});

byId("cancel-delete").addEventListener("click", () => deleteDialog.close());
deleteDialog.addEventListener("close", () => { pendingDelete = undefined; });
byId("delete-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!pendingDelete) return;
  const { item, siblings } = pendingDelete;
  siblings.splice(siblings.indexOf(item), 1);
  pendingDelete = undefined;
  deleteDialog.close();
  save();
  renderTasks();
  byId("new-task").focus();
});

function closePanel(restoreFocus = false) {
  byId("popover").hidden = true;
  if (activePanel) {
    activePanel.setAttribute("aria-expanded", "false");
    if (restoreFocus) activePanel.focus();
  }
  activePanel = undefined;
}

function renderPanel(name) {
  const titles = { network: "网络", sound: "音量", calendar: "日历", power: "电源", files: "文件", terminal: "终端", settings: "原型设置" };
  byId("panel-title").textContent = titles[name];
  const body = byId("panel-content");
  body.replaceChildren();
  const descriptions = {
    network: navigator.onLine ? "浏览器报告在线。Wi-Fi 列表与连接操作由 Windows 宿主接入。" : "浏览器报告离线。Wi-Fi 设置由 Windows 宿主接入。",
    sound: "演示滑块，仅更新原型中的音量数值。",
    calendar: new Intl.DateTimeFormat("zh-CN", { dateStyle: "full" }).format(new Date()),
    power: "此入口预留给 Windows 电源面板。",
    files: "此入口预留给文件资源管理器。",
    terminal: "此入口预留给 Windows Terminal。",
    settings: "任务数据保存在当前浏览器的本地存储中。"
  };
  body.append(element("p", "", descriptions[name]));
  if (name === "sound") {
    const slider = element("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.value = demoVolume;
    slider.setAttribute("aria-label", "演示音量");
    const output = element("output", "", demoVolume + "%");
    slider.addEventListener("input", () => {
      demoVolume = Number(slider.value);
      output.value = demoVolume + "%";
    });
    body.append(slider, output);
  }
  if (name === "settings") body.append(control("primary", "切换全屏", null, toggleFullscreen));
}

panels.forEach((button) => {
  button.setAttribute("aria-controls", "popover");
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => {
    const wasOpen = activePanel === button;
    closePanel();
    if (wasOpen) return;
    activePanel = button;
    renderPanel(button.dataset.panel);
    button.setAttribute("aria-expanded", "true");
    byId("popover").hidden = false;
    byId("close-panel").focus();
  });
});
byId("close-panel")?.addEventListener("click", () => closePanel(true));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && activePanel && !document.querySelector("dialog[open]")) closePanel(true);
});
document.addEventListener("pointerdown", (event) => {
  if (activePanel && !event.target.closest("#popover, [data-panel]")) closePanel();
});
for (const eventName of ["online", "offline"]) {
  window.addEventListener(eventName, () => {
    if (activePanel?.dataset.panel === "network") renderPanel("network");
  });
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    byId("fullscreen").title = "当前浏览器未允许全屏，可试试 F11";
  }
}
byId("fullscreen")?.addEventListener("click", toggleFullscreen);
document.addEventListener("fullscreenchange", () => {
  byId("fullscreen")?.setAttribute("aria-pressed", String(!!document.fullscreenElement));
});
byId("show-board")?.addEventListener("click", () => {
  closePanel();
  byId("board-title").scrollIntoView({ block: "nearest" });
  byId("new-task").focus();
});

tickClock();
setInterval(tickClock, 1000);
renderTasks();
