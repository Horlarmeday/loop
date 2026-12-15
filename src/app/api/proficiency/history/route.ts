import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getConcept } from '@/lib/curriculum';
import {
  getConceptProficiencyHistory,
  getTopicProficiencyHistory,
  PROFICIENCY_EVENT_SOURCES,
  type ProficiencyEventSource,
  type ProficiencyHistoryFilter,
} from '@/lib/proficiency';
import { TOPIC_IDS } from '@/lib/session/labels';

export const runtime = 'nodejs';

function parseBooleanParam(
  raw: string | null,
  defaultValue: boolean,
  paramName: string,
): { ok: true; value: boolean } | { ok: false; error: string } {
  if (raw === null) return { ok: true, value: defaultValue };
  if (raw === 'true') return { ok: true, value: true };
  if (raw === 'false') return { ok: true, value: false };
  return {
    ok: false,
    error: `Invalid boolean value for '${paramName}': expected 'true' or 'false'`,
  };
}

function parseDateParam(
  raw: string | null,
  paramName: string,
): { ok: true; value: Date | undefined } | { ok: false; error: string } {
  if (raw === null) return { ok: true, value: undefined };
  if (!raw.trim()) {
    return {
      ok: false,
      error: `Invalid date value for '${paramName}'`,
    };
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return {
      ok: false,
      error: `Invalid ISO date for '${paramName}': ${raw}`,
    };
  }
  return { ok: true, value: date };
}

function parseSourcesParam(
  raw: string | null,
):
  | { ok: true; value: ProficiencyEventSource[] | undefined }
  | { ok: false; error: string } {
  if (raw === null) return { ok: true, value: undefined };
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return {
      ok: false,
      error: "Invalid 'sources' parameter: must name at least one source",
    };
  }
  const allowed = new Set<string>(PROFICIENCY_EVENT_SOURCES);
  const deduped: ProficiencyEventSource[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (!allowed.has(part)) {
      return {
        ok: false,
        error: `Invalid proficiency event source: ${part}`,
      };
    }
    if (!seen.has(part)) {
      seen.add(part);
      deduped.push(part as ProficiencyEventSource);
    }
  }
  return { ok: true, value: deduped };
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !user.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const rawConceptId = searchParams.get('conceptId');
    const rawTopicId = searchParams.get('topicId');
    const conceptId = rawConceptId?.trim() || null;
    const topicId = rawTopicId?.trim() || null;

    if ((conceptId && topicId) || (!conceptId && !topicId)) {
      return NextResponse.json(
        {
          error: 'Provide exactly one of conceptId or topicId query parameters',
        },
        { status: 400 },
      );
    }

    const includePracticeParsed = parseBooleanParam(
      searchParams.get('includePractice'),
      false,
      'includePractice',
    );
    if (!includePracticeParsed.ok) {
      return NextResponse.json(
        { error: includePracticeParsed.error },
        { status: 400 },
      );
    }

    const includePartialParsed = parseBooleanParam(
      searchParams.get('includePartial'),
      false,
      'includePartial',
    );
    if (!includePartialParsed.ok) {
      return NextResponse.json(
        { error: includePartialParsed.error },
        { status: 400 },
      );
    }

    const includeBaselineParsed = parseBooleanParam(
      searchParams.get('includeBaseline'),
      true,
      'includeBaseline',
    );
    if (!includeBaselineParsed.ok) {
      return NextResponse.json(
        { error: includeBaselineParsed.error },
        { status: 400 },
      );
    }

    const sourcesParsed = parseSourcesParam(searchParams.get('sources'));
    if (!sourcesParsed.ok) {
      return NextResponse.json({ error: sourcesParsed.error }, { status: 400 });
    }

    const sinceParsed = parseDateParam(searchParams.get('since'), 'since');
    if (!sinceParsed.ok) {
      return NextResponse.json({ error: sinceParsed.error }, { status: 400 });
    }

    const untilParsed = parseDateParam(searchParams.get('until'), 'until');
    if (!untilParsed.ok) {
      return NextResponse.json({ error: untilParsed.error }, { status: 400 });
    }

    if (
      sinceParsed.value &&
      untilParsed.value &&
      sinceParsed.value.getTime() > untilParsed.value.getTime()
    ) {
      return NextResponse.json(
        { error: "'since' must not be later than 'until'" },
        { status: 400 },
      );
    }

    const filter: ProficiencyHistoryFilter = {
      excludePractice: !includePracticeParsed.value,
      excludePartial: !includePartialParsed.value,
      excludeBaseline: !includeBaselineParsed.value,
      ...(sourcesParsed.value ? { sources: sourcesParsed.value } : {}),
      ...(sinceParsed.value ? { since: sinceParsed.value } : {}),
      ...(untilParsed.value ? { until: untilParsed.value } : {}),
    };

    if (topicId) {
      if (!(TOPIC_IDS as readonly string[]).includes(topicId)) {
        return NextResponse.json(
          { error: `Invalid topic id: ${topicId}` },
          { status: 400 },
        );
      }

      const history = await getTopicProficiencyHistory(
        user.id,
        topicId,
        filter,
      );
      return NextResponse.json({ kind: 'topic', history });
    }

    const concept = await getConcept(conceptId!);
    if (!concept) {
      return NextResponse.json(
        { error: `Concept '${conceptId}' not found` },
        { status: 404 },
      );
    }

    const history = await getConceptProficiencyHistory(
      user.id,
      conceptId!,
      filter,
    );
    return NextResponse.json({ kind: 'concept', history });
  } catch (error) {
    console.error('Failed to retrieve proficiency history', error);
    return NextResponse.json(
      { error: 'Failed to retrieve proficiency history' },
      { status: 500 },
    );
  }
}
