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

/**
 * 从一条评分 JSON 里找出「总分」字段，不同评测引擎结构不一样：
 *  - 先声 singsound（WS 消息 / HTTP 兜底 POST）: { result: { overall, rank, ... } }
 *    （也兼容外面再包一层 data 的写法）
 *  - 智言 zhiyan（WS 消息）: { header: { name: "EvaluationResult" }, payload: { overall, params: { request: { scale } } } }
 * 找不到就返回 null（心跳、控制类消息等）。
 */
export function findScoreTarget(parsed) {
  if (!parsed || typeof parsed !== "object") return null;

  let holder = null;
  if (parsed.result && typeof parsed.result === "object") holder = parsed;
  else if (parsed.data && parsed.data.result && typeof parsed.data.result === "object") holder = parsed.data;

  if (holder && holder.result.overall != null) {
    const result = holder.result;
    return {
      engine: "singsound",
      get: () => Number(result.overall),
      set: (v) => {
        result.overall = v;
      },
      rank: () => Number(result.rank),
      token: () => String(holder.tokenId || result.tokenId || ""),
    };
  }

  const payload = parsed.payload;
  if (payload && typeof payload === "object" && payload.overall != null) {
    let scale = Number(payload.params && payload.params.request && payload.params.request.scale);
    // 智言的处理函数里写的是 scale || 100，这里保持一致
    if (!Number.isFinite(scale) || scale <= 0) scale = 100;
    return {
      engine: "zhiyan",
      get: () => Number(payload.overall),
      set: (v) => {
        payload.overall = v;
      },
      rank: () => scale,
      token: () => String(payload.taskId || payload.recordId || ""),
    };
  }

  return null;
}

/**
 * 处理一条评分消息（WebSocket 文本消息，或先声引擎 HTTP 兜底返回的 JSON 文本）：
 * 提示本题得分、按开关改分，最后把「最终得分」通过 env.onScore 抛给上层（低分询问重做用）。
 *
 * env 可注入便于单测：{storage, notify, notifyScore, notifyEnabled, onScore, source}
 */
export function rewriteScoreMessage(raw, env = {}) {
  if (typeof raw !== "string") return raw;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return raw; // 心跳等非 JSON 消息，原样返回
  }

  const target = findScoreTarget(parsed);
  if (!target) return raw;

  const oldScore = target.get();
  if (!Number.isFinite(oldScore)) return raw;

  const storage = env.storage || localStorage;
  const source = env.source || "ws";
  const engine = target.engine;
  const switchValue = storage.getItem("modify_switch");
  const limit = readLimit(storage);
  const rank = target.rank();

  // 1. 按开关改分
  let finalScore = oldScore;
  let out = raw;

  if (switchValue === "true") {
    if (!Number.isFinite(rank) || rank <= 0) {
      console.info(`[西柚] 未改分：消息里没有有效的 rank（满分字段）[${source}/${engine}]`, raw.slice(0, 300));
    } else if (oldScore > limit.score) {
      console.info(`[西柚] 未改分：本次 ${oldScore} 分高于改分阈值 ${limit.score} 分 [${source}/${engine}]`);
    } else {
      const lower = Math.min(limit.min, limit.max) * rank;
      const upper = Math.max(limit.min, limit.max) * rank;
      if (upper > 0) {
        const newScore = (Math.random() * (upper - lower) + lower).toFixed(2);
        target.set(Number(newScore));
        finalScore = Number(newScore);
        out = JSON.stringify(parsed);
        console.info(`[西柚] 已改分 [${source}/${engine}]：${oldScore} → ${newScore}（阈值 ${limit.score}，满分 ${rank}）`);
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
  } else {
    console.info(`[西柚] 未改分：开关 modify_switch=${switchValue} [${source}/${engine}]`);
  }

  // 2. 最终分数抛给上层；返回 true 表示“已经用弹窗告知过用户分数”
  let announced = false;
  if (typeof env.onScore === "function") {
    try {
      announced = env.onScore(finalScore, oldScore, {rank, engine, holder: parsed}) === true;
    } catch (e) {
      console.warn("[西柚] onScore 回调异常", e);
    }
  }

  // 3. 分数提示：已经被低分询问弹窗告知过，就不再弹重复通知
  if (!announced && env.notifyEnabled !== false) {
    const tag = `${source}-` + target.token();
    if (env.notifyScore) env.notifyScore(finalScore, tag);
    else notifyScore(finalScore, tag);
  }

  return out;
}