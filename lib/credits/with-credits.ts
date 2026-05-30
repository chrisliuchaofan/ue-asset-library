/**
 * 积分闭环执行器
 *
 * 把「检查余额 → 扣费 → 执行 AI 调用 → 失败退款」收敛到一个工具里，
 * 让每个计费路由只需一行包裹真正的 AI 调用，避免漏扣 / 漏退 / 重复样板。
 */

import { NextResponse } from 'next/server';
import { consumeCredits, refundCredits } from '@/lib/credits';
import { CREDIT_COSTS, type BillableAction } from './action-costs';

/**
 * 余额不足专用错误，路由可据此返回 402。
 * consumeCredits 在余额不足时抛出的是普通 Error（消息含「积分不足」），
 * runWithCredits 会把它转换成这个类型，便于 `instanceof` 判定。
 */
export class InsufficientCreditsError extends Error {
  readonly code = 'INSUFFICIENT_CREDITS';
  constructor(
    public readonly required: number,
    public readonly action: BillableAction,
    message?: string
  ) {
    super(message || `积分不足，本次操作需要 ${required} 积分`);
    this.name = 'InsufficientCreditsError';
  }
}

/** 判断一个错误是否表示「余额不足」（兼容底层抛出的普通 Error）。 */
export function isInsufficientCreditsError(e: unknown): boolean {
  return (
    e instanceof InsufficientCreditsError ||
    (e instanceof Error && e.message.includes('积分不足'))
  );
}

/** 构造标准的 402 响应。 */
export function insufficientCreditsResponse(e: InsufficientCreditsError): NextResponse {
  return NextResponse.json(
    {
      message: e.message,
      error: e.message,
      code: 'INSUFFICIENT_CREDITS',
      required: e.required,
    },
    { status: 402 } // Payment Required
  );
}

export interface RunWithCreditsOptions {
  userId: string;
  action: BillableAction;
  /** 幂等关联 ID（写入 credit_transactions.ref_id）。 */
  refId?: string;
  description?: string;
  metadata?: Record<string, any>;
}

/**
 * 积分闭环执行：先扣费 → 执行 fn → 失败自动退款。
 *
 * - 余额不足：转为 InsufficientCreditsError 抛出；此时 **未扣费**，不执行 fn、不退款。
 * - fn 抛错：自动退还本次积分后，重新抛出 **原始错误**（保留业务语义）。
 * - fn 成功：返回 fn 的结果。
 *
 * 注意：扣费依赖 consumeCredits 内部的 DB 余额校验（直接读 profiles.credits），
 * 而不是前端传入的 balance —— 后者在服务端并不可靠。
 */
export async function runWithCredits<T>(
  options: RunWithCreditsOptions,
  fn: () => Promise<T>
): Promise<T> {
  const cost = CREDIT_COSTS[options.action];

  // 1. 扣费（余额不足会在这里抛错，fn 不会执行）
  try {
    await consumeCredits(options.userId, {
      amount: cost,
      action: options.action,
      refId: options.refId,
      description: options.description,
      metadata: options.metadata,
    });
  } catch (err) {
    if (isInsufficientCreditsError(err)) {
      throw new InsufficientCreditsError(
        cost,
        options.action,
        err instanceof Error ? err.message : undefined
      );
    }
    throw err;
  }

  // 2. 执行业务逻辑；失败则退款后重新抛出
  try {
    return await fn();
  } catch (err) {
    try {
      await refundCredits(options.userId, cost, {
        action: options.action,
        refId: options.refId,
        reason: err instanceof Error ? err.message : String(err),
      });
    } catch (refundErr) {
      // 退款失败不能掩盖原始错误，但必须记录以便人工对账
      console.error(
        `[runWithCredits] 退款失败（action=${options.action}, userId=${options.userId}, cost=${cost}）:`,
        refundErr
      );
    }
    throw err;
  }
}
