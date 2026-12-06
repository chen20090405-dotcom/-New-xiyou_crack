import {mountPanel} from "./mount.js";
import word from "../components/word.vue";
import {notifyScore} from "./score-notice.js";
import {findNextButton} from "./retry.js";

let timer = null;
function threshold() {
  const raw = parseFloat(localStorage.getItem("next_one_limit"));
  return Number.isFinite(raw) && raw > 0 && raw <= 100 ? raw : 70;
}

function clickNext() {
  const nextBtn = findNextButton();
  if (nextBtn && !nextBtn.disabled) {
    nextBtn.click();
    return true;
  }
  return false;
}

export function show_setting_for_word() {
  const limit = parseFloat(localStorage.getItem("next_one_limit"));
  if (!Number.isFinite(limit)) {
    localStorage.setItem("next_one_limit", "70");
  }

  mountPanel(word, "#app > div > div.left-menu", "word");

  // 只保留一个轮询：原版每进一次页面就多一个 interval，
  // 来回切几次后同一题会被点多次「下一题」，直接跳题。
  if (timer) {
    clearInterval(timer);
    timer = null;
  }

  let lastHandled = null;
  timer = setInterval(() => {
    const panel = document.querySelector('[data-xiyou-panel="word"]');
    if (!panel || !document.contains(panel)) {
      clearInterval(timer);
      timer = null;
      return;
    }

    const root = document.querySelector("#app > div > div.read-container");
    if (!root) return;
    const top = root.querySelector("div.top > div:nth-child(1)");
    if (!top) return;
    const num = parseInt((top.innerHTML || "").split("/")[0]);
    if (!Number.isFinite(num)) return;

    const scoreEl = root.querySelector("div.ul > div:nth-child(" + num + ") > div.user > div > div.score");
    if (!scoreEl) return;
    const value = parseFloat(scoreEl.innerHTML);
    if (!Number.isFinite(value) || value <= 0) return; // 0 分多为「还没评完」，不打扰

    // 同一题同一分数只处理一次：重做后分数变了才会再次进入
    const key = num + "|" + value.toFixed(2);
    if (key === lastHandled) return;
    lastHandled = key;

    notifyScore(value, "item-" + num);

    const limit = threshold();

    if (value >= limit) {
      clickNext();
    }
    // 低于阈值：交给 WebSocket 层的同步询问弹窗处理，
    // 这里不再自己弹，否则会出现两个弹窗。
  }, 1000);
}
