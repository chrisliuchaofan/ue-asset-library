/**
 * AI 动作的积分单价（集中定义）
 *
 * 历史上每个路由各自硬编码消耗值（散落在 5+ 个文件里），既容易不一致、
 * 又有大量路由根本没有计费。这里统一收口：
 *  - 已有计费动作的价格保持与历史一致，避免影响存量用户；
 *  - 新接入计费的动作按算力成本梯度定价（视频 >> 图片 >> 文本）。
 *
 * 调价只需修改本表。
 */
export const CREDIT_COSTS = {
  // —— 已有计费动作（价格保持不变）——
  ai_generate_text: 1,
  ai_generate_image: 2,
  ai_analyze_image: 1,
  ai_analysis: 2,
  ai_generate_video: 5,

  // —— 新接入计费动作 ——
  studio_generate_script: 3,
  studio_generate_storyboard: 8,
  studio_generate_video: 15,
  templates_extract: 3,
  templates_match: 1,
  review_run: 5,
  analysis_video_analyze: 4,
  knowledge_interview: 2,
} as const;

export type BillableAction = keyof typeof CREDIT_COSTS;

/** 获取某个动作的积分单价。 */
export function getActionCost(action: BillableAction): number {
  return CREDIT_COSTS[action];
}
