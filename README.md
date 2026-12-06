# 西柚英语辅助脚本

Fork 自 [ravizhan/xiyou_crack](https://github.com/ravizhan/xiyou_crack)，在原版 0.0.9 基础上重写并优化到 **2.0**：只留必要接口、去掉媒体请求的额外开销、补上得分提示和低分询问，并修掉原版若干会导致卡顿或功能失效的问题。

## 安装

1. 浏览器装 [Tampermonkey](https://www.tampermonkey.net/)（或 Violentmonkey）
2. 点这里安装：[xiyou_monkey.user.js v2.0](https://github.com/chen20090405-dotcom/-New-xiyou_crack/releases/latest/download/xiyou_monkey.user.js)（Tampermonkey 会弹安装页；也可以在 [Releases](https://github.com/chen20090405-dotcom/-New-xiyou_crack/releases) 里手动下载）
3. 打开 https://student.xiyouyingyu.com/ ，装好后浏览器控制台会打印 `[西柚] v2.0 已加载`

## 功能

### 答案
- [x] 一键查看听说作业答案
- [x] 一键查看单词选择题答案
- [x] 一键完成看词选义（自动勾选 + 自动下一题）
- [x] 选项题答案自动抓取，刷新页面也能用

### 分数
- [x] 一键修改分数：低于设定分值才改，改到满分的指定百分比区间
- [x] 每题得分提示：右下角弹窗，可在设置面板开关
- [x] 低分先问再重做：低于阈值时弹窗告知得分，由你决定重做还是跳过，不会直接跳过（可开关）
- [x] 单词朗读达到阈值自动下一题

### 解锁
- [x] 模仿朗读开启声音
- [x] VIP 破解（测试中）

### 2.0 的改动

**性能**
- XHR 只劫持 9 个必要接口，音视频、图片、CDN 请求完全不介入
- WebSocket 消息先做字符串预筛，心跳类消息不解析
- 面板挂载、路由监听不再重复注册

**修复**
- 修复原版全量劫持导致的「视频已显示但画面声音延迟」
- 修复路由跳转时 `pushState` 回调抛错打断导航
- 修复来回切页面后面板叠加、连续跳题
- 修复选项题答案被 `"undefined"` 覆盖
- 修复 `FormData` 请求体导致 `split` 报错
- 修复题型过滤条件恒真、单条脏数据拖垮整份解析
- 修复 WebSocket 包装丢静态属性、只拦 `onmessage`
- 修复各面板 min/max 绑定反了

## 使用说明

- 进入页面后左侧会多出一块设置面板，阈值和开关都在里面
- 自动下一题阈值默认 70 分，可自行修改
- 改分默认「低于 60 分才改，改到满分的 70%~80%」
- 低分询问默认开启，弹窗「确定」= 重做，「取消」= 跳过

## 开源协议

本项目根据 [AGPLv3 协议](https://www.gnu.org/licenses/agpl-3.0.zh-cn.html) 开源，请自觉遵守。

## 开发者

- 原作者：Ravi、awaxiaoyu（见脚本 `@author`）
- 2.0 重构与维护：[chen20090405-dotcom](https://github.com/chen20090405-dotcom)
- 上游项目：[ravizhan/xiyou_crack](https://github.com/ravizhan/xiyou_crack)

感谢所有为本项目做出贡献的开发者。

<a href="https://github.com/ravizhan/xiyou_crack/graphs/contributors">
<img src="https://contrib.rocks/image?repo=ravizhan/xiyou_crack&max=1000" alt="Contributors to xiyou_crack"/>
</a>

## 声明

能发现此脚本的人，相信都是对计算机有一定了解的，希望你能合理使用此脚本，切勿滥用和大规模传播。最后还是希望大家能认真完成作业，取得优异的成绩！

**请合理使用此脚本，切勿大规模传播**

**请合理使用此脚本，切勿大规模传播**

**请合理使用此脚本，切勿大规模传播**
