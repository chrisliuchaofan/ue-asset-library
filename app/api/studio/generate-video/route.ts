import { NextResponse } from 'next/server';
import { submitVideoGeneration } from '@/lib/studio/video-generator';
import { requireTeamAccess, isErrorResponse } from '@/lib/team/require-team';
import { refundCredits } from '@/lib/credits';
import { CREDIT_COSTS } from '@/lib/credits/action-costs';
import {
    runWithCredits,
    InsufficientCreditsError,
    insufficientCreditsResponse,
} from '@/lib/credits/with-credits';
import type { VideoGenerateRequest } from '@/lib/studio/types';

// 提交很快（~1s/场景），但多场景需要一些时间
export const maxDuration = 30;

export async function POST(req: Request) {
    try {
        const ctx = await requireTeamAccess('content:create');
        if (isErrorResponse(ctx)) return ctx;

        const body = (await req.json()) as VideoGenerateRequest;

        if (!body.scriptId) {
            return NextResponse.json({ error: '缺少 scriptId' }, { status: 400 });
        }
        if (!body.scenes || body.scenes.length === 0) {
            return NextResponse.json({ error: '缺少 scenes' }, { status: 400 });
        }
        if (!body.provider) {
            return NextResponse.json({ error: '缺少 provider' }, { status: 400 });
        }

        const missingImage = body.scenes.find(s => !s.imageUrl);
        if (missingImage) {
            return NextResponse.json(
                { error: `场景 ${missingImage.sceneId} 缺少分镜图` },
                { status: 400 },
            );
        }

        // 积分闭环：扣费 → 提交 → 整体抛错时自动退款
        const results = await runWithCredits(
            {
                userId: ctx.userId,
                action: 'studio_generate_video',
                description: `视频生成：scriptId=${body.scriptId}，${body.scenes.length} 个场景`,
            },
            () => submitVideoGeneration(body),
        );

        const submittedCount = results.filter(r => r.success).length;

        // submitVideoGeneration 对单场景失败不会抛错，而是逐条返回 success 标记。
        // 若全部场景都提交失败，等同于本次操作未产生任何 AI 成本，需要退款。
        if (submittedCount === 0) {
            await refundCredits(ctx.userId, CREDIT_COSTS.studio_generate_video, {
                action: 'studio_generate_video',
                reason: '全部场景提交失败',
            }).catch(err => console.error('[Studio] 视频生成全失败退款失败:', err));
        }

        return NextResponse.json({
            scriptId: body.scriptId,
            results,
            submittedCount,
            errorCount: results.filter(r => !r.success).length,
        });
    } catch (error: any) {
        if (error instanceof InsufficientCreditsError) return insufficientCreditsResponse(error);
        console.error('[Studio] 视频生成提交失败:', error);
        return NextResponse.json(
            { error: error.message || '视频生成内部错误' },
            { status: 500 },
        );
    }
}
