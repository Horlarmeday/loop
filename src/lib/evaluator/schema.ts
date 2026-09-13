import { z } from 'zod';
import type {
  ReportData,
  ReportGap,
  ReportStrength,
  SanitizeReportResult,
} from './types';

export const gapSeveritySchema = z.enum(['low', 'medium', 'high']);

export const dimensionsSchema = z.object({
  correctness: z.number().int().min(1).max(10),
  depth: z.number().int().min(1).max(10),
  tradeoffs: z.number().int().min(1).max(10),
  communication: z.number().int().min(1).max(10),
});

/**
 * Creates a dynamic Zod schema for a single strength entry, bound to in-scope concept IDs.
 */
export function createStrengthSchema<T extends readonly [string, ...string[]]>(
  conceptIds: T,
) {
  return z.object({
    conceptId: z.enum(conceptIds),
    note: z.string().trim().min(1, 'Note cannot be empty'),
  });
}

/**
 * Creates a dynamic Zod schema for a single gap entry, bound to in-scope concept IDs.
 */
export function createGapSchema<T extends readonly [string, ...string[]]>(
  conceptIds: T,
) {
  return z.object({
    conceptId: z.enum(conceptIds),
    severity: gapSeveritySchema,
    note: z.string().trim().min(1, 'Note cannot be empty'),
  });
}

/**
 * Constructs a strict Zod ReportSchema dynamically scoped to the concept IDs
 * valid for a given session.
 *
 * ! ADR-0003: conceptId is constrained to a dynamic z.enum over session-scoped
 * ! concepts, not a bare string. Hallucinated concept IDs fail schema validation.
 */
export function createReportSchema(conceptIds: readonly string[]) {
  if (!conceptIds || conceptIds.length === 0) {
    throw new Error(
      'createReportSchema requires at least one in-scope conceptId',
    );
  }

  const enumTuple = conceptIds as unknown as [string, ...string[]];

  return z.object({
    dimensions: dimensionsSchema,
    strengths: z.array(createStrengthSchema(enumTuple)).max(5),
    gaps: z.array(createGapSchema(enumTuple)),
    modelAnswer: z.string().trim().min(1, 'Model answer cannot be empty'),
    overall: z.number().int().min(1).max(10),
  });
}

/**
 * Extracts and parses JSON from model output, handling optional markdown fences
 * (```json ... ```) or conversational preamble/postscript.
 */
export function parseRawReportJson(text: string): unknown {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const content = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstBrace = content.indexOf('{');
  const lastBrace = content.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(content.slice(firstBrace, lastBrace + 1));
  }

  return JSON.parse(content);
}

const baseReportSchema = z.object({
  dimensions: dimensionsSchema,
  strengths: z
    .array(
      z.object({
        conceptId: z.string().trim().min(1),
        note: z.string().trim().min(1),
      }),
    )
    .default([]),
  gaps: z
    .array(
      z.object({
        conceptId: z.string().trim().min(1),
        severity: gapSeveritySchema,
        note: z.string().trim().min(1),
      }),
    )
    .default([]),
  modelAnswer: z.string().trim().min(1),
  overall: z.number().int().min(1).max(10),
});

/**
 * Validates core report structure (dimensions, overall, modelAnswer) and sanitizes
 * concept entries by dropping and logging any hallucinated concept IDs.
 * Caps strengths at 5.
 *
 * ! ADR-0003: Any gap or strength that still fails to match a real concept
 * ! after the retry loop is dropped and logged rather than written to Postgres.
 */
export function sanitizeReport(
  data: unknown,
  conceptIds: readonly string[],
): SanitizeReportResult {
  const parsed = baseReportSchema.parse(data);
  const validSet = new Set(conceptIds);

  const validStrengths: ReportStrength[] = [];
  const droppedStrengths: ReportStrength[] = [];

  for (const strength of parsed.strengths) {
    if (validSet.has(strength.conceptId)) {
      if (validStrengths.length < 5) {
        validStrengths.push(strength);
      } else {
        droppedStrengths.push(strength);
        console.warn(
          `[Evaluator] Dropping excess strength beyond cap of 5: "${strength.conceptId}" (note: "${strength.note}")`,
        );
      }
    } else {
      droppedStrengths.push(strength);
      console.warn(
        `[Evaluator] Dropping hallucinated conceptId in strengths: "${strength.conceptId}" (note: "${strength.note}")`,
      );
    }
  }

  const validGaps: ReportGap[] = [];
  const droppedGaps: ReportGap[] = [];

  for (const gap of parsed.gaps) {
    if (validSet.has(gap.conceptId)) {
      validGaps.push(gap);
    } else {
      droppedGaps.push(gap);
      console.warn(
        `[Evaluator] Dropping hallucinated conceptId in gaps: "${gap.conceptId}" (severity: ${gap.severity}, note: "${gap.note}")`,
      );
    }
  }

  const report: ReportData = {
    dimensions: parsed.dimensions,
    strengths: validStrengths,
    gaps: validGaps,
    modelAnswer: parsed.modelAnswer,
    overall: parsed.overall,
  };

  return {
    report,
    droppedStrengths,
    droppedGaps,
  };
}
