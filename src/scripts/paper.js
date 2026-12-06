import {mountPanel, hashId} from "./mount.js";
import paper from "../components/paper.vue";

/**
 * 原版这里是「没缓存就 alert 然后什么都不做」，
 * 但 pushState 触发时机常常早于试卷请求返回，于是每次都弹窗还看不到按钮。
 * 改成轮询等缓存到位再挂面板。
 */
export function show_answer_for_paper() {
  const key = hashId();
  if (!key) return;

  const deadline = Date.now() + 15000;
  const waitAnswer = () => {
    if (localStorage.getItem(key)) {
      mountPanel(paper, "#app > div > div.slider", "paper");
      return;
    }
    if (Date.now() < deadline) setTimeout(waitAnswer, 500);
  };
  waitAnswer();
}
