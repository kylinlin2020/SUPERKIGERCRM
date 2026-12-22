import type { AiTexts } from './en-US.js';

// The AI's words in Vietnamese (see en-US.ts).
export const viVN: AiTexts = {
  opportunitySuffix: ' – cơ hội',
  planHeadings: {
    prep: 'Cần chuẩn bị',
    questions: 'Cần hỏi',
    email: 'Bản nháp email',
  },
  stageNames: {
    contact: 'Tiếp xúc ban đầu',
    qualification: 'Xác nhận nhu cầu',
    validation: 'Thẩm định',
    proposal: 'Đề xuất',
    negotiation: 'Đàm phán',
    contract: 'Hợp đồng',
    won: 'Thắng',
    lost: 'Thua',
    paused: 'Tạm dừng',
  },
  topicNames: {
    discount: 'Chiết khấu',
    paymentTerms: 'Điều khoản thanh toán',
    contractTerms: 'Điều khoản hợp đồng',
    commitment: 'Cam kết',
    other: 'Khác',
  },
  statusNames: {
    draft: 'Bản nháp',
    pending: 'Chờ phê duyệt',
    approved: 'Đã phê duyệt',
    rejected: 'Đã từ chối',
    withdrawn: 'Đã rút lại',
  },
  roleNames: {
    decisionMaker: 'Người ra quyết định',
    champion: 'Người ủng hộ',
    evaluator: 'Người đánh giá',
    influencer: 'Người ảnh hưởng',
    user: 'Người dùng cuối',
    blocker: 'Người cản trở',
    other: 'Khác',
  },
  dealWords: {
    noChange: 'Không thay đổi',
    none: 'Không có',
    termNeedsApproval:
      '. Vượt tiêu chuẩn phê duyệt: không hứa trước khi được phê duyệt.',
    resume: 'tiếp tục theo dõi',
    revisit: 'liên hệ lại',
  },
  leadWords: {
    nurtureReview: 'xem lại nuôi dưỡng',
    taskNameQuote: '“{{name}}”',
    noChange: 'Không thay đổi',
    none: 'Không có',
    editionExample: 'Chuyên nghiệp',
    originalMessage: 'tin nhắn gốc',
    comment: 'bình luận',
  },
  feedbackHeadings: {
    feedback: 'Phản hồi của khách hàng',
    facts: 'Thông tin đã xác nhận',
    agreed: 'Đã thống nhất',
    next: 'Bước tiếp theo',
  },
  mergeLabels: {
    callIt: 'Gọi là',
    unsaved: 'khách hàng tiềm năng vừa được sắp xếp',
    thisLead: 'khách hàng tiềm năng này',
    otherLead: 'khách hàng tiềm năng kia',
    unsavedSummary:
      'Vừa được AI sắp xếp từ văn bản mà nhân viên kinh doanh dán vào; chưa được lưu thành khách hàng tiềm năng, chưa có công việc hay bình luận',
    createdOn: 'khách hàng tiềm năng tạo ngày {{date}}/{{month}}/{{year}}',
    leadSummary:
      'Tạo {{created}}, cập nhật {{updated}}; {{tasks}} công việc, {{comments}} bình luận',
  },
  guidance: {
    companyLabel: 'Tên công ty',
    profile: `# Hồ sơ công ty
- Tên công ty: (điền vào)
- Sản phẩm và dịch vụ: (điền những gì bạn bán và vấn đề chúng giải quyết cho khách hàng)
- Phiên bản và giá: (điền các phiên bản và mức giá có thể báo cho khách hàng; AI không báo giá nào không được ghi ở đây)
- Khách hàng mục tiêu: (điền các ngành, quy mô và tình huống phù hợp nhất)
- Vai trò ra quyết định điển hình: (ví dụ trưởng bộ phận CNTT, người phụ trách nghiệp vụ, bộ phận mua hàng và pháp chế)`,
    followUp: `# Theo dõi và phê duyệt
- Điều kiện để chuyển cơ hội sang từng giai đoạn nằm trong kỹ năng "Theo dõi cơ hội"; khi chưa đủ bằng chứng thì không chuyển giai đoạn, và bước tiếp theo là một công việc để có được bằng chứng.
- Khách hàng tiềm năng mới chưa được liên hệ quá {{uncontacted}} ngày: đề xuất tạo công việc liên hệ lần đầu.
- Khách hàng tiềm năng hoặc cơ hội không có liên hệ (không có công việc hoàn thành, bình luận hay email) quá {{stale}} ngày: đề xuất lên lịch cuộc trao đổi tiếp theo.
- Ngày chốt dự kiến trong vòng {{closing}} ngày trong khi cơ hội vẫn đang mở: đề xuất xác nhận tiến độ hoặc dời ngày.
- Khi khách hàng yêu cầu điều kiện vượt tiêu chuẩn phê duyệt (xem các kỹ năng "Theo dõi cơ hội" và "Xem xét phê duyệt"), đề xuất gửi phê duyệt và không hứa gì với khách hàng cho đến khi được phê duyệt.
- Tiêu đề công việc: việc cần làm, không kèm tên công ty (công việc được liên kết với bản ghi của nó, hiển thị bên cạnh), ví dụ "Demo giải pháp".
- Nội dung đã trao đổi được ghi thành bình luận, và kết quả của công việc khi hoàn thành: các ý chính theo lời của chính khách hàng và các thông tin đã xác nhận; suy luận được đánh dấu riêng; kết thúc bằng bước tiếp theo và người phụ trách bước đó.`,
    boundaries: `# Giới hạn ghi chép
- Không đoán ngân sách, người ra quyết định, đối thủ cạnh tranh hay tiến độ dự án; suy luận phải được đánh dấu "Giả định", kèm cơ sở của nó.
- Không báo giá mà hồ sơ công ty không liệt kê, và không hứa các tính năng hay ngày phát hành chưa có.
- Tên cơ hội: sản phẩm hoặc dịch vụ khách hàng muốn, kèm phiên bản nếu có; giá trị theo bảng giá trong hồ sơ công ty, và để trống nếu hồ sơ không có giá.
- Mọi thao tác tạo, cập nhật, xóa, chuyển đổi khách hàng tiềm năng và phê duyệt đều chờ người dùng xác nhận.`,
  },
};
