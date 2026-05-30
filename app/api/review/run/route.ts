import { NextResponse } from 'next/server';
import { getAllMaterials } from '@/lib/materials-data';
import { runMaterialReview, saveReviewRecord } from '@/lib/review/ai-orchestrator';
import { requireTeamAccess, isErrorResponse } from '@/lib/team/require-team';
import {
    runWithCredits,
    InsufficientCreditsError,
    insufficientCreditsResponse,
} from '@/lib/credits/with-credits';

export const maxDuration = 120; // 允许运行最多 2 分钟，因为包含 Gemini 多模态请求

export async function POST(req: Request) {
    try {
        const ctx = await requireTeamAccess('content:create');
        if (isErrorResponse(ctx)) return ctx;

        const { materialId } = await req.json();

        if (!materialId) {
            return NextResponse.json({ error: 'Missing materialId' }, { status: 400 });
        }

        const materials = await getAllMaterials({ teamId: ctx.teamId });
        const material = materials.find((m: any) => m.id === materialId);

        if (!material) {
            return NextResponse.json({ error: 'Material not found' }, { status: 404 });
        }

        // 执行 AI 审查流程（积分闭环：扣费 → 审查 → 失败退款）
        // 仅包裹 AI 调用，后续持久化失败不应触发退款（AI 成本已真实发生）。
        const reviewResult = await runWithCredits(
            {
                userId: ctx.userId,
                action: 'review_run',
                description: `素材审核：materialId=${materialId}`,
            },
            () => runMaterialReview(material, ctx.teamId),
        );

        // 持久化至 Postgres
        const savedRecord = await saveReviewRecord(reviewResult);

        return NextResponse.json(savedRecord);

    } catch (error: any) {
        if (error instanceof InsufficientCreditsError) return insufficientCreditsResponse(error);
        console.error('审查执行失败:', error);
        return NextResponse.json({ error: error.message || '内部服务错误' }, { status: 500 });
    }
}
