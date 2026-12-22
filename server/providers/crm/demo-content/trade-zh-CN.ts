import type { DemoTrade } from './types.js';

// The trade records' text in Simplified Chinese (demo-trade.ts holds the
// figures and the order of every list).
export const zhTrade: DemoTrade = {
  products: [
    {
      name: 'Loomstack 边缘一体机 R3',
      description:
        '预装 Loomstack 企业版的边缘服务器，适合工厂与门店的本地部署：断网时照常使用，联网后自动同步。',
    },
    {
      name: 'Loomstack 工业平板 10 英寸',
      description:
        '车间与仓库使用的加固平板，防护等级 IP65，可扫码、拍照并离线填报。',
    },
    {
      name: 'Loomstack 二维扫码枪',
      description:
        '有线二维影像扫码枪，USB-C 接口，用于识别物料与设备上的二维码。',
    },
    {
      name: 'Loomstack 工业网关 G2',
      description:
        '采集 PLC 与仪表数据的工业网关：4 路 RS-485、2 路以太网，另有 4G 备用链路。',
    },
    {
      name: 'Loomstack 企业版授权（年）',
      description:
        '企业版年度授权，最多 500 个命名用户，含私有化部署与审计日志。',
    },
    {
      name: 'Loomstack 边缘一体机 R2（已停售）',
      description: '上一代边缘服务器：已停止销售，在用设备仍有支持。',
    },
  ],
  rates: {
    USD: { name: '美元参考汇率', note: '人民银行中间价，按记录当日。' },
    CNY: { name: '人民币参考汇率', note: '人民银行中间价，按记录当日。' },
    EUR: { name: '欧元参考汇率', note: '人民银行中间价，按记录当日。' },
    JPY: { name: '日元参考汇率', note: '人民银行中间价，按记录当日。' },
    HKD: { name: '港元参考汇率', note: '商业银行报价。' },
  },
  documents: [
    {
      notes:
        '试点产线报价：边缘一体机 1 台、工业平板 5 台、扫码枪 2 把，含 500 用户的企业版授权。\n\n报价 30 天内有效，订单确认后四周内交付。客户同时在比较另一家平台厂商，因此授权与首年服务一起报价。',
      terms:
        '付款：下单支付 30%，验收后 30 天支付余款。\n质保：硬件 24 个月；授权按年续费。',
    },
    {
      notes:
        '从社区版升级到专业版的预开发票。预付 30% 后开始交付，授权在付款后两个工作日内开通。\n\n客户财务希望在合同盖章前先拿到发票，税额按 13% 增值税列示。',
      terms: '付款：预付 30%，余款发货前支付。\n银行信息：见销售方资料。',
    },
    {
      notes:
        '首批发货的商业发票：边缘一体机 2 台、工业平板 20 台、扫码枪 10 把。货物从上海发往汉堡，集装箱与提单号见上。\n\n因批量采购给予 4,000 折扣，合计 240,000。',
      terms: '付款：开票后 60 天。\n贸易条款：CIF 汉堡。',
      shipping: {
        portOfLoading: '上海',
        portOfDestination: '汉堡',
        vessel: '中远和谐轮 V.024E',
        blNumber: 'COSU6123456789',
        containerNo: 'TCLU1234567',
        shippingMarks: 'LS/SE-2026-014\n汉堡\n箱号 1-5\n中国制造',
      },
    },
    {
      notes:
        '首批装箱单，对应商业发票。三个托盘共五箱：毛重 63.5 公斤，净重 52 公斤。\n\n到货时请按唛头核对箱数；平板装在防静电袋里。',
      terms: '搬运：防潮，堆叠不超过三层。',
      shipping: {
        portOfLoading: '上海',
        portOfDestination: '汉堡',
        vessel: '中远和谐轮 V.024E',
        blNumber: 'COSU6123456789',
        containerNo: 'TCLU1234567',
        shippingMarks: 'LS/SE-2026-014\n汉堡\n箱号 1-5\n中国制造',
      },
    },
    {
      notes:
        '经销商协同平台合同：网关 10 台、工业平板 5 台，含 10 天配置服务。\n\n服务范围见合同附件 A；验收标准已与客户 IT 部门确认，付款节点见合同第 6 条。',
      terms: '付款：签约 30%，上线 40%，验收 30%。\n争议在客户所在地仲裁。',
    },
    {
      notes:
        '销售订单，确认此前的报价。授权密钥与硬件一起发货；客户现场已按约定日期准备好安装。',
      terms: '付款：下单支付 30%，验收后 30 天支付余款。\n交付：下单后四周。',
      shipping: {
        portOfLoading: '上海',
        portOfDestination: '鹿特丹',
        vessel: '长荣荣耀轮 V.118W',
        blNumber: 'EGLV142600123456',
        containerNo: 'EGHU9876543',
        shippingMarks: 'LS/SE-2026-021\n鹿特丹\n箱号 1-4\n中国制造',
      },
    },
    {
      notes:
        '第二批商业发票：与订单相同的硬件，因财务同意的提前付款给予 6,400 折扣，合计 200,000。',
      terms: '付款：开票后 60 天。\n贸易条款：CIF 鹿特丹。',
      shipping: {
        portOfLoading: '上海',
        portOfDestination: '鹿特丹',
        vessel: '长荣荣耀轮 V.118W',
        blNumber: 'EGLV142600123456',
        containerNo: 'EGHU9876543',
        shippingMarks: 'LS/SE-2026-021\n鹿特丹\n箱号 1-4\n中国制造',
      },
    },
    {
      notes:
        '第二批装箱单。一个托盘四箱：毛重 25.5 公斤，净重 21 公斤。\n\n托盘编号见唛头；扫码枪单独包装。',
      shipping: {
        portOfLoading: '上海',
        portOfDestination: '鹿特丹',
        vessel: '长荣荣耀轮 V.118W',
        blNumber: 'EGLV142600123456',
        containerNo: 'EGHU9876543',
        shippingMarks: 'LS/SE-2026-021\n鹿特丹\n箱号 1-4\n中国制造',
      },
    },
    {
      notes:
        '客户杭州分公司所订设备的交货单：网关 1 台、工业平板 5 台。\n\n由客户 IT 经理签收；发票另行开具。',
      terms: '收货时请核对数量与序列号。',
      shipping: {
        portOfLoading: '上海',
        portOfDestination: '宁波',
        vessel: '新明州 88 轮 V.2601',
        blNumber: 'XMHZ2601122',
        containerNo: 'CBHU7654321',
        shippingMarks: '银泰百货 杭州\n箱号 1-3',
      },
    },
    {
      notes:
        '所列货物的原产地证明，原产于中国。\n\n出口商为上方的销售方，收货人为商业发票上的买方。',
      originCountry: '中国',
      shipping: {
        portOfLoading: '上海',
        portOfDestination: '鹿特丹',
        vessel: '长荣荣耀轮 V.118W',
        blNumber: 'EGLV142600123456',
        containerNo: 'EGHU9876543',
        shippingMarks: 'LS/SE-2026-021\n鹿特丹\n箱号 1-4\n中国制造',
      },
    },
    {
      notes:
        '首笔 150,000 货款的收据，对应商业发票。\n\n应客户要求开具；余额在开票后 60 天到期。',
    },
  ],
  payments: [
    {
      name: '商业发票首期收款',
      notes: '银行转账收到；客户要求开具收据。',
    },
    {
      name: '信用证尾款',
      notes: '信用证项下的尾款；银行费用由买方承担。',
    },
    {
      name: '第二张发票提前收款',
      notes: '为保留与财务约定的 6,400 折扣而提前支付。',
    },
  ],
  documentProfile: {
    companyName: 'Loomstack 科技有限公司',
    companyAddress: '上海市黄浦区中山南路 88 号 12 层',
    companyPhone: '+86 21 5550 0170',
    companyEmail: 'sales@loomstack.example',
    bankName: '汇通银行 上海分行',
    bankAccountName: 'Loomstack 科技有限公司',
    bankAccountNumber: '3100 6688 0012 345',
    bankSwift: 'HTBKCN2S',
  },
};
