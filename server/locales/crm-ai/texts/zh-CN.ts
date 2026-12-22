import type { AiTexts } from './en-US.js';

// The AI's words in Simplified Chinese (see en-US.ts).
export const zhCN: AiTexts = {
  opportunitySuffix: '商机',
  planHeadings: {
    prep: '准备要点',
    questions: '要问的问题',
    email: '邮件草稿',
  },
  stageNames: {
    contact: '初步接触',
    qualification: '需求确认',
    validation: '方案验证',
    proposal: '方案报价',
    negotiation: '商务谈判',
    contract: '合同签署',
    won: '赢单',
    lost: '输单',
    paused: '暂停',
  },
  topicNames: {
    discount: '折扣',
    paymentTerms: '付款条款',
    contractTerms: '合同条款',
    commitment: '商务承诺',
    other: '其他',
  },
  statusNames: {
    draft: '草稿',
    pending: '审批中',
    approved: '已通过',
    rejected: '已驳回',
    withdrawn: '已撤回',
  },
  roleNames: {
    decisionMaker: '决策',
    champion: '推动',
    evaluator: '评估',
    influencer: '影响',
    user: '使用',
    blocker: '阻碍',
    other: '其他',
  },
  dealWords: {
    noChange: '没有变化',
    none: '无',
    termNeedsApproval: '。超出审批标准，审批通过前不要答应客户。',
    resume: '恢复跟进',
    revisit: '回访',
  },
  leadWords: {
    nurtureReview: '培育复查',
    taskNameQuote: '「{{name}}」',
    noChange: '没有变化',
    none: '无',
    editionExample: '专业版',
    originalMessage: '原始信息',
    comment: '评论',
  },
  feedbackHeadings: {
    feedback: '对方反馈',
    facts: '确认的事实',
    agreed: '约定',
    next: '下一步',
  },
  mergeLabels: {
    callIt: '称呼',
    unsaved: '新整理的内容',
    thisLead: '本页这条',
    otherLead: '另一条',
    unsavedSummary:
      '刚由 AI 从销售粘贴的文字整理出来，还没有保存成线索，没有任务和评论',
    createdOn: '{{month}} 月 {{date}} 日创建的那条',
    leadSummary:
      '创建于 {{created}}，更新于 {{updated}}；任务 {{tasks}} 条，评论 {{comments}} 条',
  },
  guidance: {
    companyLabel: '公司名称',
    profile: `# 公司定位
- 公司名称：（请填写）
- 产品与服务：（请填写卖什么、为客户解决什么问题）
- 版本与价格：（请填写可以报给客户的版本和价格；这里没有写的价格，AI 不会报给客户）
- 目标客户：（请填写哪些行业、规模和场景的客户最合适）
- 典型决策角色：（例如 IT 负责人、业务负责人、采购和法务）`,
    followUp: `# 跟进和审批
- 商机各阶段的推进条件见「跟进商机」技能；证据不足时不推进阶段，下一步是去拿证据的任务。
- 新线索超过 {{uncontacted}} 天未首次联系，建议创建首次联系的任务。
- 线索或商机超过 {{stale}} 天没有联系（没有完成的任务、评论或邮件往来），建议安排下一步沟通。
- 预计成交日期 {{closing}} 天内到达但仍未关闭，建议确认进展或调整日期。
- 客户要的条件超出审批标准（见「跟进商机」和「审批辅助」技能）时，建议发起审批，审批通过前不答应客户。
- 任务标题：只写要做的事，不带公司名称（任务关联了记录，列表里会显示），例如"方案演示"。
- 沟通过的内容写成评论，任务完成时写结果：记客户的原话要点和已确认的事实，推测单独标出，并写下一步和负责人。`,
    boundaries: `# 记录边界
- 不猜预算、决策人、竞争对手和项目进度；推测必须标成"推测"，并说明依据。
- 不报公司定位里没有写的价格，不承诺还没有的功能和上线时间。
- 商机名称写客户要的产品或服务，有版本的带上版本；金额按公司定位里的价格填，没有写价格的留空。
- 所有新增、修改、删除、线索转化和审批操作都必须等待用户确认。`,
  },
};
