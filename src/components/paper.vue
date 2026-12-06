<template>
  <div class="side-blank">
    <el-button
      @click="answerDialogVisible=true"
    >
      参考答案
    </el-button>
    <span style="text-align: center">模仿朗读声音</span>
    <el-button
      id="btn1"
      style="margin-left: 0;margin-top: 5px"
      @click="switch_mute()"
    >
      开启
    </el-button>
    <span style="text-align: center">自动修改分数</span>
    <el-button
      id="btn2"
      style="margin-left: 0;margin-top: 5px"
      @click="switch_modify()"
    >
      启用
    </el-button>

    <span style="text-align: center;margin-top: 10px">低于阈值先问是否重做</span>
    <el-switch
      v-model="retryAsk"
      style="margin-top: 5px"
      @change="saveRetryAsk"
    />
    <el-dialog
      v-model="modifyDialogVisible"
      title="设置"
      width="40%"
      draggable
      align-center
    >
      <div style="padding-bottom: 10px;text-align: center">
        自动修改分数设置
      </div>
      <el-row>
        <el-col
          :span="8"
          style="text-align: center"
        >
          <div>
            低于多少分才修改
          </div>
          <el-input-number
            v-model="score"
            :precision="2"
            :step="0.01"
            :max="100"
            controls-position="right"
          />
        </el-col>
        <el-col
          :span="8"
          style="text-align: center"
        >
          <div>修改后最低分数百分比</div>
          <el-input-number
            v-model="min"
            :precision="1"
            :step="0.1"
            :max="1"
            controls-position="right"
          />
        </el-col>
        <el-col
          :span="8"
          style="text-align: center"
        >
          <div>
            修改后最高分数百分比
          </div>
          <el-input-number
            v-model="max"
            :precision="1"
            :step="0.1"
            :max="1"
            controls-position="right"
          />
        </el-col>
      </el-row>
      <div style="text-align: center;padding-top: 10px">
        <el-button
          @click="setting()"
        >
          设定
        </el-button>
      </div>
    </el-dialog>
    <el-dialog
      v-model="answerDialogVisible"
      title="参考答案"
      width="40%"
      draggable
      align-center
    >
      <div
        class="div-style"
      >
        {{ answer }}
      </div>
    </el-dialog>
  </div>
</template>

<script>
import {ElNotification} from "element-plus";
import {isRetryPromptEnabled, setRetryPromptEnabled} from "../scripts/retry.js";

export default {
  data() {
    return {
      modifyDialogVisible: false,
      answerDialogVisible: false,
      score: 60,
      min: 0.7,
      max: 0.8,
      retryAsk: true,
    }
  },
  computed: {
    answer () {
      const matched = (location.hash || "").match(/[?&#]id=([^&]*)/)
      const key = matched ? decodeURIComponent(matched[1]) : null
      const value = key ? localStorage.getItem(key) : null
      return value || "暂无参考答案（请从作业列表重新进入本页）"
    }
  },
  mounted() {
    if (localStorage.getItem("auto_modify_limit") !== null) {
      const data = JSON.parse(localStorage.getItem("auto_modify_limit"))
      this.score = data.score
      this.min = data.min
      this.max = data.max
    }
    if (localStorage.getItem("modify_switch") == null) {
      localStorage.setItem("modify_switch","false")
    }
    const btn2 = document.getElementById("btn2")
    if (btn2) {
      btn2.innerText = localStorage.getItem("modify_switch") === "true" ? "禁用" : "启用"
    }
    this.retryAsk = isRetryPromptEnabled()
  },
  methods: {
    saveRetryAsk: function (value) {
      setRetryPromptEnabled(value)
      ElNotification({
        title: "Success",
        duration: 2000,
        message: value ? "低分询问已开启" : "低分询问已关闭",
        type: "success",
      })
    },
    switch_mute: function () {
      const dom = document.querySelector("#app > div > div.paper-detail-container > div.content > div > div > div.substance > div > video");
      if (!dom) {
        ElNotification({title: "提示", message: "当前页找不到视频元素", type: "warning"});
        return;
      }
      dom.muted = !dom.muted;
      const btn1 = document.getElementById("btn1")
      if (btn1) {
        btn1.innerText = dom.muted ? "开启" : "关闭"
      }
    },
    switch_modify: function () {
      const btn2 = document.getElementById("btn2")
      if (btn2 && btn2.innerText === "启用") {
        btn2.innerText = "禁用"
        this.modifyDialogVisible = true
        localStorage.setItem("modify_switch","true")
      } else {
        if (btn2) btn2.innerText = "启用"
        localStorage.setItem("modify_switch","false")
        ElNotification({
          title: "Success",
          duration: 2000,
          message: "分数修改已禁用",
          type: "success",
        })
      }
    },
    setting: function () {
      const data = {
        score: this.score,
        min: this.min,
        max: this.max
      }
      localStorage.setItem("auto_modify_limit",JSON.stringify(data))
      this.modifyDialogVisible = false
      ElNotification({
        title: "Success",
        duration: 2000,
        message: "设置保存成功",
        type: "success",
      })
    }
  },
}
</script>

<style scoped>
.side-blank {
  display: flex;
  flex-direction: column;
  margin-top: 10px;
}

.div-style {
  white-space: pre-line;
  overflow: auto;
  height: 300px;
  color: black;
}
</style>
