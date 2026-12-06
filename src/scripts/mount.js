import {createApp} from "vue";
import ElementPlus from "element-plus";

/**
 * 统一的面板挂载器
 * 修复原版三个问题：
 *  1. 每次路由跳转都重复 createApp → 界面上叠出多个一样的面板
 *  2. 挂载点用 querySelector 直接 appendChild，元素还没渲染 → TypeError，面板静默消失
 *  3. 固定 setTimeout(1000/2000)，慢网下不够
 */
export function mountPanel(component, selector, key, options = {}) {
  const {delay = 500, timeout = 15000, step = 300, style = "text-align: center"} = options;

  const findExisting = () => {
    const el = document.querySelector(`[data-xiyou-panel="${key}"]`);
    // 只认还挂在文档里的；路由切走后元素被移除，需要重新挂
    return el && document.contains(el) ? el : null;
  };

  if (findExisting()) return null;

  const startedAt = Date.now();
  let timer = null;

  const attempt = () => {
    const reused = findExisting();
    if (reused) return;

    const host = document.querySelector(selector);
    if (host) {
      const el = document.createElement("div");
      el.setAttribute("data-xiyou-panel", key);
      if (style) el.setAttribute("style", style);
      host.appendChild(el);
      try {
        createApp(component).use(ElementPlus).mount(el);
      } catch (e) {
        console.error(`[西柚脚本] 面板 ${key} 挂载失败`, e);
        el.remove();
      }
      return;
    }

    if (Date.now() - startedAt < timeout) {
      timer = setTimeout(attempt, step);
    } else {
      console.warn(`[西柚脚本] 面板 ${key} 挂载点未出现：${selector}`);
    }
  };

  timer = setTimeout(attempt, delay);
  return () => clearTimeout(timer);
}

/**
 * 从 hash 里安全取 id，兼容 /paperDetail?id=1 与 ?type=1&id=2 两种顺序
 */
export function hashId() {
  const hash = location.hash || "";
  const matched = hash.match(/[?&#]id=([^&]*)/);
  if (!matched) return null;
  try {
    return decodeURIComponent(matched[1]);
  } catch (e) {
    return matched[1];
  }
}
