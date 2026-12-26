import {defineConfig} from "vite";
import vue from "@vitejs/plugin-vue";
import monkey from "vite-plugin-monkey";


export default defineConfig({
  plugins: [
    vue(),
    monkey({
      entry: "src/main.js",
      userscript: {
        "run-at": "document-start",
        namespace: "ravizhan/xiyou_crack",
        name: "西柚英语辅助脚本",
        author: "Ravi & awaxiaoyu",
        version: "2.0.1",
        description: "一键修改分数，一键获取答案，VIP破解。2.0.1 版：只劫持必要接口，媒体请求零开销；改分覆盖 WebSocket 与引擎 HTTP 兜底通道；每题分数提示；试卷页低分先问是否重做（可开关）。",
        match: [
          "https://student.xiyouyingyu.com/*",
        ],
        license: "AGPL-3.0-only"
      },
      build: {
        externalGlobals: {
          "vue": ["Vue", "https://registry.npmmirror.com/vue/3.3.4/files/dist/vue.global.prod.js"].concat("data:application/javascript," + encodeURIComponent(";window.Vue=Vue;",),
          ),
          "element-plus": ["ElementPlus", "https://registry.npmmirror.com/element-plus/2.4.4/files/dist/index.full.min.js"],
        },
        externalResource: {
          "element-plus/dist/index.css": "https://registry.npmmirror.com/element-plus/2.4.4/files/dist/index.css"
        }
      },
    }),
  ],
});
