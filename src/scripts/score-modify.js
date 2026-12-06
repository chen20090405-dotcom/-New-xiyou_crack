import {ElNotification} from "element-plus";
import {notifyScore} from "./score-notice.js";

// 与设置弹窗里的默认值保持一致：低于 60 分才改，改到满分的 70%~80%
const DEFAULT_LIMIT = {score: 60, min: 0.7, max: 0.8};

function readLimit(storage) {
  const out = {...DEFAULT_LIMIT};
  try {
    const raw = storage.getItem("auto_modify_limit");
    if (raw) {
      const parsed = JSON.parse(raw);
      const score = Number(parsed.score);
      const min = Number(parsed.min);
      const max = Number(parsed.max);
      if (Number.isFinite(score)) out.score = score;
      if (Number.isFinite(min)) out.min = min;
      if (Number.isFinite(max)) out.max = max;
    }
  } catch (e) {
    // 坏 JSON 就退回默认值，不要整条消息丢弃
  }
  return out;
}

let lastSkipLog = 0;
function logSkip(reason, raw) {
  const now = Date.now();
  if (now - lastSkipLog < 5000) return;
  lastSkipLog = now;
  console.info(`[西柚] 未改分：${reason}`, raw && raw.slice(0, 300));
}

/**
 * 处理一条 WebSocket 文本消息：提示本题得分、按开关改分，
 * 最后把「最终得分」通过 env.onScore 抛给上层（低分询问重做用）。
 *
 * env 可注入便于单测：{storage, notify, notifyScore, notifyEnabled, onScore}
 */
export function rewriteScoreMessage(raw, env = {}) {
  if (typeof raw !== "string") return raw;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return raw; // 心跳等非 JSON 消息，原样返回
  }
  if (!parsed || typeof parsed !== "object") return raw;

  // 兼容 result 直接在顶层、或包在 data 里两种下发格式
  let holder = null;
  if (parsed.result && typeof parsed.result === "object") holder = parsed;
  else if (parsed.data && parsed.data.result && typeof parsed.data.result === "object") holder = parsed.data;

  if (!holder) return raw;
  const result = holder.result;
  if (result.overall == null) return raw;

  const oldScore = Number(result.overall);
  if (!Number.isFinite(oldScore)) return raw;

  // 1. 按开关改分
  let finalScore = oldScore;
  let out = raw;
  const storage = env.storage || localStorage;

  if (storage.getItem("modify_switch") === "true") {
    const limit = readLimit(storage);
    const rank = Number(result.rank);
    if (!Number.isFinite(rank) || rank <= 0) {
      logSkip("消息里没有有效的 rank（满分字段）", raw);
    } else if (oldScore <= limit.score) {
      const lower = Math.min(limit.min, limit.max) * rank;
      const upper = Math.max(limit.min, limit.max) * rank;
      if (upper > 0) {
        const newScore = (Math.random() * (upper - lower) + lower).toFixed(2);
        result.overall = Number(newScore);
        finalScore = Number(newScore);
        out = JSON.stringify(parsed);
        try {
          const el = env.notify || ElNotification;
          el({
            title: "Success",
            duration: 3000,
            message: `分数修改成功\n修改前: ${oldScore}\n修改后: ${newScore}`,
            type: "success",
          });
        } catch (e) {
          console.warn("[西柚] 改分成功但提示框渲染失败", e);
        }
      }
    }
  }

  // 2. 最终分数抛给上层；返回 true 表示“已经用弹窗告知过用户分数”
  let announced = false;
  if (typeof env.onScore === "function") {
    try {
      announced = env.onScore(finalScore, oldScore, holder) === true;
    } catch (e) {
      console.warn("[西柚] onScore 回调异常", e);
    }
  }

  // 3. 分数提示：已经被低分询问弹窗告知过，就不再弹重复通知
  if (!announced && env.notifyEnabled !== false) {
    if (env.notifyScore) env.notifyScore(oldScore, "ws-" + (holder.tokenId || result.tokenId || ""));
    else notifyScore(oldScore, "ws-" + (holder.tokenId || result.tokenId || ""));
  }

  return out;
}
