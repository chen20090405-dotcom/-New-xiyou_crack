<template>
  <div class="setting_blank">
    <span style="padding-bottom: 5px">设定自动下一个分数阈值</span>
    <el-input-number
      v-model="score"
      :precision="2"
      :step="0.01"
      :max="100"
      controls-position="right"
    />
    <el-button
      style="margin-top: 5px"
      @click="setting()"
    >
      设定
    </el-button>

    <el-divider style="margin: 12px 0" />

    <div class="notice_row">
      <span>每题完成提示分数</span>
      <el-switch
        v-model="notice"
        @change="saveNotice"
      />
    </div>
    <span class="notice_tip">开启后，每做完一题会在右下角弹出该题得分</span>

    <div class="notice_row" style="margin-top: 12px">
      <span>低于阈值先问是否重做</span>
      <el-switch
        v-model="retryAsk"
        @change="saveRetryAsk"
      />
    </div>
    <span class="notice_tip">得分低于上面的阈值时，先弹窗告诉你得分并询问要不要重做，不会直接重做</span>

    <span class="notice_tip" style="margin-top: 10px; color: #bbb">脚本版本 v{{ version }}</span>
  </div>
</template>

<script>
import {ElNotification} from "element-plus";
import {isScoreNoticeEnabled, setScoreNoticeEnabled} from "../scripts/score-notice.js";
import {isRetryPromptEnabled, setRetryPromptEnabled} from "../scripts/retry.js";

export default {
  data() {
    return {
      score: 70.00,
      notice: true,
      retryAsk: true,
      version: "__XY_VERSION__"
    }
  },
  mounted() {
    if (localStorage.getItem("next_one_limit") !== null) {
      const stored = parseFloat(localStorage.getItem("next_one_limit"))
      if (Number.isFinite(stored)) this.score = stored
    }
    this.notice = isScoreNoticeEnabled()
    this.retryAsk = isRetryPromptEnabled()
  },
  methods: {
    setting: function () {
      localStorage.setItem("next_one_limit", this.score)
    },
    saveRetryAsk: function (value) {
      setRetryPromptEnabled(value)
      ElNotification({
        title: "Success",
        duration: 2000,
        message: value ? "低分询问已开启" : "低分询问已关闭",
        type: "success",
      })
    },
    saveNotice: function (value) {
      setScoreNoticeEnabled(value)
      ElNotification({
        title: "Success",
        duration: 2000,
        message: value ? "分数提示已开启" : "分数提示已关闭",
        type: "success",
      })
    }
  }
}
</script>

<style scoped>
.setting_blank {
  display: flex;
  flex-direction: column;
  margin-top: 10px;
}

.notice_row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.notice_tip {
  padding-top: 6px;
  font-size: 12px;
  color: #999;
  line-height: 1.4;
  text-align: left;
}
</style>
