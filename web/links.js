"use strict";

const linkStorageKey = "qiyu.workbench.links.v1";
const migratedKey = linkStorageKey + ".folder";
const webLinkHost = window.chrome?.webview;
const linkList = document.getElementById("links-list");
const linkDialog = document.getElementById("link-dialog");
const linkForm = document.getElementById("link-form");
const addLinkButton = document.getElementById("new-link");
const deleteLinkButton = document.getElementById("delete-link");
const linkStatus = document.getElementById("links-status");
let editingLink = null;

function linkTarget(address) {
  if (!address || /[\s\\]/.test(address) || /^[/?#]/.test(address)) return null;
  const explicitHttp = /^https?:\/\//i.test(address);
  const otherScheme = /^[a-z][a-z0-9+.-]*:/i.test(address);
  const bareHostWithPort = /^[a-z0-9.-]+:\d+(?:[/?#]|$)/i.test(address);
  if (!explicitHttp && otherScheme && !bareHostWithPort) return null;
  try {
    const url = new URL(explicitHttp ? address : "https://" + address);
    return url.hostname && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function readLinks() {
  try {
    const saved = JSON.parse(localStorage.getItem(linkStorageKey) ?? "[]");
    if (Array.isArray(saved)) {
      return saved.filter((item) => typeof item?.note === "string" &&
        typeof item.address === "string" && linkTarget(item.address));
    }
  } catch {
    linkStatus.textContent = "无法读取浏览器中的链接数据。";
  }
  return [];
}

let links = webLinkHost ? [] : readLinks();

function saveLinks() {
  try {
    localStorage.setItem(linkStorageKey, JSON.stringify(links));
    linkStatus.textContent = "";
  } catch {
    linkStatus.textContent = "本页可以继续编辑，浏览器未能保存链接。";
  }
}

function showLinkForm(entry = null) {
  editingLink = entry;
  document.getElementById("link-dialog-title").textContent = entry ? "编辑链接" : "添加链接";
  linkForm.elements.note.value = entry?.note ?? "";
  linkForm.elements.address.value = entry?.address ?? "";
  linkForm.elements.address.setCustomValidity("");
  deleteLinkButton.hidden = !entry;
  linkDialog.showModal();
  linkForm.elements.note.focus();
}

function renderLinks() {
  linkList.replaceChildren(...links.map((entry) => {
    const { note, address } = entry;
    const row = document.createElement("li");
    row.className = "link-row";
    const anchor = document.createElement("a");
    anchor.href = entry.url || linkTarget(address);
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = note || address;
    anchor.title = address;
    anchor.addEventListener("click", (event) => {
      if (!webLinkHost) return;
      event.preventDefault();
      webLinkHost.postMessage({ Type: "links", Action: "open", Entry: { Id: entry.id } });
    });
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "编辑";
    edit.setAttribute("aria-label", "编辑链接：" + (note || address));
    edit.addEventListener("click", () => showLinkForm(entry));
    row.append(anchor, edit);
    return row;
  }));
  document.getElementById("links-empty").hidden = links.length > 0;
}

addLinkButton.addEventListener("click", () => showLinkForm());
document.getElementById("cancel-link").addEventListener("click", () => linkDialog.close());
linkForm.elements.address.addEventListener("input", () => linkForm.elements.address.setCustomValidity(""));
linkForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const address = linkForm.elements.address.value.trim();
  if (!linkTarget(address)) {
    linkForm.elements.address.setCustomValidity("请输入有效的 HTTP 或 HTTPS 链接。");
    linkForm.elements.address.reportValidity();
    return;
  }
  const entry = { note: linkForm.elements.note.value.trim(), address };
  if (webLinkHost) {
    webLinkHost.postMessage({ Type: "links", Action: "save", Entry: {
      Id: editingLink?.id, Note: entry.note, Address: address, Url: linkTarget(address)
    } });
    return;
  }
  if (!editingLink) links.push(entry);
  else links[links.indexOf(editingLink)] = entry;
  saveLinks();
  linkDialog.close();
  renderLinks();
  addLinkButton.focus();
});
deleteLinkButton.addEventListener("click", () => {
  if (!editingLink || !window.confirm(webLinkHost ? "删除这条链接及对应的 .url 文件？" : "删除这条链接？")) return;
  if (webLinkHost) {
    webLinkHost.postMessage({ Type: "links", Action: "delete", Entry: { Id: editingLink.id } });
    return;
  }
  links.splice(links.indexOf(editingLink), 1);
  saveLinks();
  linkDialog.close();
  renderLinks();
  addLinkButton.focus();
});

if (webLinkHost) {
  webLinkHost.addEventListener("message", ({ data }) => {
    if (data?.type === "links") {
      links = data.items.map(({ Id, Note, Address, Url }) => ({ id: Id, note: Note, address: Address, url: Url }));
      renderLinks();
    } else if (data?.type === "link-saved") {
      if (data.action === "migrate") {
        try { localStorage.setItem(migratedKey, "1"); }
        catch { linkStatus.textContent = "已保存到文件夹，无法记录迁移状态。"; }
      } else {
        linkStatus.textContent = "";
        linkDialog.close();
        addLinkButton.focus();
      }
    } else if (data?.type === "link-error") {
      linkStatus.textContent = data.message;
      if (linkDialog.open) {
        linkForm.elements.address.setCustomValidity(data.message);
        linkForm.elements.address.reportValidity();
      }
    }
  });
  try {
    if (!localStorage.getItem(migratedKey)) {
      const items = readLinks().map(({ note, address }) => ({ Note: note, Address: address, Url: linkTarget(address) }));
      if (items.length) webLinkHost.postMessage({ Type: "links", Action: "migrate", Items: items });
    }
  } catch {
    linkStatus.textContent = "无法读取旧版网页记录。";
  }
}
renderLinks();
