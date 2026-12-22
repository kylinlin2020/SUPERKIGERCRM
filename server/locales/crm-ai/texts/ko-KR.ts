import type { AiTexts } from './en-US.js';

// The AI's words in Korean (see en-US.ts).
export const koKR: AiTexts = {
  opportunitySuffix: ' 영업 기회',
  planHeadings: {
    prep: '준비할 내용',
    questions: '질문할 내용',
    email: '이메일 초안',
  },
  stageNames: {
    contact: '초기 접촉',
    qualification: '자격 검증',
    validation: '검증',
    proposal: '제안',
    negotiation: '협상',
    contract: '계약',
    won: '수주',
    lost: '실주',
    paused: '보류',
  },
  topicNames: {
    discount: '할인',
    paymentTerms: '결제 조건',
    contractTerms: '계약 조건',
    commitment: '이행 약속',
    other: '기타',
  },
  statusNames: {
    draft: '초안',
    pending: '승인 대기 중',
    approved: '승인됨',
    rejected: '반려됨',
    withdrawn: '철회됨',
  },
  roleNames: {
    decisionMaker: '의사 결정자',
    champion: '내부 지지자',
    evaluator: '평가자',
    influencer: '영향력 행사자',
    user: '최종 사용자',
    blocker: '반대자',
    other: '기타',
  },
  dealWords: {
    noChange: '변경 없음',
    none: '없음',
    termNeedsApproval:
      '. 승인 기준을 넘어섭니다. 승인되기 전에는 약속하지 마세요.',
    resume: '후속 조치 재개',
    revisit: '재접촉',
  },
  leadWords: {
    nurtureReview: '육성 검토',
    taskNameQuote: '“{{name}}”',
    noChange: '변경 없음',
    none: '없음',
    editionExample: '프로페셔널',
    originalMessage: '원본 메시지',
    comment: '댓글',
  },
  feedbackHeadings: {
    feedback: '상대방 피드백',
    facts: '확인된 사실',
    agreed: '합의 사항',
    next: '다음 단계',
  },
  mergeLabels: {
    callIt: '지칭',
    unsaved: '새로 정리된 리드',
    thisLead: '이 리드',
    otherLead: '다른 리드',
    unsavedSummary:
      '영업 담당자가 붙여 넣은 텍스트에서 AI가 방금 정리한 것으로, 아직 리드로 저장되지 않았으며 작업과 댓글이 없습니다',
    createdOn: '{{month}}월 {{date}}일에 생성된 리드',
    leadSummary:
      '{{created}} 생성, {{updated}} 업데이트; 작업 {{tasks}}개, 댓글 {{comments}}개',
  },
  guidance: {
    companyLabel: '회사명',
    profile: `# 회사 프로필
- 회사명: (입력하세요)
- 제품 및 서비스: (무엇을 판매하고 고객의 어떤 문제를 해결하는지 입력하세요)
- 에디션 및 가격: (고객에게 제시할 수 있는 에디션과 가격을 입력하세요. 여기에 적히지 않은 가격은 AI가 제시하지 않습니다)
- 대상 고객: (가장 잘 맞는 업종, 규모, 상황을 입력하세요)
- 일반적인 의사 결정 역할: (예: IT 책임자, 사업 책임자, 구매 및 법무)`,
    followUp: `# 후속 조치와 승인
- 영업 기회를 각 단계로 진행하는 조건은 "영업 기회 후속 조치" 스킬에 있습니다. 근거가 충분하지 않으면 단계를 진행하지 않으며, 다음 단계는 근거를 확보하는 작업입니다.
- {{uncontacted}}일 넘게 연락하지 않은 새 리드: 첫 연락 작업을 만들도록 제안합니다.
- {{stale}}일 넘게 연락(완료된 작업, 댓글 또는 메일)이 없는 리드나 영업 기회: 다음 대화 일정을 잡도록 제안합니다.
- 영업 기회가 아직 진행 중인데 성사 예정일이 {{closing}}일 이내인 경우: 진행 상황을 확인하거나 날짜를 옮기도록 제안합니다.
- 고객이 승인 기준을 넘어서는 조건을 요구하면("영업 기회 후속 조치" 및 "승인 검토" 스킬 참고) 승인 제출을 제안하고, 승인되기 전에는 고객에게 아무것도 약속하지 않습니다.
- 작업 제목: 할 일만 쓰고 회사명은 넣지 않습니다(작업은 레코드에 연결되어 그 옆에 표시됩니다). 예: "솔루션 데모".
- 논의한 내용은 댓글로, 작업의 결과는 작업 완료 시에 작성합니다: 고객이 직접 한 말의 요점과 확인된 사실을 적고, 추론은 따로 표시하며, 마지막에 다음 단계와 그 담당자를 적습니다.`,
    boundaries: `# 기록의 경계
- 예산, 의사 결정자, 경쟁사, 프로젝트 진행 상황을 추측하지 마세요. 추론은 반드시 "가정"으로 표시하고 그 근거를 밝힙니다.
- 회사 프로필에 없는 가격을 제시하지 말고, 아직 없는 기능이나 출시 일정을 약속하지 마세요.
- 영업 기회 이름: 고객이 원하는 제품 또는 서비스를 쓰고, 에디션이 있으면 함께 씁니다. 금액은 회사 프로필의 가격을 따르며, 가격이 없으면 비워 둡니다.
- 모든 생성, 수정, 삭제, 리드 전환, 승인 작업은 사용자의 확인을 기다립니다.`,
  },
};
