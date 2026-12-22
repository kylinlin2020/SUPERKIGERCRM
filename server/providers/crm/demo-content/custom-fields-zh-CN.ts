import type { DemoCustomFieldsText } from './types.js';

export const customFieldsZhCN: DemoCustomFieldsText = {
  labels: {
    taxId: '统一社会信用代码',
    background: '合作背景',
    budget: '年 IT 预算（万元）',
    firstContact: '首次接触日期',
    tier: '客户等级',
    modules: '关注模块',
    rfp: '招标公告链接',
    handle: '微信号',
    preferences: '沟通偏好',
    birthday: '生日',
    role: '决策角色',
    topics: '兴趣话题',
    homepage: '个人主页',
  },
  tiers: ['A 级', 'B 级', 'C 级'],
  modules: ['客户管理', '项目管理', '审批流程', '数据报表', '移动办公'],
  budgetPerTenThousand: 1,
  backgrounds: {
    website:
      '通过官网了解到我们并预约了演示，{city}团队负责评估，希望先从{module}做起。',
    marketing:
      '参加了我们的线上直播活动后留资，{city}办公室会后希望进一步了解{module}。',
    exhibition:
      '在行业展会上结识，{city}团队到展台详细咨询，想深入看看{module}。',
    search:
      '在寻找替换系统时搜索到我们，{city}团队正在对比几家厂商，{module}是第一优先级。',
    ai: '由 AI 从来访对话中整理成线索，首次通话时{city}团队确认对{module}感兴趣。',
    customerReferral:
      '老客户转介绍，{city}团队认可推荐人的评价，打算先试点{module}。',
    employeeReferral: '同事引荐认识，{city}团队愿意先小范围试用{module}。',
    partner:
      '由负责其 IT 的合作伙伴带来，{city}团队计划在伙伴协助下上线{module}。',
    outbound: '电话拓展接触，几次沟通后{city}团队同意评估{module}。',
    other: '销售团队的老关系，{city}团队最近开始关注{module}。',
  },
  roles: ['决策者', '影响者', '使用者', '把关者'],
  topics: ['AI', '数字化转型', '数据安全', '出海', '降本增效'],
  preferences: [
    '习惯微信沟通，一般当天回复；上午十点前不要打电话。',
    '喜欢简短的电话沟通，提前一天发议程。',
    '电话回复最快，通话后需要发文字纪要。',
    '看重数据和案例，不爱看大段 PPT；会议要提前约。',
    '月底结账期很忙，尽量在每月上半月联系。',
    '偏好视频会议，希望团队相关人员一起参加。',
  ],
  handle: { from: 'mailbox' },
};
