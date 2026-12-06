import {mountPanel} from "./mount.js";
import translate from "../components/translate.vue";

export function parse_answer_for_chooseTranslate(dict) {
  const answers = [];
  const list = (dict && dict["data"]) || [];
  for (const item of list) {
    const options = ((item["titleType"] || {})["optionsTypeList"]) || [];
    for (const option of options) {
      if (option && option["answer"] === true && option["text"] != null) {
        answers.push(option["text"]);
      }
    }
  }
  if (answers.length > 0) {
    sessionStorage.setItem("translate_answers", JSON.stringify(answers));
  }
}

// 收集到的答案先存着，页面渲染完成后再从 DOM 兜底补齐
let pendingTextbook = null;
let runTimer = null;

export function parse_answer_for_chooseTranslateV2(dict) {
  const extractData = extractTextbookFromData(dict);
  if (!extractData) return; // 这条响应里没有课文数据，别动已有答案

  pendingTextbook = extractData;
  if (runTimer) clearTimeout(runTimer);
  const run = () => {
    // 原版把赋值写在 setTimeout 里，却同步执行 setItem，结果永远存 "undefined"，
    // 还会把前面算好的正确答案覆盖掉
    try {
      const answers = extractWordLists(pendingTextbook);
      if (Array.isArray(answers) && answers.length > 0) {
        sessionStorage.setItem("translate_answers", JSON.stringify(answers));
      }
    } catch (e) {
      // DOM 还没就绪，留给下一次调用
    }
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run, {once: true});
  } else {
    setTimeout(run, 1000);
  }
}

/**
 * 路由进入选项题页面时补算一次（原版只有请求触发，刷新页面就没了）
 */
export function refresh_translate_answers() {
  if (!pendingTextbook) return;
  try {
    const answers = extractWordLists(pendingTextbook);
    if (Array.isArray(answers) && answers.length > 0) {
      sessionStorage.setItem("translate_answers", JSON.stringify(answers));
    }
  } catch (e) {
    // 忽略
  }
}

// author: @awaxiaoyu
function extractTextbookFromData(data) {
  if (!data || typeof data !== 'object') return null;
  let result = null;
  // 递归查找包含textBookParaphrase的数组
  function findTextbookArrays(obj, path = '') {
    if (Array.isArray(obj)) {
      // 检查数组中的元素是否包含textBookParaphrase
      const hasTextbook = obj.some(item =>
        item && typeof item === 'object' && item.textBookParaphrase !== undefined
      );

      if (hasTextbook) {
        const candidate = extractAndOutput(obj);
        // 多篇课文时保留内容最全的那一组，原版会被后一个覆盖
        if (candidate && (!result || candidate.length > result.length)) {
          result = candidate;
        }
      }
    } else if (typeof obj === 'object' && obj !== null) {
      for (const [key, value] of Object.entries(obj)) {
        findTextbookArrays(value, `${path}.${key}`.replace(/^\./, ''));
      }
    }
  }

  findTextbookArrays(data);
  return result;
}

// author: @awaxiaoyu
function extractAndOutput(textbookArray) {
  if (!Array.isArray(textbookArray)) return null;

  // 提取关键字段
  const extracted = textbookArray.map((item, index) => {
    return {
      index: index,
      textBookParaphrase: item.textBookParaphrase || null,
      textBookParaphraseCn: item.textBookParaphraseCn || null,
      textBookParaphraseEn: item.textBookParaphraseEn || null,
      originalText: item.originalText || null,
      translation: item.translation || null,
      id: item.id || null,
      unitId: item.unitId || null,
      lessonId: item.lessonId || null
    };
  }).filter(item => item.textBookParaphrase !== null);

  if (extracted.length > 0) {
    // 在控制台输出数组
    return extracted;
  }
}

// author: @awaxiaoyu
function extractWordLists(textbookData) {

  // 原版用绝对 XPath，DOM 一改就全废；改成从所有 .word-list 的公共父节点找
  const anyWordList = document.querySelector('div[class*="word-list"]');
  if (!anyWordList) {
    return;
  }
  const parentElement = anyWordList.parentElement || document;

  // 在父元素下获取所有类名包含word-list的div元素(忽略data-v属性)
  const wordLists = parentElement.querySelectorAll('div[class*="word-list"]');

  if (wordLists.length === 0) {
    return;
  }

  // 存储索引结果
  const indexedResults = [];
  // 存储正确选项
  const correctOptions = [];

  // 遍历每个匹配的div元素
  wordLists.forEach((wordList, listIndex) => {
    // 初始化当前word-list的索引对象
    const listItem = {
      index: listIndex,
      element: wordList,
      bottomOptions: []
    };

    // 查找类名为bottom的元素
    const bottomElement = wordList.querySelector('.bottom');

    if (bottomElement) {
      // 查找bottom中类名为options的元素
      const options = bottomElement.querySelectorAll('.options');

      // 取前四个选项
      const topFourOptions = Array.from(options).slice(0, 4);

      // 为选项建立索引
      topFourOptions.forEach((option, optionIndex) => {
        listItem.bottomOptions.push({
          index: optionIndex,
          text: option.textContent.trim(),
          element: option
        });
      });
    }

    indexedResults.push(listItem);
  });

  // 遍历所有索引结果，对比正确答案
  indexedResults.forEach((listItem, listIndex) => {
    if (listIndex < textbookData.length) {
      const textbookItem = textbookData[listIndex];
      const targetPhrase = textbookItem.textBookParaphrase;

      if (targetPhrase) {
        // 查找匹配的选项
        listItem.bottomOptions.forEach(option => {
          if (option.text.includes(targetPhrase)) {
            option.isCorrect = true;
            correctOptions.push({
              wordListIndex: listIndex,
              optionIndex: option.index,
              text: option.text
            });
          }
        });
      }
    }
  });

  // 在控制台输出结果
  // console.log('=== 单词列表索引完成 ===');
  // console.log('索引结果:', indexedResults);
  // console.log('总共有 ' + indexedResults.length + ' 个类名包含word-list的div元素');

  const answers = [];
  correctOptions.forEach(({ text }) => answers.push(text));
  return answers;
}

export function show_setting_for_translate() {
  mountPanel(translate, "#app > div > div.left-menu", "translate", {delay: 800});
}
