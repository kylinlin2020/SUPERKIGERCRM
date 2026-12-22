import type { DemoAiRuns } from './types.js';

// The team's AI work over the weeks before the import (demo.ts), in Chinese: what the
// CRM's agents answered when run on this dataset's records with the
// configured model on 2026-12-02 (lead and deal follow-ups, task
// preparations), recorded as their cards keep them. The dates they name are
// written as days from the import's ({{date:N}}, {{iso:N}}), so they read
// right whenever it is imported; the records' ids they held are left out.
// Regenerate by running the agents again rather than editing by hand.
export const zhAiRuns: DemoAiRuns = {
  formatDay: (month, day) => `${month}月${day}日`,
  leads: [
    {
      index: 0,
      trigger: 'created',
      day: -16,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'convert',
        grade: 'A',
        invalidReason: null,
        summary: '需求、预算、决策人和启动时间都已明确，可直接转商机并约演示。',
        brief:
          '客户已确认三家工厂约200名报工人员、初步预算30万元，信息中心主任同意推进，项目年初已立项、下季度启动。上海电气在CRM里已是客户，且已有在生产管理平台的商机，应把本线索挂到该公司并归给王小芳，而不是新建。转商机后紧接着安排生产部的专场演示，重点展示报工看板和点检流程，并请生产部经理参加。',
        reasons: [
          '预算30万、主任同意推进（发送制造业案例与报价区间）',
          '约200名报工人员、决策人为信息中心主任（评论）',
          '计划下季度启动、年初已立项（原始信息）',
        ],
        edition: '企业版',
        nextStep: { type: 'task', subject: '生产部专场演示', inDays: 3 },
        prep: [
          '用报工汇总慢、点检追不到关闭开场',
          '准备报工看板与点检流程演示',
          '确认演示时间并邀请生产部经理',
        ],
        questions: [
          '三家工厂数据由谁汇总、现有表格字段',
          'MES/ERP对接的时间与负责人',
          '预算审批流程和签约时间',
        ],
        opportunity: {
          name: '生产管理平台（企业版）',
          amount: null,
          currency: 'CNY',
        },
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [],
      },
    },
    {
      index: 1,
      trigger: 'created',
      day: -7,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'convert',
        grade: 'A',
        invalidReason: null,
        summary:
          '意愿已确认，教务负责人牵头评估，公司已有在跟商机，应转入并归口',
        brief:
          '客户已完成两次沟通和一次线上演示，任务结果显示团队已确认意向、教务部门负责人牵头评估，可以转入商机阶段。CRM 中该大学已是公司记录，归属王小芳，且已有两条在跟商机（招生与排课平台、招生数据看板插件开发），本线索应并入现有公司并交回现有负责人，而不是新建。转入前与王小芳对齐两条商机的边界和归属，避免同校多线冲撞。',
        reasons: [
          '团队确认意向，教务负责人牵头评估，可转商机（整理演示反馈）',
          '公司已有在跟商机，归属王小芳（CRM 记录）',
          '首批约150名教务招生人员使用，需求明确（原始信息）',
        ],
        edition: '专业版',
        nextStep: {
          type: 'email',
          subject: '演示后续跟进与商机对接',
          inDays: 1,
        },
        prep: [
          '对齐现有两条商机的边界与归属',
          '准备高校排课与招生案例材料',
          '按教务规则调整后的原型版本',
        ],
        questions: [
          '第二次演示希望安排在什么时间',
          '项目预算与立项流程走到哪一步',
          '部署在校内机房还是云上',
        ],
        opportunity: {
          name: '招生与排课平台（专业版）',
          amount: 50000,
          currency: 'CNY',
        },
        reviewInDays: null,
        changes: [],
        email: {
          subject: '演示后续与下一步安排',
          body: '高晗，您好：\n\n感谢您和教务、招生办各位老师参加上周的线上演示，也感谢您反馈了教师课时上限、跨校区调课和学生端报名记录这几处需要细化的地方。\n\n针对专业版与企业版的区别：专业版包含 SSO、审批、版本管理、多环境以及国产数据库支持，适合您提到的多角色协作和校内统一登录场景；企业版则增加集群部署、完整审计日志、多应用多空间和全部源码，价格按需报价，需要和销售经理确认后再给您。专业版官网价格为 50,000 元，为永久授权并含 1 年升级期，不限用户数、应用数和数据量。\n\n排课的教室冲突、教师课时上限、同一学生不能同时上两门课这类规则，可以在工作流和数据模型中配置；学生端通过微信小程序访问课表、通知和报名记录，也可以在平台上搭建。项目组即使没有专职开发，也能通过可视化配置自行维护日常调整。\n\n我们已按教务部门的规则调整原型，希望约下一次演示，具体时间您方便时告知即可，会议链接会随后发您。高校案例材料我先附在邮件中。\n\n期待您的回复。\n\n陈小浩',
        },
        enrich: [
          {
            field: 'website',
            value: 'www.xjtlu.edu.cn',
            source: 'https://www.xjtlu.edu.cn/zh/overview',
            current: null,
          },
          {
            field: 'companyDescription',
            value:
              '西交利物浦大学是经教育部批准、由西安交通大学与英国利物浦大学合作创办的中外合作大学，位于苏州工业园区，可授予中国学士学位和英国利物浦大学学位。学校开设本科、硕士、博士学历教育，全英文授课，在校学生超过 26,000 人，员工 2400 余人。',
            source: 'https://www.xjtlu.edu.cn/zh/overview',
            current:
              '西交利物浦大学位于苏州工业园区，是由西安交通大学和英国利物浦大学合作创办的中外合作大学。\n\n高晗负责学校教务相关系统的规划，希望把招生咨询、排课和面向师生的通知统一到一个平台上，学生和教职工信息只维护一份。\n\n目前还在比较专业版和企业版，希望先看高校的案例。',
          },
        ],
      },
    },
    {
      index: 2,
      trigger: 'created',
      day: -1,
      hour: 10,
      minute: 3,
      status: 'dismissed',
      result: {
        recommendation: 'convert',
        grade: 'A',
        invalidReason: 'duplicate',
        summary: '银泰百货已是客户且在谈同需求商机，应挂接现有商机并转给王小芳',
        brief:
          '客户原话已在用社区版跑门店巡检，计划扩展会员运营和供应商协同并要SSO，属于明确的付费版升级需求。CRM里银泰百货已是客户，名下已有"会员与供应商协同（升级专业版）"（合同阶段）和"供应商协同门户（企业版）"两条在谈商机，负责人是王小芳。这不是新机会，应挂接到已有公司与其商机，转给王小芳跟进，避免与现有负责人重复接触。客户提的升级价格算法和SSO配置问题，由王小芳按其已谈的版本答复。',
        reasons: [
          '已在用社区版跑门店巡检，要扩到会员和供应商协同（原始信息）',
          '需要SSO对接办公账号，属专业版能力（原始信息）',
          'CRM中已有同公司及在谈商机，负责人为王小芳（CRM记录：客户与商机）',
        ],
        edition: '专业版',
        nextStep: {
          type: 'task',
          subject: '与王小芳确认归属并安排跟进',
          inDays: 1,
        },
        prep: [
          '把客户升级诉求转给王小芳，核对已有商机',
          '确认SSO与升级报价口径，与现有商机一致',
        ],
        questions: [
          '与王小芳确认该线索是否并入现有商机',
          '确认会员与供应商协同的预期上线时间',
        ],
        opportunity: {
          name: '会员与供应商协同（专业版）',
          amount: 50000,
          currency: 'CNY',
        },
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.intime.com.cn',
            source:
              'https://baike.baidu.com/item/%E9%93%B6%E6%B3%B0%E7%99%BE%E8%B4%A7/2393693?bst=1793636947.3126b5770e92d718#1',
            current: null,
          },
        ],
      },
    },
    {
      index: 3,
      trigger: 'uncontacted',
      day: -4,
      hour: 9,
      minute: 0,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'B',
        invalidReason: null,
        summary: '展会线索明确要搭车队调度与客户自助查询系统，尚无首次联系。',
        brief:
          '顺丰速运区域运营负责人在展会上提出：给合作车队派车、跟踪在途、让客户自助查运单和预计到达时间，希望尽快安排需求确认电话，首次电话还没约。场景清楚、属大型企业且有IT负责人，但预算、项目时间、决策流程都未知。另有同公司同名线索梁志远，需先核实是否重复。建议当天先电话约需求确认，同时确认两人关系。',
        reasons: [
          '展会明确要车队派车、在途跟踪和客户自助查询（原始信息）',
          '留名片希望尽快安排需求确认电话（原始信息）',
          '同公司另有线索梁志远在跟进，可能重复（CRM记录）',
        ],
        edition: '专业版',
        nextStep: { type: 'task', subject: '需求确认电话', inDays: 0 },
        prep: [
          '开口引其展会原话：合作车队派车与客户自助查运单',
          '准备调度、在途跟踪、客户查询的演示要点',
          '先核实与梁志远是否同公司同一项目',
        ],
        questions: [
          '系统给谁用，涉及多少区域和车队',
          '现在用什么方式调度和查单，痛点在哪',
          '是否要求私有化部署或国产数据库',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'jobTitle',
            value: '区域运营经理',
            source: null,
            basis: '原始信息',
            current: 'IT 负责人',
          },
          {
            field: 'companyDescription',
            value:
              '顺丰速运是国内领先的综合物流服务商，业务覆盖快递、快运、冷链和供应链等。该线索联系人为区域运营经理，在展会关注合作车队派车、在途跟踪和客户自助查询。',
            source: null,
            basis: '原始信息',
            current:
              '顺丰速运总部在深圳，是国内领先的综合物流服务商，业务覆盖快递、快运、冷链和供应链等。\n\n蒋煜是区域运营经理，在展会上主动了解车队调度和客户协同的方案，关注合作车队派车、在途跟踪和客户自助查询。',
          },
        ],
      },
    },
    {
      index: 4,
      trigger: 'created',
      day: -2,
      hour: 10,
      minute: 3,
      status: 'dismissed',
      result: {
        recommendation: 'nurture',
        grade: 'C',
        invalidReason: null,
        summary:
          '客户仅下载白皮书为明年数字化规划调研，无具体需求与预算，先培育',
        brief:
          '线索来自官网白皮书下载，仅填了“为明年的数字化规划做准备”，部门、需求、预算、决策人均无。任务是自动生成的复盘类事项，评论只是会议计划，没有任何实际沟通结果，说明这条线索尚未真正接触。按客户自述的时间，建议先培育，明年一季度再复盘，届时看盒马是否有信息化岗位新增和新的互动。',
        reasons: [
          '客户自述为明年数字化规划做准备，暂无采购计划（原始信息）',
          '无具体系统需求、预算与决策人信息（原始信息）',
          '唯一联系记录被取消，后续任务无实际结果（改期的初次沟通）',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: 90,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.freshippo.com',
            source: 'https://www.freshippo.com/hippo/about?lang=cn',
            current: null,
          },
        ],
      },
    },
    {
      index: 5,
      trigger: 'customerReplied',
      day: -4,
      hour: 15,
      minute: 20,
      status: 'dismissed',
      result: {
        recommendation: 'convert',
        grade: 'A',
        invalidReason: null,
        summary: '已定周四下午两点演示，需求、采购流程和对接人清楚，可转化商机',
        brief:
          '郑亮最新回复已同意周四下午两点看经销商对账演示，并问导入时经销商名称写法不统一能否自动合并，这条消息尚未回复。需求（订单、库存、6 个仓库对账）、他作为项目负责人的决策角色和采购流程都已明确，一期定为渠道数字化系统（专业版）。先回邮件确认时间并答复名称合并问题，同时补问用户规模、部署和数据库要求及上线时间，再转成商机。',
        reasons: [
          '客户已定周四下午两点看演示（WhatsApp 12 月 1 日）',
          '确认了预算区间和决策流程（评论）',
          '已整理 3000 行订单库存待导入（11 月 30 日客户邮件）',
        ],
        edition: '专业版',
        nextStep: {
          type: 'email',
          subject: '确认周四演示时间并答复导入问题',
          inDays: 1,
        },
        prep: ['准备饲料经销商对账案例', '确认导入时经销商名称自动合并的做法'],
        questions: [
          '一期大概多少经销商和用户使用',
          '部署方式及数据库有无要求',
          '一期期望何时上线',
        ],
        opportunity: {
          name: '渠道订单库存对账系统（专业版）',
          amount: 50000,
          currency: 'CNY',
        },
        reviewInDays: null,
        changes: [],
        email: {
          subject: '确认周四下午两点演示，并答复导入合并问题',
          body: '郑亮，您好：\n\n感谢您的回复。导入时，我们可以在导入前按经销商名称做模糊匹配和合并规则，把名称写法不统一的记录归并到同一经销商，导入后您再核对一遍。\n\n按约定，周四下午两点我为您演示按经销商和 6 个仓库自动汇总、月底生成对账单，以及 3000 行订单库存导入的效果，会议链接稍后发您。\n\n届时有几件事想请教：一期大概有多少经销商和使用人员，部署是私有化还是云端、对数据库有无要求，以及一期希望什么时候上线。\n\n期待周四交流。\n\n陈小浩',
        },
        enrich: [],
      },
    },
    {
      index: 6,
      trigger: 'taskDone',
      day: -2,
      hour: 17,
      minute: 10,
      status: 'dismissed',
      result: {
        recommendation: 'convert',
        grade: 'A',
        invalidReason: 'duplicate',
        summary: 'CRM已有和睦家客户及在谈商机，本线索应并入并交陈小浩',
        brief:
          '客户{{date:-3}}邮件约周四或周五上午通话，此邮件尚未回复，须先回。和睦家已是CRM客户，且有意向阶段商机“院内流程平台（企业版）”和“患者随访应用定制开发”，负责人均为陈小浩，本线索属重复，应合并并把线索交给现有负责人，不再另起跟进。合并前先确认两条商机与本线索需求是否同一项目，避免两处并行打扰客户。',
        reasons: [
          '和睦家医疗已是CRM客户，有在谈商机（CRM记录）',
          '院内流程平台（企业版）商机洽谈中，负责人陈小浩（CRM记录）',
          '客户邮件要周四或周五上午通话（{{date:-2}}客户邮件）',
        ],
        edition: null,
        nextStep: null,
        prep: [
          '与陈小浩对齐两条在谈商机的范围',
          '确认本线索与院内流程平台是否同一项目',
          '整理客户邮件中选定的通话时间',
        ],
        questions: [
          '流程平台与随访应用是否同一采购项目？',
          '现有商机已谈到哪些条款？',
          '合并后由谁回复客户通话时间？',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'www.ufh.com.cn',
            source:
              'http://beijing.ufh.com.cn/wp-content/uploads/sites/4/2014/06/%E5%92%8C%E7%9D%A6%E5%AE%B6%E5%8C%BB%E9%99%A2%E4%B8%AA%E4%BA%BA%E4%BC%9A%E5%91%98%E5%88%B62018%E5%B9%B4-2018-Individual-Membership_20180130.pdf#1#1#1',
            current: null,
          },
          {
            field: 'address',
            value: '朝阳区将台路2号',
            source:
              'https://china.usembassy-china.org.cn/wp-content/uploads/sites/23/2025/02/ChinaHospitalList-Feb.-6-2025.pdf#1#13#1',
            current: '北京市朝阳区\n和睦家医疗 信息科',
          },
        ],
      },
    },
    {
      index: 7,
      trigger: 'taskDone',
      day: -3,
      hour: 17,
      minute: 10,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'A',
        invalidReason: null,
        summary: '演示已约下周二下午，但团队另线索冯睿重复，先定授权口径再演示',
        brief:
          '客户是政企项目交付团队，要专业版做客户应用交付底座，今年6到8个项目，需求、场景和合作伙伴模式都清楚。演示已定下周二下午线上，本应直接推进，但CRM里同公司已有冯睿一条在跟的线索（owner陈小浩），需要先确认是否同一项目、谁来跟，避免撞单。演示前要就授权买在谁名下、多客户复用、插件知识产权三条准备好口径，超出标准的先提审批，不能当场答应。',
        reasons: [
          '政企交付团队要用专业版做客户项目底座（原始信息）',
          '今年预计6到8个项目，要长期合作（原始信息）',
          '同公司冯睿另有在跟线索，存在重复（CRM记录）',
        ],
        edition: '专业版',
        nextStep: { type: 'task', subject: '产品销售演示', inDays: 6 },
        prep: [
          '准备政企交付场景演示，含移动审批、报表水印',
          '梳理伙伴授权与知识产权口径，超标准的备审批',
          '确认冯睿线索归属，避免同公司两线并行',
        ],
        questions: [
          '授权买在公司还是最终客户名下',
          '单授权可否跨多个客户项目复用',
          '自研插件知识产权如何约定',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.wps.cn',
            source: 'https://www.wps.cn/KINGSOFT',
            current: null,
          },
          {
            field: 'companyDescription',
            value:
              '北京金山办公软件股份有限公司是国内办公软件企业，主营 WPS Office、WPS 365 及 WPS AI 等产品，A股科创板上市（688111.SH），服务全球220多个国家和地区。',
            source: 'https://www.wps.cn/KINGSOFT',
            current:
              '金山办公总部在北京，是国内知名的办公软件企业，主要产品包括 WPS Office 等。\n\n于杰负责政企项目交付团队，冯睿是团队的技术负责人，两人在同一个评估项目里。团队希望找一个应用平台，作为客户项目中配套管理应用的交付底座。\n\n今年预计有 6 到 8 个客户项目，希望找到长期合作的平台厂商。',
          },
        ],
      },
    },
    {
      index: 8,
      trigger: 'created',
      day: -9,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'nurture',
        grade: 'C',
        invalidReason: null,
        summary: '客户在比价选型，项目等下季度规划会才定，先培育等到时再看',
        brief:
          '客户已确认在评估明年系统选型，想要专业版和企业版的价格差异与私有化部署支持；王小芳{{date:-9}}已把价格表和版本对比发出，并约定立项时再详细沟通，邮件没有待回的问题。目前是早期比价阶段，没有预算批准也没有明确立项时间点，只有「下季度部门规划会」这一说法，适合先培育。培育期里留意客户或新东方信息化方面的新动向，到点再带着同行业案例重新联系。',
        reasons: [
          '客户自述还在收集资料、项目等下季度规划会才定（原始信息）',
          '客户只问价格与私有化部署，未要演示（客户{{date:-10}}邮件）',
          '价格表与版本对比已发出，暂无待回问题（{{date:-9}}去信）',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: 90,
        changes: [],
        email: null,
        enrich: [],
      },
    },
    {
      index: 9,
      trigger: 'created',
      day: -13,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'nurture',
        grade: 'C',
        invalidReason: null,
        summary: '客户社区版试用顺利，团队内部立项预计下个月开始，先培育等待。',
        brief:
          '原始信息、客服记录和 WA 都一致：方博用社区版搭建研发项目管理原型，子任务看板问题已解答，团队内部还没立项。最新的 WhatsApp 里他说「等立项了再找你们正式聊」，邮件也称预计下个月立项，时机未到。下一个季度初复查：是否已立项、部门领导是否看过原型、规模与部署要求；届时再谈标准版或专业版。',
        reasons: [
          '客户称内部项目预计下个月立项，立项后再谈正式版本（{{date:-20}}客户邮件）',
          '用社区版测流程正常，尚无采购计划（WA {{date:-13}}）',
          '联系人仅研发工程师，非决策人（原始信息）',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: 90,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'www.luxshare-ict.com',
            source: 'https://www.luxshare-ict.com/about/company-profile.html',
            current: null,
          },
          {
            field: 'address',
            value: '清溪镇北环路313号',
            source: 'http://stock.finance.sina.com.cn/hkstock/info/02475.html',
            current: '深圳市\n立讯精密',
          },
        ],
      },
    },
    {
      index: 10,
      trigger: 'created',
      day: -7,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'nurture',
        grade: 'C',
        invalidReason: null,
        summary: '客户明确项目明年才规划，只要求按季度发案例，暂无采购时间表。',
        brief:
          '客户在 11 月 7 日邮件和 11 月 25 日 WhatsApp 里都说明年做规划时才用得上，并明确希望按季度收案例、不被频繁打扰，属于时机未到。线索已有多条未来日期的会议、培训、合同条款类任务，与客户当下的低接触意愿不符，建议不按这些任务推进，转入培育并按季度保持轻触。万科近期债务和经营压力较大，跟进时不宜催促采购。',
        reasons: [
          '客户称明年做规划时才用得上案例（WhatsApp {{date:-7}}）',
          '客户要求按季度发案例、不要频繁电话打扰（原始信息）',
          '仅有早期调研意向，无预算和立项时间（评论）',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: 90,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'www.vanke.com',
            source:
              'https://big5.szse.cn/site/cht/www.szse.cn/certificate/individual/index.html?code=000002',
            current: null,
          },
          {
            field: 'address',
            value: '盐田区大梅沙环梅路33号万科中心',
            source: 'https://www.vanke.com/other/contact',
            current: '深圳市盐田区\n万科中心',
          },
        ],
      },
    },
    {
      index: 11,
      trigger: 'created',
      day: -10,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'invalid',
        grade: null,
        invalidReason: 'notTarget',
        summary: '魏飞仅求兼职插件开发机会，非采购需求，无跟进价值',
        brief:
          '线索留言和邮件都是个人求职：自称有两年（邮件说三年）Loomstack 插件开发经验，问是否有兼职或外包机会，我方已在邮件和 WhatsApp 明确回复没有兼职需求、可关注招聘与合作伙伴页面。这不是企业采购需求，原已按非目标客户标记无效，本次维持。无需准备沟通，也不必再发邮件；仅在 CRM 保留无效记录，供来源质量统计。',
        reasons: [
          '留言自述求职兼职开发，非采购需求（原始信息）',
          '邮件附简历求兼职或外包机会（{{date:-11}}客户邮件）',
          '我方已答复无兼职需求，对方未再回应（回复合作咨询及WhatsApp）',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www2.deloitte.com/cn/zh.html',
            source:
              'https://career.shisu.edu.cn/preaching.html?wid=26081118192591114109',
            current: null,
          },
        ],
      },
    },
    {
      index: 12,
      trigger: 'created',
      day: -13,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'invalid',
        grade: null,
        invalidReason: 'badContact',
        summary: '展会登记手机号空号、邮箱退信，无其他联系方式，线索无法跟进。',
        brief:
          '这条线索是展会扫码登记，留的手机号是空号，登记邮箱也退信，电话核实任务已完成并确认联系不上人。线上对恒力集团的检索只能确认公司本身真实存在，无法核实登记人谢卓的身份与联系方式。因此维持无效（联系方式无效），不再安排跟进；若日后通过其他渠道拿到可靠联系人，可重新评估。',
        reasons: [
          '登记手机号拨打为空号，登记邮箱退信（电话核实联系方式）',
          '除登记信息外无其他渠道可核实登记人（电话核实联系方式）',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [],
      },
    },
    {
      index: 13,
      trigger: 'created',
      day: -2,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'A',
        invalidReason: null,
        summary:
          '金山办公政企交付团队评估插件开发与源码交付，反馈称研究协议后回复。',
        brief:
          '客户确认了预算区间和决策流程，于杰在同一项目，冯睿负责技术评估，属集成商交付场景，需要专业版以上能力。最新一封邮件里客户说先研究授权协议，之后再联系；WhatsApp 也说下周再来找。下周应按约回访，追问协议疑问和项目时间表。',
        reasons: [
          '客户明确为政企交付做插件二开与源码交付（原始信息）',
          '已确认预算区间和决策流程，并约好下周电话（评论）',
          '客户最新邮件称协议研究后再联系（{{date:-2}}邮件）',
        ],
        edition: '专业版',
        nextStep: {
          type: 'task',
          subject: '按约回访协议疑问与项目时间',
          inDays: 2,
        },
        prep: [
          '开场引用客户说的“协议我们研究一下”',
          '备好插件打包交付与源码授权范围说明',
          '同行于杰的线索一并说明，避免重复跟进',
        ],
        questions: [
          '协议中源码范围还有哪些疑问',
          '客户项目何时要上线、是否已立项',
          '最终客户规模与部署方式（私有化/数据库）',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.wps.cn',
            source: null,
            basis: '无',
            current: null,
          },
        ],
      },
    },
    {
      index: 14,
      trigger: 'uncontacted',
      day: -3,
      hour: 9,
      minute: 0,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'B',
        invalidReason: null,
        summary:
          '央企下属客服中心想用AI员工接订单数据自动答疑，本月内可谈，需尽快首次沟通。',
        brief:
          '这是合作伙伴神州数码推荐的线索，曹薇负责中粮旗下一个业务单元的客服中心，明确想了解 AI 员工能否接入订单数据、自动回答经销商常见问题并生成工单。原计划的初次沟通任务已取消，目前没有未完成任务，也没有邮件往来。建议以邮件约本周内通话，先确认使用人数、现有系统与数据接口、部署方式、时间与预算。中粮集团层面未见使用 Loomstack 的信息。',
        reasons: [
          '明确场景：AI员工接订单数据答疑并生成工单（原始信息）',
          '央企下属业务单元，有信息化主管对接（原始信息）',
          '推荐人称对方本月内有时间（原始信息）',
        ],
        edition: '专业版',
        nextStep: { type: 'email', subject: '约电话沟通AI客服方案', inDays: 0 },
        prep: [
          '原初次沟通任务已取消，改由邮件先行约时间',
          '准备AI员工+工单的经销商答疑演示思路',
          '梳理专业版能力：SSO、审批、多环境、国产数据库',
        ],
        questions: [
          '客服中心多少人用，每天咨询量多大',
          '订单数据在什么系统，能否提供接口',
          '倾向私有化部署还是云端，数据库有要求吗',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: {
          subject: '约电话沟通AI客服方案',
          body: '曹薇，您好。\n\n感谢神州数码的推荐，也谢谢您抽空了解。您提到客服中心每天要回复大量经销商关于订单和物流的咨询，希望 AI 员工能接入订单数据、自动回答常见问题并生成工单，人工只处理复杂情况。\n\nLoomstack 的 AI 员工可以配合数据建模、工作流和所见即所得界面搭建这类应用；如果涉及对接外部订单数据源、审批和多环境部署，专业版能覆盖这些能力，具体价格和实施方案我们可以在电话里结合您的情况说明。\n\n推荐人说您本月内有时间，我想约本周五下午3点通个电话，会议链接随后发您，如时间不便请告知其他合适时段。\n\n期待与您交流。\n\n李明',
        },
        enrich: [
          {
            field: 'website',
            value: 'https://www.cofco.com/cn/',
            source:
              'https://jobcareer.sdu.edu.cn/eweb/jygl/zpfw.so?entityId=SCFW_JYGL_DWXX&subsyscode=zpfw&modcode=jygl_scfwyrdw&type=viewDwxx&id=5okAYbgQNecfe4pAqCFEnb',
            current: null,
          },
          {
            field: 'address',
            value: '朝阳区朝阳门南大街8号',
            source: 'https://jyw.ynau.edu.cn/detail/company?company_id=193851',
            current: '北京市东城区\n中粮集团',
          },
          {
            field: 'companyDescription',
            value:
              '中粮集团有限公司是中央直属大型国有企业，成立于1949年，总部在北京。业务覆盖粮油、食品等领域，是全球化经营的大粮商，构建农粮收储、物流、加工、贸易全产业链。',
            source:
              'https://baike.baidu.com/item/%E4%B8%AD%E7%B2%AE%E9%9B%86%E5%9B%A2%E6%9C%89%E9%99%90%E5%85%AC%E5%8F%B8/9195362?bst=1795355692.d44b498458d04ff6#1',
            current:
              '中粮集团总部在北京，是大型粮油食品企业，业务覆盖粮油、食品等领域。\n\n由合作伙伴神州数码推荐。曹薇是旗下一个业务单元的客服中心负责人，想了解 AI 员工能否接入订单数据，自动回答经销商的常见问题。',
          },
        ],
      },
    },
    {
      index: 15,
      trigger: 'created',
      day: -3,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'B',
        invalidReason: null,
        summary:
          '试用中客户已导入数据并问报表自动化；未答的分期与价格问题需回复',
        brief:
          '客户已接受试用账号并导入客户与项目表格，最新在 WhatsApp 问月底报表能否自动生成，我方答应约二十分钟演示，但尚未回复客户 11 月 30 日邮件里关于分期付款、先买一年看看的问题。需求（客户、项目交付、报表）清楚，标准版可起步，预算与采购方式未定。下一步先用邮件回复分期与付款方式（须与销售经理确认后再承诺），并提出二十分钟演示的具体时间。',
        reasons: [
          '20 人小组要管客户、项目交付和报表，场景明确（原始信息）',
          '已导入试用数据并询问报表自动化（业务负责人 WhatsApp）',
          '客户问能否分期或先买一年，预算敏感（客户 11 月 30 日邮件）',
        ],
        edition: '标准版',
        nextStep: {
          type: 'email',
          subject: '回复：分期付款与演示时间',
          inDays: 0,
        },
        prep: [
          '向销售经理确认分期期数与先买一年的规则，再答复客户',
          '演示准备：按月自动汇总的月底报表',
          '梳理标准版含自定义品牌、外部数据源、大数据量导入导出',
        ],
        questions: [
          '月底报表要看哪些指标、谁来看？',
          '客户与项目数据现在用什么维护？',
          '付款方式和采购流程需要走哪一级？',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: {
          subject: '回复：小团队的版本选择',
          body: '杜楠，您好。\n\n感谢您试用并导入数据，月底报表可以设置成每月最后一天自动生成，这个在演示里给您看。\n\n您提到的分期付款和先买一年，我需要和销售经理确认具体规则后尽快给您答复，确认前不便先答应。\n\n按您 20 人的规模，客户、项目和报表三块需求用标准版（5,000 元，永久授权，含 1 年升级期，不限用户数）加模板就能起步，以后随时可升级。\n\n我们约明天下午三点，用二十分钟演示报表自动化，会议链接随后发您。\n\n期待您的回复。\n\nSuper Admin',
        },
        enrich: [
          {
            field: 'website',
            value: 'https://cn.zpmc.com',
            source: 'https://cn.zpmc.com/download.php?id=2146',
            current: null,
          },
          {
            field: 'employees',
            value: '1001-5000',
            source:
              'https://www.163.com/dy/article/KSV78GOF05568W0A.html?spss=dy_author&referFrom=#1',
            current: null,
          },
        ],
      },
    },
  ],
  opportunities: [
    {
      index: 0,
      trigger: 'opened',
      day: -28,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          '客户已过评审进入采购并收到报价，周四内部开会，达梦兼容与到厂安排待回复',
        brief:
          '客户 11 月 30 日邮件说收到测算后周四开会定并答复，与 WhatsApp 上评审已过、进入采购流程一致，28 万报价已发出、暂无异议。18% 折扣特批还在审批中，审批前不能把折扣先答应给客户；客户 12 月 1 日问的达梦数据库兼容和下周三下午到厂过方案都还没回，这是眼下最该做的事。先回邮件确认达梦并定下到厂时间，再准备会议材料和周四答复的跟进。',
        reasons: [
          '客户称收到测算后周四开会定并答复（客户 11 月 30 日邮件）',
          '评审会通过、集团同意进入采购流程（客户 11 月 20 日 WhatsApp）',
          '客户约下周三下午到厂过方案（客户 12 月 1 日 WhatsApp）',
        ],
        risks: [
          '18% 折扣特批仍待审，审批前不得承诺（折扣特批申请）',
          '达梦数据库兼容性客户仍在等答复（客户 12 月 1 日 WhatsApp）',
          '客户仍在比较其他几家厂商（商机描述）',
        ],
        nextStep: { type: 'email', subject: '达梦兼容与到厂安排', inDays: 0 },
        prep: [
          '向技术同事确认达梦数据库兼容情况',
          '备好一号工厂试运行与验收标准说明',
          '备好企业版加实施服务的报价口径',
        ],
        questions: [
          '周四内部会的结论和采购节点？',
          '一号工厂试运行从哪天开始？',
          '下周三到厂参加的人有哪些？',
        ],
        email: {
          subject: '回复：生产管理平台方案与到厂安排',
          body: '陈曼云，您好：\n\n收到您 12 月 1 日的消息。达梦数据库的兼容情况我们今天就向技术同事确认，最迟明天给您明确答复。\n\n下周三下午到厂过方案没有问题，就定下周三下午，会议链接随后发您。\n\n会上我们重点过一号工厂一个月试运行和验收标准的安排，也听取生产部的意见。\n\n您提到周四内部会后答复，我们等您的结论。\n\n顺祝商祺\n\n王小芳',
        },
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [
          {
            topic: 'discount',
            term: '首期合同 18% 折扣',
            status: 'pending',
            approval: '上海电气 企业版折扣特批',
          },
          {
            topic: 'commitment',
            term: '一期实施周期压缩到两个月',
            status: 'standard',
          },
          {
            topic: 'commitment',
            term: '正式上线前在一号工厂试运行一个月',
            status: 'standard',
          },
          {
            topic: 'commitment',
            term: '派两位顾问驻场一周，费用含在实施服务内',
            status: 'standard',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 1,
      trigger: 'opened',
      day: -1,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'high',
        stage: null,
        summary: '合同已发客户，等盖章扫描件回来即可确认赢单',
        brief:
          '合同修改版已于{{date:-1}}发给林欣怡，法务无异议，客户说盖章还在排队、预计下周初出来。付款条件60天账期已获批准，升级停机方案也已和客户确认在合同回来次日晚上执行。现在要盯的是盖章进度和收到扫描件的记录，别让{{date:5}}的预计成交日空等。',
        reasons: [
          '客户称合同法务看完无意见、正在走盖章，预计下周初（WhatsApp {{date:-3}}）',
          '修改版合同{{date:-1}}已发客户确认盖章（{{date:-1}}致林欣怡邮件）',
          '60天账期审批已通过，首期发票金额需在合同注明（付款节奏评审）',
        ],
        risks: [
          '预计成交日{{date:5}}临近，盖章后扫描件尚未回来',
          '最终条款沟通任务已逾期，结果未记录',
          '公司另有供应商协同门户（企业版）在方案报价，需说明与本单区别',
        ],
        nextStep: { type: 'task', subject: '最终条款沟通', inDays: 1 },
        prep: [
          '核对合同中两处法务修改与首期发票金额',
          '确认盖章进度与扫描件发送时间',
        ],
        questions: [
          '昨天的最终条款沟通是否已做、客户怎么答复？',
          '盖章预计哪天完成，扫描件能否当日发出？',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [
          {
            topic: 'paymentTerms',
            term: '升级款开具发票后 60 天支付',
            status: 'approved',
            approval: '银泰百货 付款节奏评审',
          },
          {
            topic: 'contractTerms',
            term: '法务调整数据迁移的责任划分及升级后原有应用的支持范围',
            status: 'standard',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 2,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary: '付款 3-4-3 已答应但无审批，等法务审合同，需补审批并催回复',
        brief:
          '客户已就价格表示考虑三年方案，付款节点 3-4-3 我方已在微信上答应，合同修订版已发给客户法务。但这些条款都没有走过审批，合同阶段证据不足，先留在商务谈判。下一步是给王思菲发邮件，说明审批正在走，并确认法务审阅进度和采购流程；同时补上付款节点与折扣两项审批。另外注意王思菲约了周五下午三点谈患者随访应用，那是另一个商机，别混在一起。',
        reasons: [
          '客户表示三年方案可考虑，将与财务确认付款方式（客户邮件 {{date:-3}}）',
          '客户法务本周内看完修订版合同（客户微信 {{date:-2}}）',
          '采购前需通过信息安全评估，材料已交安全组审（刘骁邮件 {{date:-6}}）',
        ],
        risks: [
          '付款 3-4-3 已在微信答应，但无任何审批记录',
          '9 折与培训加天未审批，口径未与授权价核对',
          '预计成交日 {{date:-3}}已过，采购决策任务已逾期',
        ],
        nextStep: {
          type: 'email',
          subject: '合同审阅进度与后续安排确认',
          inDays: 0,
        },
        prep: [
          '口头答应的付款节点需先内部审批再写进合同',
          '核对 9 折与当前 36 万金额是否重复计算',
          '备好国产化部署案例供安全组参考',
        ],
        questions: [
          '法务对修订版合同有无修改意见',
          '信息安全评估预计何时出结论',
          '信息化委员会的评审和采购流程怎么走',
        ],
        email: {
          subject: '合同审阅进度与后续安排确认',
          body: '王思菲，您好。\n\n上周五您提到财务希望付款节点改为 3-4-3，修订版合同已按此发出，麻烦您法务审阅后告知意见。付款节点和三年方案的折扣培训安排，我们内部正在走审批流程，结果出来后第一时间与您确认，再落到合同里。\n\n信息安全评估那边，刘骁反馈材料已交安全组审阅，如需补充国产化部署案例或等保材料，我随时提供。\n\n另外想确认一下，信息化委员会的评审和贵司采购流程大致怎么安排，好让我们提前准备。\n\n祝好\n\n陈小浩',
        },
        updates: [
          {
            field: 'expectedCloseAt',
            value: '{{iso:17}}',
            reason:
              '原定 {{date:-3}}已过，客户法务本周内审合同、采购流程未走完（客户微信 {{date:-2}}）',
            current: '{{iso:-3}}',
          },
        ],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'paymentTerms',
            name: '合同付款节点改为 3-4-3',
            description:
              '客户财务希望付款按 3-4-3 节点分期（客户微信 {{date:-4}}）；标准为 30 天内全款到账；值得申请是因为客户已进入法务审合同的最后阶段，付款节点是唯一阻碍',
          },
          {
            topic: 'discount',
            name: '签三年年费打 9 折，实施培训由两天加到四天',
            description:
              '我方提出、客户表示可以考虑三年方案（邮件 {{date:-4}}、{{date:-3}}）；标准折扣上限 10%，9 折恰在上限内但年费口径与一次性授权口径不一致，需确认口径后再定；培训加至四天属额外服务承诺',
          },
        ],
        terms: [
          {
            topic: 'paymentTerms',
            term: '合同付款节点改为 3-4-3',
            status: 'needed',
          },
          {
            topic: 'discount',
            term: '签三年年费打 9 折，实施培训由两天加到四天',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 3,
      trigger: 'opened',
      day: -6,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          '技术集成工作坊在即，授权条款评审仍未出结果，需先推进验证并跟踪评审',
        brief:
          '客户已确认插件开发方式跑通，下一步要在最终客户内网验证部署；孙怡宁试用的两个问题已回复并约了技术同事次日配置。合同条款评审 11 月 30 日已提交、仍在审批中，审批结果出来前不能向客户承诺这些条款。下一步是明天下午的技术集成工作坊，带上企业微信登录插件配置和导入批量调整方案，并确认端口限制下的部署安排。',
        reasons: [
          '集成商确认插件开发方式，待最终客户内网验证部署（{{date:-9}}评论）',
          '孙怡宁试用中提出企业微信登录与导入超时，已答复（{{date:-6}}客户邮件）',
          '授权条款评审仍在审批中，尚无结果（审批记录）',
        ],
        risks: [
          '最终客户服务器仅开放有限端口，部署验证可能受阻',
          '条款评审未出结果，不能向客户承诺授权与IP条款',
          '预计成交日期{{date:20}}临近，合同尚未开始签署',
        ],
        nextStep: { type: 'task', subject: '技术集成工作坊', inDays: 2 },
        prep: [
          '带上企业微信登录插件的配置步骤',
          '准备导入批量调整后的重试方案',
          '整理端口受限环境下的部署清单',
        ],
        questions: [
          '内网部署开放了哪些端口？',
          '试点环境何时可以做部署验证？',
          '条款评审预计何时有结论？',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [
          {
            topic: 'contractTerms',
            term: '授权由神州数码采购，交付后转给最终客户使用',
            status: 'pending',
            approval: '神州数码 客户项目授权条款评审',
          },
          {
            topic: 'contractTerms',
            term: '神州数码可在交付后继续为最终客户做二次开发',
            status: 'pending',
            approval: '神州数码 客户项目授权条款评审',
          },
          {
            topic: 'contractTerms',
            term: '神州数码自研插件知识产权归其所有，可复用到其他项目',
            status: 'pending',
            approval: '神州数码 客户项目授权条款评审',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 4,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'advance',
        confidence: 'medium',
        stage: 'qualification',
        summary: '客户已定周三下午演示，需求与部署要求已明确，可推进到需求确认',
        brief:
          '徐雅琳已确认本周三下午两点带教务部门同事参加演示，并补充要求按学院分权限、各学院只看自己的数据；此前还明确排课要按校区、教室、教师三个维度查冲突，通知先沿用现有渠道，目前仍在比较专业版与企业版。下一步把演示聚焦到本校的排课与分权限场景，并借这次见面接触分管教务的领导和采购流程。主要缺口是决策人参与程度、上线时间与预算都还不清楚，客户也未表态。',
        reasons: [
          '客户要求按学院分权限，各学院只看自己的数据（徐雅琳{{date:-4}}邮件）',
          '已约定演示时间与教务同事参加（徐雅琳{{date:-2}}邮件）',
          '排课按校区、教室、教师查冲突已确认（需求沟通纪要邮件）',
        ],
        risks: [
          '高晗未列入联系人，决策链不清楚',
          '上线时间、预算与采购流程均未确认',
          '技术经理唐睿未能联系上',
        ],
        nextStep: { type: 'task', subject: '产品演示', inDays: 5 },
        prep: [
          '准备单学院排课样例，演示教室冲突与课时上限校验',
          '演示按学院分权限的角色与数据范围配置',
          '准备专业版与企业版的功能对比',
        ],
        questions: [
          '希望哪个学期开始用、什么时候上线',
          '预算范围与采购审批流程是怎样的',
          '信息化与教务之外还有谁参与决策',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [],
        contacts: [],
      },
    },
    {
      index: 5,
      trigger: 'customerReplied',
      day: -19,
      hour: 15,
      minute: 20,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary: '升级专业版已用起来，客户年底想加售后模块',
        brief:
          '专业版已上线使用，服务商账号问题解决，客户反馈看板清楚、周报省时，无异议。客户在WhatsApp主动提年底可能加售后模块，约定年底前梳理需求。目前没有硬性证据支持再推进阶段，保持商务谈判，先把复盘的优化点（手机填报工时、报表按客户导出PDF）与售后模块需求一起谈，探测新的成交额与时间。',
        reasons: [
          '交付复盘称客户对上线与报表满意，提出两个优化点（团队评论）',
          '服务商账号已开好、用着没问题（客户{{date:-2}}WhatsApp）',
          '客户称年底可能加售后模块、到时再聊（客户{{date:-2}}WhatsApp）',
        ],
        risks: [
          '预计成交日期{{date:-18}}已过，需确认或调整',
          '金额比专业版官网价低5,000，缺服务费或折扣依据',
          '售后模块需求与规模未知，尚无新报价',
        ],
        nextStep: {
          type: 'email',
          subject: '年底售后模块需求梳理与优化点确认',
          inDays: 2,
        },
        prep: [
          '整理复盘提出的工时手机填报、报表按客户导出PDF',
          '准备售后模块的典型场景与专业版能力对照',
          '梳理服务商门户在当前配置下的字段与权限',
        ],
        questions: [
          '售后模块要管哪些场景、多少人用？',
          '两个优化点希望什么时间上线？',
          '升级专业版是否还需采购服务或培训？',
        ],
        email: {
          subject: '年底售后模块需求梳理与优化点确认',
          body: '赵陆您好，\n\n感谢您{{date:-2}}在微信上提到年底可能增加售后模块，我们约在年底前先梳理一下需求。\n\n复盘会上提到的两点优化——工时在手机上填报、报表按客户导出PDF——我这次一并带上，和售后模块的场景一起讨论。专业版支持为外部服务商开账号并限定数据范围，您这边的服务商账号已正常使用，售后模块可以在同一模式上扩展。\n\n您看下周二（{{date:6}}）下午3点方便吗？届时我带上方案与演示环境，会议链接随后发您。\n\n另外，升级专业版的合同已签署并上线，想跟您确认一下是否有服务或培训的采购需要一并安排。\n\n顺颂商祺\n陈小浩',
        },
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [],
        contacts: [],
      },
    },
    {
      index: 6,
      trigger: 'taskDone',
      day: -4,
      hour: 17,
      minute: 10,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary: '盖章版合同已收到、首付款已走流程，可建议标记赢单。',
        brief:
          '王小芳{{date:-3}}邮件确认已收到盖章版合同并安排进场，首付款已走流程、开票信息已提供，启动会约在周一上午十点，合同签署条件已全部满足。需注意财务希望的60天账期在审批记录中查不到结果，建议在签约同时向林欣怡核实审批状态。接下来把周一启动会排上，并确认数据备份对接人。',
        reasons: [
          '邮件确认盖章版合同已收到、开发下周进场（{{date:-3}}邮件）',
          '客户称首付款已走流程、提供开票信息（{{date:-3}}邮件）',
          '客户确认周一上午十点开启动会（{{date:-2}}邮件）',
        ],
        risks: [
          '60天账期审批记录为无结果，状态不明',
          '预计成交日期{{date:-3}}已过',
        ],
        nextStep: { type: 'task', subject: '项目启动会', inDays: 5 },
        prep: [
          '带上里程碑与验收标准草案',
          '确认双方日常对接人与业务确认人',
          '与周昊确认数据备份时间',
        ],
        questions: [
          '60天账期审批进度如何？',
          '首付款预计何时到账？',
          '验收标准由门店运营部谁确认？',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'paymentTerms',
            name: '升级款按60天账期支付',
            description:
              '客户财务要求升级款60天账期，标准是30天内付清；升级合同金额较大，账期放宽有利于按期签约（商机描述）',
          },
        ],
        terms: [
          {
            topic: 'paymentTerms',
            term: '升级款按60天账期支付',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 7,
      trigger: 'opened',
      day: -26,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'pause',
        confidence: 'medium',
        stage: null,
        summary: '客户因预算移到下个周期而搁置，约定新周期启动后重启',
        brief:
          '黄雅雯 11 月 24 日邮件和 11 月 25 日微信都确认：这类采购统一调整到下一个预算周期，集团批复估计要到明年一季度，项目暂停，方案仍倾向我们。同一微信里她提出巡检数据看板可用部门预算先启动，需求清单已确认无误，另有安全部想做培训考试系统，这两项已各自另开商机，不在本商机推进。本商机保持暂停，重启时间与原记录的 2027 年 1 月 1 日一致；6 周上线的合同承诺仍是重启前需要落实的条件，而时间承诺的审批尚未提交。',
        reasons: [
          '客户邮件称采购统一调到下一预算周期，项目搁置（黄雅雯 11 月 24 日邮件）',
          '微信确认平台预算等集团批复，估计明年一季度（11 月 25 日微信）',
          '客户表示新周期启动后第一时间联系，方案仍倾向我司（11 月 24 日邮件）',
        ],
        risks: [
          '上线时间承诺的内部评审尚无结果，合同条件未落实',
          '何威来信谈安全培训系统，与本商机无关，勿混',
        ],
        nextStep: null,
        prep: [],
        questions: [],
        email: null,
        updates: [],
        pauseReason: 'budgetDeferred',
        resumeInDays: 30,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'commitment',
            name: '合同写明 6 周内上线巡检看板',
            description:
              '客户要求合同承诺巡检看板 6 周内上线，属于对上线时间的交付承诺，标准是不承诺具体上线日期，需内部评审通过——尽管项目已暂停，该承诺仍是客户写入合同的条件（商机描述）',
          },
        ],
        terms: [
          {
            topic: 'commitment',
            term: '合同写明 6 周内上线巡检看板',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 8,
      trigger: 'silent',
      day: -23,
      hour: 9,
      minute: 0,
      status: 'accepted',
      result: {
        recommendation: 'lose',
        confidence: null,
        stage: null,
        summary: '客户已决定内部IT自建，本项目关闭',
        brief:
          '邓晓萱在 11 月 9 日的邮件和 11 月 12 日的微信里都明确说，集团最终决定由自己的 IT 团队自建经销商管理系统，这条商机已无继续的依据。此后邮件和微信中提到的对账单、返利看板等改动，都属于已赢单的「经销商门户（企业版）」，不是本商机的证据。建议按需求不匹配关单；客户表示以后有独立项目愿意再评估，保持每季度联系即可。',
        reasons: [
          '集团决定由自己IT团队自建，明确不合作（邓晓萱{{date:-23}}邮件）',
          '客户称在现有门户上扩展，不单独上此项目（{{date:-20}}微信）',
          '后续对账单优化均属已赢单的门户项目（{{date:-7}}至27日邮件）',
        ],
        risks: [
          '商机描述已写关闭，但阶段仍停在商务谈判',
          '预计成交日期{{date:-22}}已过，阶段需收口',
        ],
        nextStep: null,
        prep: [],
        questions: [],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: 'requirementMismatch',
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [],
        contacts: [],
      },
    },
    {
      index: 9,
      trigger: 'customerReplied',
      day: -5,
      hour: 15,
      minute: 20,
      status: 'dismissed',
      result: {
        recommendation: 'continue',
        confidence: 'high',
        stage: null,
        summary: '合同条款已在敲定，等客户测算确认及达梦兼容回复后签约。',
        brief:
          '客户已确认方案进入采购与合同环节，并在{{date:-2}}来邮称周四（{{date:1}}）内部测算后答复；只有一项合同前待办：IT 询问私有化部署能否使用现有达梦数据库，尚未回复。本周三下午客户邀请到厂过方案，正好现场确认达梦兼容与合同条款、付款方式。',
        reasons: [
          '客户称集团同意进入采购流程（{{date:-12}}客户WhatsApp）',
          '客户收到报价方案并表示周四测算后答复（{{date:-2}}客户邮件）',
          'IT 询问能否使用现有达梦数据库，尚未回复（{{date:-1}}客户WhatsApp）',
        ],
        risks: [
          '达梦数据库兼容性未确认，可能影响方案与合同（{{date:-1}}客户WhatsApp）',
          '客户仍在与其他厂商比较方案，需在评审会上突出优势',
        ],
        nextStep: {
          type: 'email',
          subject: '达梦数据库确认及周三现场方案沟通',
          inDays: 1,
        },
        prep: [
          '准备达梦兼容性说明及是否需要调整企业版部署方案',
          '整理一号工厂试运行安排与验收标准供现场确认',
          '确认四台服务器配置清单（三应用一数据）已发送',
        ],
        questions: [
          '达梦数据库版本及是否已与 Loomstack 做过兼容测试？',
          '付款方式与合同内部审批流程预计什么时候完成？',
          '现场过方案需要哪些部门参加（生产部、采购、IT）？',
        ],
        email: {
          subject:
            '回复：生产管理平台（企业版 + 实施）达梦数据库及周三现场沟通',
          body: '陈曼云您好，\n\n感谢您确认清单并告知我们周三下午到厂沟通方案，我们确认这个时间，稍后把会议链接和详细议程发您。\n\n关于达梦数据库，Loomstack 企业版支持多种主流及国产数据库部署，达梦的具体版本兼容性我们请技术同事在周三现场与吴逸辰经理一起确认，届时给您书面答复。\n\n周四的内部测算如有任何疑问，欢迎随时联系，我们配合提供所需材料。\n\n期待周三见面。\n\n王小芳',
        },
        updates: [
          {
            field: 'expectedCloseAt',
            value: '{{iso:8}}',
            reason:
              '客户{{date:-2}}邮件称周四测算后答复，结合{{date:-1}}WhatsApp确认周三到厂过方案，预计一周内可进入签约，原日期{{date:-4}}已过，建议顺延（{{date:-2}}客户邮件、{{date:-1}}WhatsApp）',
            current: '{{iso:-4}}',
          },
        ],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'commitment',
            name: '一期实施周期压到两个月，含两位顾问驻场一周，费用含在实施服务内',
            description:
              '客户要求一期两个月上线并含一周驻场，标准未含缩短周期与驻场的承诺，为拿下项目值得申请（{{date:-16}}客户WhatsApp沟通）',
          },
        ],
        terms: [
          {
            topic: 'commitment',
            term: '一期实施周期压到两个月，含两位顾问驻场一周，费用含在实施服务内',
            status: 'needed',
          },
          {
            topic: 'commitment',
            term: '正式上线前在一号工厂试运行一个月',
            status: 'standard',
          },
          {
            topic: 'commitment',
            term: '数据库使用客户现有的达梦',
            status: 'standard',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 24,
      trigger: 'opened',
      day: -6,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary: '客户确认看板需求与 40 人规模，预算单独申请，先按需求确认推进',
        brief:
          '黄雅雯 11 月 29 日的邮件回答了数据来源、指标和使用人数，需求已基本清楚；她还说预算在单独申请、应该能批下来，但购买流程和最终决策人仍未落实。上线时间承诺的评审仍在待批，审批通过前不能向客户承诺 6 周上线。下一步先把需求清单和后续报价口径理清，再约黄雅雯确认采购流程和评审进度。',
        reasons: [
          '客户确认数据从现有巡检系统同步、看三项指标、约 40 人使用（黄雅雯 11 月 29 日邮件）',
          '看板用专业版即可，部门预算可先启动（11 月 25 日 WhatsApp）',
          '上线时间承诺评审已提交、仍待批（审批记录）',
        ],
        risks: [
          '预算仍在单独申请，尚未获批（黄雅雯 11 月 29 日邮件）',
          '采购流程和最终决策人尚未确认（材料未提及）',
          '上线时间承诺评审未批，不能先答应 6 周上线',
        ],
        nextStep: { type: 'task', subject: '阶段复盘', inDays: 8 },
        prep: [
          '带上黄雅雯确认的需求清单和使用人数',
          '梳理专业版包含内容与实施服务的报价口径',
        ],
        questions: [
          '预算申请预计何时批复？',
          '这类采购的审批和合同流程是怎样的？',
          '看板是否要赶在某个时间点上线？',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [
          {
            topic: 'commitment',
            term: '合同写明签约后 6 周内完成巡检看板上线，逾期按日扣减服务费',
            status: 'pending',
            approval: '国电南瑞 上线时间承诺评审',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 25,
      trigger: 'opened',
      day: -1,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          '客户新提安全培训考试系统，2000 人规模，需尽快回复可行性并约电话',
        brief:
          '何威 {{date:-2}}来信说安全部想做覆盖 2000 名一线员工的安全培训与考试系统，问可行性和大致费用；我们{{date:-2}}承诺本周发同类案例并约明天下午电话，{{date:-1}}邮件已约但客户尚未回应。原巡检平台因预算挪到下个预算周期、客户建议每月保持联系，看板走部门预算另开商机。现在最该做的是把培训系统的需求问清（部署方式、证书管理、上线时间、采购口径），并在这通电话里把可行性与版本范围讲明。注意：商机目前金额与标准版官网价不符，且原6周上线承诺无审批。',
        reasons: [
          '客户提出2000人安全培训考试系统并问费用（何威{{date:-2}}邮件）',
          '我方已答应本周发案例并约电话（{{date:-1}}邮件）',
          '客户原巡检项目预算转下个周期（{{date:-8}}邮件）',
        ],
        risks: [
          '商机金额35000与标准版5000元不符，含实施费未说明',
          '6周上线承诺无审批记录，不可再向客户承诺',
          '黄雅雯邮件未回，决策人参与度不明',
        ],
        nextStep: {
          type: 'email',
          subject: '回复：安全培训考试系统可行性与下一步',
          inDays: 1,
        },
        prep: [
          '整理同类安全培训案例与标准版能力清单',
          '确认实施范围与报价，实施费需销售经理确认',
        ],
        questions: [
          '需私有化部署还是可用云端？',
          '是否要证书管理与到期提醒？',
          '希望何时上线？采购走哪个流程？',
        ],
        email: {
          subject: '回复：想了解安全培训系统',
          body: '何威您好，\n\n感谢您的来信。培训、考试和证书管理都可以在 Loomstack 上搭建，我们已经准备了同类客户的案例，稍后一并发您。\n\n关于可行性：Loomstack 标准版 5,000 元，包含数据建模、所见即所得界面、工作流和 AI 员工，不限用户数、应用数和数据量，为永久授权并含 1 年升级期，仅限内部使用；覆盖 2000 名一线员工的培训与考试在功能上没有问题，具体实施与培训服务按项目单独报价。\n\n我昨天提到的电话沟通，想跟您确认明天下午是否方便，会议链接随后发您。\n\n期待与您交流。\n\nSuper Admin',
        },
        updates: [
          {
            field: 'description',
            value:
              '国电南瑞总部在南京，是电力自动化和电网信息化领域的知名企业。安全部何威（技术经理）提出建设安全培训与考试系统，覆盖2000名一线员工，想先了解可行性和大致费用。我方已说明用标准版加实施即可上线，并已发送同类案例、约电话沟通。原巡检与项目协同平台因采购统一安排到下一个预算周期而暂停，客户建议每月保持联系；巡检数据看板已另立商机。',
            reason:
              '何威{{date:-2}}邮件与{{date:-2}}WhatsApp明确了新需求与规模，商机描述仍为旧巡检场景',
            current:
              '国电南瑞总部在南京，是电力自动化和电网信息化领域的知名企业。\n\n其下属一个工程项目团队评估了 Loomstack 来做现场巡检与项目协同平台：现场人员用平板记录缺陷并拍照，项目部跟踪整改进度，管理层看全局看板。团队希望把分散在群消息和每周汇总表格里的巡检记录统一到一个平台上，缩短缺陷从发现到关闭的周期。\n\n技术评估已经完成，演示也得到了项目部的认可，客户还要求合同写明 6 周内上线巡检看板，我们已提交上线时间承诺的内部评审。\n\n之后客户告知，这类采购统一安排到下一个预算周期，项目目前暂停。客户方的对接人表示新的周期启动后就重启，建议我们每月保持联系。',
          },
        ],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'commitment',
            name: '合同写明 6 周内上线巡检看板',
            description:
              '客户要求合同承诺上线时间，标准是交付承诺须审批、路线图功能不承诺；该要求已提交内部评审但无审批记录，值得重新发起以支撑重启（商机描述、商机记录）',
          },
        ],
        terms: [
          {
            topic: 'commitment',
            term: '合同写明 6 周内上线巡检看板',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 26,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: 'qualification',
        summary: '王思菲已定周五下午三点需求沟通，先开好这场会',
        brief:
          '客户最新邮件（{{date:-2}}）已确认周五下午三点做患者随访应用的需求沟通，并会带随访中心护士长参加，这封邮件已由这次回复作答。商机仍停在初步接触：客户尚未说明随访系统的具体场景、使用规模以及部署和版本要求，因此不推进阶段，下一步是开好这场需求沟通会。另需注意 3-4-3 付款节点已口头答应客户但超出审批标准，审批通过前不能写进合同；商机名称和描述写的是院内行政流程平台，与随访应用不一致，需要澄清。',
        reasons: [
          '王思菲邮件确认周五下午三点开会，带护士长参加（客户{{date:-2}}邮件）',
          '客户已说明最关心权限、审计日志和人大金仓国产数据库（商机描述）',
          '付款节点 3-4-3 已口头答应，尚无审批（11月客户 WhatsApp）',
        ],
        risks: [
          '3-4-3 付款超出30天全额标准，未审批不能写入合同',
          '商机描述是院内行政流程平台，与随访应用不是同一件事',
          '随访系统的规模、上线时间和预算尚未谈到',
        ],
        nextStep: {
          type: 'email',
          subject: '患者随访应用需求沟通确认',
          inDays: 0,
        },
        prep: [
          '带上随访场景的案例和演示环境',
          '准备权限分级与审计日志的说明材料',
          '整理国产数据库适配情况供技术侧参考',
        ],
        questions: [
          '随访覆盖哪些科室、多少患者和护士使用',
          '现在随访靠什么做，最痛的环节是什么',
          '希望什么时候上线，由谁最终拍板',
        ],
        email: {
          subject: '回复：患者随访应用需求沟通',
          body: '王思菲，您好\n\n收到，周五下午三点我们准时开始，会议链接稍后发您。\n\n这次会重点了解随访中心的现有流程和痛点，也会请您确认使用规模、上线时间和国产数据库方面的要求。\n\n届时我会带上随访场景的案例和演示环境，方便护士长结合实际流程看。\n\n如有其他同事需要参加，请提前告诉我。\n\n陈小浩',
        },
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'paymentTerms',
            name: '合同付款节点按 3-4-3 分三次支付',
            description:
              '客户财务要求付款节点改为 3-4-3，即签合同后只付三成、验收付四成、尾款三成；标准是在 30 天内一次性付清；分段付款把回款拉长到验收之后，值得申请以换取合同尽快签署（{{date:-4}}客户 WhatsApp、{{date:-2}}我方回复已同意）',
          },
        ],
        terms: [
          {
            topic: 'paymentTerms',
            term: '合同付款节点按 3-4-3 分三次支付',
            status: 'needed',
          },
        ],
        contacts: [
          {
            name: '随访中心护士长',
            role: 'influencer',
            contactId: null,
            currentRole: null,
            jobTitle: '护士长',
            phone: null,
            email: null,
            reason:
              '将参加需求沟通，最清楚现有流程（客户{{date:-2}}邮件，姓名未提供）',
          },
        ],
      },
    },
    {
      index: 27,
      trigger: 'opened',
      day: -3,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary: '需求已确认，客户约好演示时间，需发邀请并准备排课演示',
        brief:
          '客户已确认需求纪要，并补充各学院分权限、招生数据每晚同步、手机查看；WhatsApp 上客户要求下周上午再演示排课，并表示时间由我们定。当前没有报价、没有金额依据，需求确认阶段的要素已够，但演示未做，不能推进到方案验证。最要紧的是按客户委托定下演示时间并发邀请，同时确认按学院分权限与手机端的实现口径。另一个同名商机还在初步接触，需说明两者关系，避免撞单。',
        reasons: [
          '客户确认纪要并提出按学院分权限（客户{{date:-4}}邮件）',
          '客户要求下周上午演示排课，时间由我们定（WhatsApp {{date:-3}}）',
          '客户已填需求问卷，补充每晚同步、手机查看（客户{{date:-5}}邮件）',
        ],
        risks: [
          '同公司另有商机招生与排课平台（专业版），内容重叠，需合并或说明区别',
          '技术经理唐睿不可达，技术评估人尚未接触',
          '金额52000无报价或审批依据，专业版官网为50000',
        ],
        nextStep: { type: 'email', subject: '排课演示时间确认', inDays: 1 },
        prep: [
          '排课演示环境：教室冲突、教师课时上限校验',
          '按学院分权限的角色与数据范围配置示例',
          '手机端查看招生看板的演示路径',
        ],
        questions: [
          '演示除教务部门外，技术侧唐睿是否参加',
          '各学院权限按什么口径划分',
          '招生系统接口由哪方提供',
        ],
        email: {
          subject: '回复：排课演示时间与会议邀请',
          body: '徐雅琳，您好。\n\n感谢您确认需求纪要，并补充按学院分权限、招生数据每晚同步和手机查看这几点；这些都会在演示中展示。您提到下周上午都可以，我们定在下周二{{date:6}}上午十点线上进行，会议链接稍后发出。\n\n演示重点放在排课按校区、教室和教师三个维度校验冲突与课时上限，同时展示按学院配置数据权限和手机端查看招生看板。\n\n如时间需要调整，或希望技术同事一同参加，请告知。\n\n期待与您和教务部门的同事交流。\n\n王小芳',
        },
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [],
        contacts: [
          {
            name: '高晗',
            role: 'champion',
            contactId: null,
            currentRole: null,
            jobTitle: '教务相关系统项目负责人',
            phone: null,
            email: null,
            reason:
              '通过官网留言联系并把方案转给信息化办公室（WhatsApp {{date:-8}}、商机描述）',
          },
        ],
      },
    },
    {
      index: 28,
      trigger: 'opened',
      day: -3,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary: '报价已发，客户走内部审批约一周，等其反馈并跟合同条款',
        brief:
          'POC 已验证通过：授权文件导入正常、三网点数据核对一致，考核指标自动算分示例已发出。正式报价单上周五已发客户，张立昂表示内部审批约需一周，预计本周有说法。主要待定的是合同里的授权主体、二次开发、源码与插件归属及按服务器授权不加购这几条，都超出标准，审批通过前不能向客户确认。下一步先把方案细节确认会开好，同时盯客户审批进度。',
        reasons: [
          '客户确认授权导入正常、三网点数据与手工核对一致（孙怡宁{{date:-7}}邮件、WhatsApp）',
          '正式报价单已发，客户称内部审批约需一周（{{date:-4}}客户邮件、{{date:-3}}我方邮件）',
          '客户要求合同明确授权主体、二次开发与源码插件归属（商机描述）',
        ],
        risks: [
          '按服务器授权不加购超出标准，尚未审批，不能对客户确认',
          '合同条款涉源码与知识产权，需审批后才可答复',
          '另有一同公司机会在方案验证，注意区分避免混淆',
        ],
        nextStep: { type: 'task', subject: '方案细节确认', inDays: 23 },
        prep: [
          '带上正式报价单与专业版功能清单',
          '准备按服务器授权的书面说明口径',
          '列出合同条款待答复清单',
        ],
        questions: [
          '内部审批是否有需要我方补充的材料？',
          '授权主体最终定为神州数码还是最终客户？',
          '源码与插件复用条款客户底线是什么？',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'other',
            name: '授权按服务器计算，同一套服务器上增加分行不需另购',
            description:
              '客户问上线后一年内再加两个分行是否需另购授权，我们答复按服务器绑定、同服务器不加购；这等于把不限用量的授权承诺写进合同，超出标准授权按版本计价的约定，且客户要以此走内部审批（客户{{date:-6}}邮件、我们{{date:-5}}邮件）',
          },
          {
            topic: 'contractTerms',
            name: '合同写明授权主体是神州数码还是最终客户、交付后神州数码能否继续二次开发、源码和自研插件归属及能否复用到其他项目',
            description:
              '客户要求合同明确授权主体、二次开发权、源码与插件归属及复用，涉及源码交付和知识产权，超出标准授权协议，需审批；客户称这些条款正在走合同评审（商机描述）',
          },
        ],
        terms: [
          {
            topic: 'paymentTerms',
            term: '本月签约、年底前开票',
            status: 'standard',
          },
          {
            topic: 'other',
            term: '授权按服务器计算，同一套服务器上增加分行不需另购',
            status: 'needed',
          },
          {
            topic: 'contractTerms',
            term: '合同写明授权主体是神州数码还是最终客户、交付后神州数码能否继续二次开发、源码和自研插件归属及能否复用到其他项目',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 29,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          '客户说合同已过法务、在走盖章，预计下周初回，可推进到合同签署。',
        brief:
          '林欣怡在微信里说合同法务已无意见、这周走盖章，{{date:-2}}邮件又提到希望月底前签；条款基本谈定，可以进入合同签署阶段。60 天账期超出 30 天标准，系统里没有任何审批记录，需先补上审批，盖章回传前不要把它当成已答应。下一步是跟进盖章进度，同时把升级停机安排在合同回来后的第二天晚上，并提前一天和周昊确认数据备份。',
        reasons: [
          '客户称合同法务无意见、在走盖章（{{date:-6}}微信）',
          '客户希望月底前签、赶上预算（{{date:-2}}客户邮件）',
          '升级定在合同回来后第二天晚上，先确认数据备份（{{date:-3}}微信）',
        ],
        risks: [
          '60 天账期超标准，系统中无任何审批记录',
          '盖章在排队，预计下周初，比月底目标晚',
          '商机描述写升级到专业版，名称却是企业版',
        ],
        nextStep: { type: 'task', subject: '合同条款跟进', inDays: 3 },
        prep: [
          '带更新版合同与法务修改对照',
          '列出升级窗口与备份安排',
          '说明 60 天账期需内部审批',
        ],
        questions: [
          '盖章预计哪天能回传扫描件？',
          '60 天账期财务是否已定？',
          '升级窗口定在哪天晚上？',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'paymentTerms',
            name: '升级款按 60 天账期支付',
            description:
              '客户财务要求升级款 60 天账期，标准是 30 天内付清；客户为老用户推荐、合同已进入盖章流程，值得为这笔已基本落定的单子申请（商机描述）',
          },
        ],
        terms: [
          {
            topic: 'paymentTerms',
            term: '升级款按 60 天账期支付',
            status: 'needed',
          },
          {
            topic: 'contractTerms',
            term: '合同两处措辞修改（按客户法务意见，不涉及价格与付款）',
            status: 'standard',
          },
        ],
        contacts: [],
      },
    },
  ],
  tasks: [
    {
      record: 'opportunities',
      index: 28,
      nth: 0,
      day: -21,
      hour: 7,
      minute: 30,
      status: 'accepted',
      result: {
        summary:
          '回顾授权与报价进展，确认客户新增需求，约定审批和下一步行动的时间。',
        brief:
          '客户在验证环境推出网点绩效应用，计划下月初上线，已确认授权绑定同一套服务器，50,000 元报价不变。客户也在走报价单内部审批，预计一周完成，并曾表示考核指标每月自动算分需要示例。试用方面还有企业微信登录和批量导入超时两个问题没有完全解决。',
        people: [
          {
            name: '张立昂',
            note: '信息化负责人，决策方；关注年底前开票和增加分行是否另购授权。',
          },
          {
            name: '孙怡宁',
            note: '技术经理，负责评估；关注企业微信登录、导入超时和自动算分。',
          },
        ],
        company: null,
        questions: [
          '报价单内部审批目前进行到哪一步，预计何时完成？',
          '上线时间是否仍为下月初，授权签约和开票是否按年底前安排？',
          '企业微信登录和批量导入超时是否已经解决？',
        ],
        bring: ['最新报价单和授权条款说明', '月度算分工作流和排名表示例'],
        risks: [
          '授权能否年底前开票的承诺仍待兑现，需主动跟进审批进度。',
          '技术问题未闭环可能影响签约，安排技术同事确认结果。',
        ],
        agenda: [
          '回顾验证环境和客户上线计划',
          '确认报价单审批状态和开票时间',
          '确认授权增加分行是否需另购',
          '答复自动算分需求',
          '约定下一步行动和时间',
        ],
      },
    },
    {
      record: 'leads',
      index: 0,
      nth: 1,
      day: -11,
      hour: 7,
      minute: 30,
      status: 'accepted',
      result: {
        summary:
          '确认客户对正式报价的答复口径，敲定下周厂内方案沟通的时间和参会人。',
        brief:
          '客户年初立项，意向为三家工厂 12 条产线统一报工与设备巡检，要求私有化集群部署和审计日志。集团评审已通过进入采购，我方 11 月 27 日发出 28 万正式报价，客户 11 月 30 日答复周四内部开会后定。客户最新提出数据库拟用现有达梦，并邀约下周三下午到厂过方案。',
        people: [
          {
            name: '陈曼云',
            note: '信息化负责人，决策推动者；重视按服务器授权、私有化与二期 MES 规划，承诺周四内部会后给答复。',
          },
          {
            name: '吴逸辰',
            note: '技术经理，负责私有化环境；已按配置申请资源，关注数据库兼容，提出改用达梦。',
          },
        ],
        company: null,
        questions: [
          '周四内部会是否已定？报价和付款方式有无异议？',
          '下周三下午到厂安排是否确认？参加人员有哪些？',
          '现有达梦数据库的版本？需与技术确认兼容性。',
          '18% 折扣特批是否通过？案例发布形式是否接受？',
        ],
        bring: [
          '正式报价方案及一号工厂试运行、验收标准页',
          '企业版私有化部署服务器配置清单',
          '同行业装备制造客户案例',
          '折扣审批状态说明（未通过前不对外承诺）',
        ],
        risks: [
          '客户在比较其他厂商，价格是敏感点；先不谈折扣，等审批结果。',
          '折扣特批尚未看到结果；审批前不向客户确认让价。',
          '达梦兼容性未确认；先记录需求，由技术同事核实后再答复。',
        ],
        agenda: [
          '回顾评审结论，确认采购流程当前节点',
          '逐项回应客户未答复的问题：运维续费、试运行、服务器清单',
          '确认数据库改用达梦的需求与验证方式',
          '约定下周厂内方案沟通时间、参会人和议题',
          '明确报价答复时点和下一步负责人',
        ],
      },
    },
    {
      record: 'leads',
      index: 12,
      nth: 0,
      day: -11,
      hour: 7,
      minute: 30,
      status: 'dismissed',
      result: {
        summary: '核实展会上登记的谢卓联系方式，确认线索是否有效。',
        brief:
          '展会上扫码登记的邮箱已发出询问需求的邮件；{{date:-13}}的邮件退信，记录中的手机号是空号。此前的电话任务已确认同样的结果：两项联系方式都无效，而且没有其他渠道能够核实。',
        people: [
          {
            name: '谢卓',
            note: '信息化主管；登记的公司是恒力集团，但电话和邮箱都无效，身份未经核实',
          },
        ],
        company: null,
        questions: [
          '是否有其他渠道可以核实谢卓的身份和联系方式？',
          '如果没有，是否应结束这条线索，并注明为无效？',
        ],
        bring: ['展会登记的原始记录'],
        risks: [
          '电话和邮箱都无效，这条任务已无法通过这条线索完成；建议注明为无效并结束',
          '恒力集团名称真实，但登记人身份无法核实，不宜按该客户跟进',
        ],
        agenda: [
          '确认此前电话和邮件都无效',
          '尝试通过展会主办方或公开总机核实',
          '无法核实就按无效处理，并写明依据',
        ],
      },
    },
    {
      record: 'leads',
      index: 1,
      nth: 1,
      day: -4,
      hour: 7,
      minute: 30,
      status: 'accepted',
      result: {
        summary:
          '回顾最新沟通，确认客户对排课演示的关注点与学院分权限需求，并约定下一步演示时间。',
        brief:
          '客户先关注招生看板按专业每日自动更新，后请教务部门一起看排课演示，重点为教室冲突与教师课时上限。对方已同意周三下午两点，并约上教务部门同事一起参加；此前承诺的看板插件报价尚未给出，排课演示时间也尚未发出会议邀请。',
        people: [
          {
            name: '徐雅琳',
            note: '信息化负责人，主要对接人；关注按学院分权限、手机端查看看板，已确认参与意向',
          },
          {
            name: '唐睿',
            note: '技术经理；材料未提及其关注点和参与情况，会上可确认其角色',
          },
        ],
        company: null,
        questions: [
          '教务部门同事的姓名和角色？哪位是评估负责人？',
          '教师课时上限和调课规则的具体标准是什么？',
          '各学院分权限的范围如何划分，是否也适用于招生数据？',
          '看板插件的报价希望何时给到，口径按问卷回传内容为准？',
        ],
        bring: [
          '排课演示原型（含冲突提示、学生/教师课表视图）',
          '专业版与企业版对比说明',
          '已回传的看板需求问卷',
        ],
        risks: [
          '演示时间已超期且尚未确认，会议邀请也未发出；应尽快发出邀请并确认参会人',
          '看板插件报价承诺周一给出，至今未发；应尽快补上或说明进度',
          '客户仍在比较专业版与企业版，企业版价格未明确；应只说明差异，不报未公布价格',
        ],
        agenda: [
          '重申排课演示目标：教室冲突与教师课时上限校验',
          '按学院分权限的角色与数据范围演示',
          '学生端课表与报名记录展示',
          '确认教务同事的评估关注点与时间表',
          '给出看板报价与下一次沟通时间，明确负责人',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 2,
      nth: 1,
      day: -2,
      hour: 7,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          '确认付款方式与法务审阅进度，敲定现场技术交流时间，并明确信息化委员会的决策路径。',
        brief:
          '客户比较几家方案后认为我方功能最贴合，但嫌报价高于预算；我方给出签三年年费九折、实施培训加至四天的方案，客户{{date:-3}}表示可以考虑、将与财务确认付款方式。付款节点已按客户要求改为3-4-3并发出修订版合同，法务本周内审阅；另已回复安全评估问卷，安全组仍在审。{{date:-2}}客户同意周五下午三点参加患者随访应用需求沟通，并会带随访中心护士长，但与本次院内流程平台无关。',
        people: [
          {
            name: '王思菲',
            note: '信息化负责人，决策角色；在意价格与付款方式，已答应本周回复财务确认结果',
          },
          {
            name: '刘骁',
            note: '技术经理，评估角色；负责信息安全评估，关注数据加密、审计日志与国产数据库',
          },
        ],
        company: null,
        questions: [
          '付款方式与三年方案，财务是否已确认？',
          '法务对修订版合同的反馈如何？',
          '安全评估是否通过，还有哪些遗留项？',
          '信息化委员会的评审时间与决策流程是怎样的？',
        ],
        bring: [
          '修订版合同与三年方案报价',
          '安全评估问卷回复及国产化部署案例',
          '企业版部署架构与审计日志说明',
        ],
        risks: [
          '客户明确表示价格高于预算，九折方案尚未获客户确认，需先确认让步是否需审批再答复',
          '付款节点3-4-3已答复客户，若超出审批标准须补提审批，通过前不再追加承诺',
          '客户期望下月安排现场技术交流，具体日期尚未确定，需当场约定',
        ],
        agenda: [
          '确认财务对三年方案与付款方式的最终意见',
          '确认法务审阅修订版合同的进度与问题',
          '同步安全评估结论与遗留事项',
          '约定现场技术交流的日期与参加人员',
          '明确信息化委员会决策路径与下一步时间',
        ],
      },
    },
    {
      record: 'leads',
      index: 5,
      nth: 0,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          '确认郑亮对订单、库存、对账的需求和顾虑，并约定周四下午两点的案例演示。',
        brief:
          '郑亮方面已将九月的订单和库存按模板整理成约三千行数据，并询问经销商名称写法不一致时能否自动合并；他还通过微信提出六个仓库月底能否自动生成对账单。我方答复可以按经销商和仓库自动汇总并导出对账单，并提议演示同行业案例，郑亮同意周四下午两点进行。演示和导入效果的确认目前仍未落实。',
        people: [
          {
            name: '郑亮',
            note: '项目负责人、IT 负责人；决策快、对价格敏感，关心数据导入和对账自动化。',
          },
        ],
        company: null,
        questions: [
          '经销商名称写法不一致，导入时需要按什么规则合并？哪些算同一家？',
          '六个仓库的对账口径是否一致，对账单要按什么格式出？',
          '周四演示由谁参加，是否需要业务或财务的人一起看？',
        ],
        bring: [
          '同行业经销商案例的演示环境和数据',
          '数据导入模板与名称合并规则的说明',
          '按经销商和仓库生成对账单的样例',
        ],
        risks: [
          '三千行数据的名称合并和导入效果若演示不出来，客户会对能否顺利迁移数据失去信心；应提前用客户数据试导一次。',
          '郑亮对价格敏感，报价和优惠条款超出标准时，应先发起审批，通过前不要答复客户。',
          '此次沟通原定本周内电话，现改为周四演示；应确认时间未再变动。',
        ],
        agenda: [
          '回顾需求：一期订单、库存、经销商对账',
          '演示同行业案例，重点看对账和导入',
          '回应名称合并和六个仓库对账单的问题',
          '确认导入试运行的分工和时间',
          '约定下一步与决策流程',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 0,
      nth: 0,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          '确认客户对方案的最新顾虑与待答问题，并约定下周现场过方案的时间与参加人。',
        brief:
          '客户评审会已过，集团同意进入采购流程。{{date:-3}}我方发出更新方案，增加了试运行与验收标准；客户{{date:-2}}表示周四内部会上定，届时答复。客户{{date:-1}}新提两件事：数据库能否用现有达梦，以及下周三下午到厂里过方案。',
        people: [
          {
            name: '陈曼云',
            note: '信息化负责人，决策人；推动评审通过，重视按服务器授权、不按用户数收费。',
          },
          {
            name: '吴逸辰',
            note: '技术经理，负责评估；关心私有化部署的服务器配置与数据库兼容。',
          },
        ],
        company: null,
        questions: [
          '周四内部会结果如何，采购流程下一步怎么走？',
          '现有达梦数据库是否必须，能否接受 PostgreSQL？',
          '下周三下午现场会由谁参加，生产部刘经理是否到场？',
          '二期增加 50 个用户的测算何时给答复？',
        ],
        bring: [
          '最新版方案与报价（含一号工厂一个月试运行安排）',
          '私有化部署配置清单',
          '达梦数据库兼容性说明（需先与技术同事确认）',
          '二期用户测算',
        ],
        risks: [
          '企业版折扣审批仍在进行中，未通过前不要向客户承诺折扣',
          '达梦数据库兼容性尚未确认，不要现场承诺可用，先与产品技术确认',
          '客户在比较其他厂商，需准备好与另外两家的差异点说明',
        ],
        agenda: [
          '回顾评审会结论与采购流程节点',
          '确认达梦数据库兼容性与部署配置',
          '确认试运行安排与验收标准',
          '给出二期用户测算口径',
          '约定下周三现场会的时间、地点与参加人',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 0,
      nth: 1,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          '在晚间电话回访中确认客户对报价和达梦数据库支持的态度，并约定下周三上门过方案的时间。',
        brief:
          '方案与二十八万报价已发出，客户评审通过并进入采购流程。客户十二月一日提出数据库能否改用现有达梦，并希望下周三下午到厂过方案。折扣特批仍在审批中，审批通过前不能答应任何折扣条件。',
        people: [
          {
            name: '陈曼云',
            note: '信息化负责人，决策人；看重按服务器授权不按用户数收费，曾推动评审会通过。',
          },
          {
            name: '吴逸辰',
            note: '技术经理，负责评估；关心私有化部署配置和数据库兼容性。',
          },
        ],
        company: null,
        questions: [
          '周四内部会议对二十八万报价的结论是什么？',
          '达梦数据库是否是硬性要求，后续二期也只考虑国产库吗？',
          '下周三下午上门参加的人有哪几位，采购会否到场？',
        ],
        bring: [
          '含一号工厂试运行和验收标准的更新版方案',
          '私有化部署配置清单与数据库兼容性说明',
        ],
        risks: [
          '达梦兼容性尚未确认，不要现场答复可支持，先记下由技术同事评估。',
          '企业版折扣特批仍在审批中，审批通过前不承诺任何价格让步。',
          '运维续费与实施服务续约属官网未公布价格，现场不报数，先与销售经理确认。',
        ],
        agenda: [
          '开场回顾评审通过后的采购进展和客户内部测算情况。',
          '确认达梦数据库需求和一号工厂试运行安排。',
          '了解报价顾虑及采购流程下一步要求。',
          '约定下周三下午到厂过方案的时间与参加人。',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 1,
      nth: 0,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary: '确认合同最终条款和盖章时间，明确升级与付款的下一步。',
        brief:
          '合同已按客户法务意见改好，并已于昨日发出，等待对方盖章。客户称盖章排队中，预计下周初完成，希望月底前签署以赶上预算，60 天账期已获审批通过。此前已约定合同回来后第二天晚上进行升级，并不停机；工程师将提前一天与周昊确认数据备份。',
        people: [
          {
            name: '林欣怡',
            note: '信息化负责人、决策人；关注月底前签约与预算，称盖章预计下周初完成',
          },
          {
            name: '周昊',
            note: '技术经理、评估人；负责入库资料与升级前的数据备份确认',
          },
        ],
        company: null,
        questions: [
          '盖章具体哪天能出？能否今日给出确定日期？',
          '合同两处修改是否已内部确认无误？',
          '首期发票金额与开票信息何时提供？',
          '升级窗口定在哪晚，周昊哪天可确认备份？',
        ],
        bring: [
          '更新后的合同定稿',
          '升级切换与数据迁移方案',
          '付款条款审批意见：同意 60 天账期，合同注明首期发票金额',
        ],
        risks: [
          '盖章排期不定，可能错过月底预算节点；争取今日锁定盖章日期',
          '升级与盖章日期未对齐；以合同回来次日晚上为准，提前与周昊约备份',
          '客户顾虑数据平滑迁移；会上复述迁移与回退安排',
        ],
        agenda: [
          '确认合同修改已无异议，约盖章日期',
          '核对首期发票金额与开票信息',
          '确认升级窗口与数据备份对接人',
          '回应数据迁移顾虑，约定风险应对',
          '约定下一步与各自负责人',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 1,
      nth: 1,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          '确认单点登录对接方式和数据迁移安排，明确升级时间窗与下一步行动。',
        brief:
          '客户已按法务意见接受合同，正在等待盖章，预期下周初完成；林欣怡希望月底前签约，以赶上预算。升级安排在合同回传后的次日夜间十点之后，停机不必要，工程师会提前与周昊核对数据备份。60 天账期审批已通过，合同签署阶段尚未结束，仍有多项跟进任务未完成。',
        people: [
          {
            name: '林欣怡',
            note: '信息化负责人，决策人；关注预算节奏和签约时间',
          },
          {
            name: '周昊',
            note: '技术经理，负责评估；对接升级前的数据备份，供应商入库资料已由他审核通过',
          },
        ],
        company: null,
        questions: [
          '单点登录对接哪套办公账号体系，采用什么协议，由谁提供接口文档？',
          '升级后现有巡检应用和数据迁移由谁验收，时间点定在哪天？',
          '盖章预计哪天完成，合同扫描件由谁回传？',
          '会员和供应商协同两块业务的上线先后顺序如何安排？',
        ],
        bring: [
          '最新版本的报价和已更新合同',
          '单点登录与数据迁移方案说明',
          '数据备份和升级时间窗操作清单',
          '技术同事一名，负责回答对接细节（如需要）',
        ],
        risks: [
          '盖章尚未完成，签约时点不确定；应约定扫描件回传责任人和日期，并跟进采购签批',
          '最近沟通集中在合同和插件项目，单点登录细节尚未确认；会上应把对接方式和责任人说清',
          '升级已约定夜间进行，但数据备份尚未与周昊核对；应在升级前确认核对完成',
        ],
        agenda: [
          '开场回顾合同盖章和付款审批的进展',
          '确认单点登录对接方式和接口责任分工',
          '确认数据迁移和备份安排及验收时点',
          '确定升级时间窗和合同回传后的启动步骤',
          '约定下一步行动、负责人和时间',
        ],
      },
    },
  ],
};
