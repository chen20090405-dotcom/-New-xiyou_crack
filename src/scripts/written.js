import {mountPanel, hashId} from "./mount.js";
import written from "../components/written.vue";

export function show_answer_for_written() {
  const key = hashId();
  if (!key) return;

  const deadline = Date.now() + 15000;
  const waitAnswer = () => {
    if (localStorage.getItem(key)) {
      mountPanel(written, "#app > div > div.card > div.main", "written");
      return;
    }
    if (Date.now() < deadline) setTimeout(waitAnswer, 500);
  };
  waitAnswer();
}
