import {processResponse} from "./scripts/parse.js";
import {show_answer_for_paper} from "./scripts/paper.js";
import {show_setting_for_accent} from "./scripts/accent.js";
import {show_answer_for_written} from "./scripts/written.js";
import {show_setting_for_word} from "./scripts/words.js";
import {rewriteScoreMessage} from "./scripts/score-modify.js";
import {askRetryBlocking, shouldAsk} from "./scripts/retry.js";
import {
  parse_answer_for_chooseTranslate,
  parse_answer_for_chooseTranslateV2,
  refresh_translate_answers,
  show_setting_for_translate
} from "./scripts/translate.js";
import {harRecorder} from "./scripts/har-recorder.js";
import "element-plus/dist/index.css"
import {unsafeWindow} from "$";

/* 版本自检：装好后在控制台能看到这一行，用来确认脚本到底有没有更新成功 */
const XY_VERSION = "__XY_VERSION__";
window.__xiyouVersion = XY_VERSION;
console.log("%c[西柚] v" + XY_VERSION + " 已加载", "color:#409eff;font-weight:bold");

/* ------------------------------------------------------------------
 * 路由分发
 * 原版 history.pushState 回调里直接 arg[2].includes()，
 * 参数缺失或传 URL 对象时抛 TypeError，而且抛在 old.call 之前，
 * 整个页面的跳转都会被脚本打断。
 * ------------------------------------------------------------------ */
const ROUTES = [
  ["paperDetail", show_answer_for_paper],
  ["readingLoudly", show_setting_for_word],
  ["accentDetail", show_setting_for_accent],
  ["writtenDetail", show_answer_for_written],
  ["chooseTranslate", show_setting_for_translate],
];

function dispatchRoute(hash, delay = 300) {
  if (typeof hash !== "string" || !hash) return;
  const hit = ROUTES.find(([keyword]) => hash.includes(keyword));
  if (!hit) return;
  setTimeout(() => {
    try {
      hit[1]();
      if (hit[0] === "chooseTranslate") refresh_translate_answers();
    } catch (e) {
      console.warn("[西柚脚本] 面板初始化失败", e);
    }
  }, delay);
}

const oldPushState = history.pushState;
history.pushState = function (state, title, url) {
  // 先把跳转交回去，脚本自己的逻辑绝不允许影响导航
  const result = oldPushState.apply(this, arguments);
  try {
    if (typeof url === "string") {
      const hash = url.startsWith("http") ? new URL(url, location.href).hash : url;
      dispatchRoute(hash);
    }
  } catch (e) {
    console.warn("[西柚脚本] 路由解析失败", e);
  }
  return result;
};

// 浏览器前进/后退不会触发 pushState，原版这里会漏面板
window.addEventListener("popstate", () => dispatchRoute(location.hash));
window.addEventListener("hashchange", () => dispatchRoute(location.hash));

dispatchRoute(location.hash, 500);

/* ------------------------------------------------------------------
 * 性能保护：不再对所有请求做全量劫持/全量记录
 * ------------------------------------------------------------------ */
const API_HOST = "app.xiyouyingyu.com";
const MEDIA_EXT_RE = /\.(?:mp3|m4a|aac|wav|ogg|oga|flac|mp4|m4v|mov|webm|mkv|m3u8|ts|flv|jpg|jpeg|png|gif|webp|bmp|svg|ico|ttf|otf|woff2?|eot|zip|pdf|apk|bin)(?:[?#]|$)/i;
const MAX_RECORD_BYTES = 512 * 1024;

function isBinaryLike(url, contentType) {
  if (MEDIA_EXT_RE.test(url || "")) return true;
  if (contentType && /^(?:image|audio|video|font)\/|octet-stream/i.test(contentType)) return true;
  return false;
}

function isJsonContentType(contentType) {
  return !!contentType && /json/i.test(contentType);
}

function looksLikeJson(text) {
  if (typeof text !== "string") return false;
  const t = text.trimStart();
  return t.startsWith("{") || t.startsWith("[");
}

// 请求体可能是字符串 / URLSearchParams / FormData，原版直接 data.split() 会 TypeError
function bodyText(data) {
  if (typeof data === "string") return data;
  if (data instanceof URLSearchParams) return data.toString();
  return null;
}

function formValue(body, key) {
  if (!body) return null;
  const matched = body.match(new RegExp("(?:^|&)" + key + "=([^&]*)"));
  if (!matched) return null;
  try {
    return decodeURIComponent(matched[1]);
  } catch (e) {
    return matched[1];
  }
}

const idle = window.requestIdleCallback
  ? (fn) => window.requestIdleCallback(fn, {timeout: 1000})
  : (fn) => setTimeout(fn, 0);

/* ------------------------------------------------------------------
 * XHR 劫持（性能版）
 * 关键改动：只有被关注的接口才挂监听，音视频/图片/CDN 请求零开销。
 * 原版对所有请求都注册 readystatechange 并强读 responseText，
 * 媒体请求会把主线程拖住 —— 这就是「视频已显示但画面声音延迟」的根因。
 * ------------------------------------------------------------------ */
const WATCHED_PATHS = [
  "/paper/getPaperGroupById",
  "/write/selectByPrimaryKey",
  "/word/findListByIds",
  "/word/getWordPush",
  "/entrance/moduleListNew",
  "/entrance/getModulesByPid",
  "/paperAnswerCount/userPracticeInfo",
  "/user/login/account",
  "/user/getVipCard",
];

const pathCache = new Map();

function watchedPath(url) {
  if (typeof url !== "string") return null;
  if (pathCache.has(url)) return pathCache.get(url);

  let out = null;
  try {
    const u = new URL(url, location.href);
    // 接口可能走 app 子域，也可能走同源相对路径，两种都认
    if (u.host === API_HOST || u.host === location.host) {
      const path = u.pathname;
      out = WATCHED_PATHS.find((p) => path === p || path.endsWith(p)) || null;
    }
  } catch (e) {
    out = null;
  }
  // 缓存上限，避免异常页面把 map 撑大
  if (pathCache.size > 500) pathCache.clear();
  pathCache.set(url, out);
  return out;
}

const originOpen = XMLHttpRequest.prototype.open;
const oldSend = XMLHttpRequest.prototype.send;

/* ------------------------------------------------------------------
 * 评测引擎的 HTTP 兜底通道
 * 先声引擎的 WebSocket 一旦出错/断开，SDK 会把 protocol 切成 2，
 * 改用 XHR POST 到 *.ssapi.cn 提交音频（postEval），返回的仍是同款评分 JSON。
 * 2.0 只在 WebSocket 上拦改分，走这条路时分数就「改不动」了，这里补上。
 * ------------------------------------------------------------------ */
const ENGINE_HOST_RE = /(?:^|\.)ssapi\.cn$/i;

function isEngineRequest(url) {
  try {
    const u = new URL(url, location.href);
    return ENGINE_HOST_RE.test(u.hostname);
  } catch (e) {
    return false;
  }
}

function hookEngineResponseText(xhr) {
  const desc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "responseText");
  if (!desc || !desc.get) return;
  try {
    Object.defineProperty(xhr, "responseText", {
      configurable: true,
      get() {
        // 非文本 responseType 时照常抛错，行为与原生一致
        const text = desc.get.call(this);
        if (typeof text !== "string" || text.indexOf('"overall"') === -1) return text;
        try {
          return rewriteScoreMessage(text, {onScore: handleScoreForRetry, source: "xhr"});
        } catch (e) {
          console.warn("[西柚] XHR 改分异常", e);
          return text;
        }
      },
    });
  } catch (e) {
    // 极少数浏览器不允许覆盖，忽略
  }
}

XMLHttpRequest.prototype.open = function (method, url) {
  const path = watchedPath(url);

  // 不关心的请求：原样放行，后面所有逻辑都不执行
  if (!path && !harRecorder.isRecording) {
    this._xy = null;
    if (isEngineRequest(url)) hookEngineResponseText(this);
    return originOpen.apply(this, arguments);
  }

  if (isEngineRequest(url)) hookEngineResponseText(this);
  this._xy = {path, method, url, headers: {}};

  if (!this.__xyHeaderHooked) {
    this.__xyHeaderHooked = true;
    const originalSetRequestHeader = this.setRequestHeader;
    this.setRequestHeader = function (name, value) {
      if (this._xy) this._xy.headers[name] = value;
      return originalSetRequestHeader.call(this, name, value);
    };
  }

  return originOpen.apply(this, arguments);
};

XMLHttpRequest.prototype.send = function (data) {
  const info = this._xy;
  if (!info) return oldSend.apply(this, arguments);

  const self = this;

  this.addEventListener("readystatechange", function () {
    if (this.readyState !== 4) return;

    const responseType = self.responseType;
    // 只处理纯文本响应；blob/arraybuffer 一律不碰
    if (responseType !== "" && responseType !== "text") return;

    let contentType = "";
    try {
      contentType = (this.getResponseHeader && this.getResponseHeader("content-type")) || "";
    } catch (e) {
      contentType = "";
    }
    if (isBinaryLike(info.url, contentType)) return;

    let text = "";
    try {
      text = this.responseText || "";
    } catch (e) {
      return;
    }

    // HAR 记录默认关闭；即使打开也只记小响应
    if (harRecorder.isRecording && text.length <= MAX_RECORD_BYTES) {
      try {
        harRecorder.recordRequest(
          info.method,
          info.url,
          info.headers,
          bodyText(data) || "",
          this.status,
          self.parseResponseHeaders(this.getAllResponseHeaders()),
          text
        );
      } catch (e) {
        // 记录失败不影响主流程
      }
    }

    if (!info.path) return;
    if ((info.method || "").toLowerCase() !== "post") return;

    const body = bodyText(data);
    const jsonLike = isJsonContentType(contentType) || looksLikeJson(text);

    try {
      switch (info.path) {
        case "/paper/getPaperGroupById": {
          const groupId = formValue(body, "groupId");
          if (!groupId) break;
          const json = JSON.parse(text);
          if (json && json["data"]) {
            localStorage.setItem(groupId, processResponse(json["data"], 1));
          }
          break;
        }
        case "/write/selectByPrimaryKey": {
          const examId = formValue(body, "examId");
          if (!examId) break;
          const json = JSON.parse(text);
          if (json && json["data"]) {
            localStorage.setItem(examId, processResponse(json["data"], 2));
          }
          break;
        }
        case "/word/findListByIds":
        case "/word/getWordPush": {
          const json = JSON.parse(text);
          parse_answer_for_chooseTranslate(json);
          if (!sessionStorage.getItem("translate_answers")) {
            parse_answer_for_chooseTranslateV2(json);
          }
          break;
        }
        case "/entrance/moduleListNew": {
          const response = JSON.parse(text);
          for (const key of ["common", "special"]) {
            const list = response["data"] && response["data"][key];
            if (Array.isArray(list)) {
              for (const item of list) {
                if (item["isLock"] === 1) item["isLock"] = 0;
              }
            }
          }
          overrideResponseText(this, response);
          break;
        }
        case "/entrance/getModulesByPid": {
          const response = JSON.parse(text);
          for (const item of (response["moduleList"] || [])) {
            if (item["isLock"] === 1) item["isLock"] = 0;
          }
          overrideResponseText(this, response);
          break;
        }
        case "/paperAnswerCount/userPracticeInfo": {
          const response = JSON.parse(text);
          const d = response["data"];
          if (d) {
            if (d["expire"] === "1") {
              d["expire"] = "0";
              d["expireAt"] = "2099-12-31 23:59:59";
            }
            if (d["hasVipCard"] === 0) d["hasVipCard"] = 1;
          }
          overrideResponseText(this, response);
          break;
        }
        case "/user/login/account": {
          const response = JSON.parse(text);
          const d = response["data"];
          if (d && d["userInfo"]) {
            const userInfo = d["userInfo"];
            if (userInfo["expire"] === "1") {
              userInfo["expire"] = "0";
              userInfo["expireAt"] = "2099-12-31 23:59:59";
            }
            if (d["hasVipCard"] === 0) d["hasVipCard"] = 1;
          }
          overrideResponseText(this, response);
          break;
        }
        case "/user/getVipCard": {
          let response = JSON.parse(text);
          if (Array.isArray(response["data"]) && response["data"].length === 0) {
            response = buildFakeVipCard();
          }
          overrideResponseText(this, response);
          break;
        }
        default: {
          if (jsonLike && text.includes("textBookParaphrase")) {
            const snapshot = text;
            idle(() => {
              try {
                parse_answer_for_chooseTranslateV2(JSON.parse(snapshot));
              } catch (e) {
                // 非答案结构，忽略
              }
            });
          }
        }
      }
    } catch (e) {
      console.warn("[西柚脚本] 响应解析失败", info.url, e);
    }
  });

  oldSend.apply(this, arguments);
};

// responseText 可写覆盖：原版直接 defineProperty，二次触发会抛 Cannot redefine property
function overrideResponseText(xhr, obj) {
  const json = JSON.stringify(obj);
  try {
    Object.defineProperty(xhr, "responseText", {
      configurable: true,
      get: () => json,
    });
  } catch (e) {
    // 极少数情况下 responseText 不可重定义，放弃覆盖即可，不影响原响应
  }
}

function buildFakeVipCard() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890";
  let code = "";
  for (let i = 0; i < 8; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  const img = (name) => `http://image.xiyouyingyu.com/product/software/app/${name}.png`;
  return {
    data: [{
      code,
      bigGrayPhoto: img("21F6D8F15912466AB0D068A4487F2EBE"),
      city: "-1",
      photo: img("1C2AD0043E8F4AC38C56FDF072FD00EB"),
      remark: "1. 试题权限：此学习卡开放广东高中试题。\n\n2. 有效期：自激活日起730内有效，到期自动失效。\n\n3. 此学习卡为电子资源，一旦激活，不可退回。\n\n4. 学习卡权益仅限本人使用，不可转让，出借或售卖。\n\n5. 在使用过程中有任何问题可在上班期间致电客服电话，我们将会优先处理您的需求。\n\n6. 在使用过程中有任何问题可在APP内提交反馈，您的意见对我们很重要，感谢支持！",
      type: "31062",
      bigPhoto: img("50B8A89D27EA4E1CAE24446E29C0466E"),
      vipExpireDateStr: "2099-12-31",
      grayPhoto: img("09BE3A1319A441C185A207F86C5BDC8A"),
      vipExpireDate: "2099-12-31",
      province: "440000",
      scope: "广东高中",
      grade: "8",
      expire: "0",
      name: "广东高中VIP学习卡",
      shortName: "VIP学习卡",
      status: "1",
    }],
    state: "11",
  };
}

// 添加解析响应头的辅助方法
XMLHttpRequest.prototype.parseResponseHeaders = function (headerStr) {
  const headers = {};
  if (!headerStr) return headers;

  const headerPairs = headerStr.split("\u000d\u000a");
  for (let i = 0; i < headerPairs.length; i++) {
    const headerPair = headerPairs[i];
    const index = headerPair.indexOf("\u003a\u0020");
    if (index > 0) {
      const key = headerPair.substring(0, index);
      headers[key] = headerPair.substring(index + 2);
    }
  }
  return headers;
};

/* ------------------------------------------------------------------
 * WebSocket 劫持
 * 原版问题：包装函数丢了 OPEN/CLOSING 等静态属性和 prototype，
 * 只拦 onmessage 不拦 addEventListener，应用换写法就全部失效。
 * ------------------------------------------------------------------ */
const originSocket = unsafeWindow.WebSocket;

/* ------------------------------------------------------------------
 * 低分询问是否重做
 * 试卷答题页没有「重做」按钮，重做是页面内部自动跑的，
 * 所以只能在评分消息到达、但页面还没处理它的这一瞬间同步拦截。
 * ------------------------------------------------------------------ */
function handleScoreForRetry(finalScore, oldScore, meta) {
  try {
    const rank = Number(meta && meta.rank);
    if (!Number.isFinite(rank) || rank <= 0) return false;      // 不是单题评测消息
    if (localStorage.getItem("retry_prompt_switch") === "false") return false;

    let limit = parseFloat(localStorage.getItem("next_one_limit"));
    if (!Number.isFinite(limit) || limit <= 0 || limit > 100) limit = 70;

    if (!(finalScore < limit)) return false;
    if (!shouldAsk(finalScore)) return false;

    askRetryBlocking(finalScore, limit);
    return true;   // 已在弹窗里告知分数，别再弹一次通知
  } catch (e) {
    console.warn("[西柚] 低分询问异常", e);
    return false;
  }
}

function patchSocketEvent(evt) {
  const raw = evt && evt.data;
  // 廉价预筛：心跳/控制类消息不含 overall，直接原样放行，不做 JSON.parse
  if (typeof raw !== "string" || raw.indexOf('"overall"') === -1) return evt;

  const data = rewriteScoreMessage(raw, {onScore: handleScoreForRetry});
  if (data === raw) return evt;
  return new Proxy(evt, {
    get(target, prop) {
      if (prop === "data") return data;
      const value = target[prop];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

if (originSocket && !originSocket.__xiyouPatched) {
  const XiyouWebSocket = function (...args) {
    const ws = new originSocket(...args);
    const nativeAdd = ws.addEventListener;
    const nativeRemove = ws.removeEventListener;
    const listenerMap = new WeakMap();
    let onmessageHandler = null;

    // 一条原生监听负责把消息转发给 onmessage，另一条给 addEventListener
    nativeAdd.call(ws, "message", (evt) => {
      if (onmessageHandler) {
        try {
          onmessageHandler.call(ws, patchSocketEvent(evt));
        } catch (e) {
          console.error(e);
        }
      }
    });

    ws.addEventListener = function (type, listener, options) {
      if (type === "message" && typeof listener === "function") {
        let wrapper = listenerMap.get(listener);
        if (!wrapper) {
          wrapper = (evt) => listener.call(this, patchSocketEvent(evt));
          listenerMap.set(listener, wrapper);
        }
        return nativeAdd.call(this, type, wrapper, options);
      }
      return nativeAdd.apply(this, arguments);
    };

    ws.removeEventListener = function (type, listener, options) {
      if (type === "message" && listenerMap.has(listener)) {
        return nativeRemove.call(this, type, listenerMap.get(listener), options);
      }
      return nativeRemove.apply(this, arguments);
    };

    Object.defineProperty(ws, "onmessage", {
      configurable: true,
      get: () => onmessageHandler,
      set: (fn) => {
        onmessageHandler = typeof fn === "function" ? fn : null;
      },
    });

    return ws;
  };

  XiyouWebSocket.prototype = originSocket.prototype;
  for (const key of ["CONNECTING", "OPEN", "CLOSING", "CLOSED"]) {
    if (key in originSocket) XiyouWebSocket[key] = originSocket[key];
  }
  XiyouWebSocket.__xiyouPatched = true;
  unsafeWindow.WebSocket = XiyouWebSocket;
}

// 添加HAR记录功能到全局作用域
window.harRecorder = harRecorder;
