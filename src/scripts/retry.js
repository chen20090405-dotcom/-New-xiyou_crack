import {ElMessageBox, ElNotification} from "element-plus";

const SWITCH_KEY = "retry_prompt_switch";

// 重做按钮的常见文案，按优先级匹配
const RETRY_TEXTS = ["重做本题", "重做", "重录", "重新录制", "重新朗读", "再读一遍", "再来一次"];
const NEXT_TEXTS = ["下一题", "下一句", "下一个", "继续"];

export function isRetryPromptEnabled() {
  return localStorage.getItem(SWITCH_KEY) !== "false";
}

export function setRetryPromptEnabled(enabled) {
  localStorage.setItem(SWITCH_KEY, enabled ? "true" : "false");
}

function pickInnermost(root, texts) {
  if (!root) return null;
  const all = [...root.querySelectorAll("button, [role='button'], .ant-btn, div, span, a")];
  const hit = all.filter((el) => {
    const text = (el.textContent || "").replace(/\s+/g, "");
    return text && texts.some((t) => text.includes(t));
  });
  if (!hit.length) return null;
  // 取最内层，避免点到「按钮的容器 div」导致点击无效
  return hit.find((el) => !hit.some((other) => other !== el && el.contains(other))) || hit[0];
}

function clickable(node) {
  if (!node) return null;
  return node.closest("button, [role='button'], .ant-btn") || node;
}

function toolRoot() {
  return document.querySelector("#app > div > div.read-container .tool")
    || document.querySelector("#app > div > div.read-container");
}

/** 找「下一题」按钮：先按原选择器，找不到再按文字匹配 */
export function findNextButton() {
  const bySelector = document.querySelector("#app > div > div.read-container > div.ant-spin-nested-loading > div > div > div.tool > div.right > div:nth-child(2)");
  if (bySelector) return bySelector;
  return clickable(pickInnermost(toolRoot(), NEXT_TEXTS));
}

/** 找「重做」按钮 */
export function findRetryButton() {
  return clickable(pickInnermost(toolRoot(), RETRY_TEXTS));
}

let asking = false;

/**
 * 低分询问：告知得分，让用户决定重做还是跳过。
 * 返回 "retry" | "skip" | "close" | "busy" | "no-button"
 */
export async function askRetry(score, limit) {
  if (asking) return "busy";
  asking = true;

  let action = "close";
  try {
    await ElMessageBox.confirm(
      `本题得分 ${score.toFixed(2)}，没有达到 ${limit} 分。要重做这一题吗？`,
      "分数不够",
      {
        confirmButtonText: "重做",
        cancelButtonText: "跳过",
        type: "warning",
        distinguishCancelAndClose: true,
        closeOnClickModal: false,
        closeOnPressEscape: true,
      }
    );
    action = "retry";
  } catch (e) {
    // distinguishCancelAndClose 下：点「跳过」是 cancel，点右上角×/ESC 是 close
    action = e === "cancel" ? "skip" : "close";
  } finally {
    asking = false;
  }

  if (action === "retry") {
    const btn = findRetryButton();
    if (!btn) {
      ElNotification({
        title: "没找到重做按钮",
        message: "页面上没有匹配到「重做 / 重录」按钮，请手动重做，或把控制台里 [西柚] 那行发给我。",
        type: "warning",
        duration: 5000,
      });
      console.info("[西柚] 重做按钮查找失败，tool 区域文字：", (toolRoot() || {}).textContent);
      return "no-button";
    }
    btn.click();
    return "retry";
  }

  if (action === "skip") {
    const next = findNextButton();
    if (next && !next.disabled) next.click();
    return "skip";
  }

  return "close";
}

export function isAsking() {
  return asking;
}

/* ------------------------------------------------------------------
 * 试卷答题页（paperDetail）用：页面上没有「重做」按钮，
 * 重做是页面内部自己跑的。唯一能抢在它前面的办法，
 * 是在评分消息到达的那一刻用同步 confirm 阻塞主线程。
 * ------------------------------------------------------------------ */

/** 按「完全相同的文字」找按钮，避免「下一步」误命中「上一步」 */
export function findButtonByText(texts) {
  const all = [...document.querySelectorAll("button, [role='button'], .ant-btn, a, div, span")];
  const hit = all.filter((el) => {
    const text = (el.textContent || "").replace(/\s+/g, "");
    return text && texts.includes(text);
  });
  if (!hit.length) return null;
  const inner = hit.find((el) => !hit.some((other) => other !== el && el.contains(other)));
  const node = inner || hit[0];
  return node.closest("button, [role='button'], .ant-btn, a") || node;
}

let lastBlockKey = null;
let lastBlockAt = 0;

/**
 * 同步询问：本题分数不够，要重做吗？
 * 返回 true = 重做（不干预，交给页面），false = 跳过（点下一步）
 */
export function askRetryBlocking(score, limit) {
  const text = `本题得分 ${score.toFixed(1)}，没有达到 ${limit} 分。\n\n要重做这一题吗？\n\n「确定」= 重做　「取消」= 跳过，直接下一题`;

  let yes = true;
  let blocked = false;
  try {
    yes = window.confirm(text);
  } catch (e) {
    blocked = true;
  }

  if (blocked) {
    // confirm 被浏览器拦了：退化成不阻塞的提示，至少让人知道分数
    console.warn("[西柚] 浏览器禁止了 confirm，低分询问无法弹出");
    ElNotification({
      title: `本题得分 ${score.toFixed(1)}`,
      message: "浏览器阻止了询问弹窗，请手动决定是否重做",
      type: "warning",
      duration: 4000,
    });
    return true;
  }

  if (!yes) {
    setTimeout(() => {
      const btn = findButtonByText(["下一步", "下一题"]);
      if (btn && !btn.disabled) {
        btn.click();
      } else {
        console.info("[西柚] 没找到「下一步」按钮，跳过未执行");
      }
    }, 120);
  }
  return yes;
}

/** 同一条分数 2 秒内只问一次，避免 WS 重复下发导致连弹 */
export function shouldAsk(score) {
  const key = score.toFixed(2);
  const now = Date.now();
  if (key === lastBlockKey && now - lastBlockAt < 2000) return false;
  lastBlockKey = key;
  lastBlockAt = now;
  return true;
}
