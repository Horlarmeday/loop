import { ConceptDefinition, TopicDefinition } from '../types';

export const behavioralTopic: TopicDefinition = {
  id: 'behavioral',
  title: 'Behavioral & Leadership',
};

export const behavioralConcepts: ConceptDefinition[] = [
  {
    id: 'behavioral-framework-star',
    topicId: 'behavioral',
    title: 'The STAR Method & Behavioral Framing',
    summary:
      'Structuring behavioral interview answers concisely using Situation, Task, Action, and Result: emphasizing personal ownership, calibrating action detail relative to context, and quantifying business impact with concrete metrics.',
    dependsOn: [],
    interviewW: 1.2,
  },
  {
    id: 'conflict-resolution',
    topicId: 'behavioral',
    title: 'Technical Conflict & Disagree-and-Commit',
    summary:
      'Navigating contentious architectural disagreements and divergent technical opinions by depersonalizing discussions, leveraging benchmarks and proof-of-concept prototypes, and driving constructive disagree-and-commit consensus.',
    dependsOn: ['behavioral-framework-star'],
    interviewW: 1.1,
  },
  {
    id: 'incident-ownership',
    topicId: 'behavioral',
    title: 'Production Incident Ownership & Postmortems',
    summary:
      'Demonstrating operational leadership during critical production outages: triage prioritization, transparent stakeholder communications, and facilitating blameless postmortems that produce systemic preventive safeguards.',
    dependsOn: ['behavioral-framework-star'],
    interviewW: 1.1,
  },
  {
    id: 'mentorship-growth',
    topicId: 'behavioral',
    title: 'Engineering Mentorship & Talent Development',
    summary:
      'Scaling team capability through targeted 1:1 coaching, delegating high-leverage stretch assignments, delivering constructive code review guidance, and fostering a high-trust psychological safety environment.',
    dependsOn: ['behavioral-framework-star'],
    interviewW: 1.0,
  },
  {
    id: 'cross-functional-alignment',
    topicId: 'behavioral',
    title: 'Cross-Functional Collaboration & Product Alignment',
    summary:
      'Partnering effectively across product management, design, and executive stakeholders: translating technical constraints into commercial trade-offs, managing scope creep, and shaping pragmatic release milestones.',
    dependsOn: ['behavioral-framework-star'],
    interviewW: 1.0,
  },
  {
    id: 'driving-ambiguous-initiatives',
    topicId: 'behavioral',
    title: 'Driving Ambiguous Projects End-to-End',
    summary:
      'Taking complex, underspecified technical initiatives from inception to delivery: defining problem boundaries, discovering hidden constraints, establishing incremental milestones, and maintaining delivery cadence.',
    dependsOn: ['cross-functional-alignment'],
    interviewW: 1.2,
  },
  {
    id: 'managing-technical-debt',
    topicId: 'behavioral',
    title: 'Pragmatic Technical Debt Strategy',
    summary:
      'Balancing near-term feature velocity against long-term maintainability: categorizing architectural debt, quantifying engineering drag and reliability risks, and successfully securing organizational buy-in for refactoring investments.',
    dependsOn: ['cross-functional-alignment'],
    interviewW: 1.0,
  },
  {
    id: 'influencing-without-authority',
    topicId: 'behavioral',
    title: 'Influencing Without Authority',
    summary:
      'Championing engineering standards and driving multi-team adoption without direct management authority: authoring compelling RFCs, aligning stakeholders through informal coalitions, and demonstrating value via pilot implementations.',
    dependsOn: ['conflict-resolution'],
    interviewW: 1.1,
  },
  {
    id: 'owning-failure-pivots',
    topicId: 'behavioral',
    title: 'Owning Failure & Strategic Pivots',
    summary:
      'Reflecting on past project failures and faulty architectural assumptions with objective accountability: identifying miscalculations early, executing course corrections, and turning costly missteps into institutional learnings.',
    dependsOn: ['incident-ownership'],
    interviewW: 1.0,
  },
  {
    id: 'high-bar-code-review',
    topicId: 'behavioral',
    title: 'Code Review Rigor & Architecture RFCs',
    summary:
      'Elevating engineering bar across teams through constructive PR feedback: distinguishing blocking correctness issues from stylistic preferences, establishing RFC review processes, and automating repetitive checks.',
    dependsOn: ['mentorship-growth'],
    interviewW: 0.9,
  },
];
