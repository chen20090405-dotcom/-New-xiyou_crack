export function processResponse(res, mode) {
  let answer = "";
  const push = (q, a) => {
    if (q == null || a == null) return;
    answer += `\n${String(q).trim()}\n\n${String(a).trim()}\n`;
  };

  // 单条数据脏不该拖垮整份试卷：逐项 try/catch
  const safe = (fn) => {
    try {
      fn();
    } catch (e) {
      // 跳过这条异常数据
    }
  };

  if (mode === 1) {
    for (const i of (Array.isArray(res) ? res : [])) {
      // 逐个题型判断，原版用 || 导致条件恒真、过滤完全失效
      if (["模仿朗读", "单词或句子朗读"].includes(i["name"])) continue;
      for (const question of (i["smallList"] || [])) {
        for (const process of (question["processList"] || [])) {
          if (process["name"] === "录音作答") {
            safe(() => {
              const showTxt = JSON.parse(process["content"])["showTxt"];
              const answerTxt = String(process["oralTypeModel"]["answerTxt"])
                .replaceAll("<blockquote>", "")
                .replaceAll("</blockquote>", "");
              push(showTxt, answerTxt);
            });
          }
          if (process["name"] === "选项勾选") {
            safe(() => {
              const textModelList = JSON.parse(process["content"])["textModelList"] || [];
              for (const a of textModelList) {
                if (a["showType"] === "3" || a["showType"] === "4") {
                  for (const b of JSON.parse(a["showTxt"])) {
                    push(b["text"], b["answer"]);
                  }
                }
                if (a["showType"] === "5") {
                  for (const b of JSON.parse(a["showTxt"])) {
                    push(b["text"], (b["answers"] || [])[0]);
                  }
                }
              }
            });
          }
        }
      }
    }
  }

  if (mode === 2) {
    for (const i of (res["titleList"] || [])) {
      if (["单项选择", "重点词汇听写"].includes(i["questionsTypeName"])) {
        for (const question of (i["writtenList"] || [])) {
          safe(() => {
            const first = (question["libList"] || [])[0] || {};
            push((first["titleType"] || {})["text"], (first["titleType"] || {})["answer"]);
          });
        }
      }
    }
  }
  return answer;
}
