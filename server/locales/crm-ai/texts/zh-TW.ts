import type { AiTexts } from './en-US.js';

// The AI's words in Traditional Chinese (see en-US.ts).
export const zhTW: AiTexts = {
  opportunitySuffix: '商機',
  planHeadings: {
    prep: '準備要點',
    questions: '要問的問題',
    email: '郵件草稿',
  },
  stageNames: {
    contact: '初步接觸',
    qualification: '需求確認',
    validation: '方案驗證',
    proposal: '方案報價',
    negotiation: '商務談判',
    contract: '合約簽署',
    won: '贏單',
    lost: '輸單',
    paused: '暫停',
  },
  topicNames: {
    discount: '折扣',
    paymentTerms: '付款條款',
    contractTerms: '合約條款',
    commitment: '商務承諾',
    other: '其他',
  },
  statusNames: {
    draft: '草稿',
    pending: '審批中',
    approved: '已通過',
    rejected: '已拒絕',
    withdrawn: '已撤回',
  },
  roleNames: {
    decisionMaker: '決策',
    champion: '推動',
    evaluator: '評估',
    influencer: '影響',
    user: '使用',
    blocker: '阻礙',
    other: '其他',
  },
  dealWords: {
    noChange: '沒有變化',
    none: '無',
    termNeedsApproval: '。超出審批標準，審批通過前不要答應客戶。',
    resume: '恢復跟進',
    revisit: '回訪',
  },
  leadWords: {
    nurtureReview: '培育複查',
    taskNameQuote: '「{{name}}」',
    noChange: '沒有變化',
    none: '無',
    editionExample: '專業版',
    originalMessage: '原始訊息',
    comment: '評論',
  },
  feedbackHeadings: {
    feedback: '對方回饋',
    facts: '確認的事實',
    agreed: '約定',
    next: '下一步',
  },
  mergeLabels: {
    callIt: '稱呼',
    unsaved: '新整理的內容',
    thisLead: '本頁這筆',
    otherLead: '另一筆',
    unsavedSummary:
      '剛由 AI 從業務人員貼上的文字整理出來，還沒有儲存成線索，沒有任務和評論',
    createdOn: '{{month}} 月 {{date}} 日建立的那筆',
    leadSummary:
      '建立於 {{created}}，更新於 {{updated}}；任務 {{tasks}} 項，評論 {{comments}} 則',
  },
  guidance: {
    companyLabel: '公司名稱',
    profile: `# 公司定位
- 公司名稱：（請填寫）
- 產品與服務：（請填寫賣什麼、為客戶解決什麼問題）
- 版本與價格：（請填寫可以報給客戶的版本和價格；這裡沒有寫的價格，AI 不會報給客戶）
- 目標客戶：（請填寫哪些產業、規模和情境的客戶最合適）
- 典型決策角色：（例如 IT 負責人、業務負責人、採購和法務）`,
    followUp: `# 跟進和審批
- 商機各階段的推進條件見「商機跟進」技能；證據不足時不推進階段，下一步是去取得證據的任務。
- 新線索超過 {{uncontacted}} 天未首次聯絡，建議建立首次聯絡的任務。
- 線索或商機超過 {{stale}} 天沒有聯絡（沒有完成的任務、評論或郵件往來），建議安排下一步溝通。
- 預計成交日期 {{closing}} 天內到達但仍未關閉，建議確認進展或調整日期。
- 客戶要的條件超出審批標準（見「商機跟進」和「審批輔助」技能）時，建議發起審批，審批通過前不答應客戶。
- 任務標題：只寫要做的事，不帶公司名稱（任務關聯了記錄，清單裡會顯示），例如「方案展示」。
- 溝通過的內容寫成評論，任務完成時寫結果：記客戶的原話要點和已確認的事實，推測單獨標出，並寫下一步和負責人。`,
    boundaries: `# 記錄邊界
- 不猜預算、決策人、競爭對手和專案進度；推測必須標成「推測」，並說明依據。
- 不報公司定位裡沒有寫的價格，不承諾還沒有的功能和上線時間。
- 商機名稱寫客戶要的產品或服務，有版本的帶上版本；金額按公司定位裡的價格填，沒有寫價格的留空。
- 所有新增、修改、刪除、線索轉換和審批操作都必須等待使用者確認。`,
  },
};
