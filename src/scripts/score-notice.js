import {ElNotification} from "element-plus";

// 分数提示开关：默认开启，localStorage 里存 "false" 才关闭
export function isScoreNoticeEnabled() {
  return localStorage.getItem("score_notice_switch") !== "false";
}

export function setScoreNoticeEnabled(enabled) {
  localStorage.setItem("score_notice_switch", enabled ? "true" : "false");
}

let lastKey = null;
let lastAt = 0;

/**
 * 弹出一个"本题得分"提示
 * @param {number|string} score 分数
 * @param {string} tag 去重标记（例如 ws / item-3），避免同一条结果重复弹
 */
export function notifyScore(score, tag = "score") {
  if (!isScoreNoticeEnabled()) return;
  const value = Number(score);
  if (!Number.isFinite(value)) return;

  const shown = Number(value.toFixed(2));
  // 只按分数去重：同一题会同时被 WebSocket 和页面轮询各报一次，
  // 带 tag 的话会弹两遍
  const key = String(shown);
  const now = Date.now();
  // 2 秒内同一分数不重复弹
  if (key === lastKey && now - lastAt < 2000) return;
  lastKey = key;
  lastAt = now;

  let threshold = parseFloat(localStorage.getItem("next_one_limit"));
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 100) threshold = 70;
  const reached = value >= threshold;

  ElNotification({
    title: `本题得分 ${shown}`,
    message: reached
      ? `已达到自动下一题阈值（${threshold}）`
      : `未达阈值（${threshold}），不会自动下一题`,
    type: reached ? "success" : "warning",
    duration: 2500,
    position: "bottom-right",
    offset: 24,
  });
}
