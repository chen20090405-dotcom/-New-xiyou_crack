import {mountPanel} from "./mount.js";
import accent from "../components/accent.vue";

export function show_setting_for_accent() {
  mountPanel(accent, "#app > div > div.container > div.slider > ul", "accent");
}
