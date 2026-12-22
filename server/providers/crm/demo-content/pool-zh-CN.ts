import type { DemoLead } from './types.js';

// The dataset's third round of leads (pool-en-US.ts tells the same story in
// English, the same people in the same order): the lead pool's. Two new
// leads nobody has been given yet, two the daily recall took back to the
// pool after they went quiet, and two quiet long enough that their owners
// were warned this morning they go back tomorrow (populateDemo).
export const zhPool: { readonly leads: readonly DemoLead[] } = {
  leads: [
    {
      name: '唐思雨',
      mailbox: 'tang.siyu',
      company: '迈瑞医疗',
      message:
        '官网留言：\n\n您好，我在迈瑞医疗华南区的售后服务中心。我们的工程师负责医院设备的安装、预防性维护和维修，现在上门安排靠表格和工作群。\n\n希望把工程师上门、备件和服务报告放进一套系统，每家医院的服务记录随时能查。能否安排人介绍一下？大约 40 名工程师会用。',
      companyDescription:
        '迈瑞医疗总部在深圳，是知名的医疗器械企业，产品涵盖生命信息与支持、体外诊断和医学影像，销往多个国家。\n\n唐思雨在华南区售后服务中心，负责安排约 40 名工程师在医院的安装、维护和维修。',
      address: '深圳市南山区\n迈瑞医疗 售后服务中心',
    },
    {
      name: '韩子轩',
      mailbox: 'han.zixuan',
      company: '携程',
      message:
        '下载了差旅管理白皮书，留言希望联系。\n\n他在携程商旅业务的客户上线团队：新企业客户的合同、差旅政策和审批人都靠人工配置，上线进度记在一张共享表里。想了解能不能把客户上线做成带任务和提醒的流程。',
      companyDescription:
        '携程集团总部在上海，是知名的在线旅行服务公司，业务包括酒店、机票、火车票和企业商旅。\n\n韩子轩在商旅业务，负责新企业客户的上线、差旅政策和审批人配置。',
      address: '上海市长宁区\n携程 商旅业务',
    },
    {
      name: '许嘉怡',
      mailbox: 'xu.jiayi',
      company: '海康威视',
      message:
        '展会到访：海康威视一个区域项目交付团队的项目协调员，关注安装项目和验收管理。\n\n她的团队同时跑几十个安装项目，每个都有现场勘查、合作方的安装人员和最后的客户验收，资料靠邮件来回传。拿了资料，希望约个电话。',
      companyDescription:
        '海康威视总部在杭州，是知名的视频监控和物联网产品企业，项目遍布国内外。\n\n许嘉怡在区域项目交付团队做项目协调，负责现场勘查、合作方安装和客户验收。',
      address: '杭州市滨江区\n海康威视 区域项目交付',
    },
    {
      name: '梁浩然',
      mailbox: 'liang.haoran',
      company: '美团',
      message:
        '搜索商户签约工具时找到我们，填了联系表单。\n\n他在美团一个城市的商户拓展团队，商户拜访、合同和商户提交的资料由每个销售自己记，经理每周要的数据靠人工汇总。想看演示，但说预算要明年才能定。',
      companyDescription:
        '美团总部在北京，是知名的本地生活服务平台，业务包括外卖、到店餐饮、酒店和旅游。\n\n梁浩然在城市商户拓展团队，希望把商户拜访、合同和资料放到一处。',
      address: '北京市朝阳区\n美团 城市商户团队',
    },
    {
      name: '沈雅琪',
      mailbox: 'shen.yaqi',
      company: '比亚迪',
      message:
        '合作伙伴介绍：比亚迪一个经销商支持团队的 IT 负责人。\n\n团队帮经销商处理展厅系统、培训和各种问题，问题从电话、邮件和工作群进来，哪些还没解决没人说得清。她想要一个面向经销商的服务台，最好经销商能在门户里看到自己提的问题。',
      companyDescription:
        '比亚迪总部在深圳，是知名的新能源汽车和电池企业。\n\n沈雅琪是经销商支持团队的 IT 负责人，团队为经销商提供展厅系统、培训和问题处理。',
      address: '深圳市坪山区\n比亚迪 经销商支持',
    },
    {
      name: '程立伟',
      mailbox: 'cheng.liwei',
      company: '招商银行',
      message:
        '电话拓展：联系上招商银行深圳一家分行的运营小组负责人。\n\n小组用表格管理分行的设施、负责维护的外包单位和巡检记录。他对搬到线上有兴趣，但要先问清楚行里信息科技部门允许怎么部署。',
      companyDescription:
        '招商银行总部在深圳，是知名的商业银行，分行遍布全国。\n\n程立伟负责一家分行的运营小组，管理分行设施、维护外包单位和巡检。',
      address: '深圳市福田区\n招商银行 分行运营',
    },
  ],
};
