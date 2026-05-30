import { NextResponse } from 'next/server';
import { generateScript } from '@/lib/studio/script-generator';
import { dbGetTemplateById, dbIncrementTemplateUsage } from '@/lib/templates/templates-db';
import { requireTeamAccess, isErrorResponse } from '@/lib/team/require-team';
import {
    runWithCredits,
    InsufficientCreditsError,
    insufficientCreditsResponse,
} from '@/lib/credits/with-credits';
import type { ScriptGenerateRequest } from '@/lib/studio/types';

export const maxDuration = 60;

export async function POST(req: Request) {
    try {
        const ctx = await requireTeamAccess('content:create');
        if (isErrorResponse(ctx)) return ctx;

        const body = await req.json() as ScriptGenerateRequest;

        if (!body.topic || !body.targetDuration) {
            return NextResponse.json(
                { error: '缺少必填字段：topic, targetDuration' },
                { status: 400 }
            );
        }

        if (body.mode === 'template' && !body.templateId) {
            return NextResponse.json(
                { error: '模版模式需要选择一个模版' },
                { status: 400 }
            );
        }

        let templatePayload = {
            templateId: body.templateId,
            templateStructure: body.templateStructure,
            templateName: body.templateName,
        };

        if (body.templateId) {
            const template = await dbGetTemplateById(body.templateId, { teamId: ctx.teamId });
            if (!template) {
                return NextResponse.json({ error: '模版不存在' }, { status: 404 });
            }
            templatePayload = {
                templateId: template.id,
                templateStructure: template.structure,
                templateName: template.name,
            };
        }

        // 积分闭环：扣费 → 生成 → 失败退款
        const script = await runWithCredits(
            {
                userId: ctx.userId,
                action: 'studio_generate_script',
                description: `脚本生成：${body.topic.substring(0, 50)}`,
            },
            () => generateScript({
                topic: body.topic,
                sellingPoints: body.sellingPoints || [],
                targetDuration: body.targetDuration,
                style: body.style,
                // Phase 2: 模版驱动模式新增字段
                mode: body.mode,
                ...templatePayload,
            }),
        );

        // 模版使用计数 +1
        if (body.templateId) {
            dbIncrementTemplateUsage(body.templateId, { teamId: ctx.teamId }).catch(err =>
                console.error('[Studio] 模版使用计数更新失败:', err)
            );
        }

        return NextResponse.json(script);
    } catch (error: any) {
        if (error instanceof InsufficientCreditsError) return insufficientCreditsResponse(error);
        console.error('[Studio] 脚本生成失败:', error);
        return NextResponse.json(
            { error: error.message || '脚本生成内部错误' },
            { status: 500 }
        );
    }
}
