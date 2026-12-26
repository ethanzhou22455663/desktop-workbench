"use strict";

const exit = document.getElementById("close-workbench");
if (window.chrome?.webview) {
  exit.hidden = false;
  exit.addEventListener("click", () => window.chrome.webview.postMessage("close"));
} else if (!exit.hidden) {
  exit.addEventListener("click", () => {
    window.close();
    document.querySelector(".edit-hint").textContent = "请关闭当前浏览器标签页";
  });
}
