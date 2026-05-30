import { describe, expect, it, vi, beforeEach } from 'vitest';

// 模拟底层积分原语，隔离 DB
const creditsMock = vi.hoisted(() => ({
  consumeCredits: vi.fn(),
  refundCredits: vi.fn(),
}));

vi.mock('@/lib/credits', () => ({
  consumeCredits: creditsMock.consumeCredits,
  refundCredits: creditsMock.refundCredits,
}));

import { runWithCredits, InsufficientCreditsError } from '@/lib/credits/with-credits';
import { CREDIT_COSTS, getActionCost } from '@/lib/credits/action-costs';

beforeEach(() => {
  creditsMock.consumeCredits.mockReset();
  creditsMock.refundCredits.mockReset();
  creditsMock.consumeCredits.mockResolvedValue({ success: true, balance: 100, transactionId: 'tx-1' });
  creditsMock.refundCredits.mockResolvedValue(100);
});

describe('runWithCredits', () => {
  it('成功路径：按动作单价扣费、返回 fn 结果、不退款', async () => {
    const fn = vi.fn().mockResolvedValue({ ok: true });

    const result = await runWithCredits(
      { userId: 'u@example.com', action: 'studio_generate_script', description: '脚本' },
      fn,
    );

    expect(result).toEqual({ ok: true });
    expect(creditsMock.consumeCredits).toHaveBeenCalledTimes(1);
    expect(creditsMock.consumeCredits).toHaveBeenCalledWith(
      'u@example.com',
      expect.objectContaining({
        amount: CREDIT_COSTS.studio_generate_script,
        action: 'studio_generate_script',
      }),
    );
    expect(creditsMock.refundCredits).not.toHaveBeenCalled();
  });

  it('fn 抛错：自动退还相同金额，并重新抛出原始错误', async () => {
    const boom = new Error('AI 服务返回 502');
    const fn = vi.fn().mockRejectedValue(boom);

    await expect(
      runWithCredits({ userId: 'u@example.com', action: 'studio_generate_video' }, fn),
    ).rejects.toBe(boom);

    expect(creditsMock.refundCredits).toHaveBeenCalledTimes(1);
    expect(creditsMock.refundCredits).toHaveBeenCalledWith(
      'u@example.com',
      CREDIT_COSTS.studio_generate_video,
      expect.objectContaining({ action: 'studio_generate_video' }),
    );
  });

  it('余额不足：转为 InsufficientCreditsError，不执行 fn、不退款', async () => {
    creditsMock.consumeCredits.mockRejectedValue(new Error('积分不足，当前余额: 0，需要: 8'));
    const fn = vi.fn();

    await expect(
      runWithCredits({ userId: 'u@example.com', action: 'studio_generate_storyboard' }, fn),
    ).rejects.toBeInstanceOf(InsufficientCreditsError);

    expect(fn).not.toHaveBeenCalled();
    expect(creditsMock.refundCredits).not.toHaveBeenCalled();
  });

  it('退款本身失败不掩盖原始错误', async () => {
    const boom = new Error('AI 超时');
    creditsMock.refundCredits.mockRejectedValue(new Error('退款 DB 故障'));
    const fn = vi.fn().mockRejectedValue(boom);

    await expect(
      runWithCredits({ userId: 'u@example.com', action: 'review_run' }, fn),
    ).rejects.toBe(boom);
  });
});

describe('action-costs', () => {
  it('现有动作价格保持历史值不变', () => {
    expect(CREDIT_COSTS.ai_generate_text).toBe(1);
    expect(CREDIT_COSTS.ai_generate_image).toBe(2);
    expect(CREDIT_COSTS.ai_analyze_image).toBe(1);
    expect(CREDIT_COSTS.ai_analysis).toBe(2);
    expect(CREDIT_COSTS.ai_generate_video).toBe(5);
  });

  it('getActionCost 返回与表一致的单价', () => {
    expect(getActionCost('studio_generate_video')).toBe(15);
    expect(getActionCost('templates_match')).toBe(1);
  });
});
