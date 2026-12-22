import type { AiTexts } from './en-US.js';

// The AI's words in Japanese (see en-US.ts).
export const jaJP: AiTexts = {
  opportunitySuffix: 'の商談',
  planHeadings: {
    prep: '準備事項',
    questions: '質問事項',
    email: 'メールの下書き',
  },
  stageNames: {
    contact: '初回接触',
    qualification: '要件確認',
    validation: '検証',
    proposal: '提案',
    negotiation: '交渉',
    contract: '契約',
    won: '受注',
    lost: '失注',
    paused: '一時停止',
  },
  topicNames: {
    discount: '割引',
    paymentTerms: '支払条件',
    contractTerms: '契約条件',
    commitment: '取引上の確約',
    other: 'その他',
  },
  statusNames: {
    draft: '下書き',
    pending: '承認待ち',
    approved: '承認済み',
    rejected: '却下',
    withdrawn: '取り下げ',
  },
  roleNames: {
    decisionMaker: '意思決定者',
    champion: '推進者',
    evaluator: '評価者',
    influencer: '影響者',
    user: 'エンドユーザー',
    blocker: '反対者',
    other: 'その他',
  },
  dealWords: {
    noChange: '変更なし',
    none: 'なし',
    termNeedsApproval:
      '。承認基準を超えています。承認されるまで約束しないでください。',
    resume: 'フォローアップ再開',
    revisit: '再アプローチ',
  },
  leadWords: {
    nurtureReview: 'ナーチャリングの見直し',
    taskNameQuote: '「{{name}}」',
    noChange: '変更なし',
    none: 'なし',
    editionExample: 'プロフェッショナル版',
    originalMessage: '元のメッセージ',
    comment: 'コメント',
  },
  feedbackHeadings: {
    feedback: '先方のフィードバック',
    facts: '確認できた事実',
    agreed: '合意事項',
    next: '次のステップ',
  },
  mergeLabels: {
    callIt: '呼び方',
    unsaved: '新たに整理されたリード',
    thisLead: 'このリード',
    otherLead: 'もう一方のリード',
    unsavedSummary:
      '営業担当者が貼り付けたテキストから AI が整理したばかりで、まだリードとして保存されておらず、タスクもコメントもありません',
    createdOn: '{{month}}月{{date}}日に作成されたリード',
    leadSummary:
      '{{created}} 作成、{{updated}} 更新。タスク {{tasks}} 件、コメント {{comments}} 件',
  },
  guidance: {
    companyLabel: '会社名',
    profile: `# 会社プロフィール
- 会社名：（記入してください）
- 製品とサービス：（何を販売し、顧客のどんな課題を解決するかを記入してください）
- エディションと価格：（顧客に提示できるエディションと価格を記入してください。ここに書かれていない価格を AI は提示しません）
- ターゲット顧客：（最も適した業界、規模、状況を記入してください）
- 典型的な意思決定の役割：（例：IT 責任者、事業責任者、購買、法務）`,
    followUp: `# フォローアップと承認
- 商談を各ステージに進める条件は「商談のフォローアップ」スキルにあります。十分な根拠がなければステージは進めず、次のステップは根拠を得るためのタスクにします。
- 新規リードが {{uncontacted}} 日を超えて連絡されていない場合：最初の連絡のタスクを作成するよう提案します。
- リードまたは商談で {{stale}} 日を超えて連絡がない（完了したタスク、コメント、メールのいずれもない）場合：次の話し合いの予定を立てるよう提案します。
- 商談がまだ進行中のまま完了予定日が {{closing}} 日以内に迫っている場合：進捗の確認か日付の変更を提案します。
- 顧客が承認基準を超える条件を求めた場合（「商談のフォローアップ」と「承認レビュー」のスキルを参照）：承認の申請を提案し、承認されるまで顧客には何も約束しません。
- タスクのタイトル：やることだけを書き、会社名は入れません（タスクはレコードに関連付けられ、その横に表示されます）。例：「ソリューションのデモ」。
- 話し合った内容はコメントとして、タスクの結果はタスク完了時に書きます：顧客自身の言葉での要点と確認できた事実を書き、推測は分けて示し、最後に次のステップとその担当者を書きます。`,
    boundaries: `# 記録の境界
- 予算、意思決定者、競合、プロジェクトの進捗を推測で書かないでください。推測は「推測」と明記し、その根拠を示します。
- 会社プロフィールにない価格を提示せず、まだ存在しない機能やリリース日を約束しないでください。
- 商談名：顧客が求める製品またはサービスを書き、エディションがあればそれも含めます。金額は会社プロフィールの価格に従い、価格の記載がなければ空欄にします。
- 作成、更新、削除、リードのコンバート、承認の操作はすべてユーザーの確認を待ちます。`,
  },
};
