import "server-only";
import {
  createExplanationRequestSchema,
  type ExplanationOutput,
} from "@/contracts/explanations";
import {
  ExplanationOrchestrator,
  computeFactBundleHash,
  redactFactBundleForVisibility,
} from "@/domain/explanations";
import { createOptionalGeminiProviderFromEnv } from "@/server/providers/gemini-explanation-provider";
import { requireScope } from "@/server/permissions/policy";
import type { ServiceContext } from "./context";

/**
 * Generates and persists a read-only decision explanation from an authorised
 * structured ExplanationFactBundle. Never mutates inventory, transfers, or POs.
 */
export async function generateDecisionExplanation(
  ctx: ServiceContext,
  rawInput: unknown,
): Promise<ExplanationOutput & { explanationId: string; cached: boolean }> {
  const input = createExplanationRequestSchema.parse(rawInput);

  // Enforce recipient facility scope server-side (IMPLEMENTATION_CONTRACT.md §1.2)
  requireScope(ctx.actor, input.factBundle.recipientFacility.id);

  const redactedBundle = redactFactBundleForVisibility(input.factBundle, {
    isPlatformAdmin: ctx.actor.roles.includes("PLATFORM_ADMIN"),
    allowedFacilityIds: ctx.actor.facilityIds,
  });

  const optionalLlm =
    input.mode === "DETERMINISTIC_ONLY"
      ? null
      : createOptionalGeminiProviderFromEnv();

  const expectedHash = computeFactBundleHash(
    redactedBundle,
    optionalLlm?.modelId ?? null,
  );

  // Check cached DecisionExplanation for exact recommendation/transfer + factBundleHash
  if (redactedBundle.recommendationId || redactedBundle.transferId) {
    const existing = await ctx.db.decisionExplanation.findFirst({
      where: {
        ...(redactedBundle.recommendationId
          ? { recommendationId: redactedBundle.recommendationId }
          : {}),
        ...(redactedBundle.transferId
          ? { transferId: redactedBundle.transferId }
          : {}),
      },
      orderBy: { createdAt: "desc" },
    });

    const facts = existing?.facts as
      | { factBundleHash?: string; output?: ExplanationOutput }
      | undefined;
    if (existing && facts?.factBundleHash === expectedHash && facts.output) {
      return {
        ...facts.output,
        explanationId: existing.id,
        cached: true,
      };
    }
  }

  const orchestrator = new ExplanationOrchestrator(optionalLlm, ctx.clock);
  const result = await orchestrator.generate(redactedBundle, {
    mode: input.mode,
  });

  const saved = await ctx.db.decisionExplanation.create({
    data: {
      provider: result.explanation.modelId
        ? `${result.explanation.provider}:${result.explanation.modelId}`
        : result.explanation.provider,
      text: `${result.explanation.headline}\n\n${result.explanation.summary}`,
      facts: {
        factBundleHash: result.factBundleHash,
        explanationType: redactedBundle.explanationType,
        fallbackUsed: result.explanation.fallbackUsed,
        fallbackReason: result.explanation.fallbackReason,
        safetyViolations: [...result.safetyViolations],
        output: result.explanation,
      },
      recommendationId: redactedBundle.recommendationId,
      transferId: redactedBundle.transferId,
    },
  });

  if (result.safetyFallbackTriggered) {
    await ctx.db.auditEvent.create({
      data: {
        action: "EXPLANATION_SAFETY_FALLBACK",
        entityType: "DecisionExplanation",
        entityId: saved.id,
        reason: `LLM explanation rejected by safety verifier: ${result.safetyViolations.join(", ")}`,
        metadata: {
          factBundleHash: result.factBundleHash,
          violations: [...result.safetyViolations],
          explanationType: redactedBundle.explanationType,
        },
        requestId: ctx.requestId,
        actorUserId: ctx.actor.id,
        facilityId: redactedBundle.recipientFacility.id,
      },
    });
  }

  return {
    ...result.explanation,
    explanationId: saved.id,
    cached: false,
  };
}
