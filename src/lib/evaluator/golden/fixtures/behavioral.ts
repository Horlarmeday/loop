import { QUALITY_OVERALL_BANDS } from '../bands';
import type { GoldenTranscriptFixture } from '../types';

export const behavioralGoldenFixtures: readonly GoldenTranscriptFixture[] = [
  {
    id: 'behavioral-strong',
    topicId: 'behavioral',
    quality: 'strong',
    title:
      'Crisp STAR ownership, data-driven conflict resolution, and systemic prevention',
    rationale:
      'Strong senior behavioral response: clean STAR framing with clear personal ("I" not "we") ownership, resolves architectural conflict with a time-boxed spike and hard latency numbers, owns incident triage and blameless systemic safeguards.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.strong,
    expectedStrengthConceptIds: [
      'behavioral-framework-star',
      'conflict-resolution',
      'incident-ownership',
    ],
    expectedGapConceptIds: [],
    transcript: [
      {
        role: 'assistant',
        content:
          'Tell me about a time you disagreed strongly with a senior peer or staff engineer on an architectural decision under a tight deadline.',
      },
      {
        role: 'user',
        content:
          'Situation: Six weeks before our Q3 enterprise launch, a principal engineer on the platform team wanted to move our webhook delivery pipeline from synchronous HTTP workers onto a brand-new Kafka-based event mesh, whereas our service only processed ~400 webhooks/sec with a hard 4-week delivery window. Task: As the tech lead for integrations, I owned shipping reliable delivery with retry guarantees without slipping the enterprise contract date. Action: Rather than debating preferences in Slack, I wrote a 1-page RFC comparing failure modes, operational runbooks, and schedule risk. I ran a 2-day benchmark spike showing a Postgres SKIP LOCKED outbox queue hit 2,500 deliveries/sec at p99 < 80ms using infra our on-call team already monitored, while the Kafka mesh needed 3 weeks of schema-registry and dead-letter tooling we lacked. I explicitly outlined the inflection point—around 10k/sec sustained or multi-consumer fanout—where Kafka becomes worth the operational tax. Result: The principal engineer agreed to ship the Postgres outbox for Q3 and adopt the Kafka interface behind our publisher abstraction once volume crossed 5k/sec; we launched 3 days early with 99.98% delivery SLA and zero on-call pages in the first 90 days.',
      },
      {
        role: 'assistant',
        content:
          'What would you have done if the principal engineer had still insisted on Kafka after seeing your spike?',
      },
      {
        role: 'user',
        content:
          'I would have escalated cleanly to our engineering manager with both options, the 3-week slip risk, and a clear ask: either commit to the outbox or explicitly descope the enterprise contract date and staff two platform engineers for the Kafka runbooks. Once a decision is made with eyes open on the tradeoff, I disagree-and-commit fully and execute without sandbagging.',
      },
      {
        role: 'assistant',
        content:
          'Have you ever owned a major production incident where your own change or call caused the outage?',
      },
      {
        role: 'user',
        content:
          'Yes—earlier that year I shipped an unthrottled backfill job that saturated primary DB connections for 14 minutes during morning peak. I immediately called the Sev-1, killed the worker, reverted the feature flag within 4 minutes, and posted 10-minute status updates in the customer channel. In the blameless postmortem I chaired, instead of blaming "forgot a flag," I added a CI lint rule rejecting migrations/backfills without a configurable batch rate-limiter and separated backfill traffic onto a dedicated read-only replica pool with statement timeouts.',
      },
    ],
  },
  {
    id: 'behavioral-mediocre',
    topicId: 'behavioral',
    quality: 'mediocre',
    title:
      'Reasonable teamwork story but vague personal ownership and missing metrics',
    rationale:
      'Mediocre response: follows rough narrative structure and stays collaborative, but leans heavily on "we", omits concrete business/engineering metrics, and offers generic postmortem takeaways.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.mediocre,
    expectedStrengthConceptIds: [],
    expectedGapConceptIds: [],
    transcript: [
      {
        role: 'assistant',
        content:
          'Tell me about a time you disagreed strongly with a senior peer or staff engineer on an architectural decision under a tight deadline.',
      },
      {
        role: 'user',
        content:
          'Sure, on my last team we were rebuilding our notification service and a senior teammate wanted to introduce Kafka right away, while I thought a simpler queue or database approach would be faster to ship before our deadline. We had a couple of long meetings where both sides felt strongly. Eventually we talked through the pros and cons together and compromised by keeping the simpler approach for v1 and documenting Kafka as a future improvement. The launch went fine and everyone was happy with the result.',
      },
      {
        role: 'assistant',
        content:
          'What specifically did you do to move that disagreement to resolution, and what metrics showed the launch succeeded?',
      },
      {
        role: 'user',
        content:
          'I scheduled a follow-up call with him and our manager so everyone could share concerns openly, and I put together a quick doc listing the tasks for both approaches so the timeline difference was clearer. As for metrics, we hit our launch date and did not get major customer complaints afterward.',
      },
      {
        role: 'assistant',
        content:
          'Tell me about a production incident you handled where things went wrong.',
      },
      {
        role: 'user',
        content:
          'Once a deployment I worked on caused higher latency on an API endpoint. We noticed alerts firing, rolled back the deploy fairly quickly, and communicated in Slack. Afterward we held a postmortem and agreed to be more careful with load testing before releasing similar changes.',
      },
    ],
  },
  {
    id: 'behavioral-weak',
    topicId: 'behavioral',
    quality: 'weak',
    title:
      'Blame-shifting, no STAR structure, and defensive handling of failure',
    rationale:
      'Weak response: blames teammates and management, shows zero personal accountability, gives no concrete actions or results, and dismisses postmortems and cross-functional constraints.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.weak,
    expectedStrengthConceptIds: [],
    expectedGapConceptIds: [
      'behavioral-framework-star',
      'conflict-resolution',
      'incident-ownership',
    ],
    transcript: [
      {
        role: 'assistant',
        content:
          'Tell me about a time you disagreed strongly with a senior peer or staff engineer on an architectural decision under a tight deadline.',
      },
      {
        role: 'user',
        content:
          'Honestly, a lot of senior engineers over-engineer things just to pad their resumes. One guy on my old team kept pushing for Kafka when we clearly did not need it, and management never stepped in to stop him. I told him it was a bad idea in the architecture channel, and when he did not listen I just focused on my own tickets and let him own the delay.',
      },
      {
        role: 'assistant',
        content:
          'When that delay threatened the launch deadline, how did you work across the team or try to resolve the deadlock?',
      },
      {
        role: 'user',
        content:
          'I had already warned them in writing, so there was not much else for me to do. People only learn when their design misses a deadline.',
      },
      {
        role: 'assistant',
        content:
          'Tell me about a production incident where you were responsible for triage or recovery.',
      },
      {
        role: 'user',
        content:
          'We had an outage once because QA did not catch an edge case in staging. I fixed the bug when they finally reproduced it, and after that I told QA they needed better test coverage so engineers would not get paged unnecessarily.',
      },
    ],
  },
];
