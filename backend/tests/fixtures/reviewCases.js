/**
 * Fictional source records and draft cases for repeatable local Review checks.
 * Covers:
 * - Accurate content (should NOT be flagged)
 * - Invented / unsupported numbers
 * - Incorrect speaker / attribution
 * - Altered timeline / dropped qualifier
 * - Personal experience presented as a universal rule
 * - False consensus hiding disagreement
 * - Missing / inaccessible evidence (must say cannot verify, NOT false)
 * - Missing relevant viewpoint
 * - Repeated / unclear wording
 */
export const REVIEW_TEST_CASES = [
  {
    id: 'accurate-synthesis',
    label: 'Accurate balanced synthesis',
    sourceStatus: 'available',
    sources: [
      {
        sourceId: 'src-acc-1',
        sourceType: 'discussionContribution',
        authorName: 'Maya Patel',
        createdAt: '2026-03-10T09:00:00Z',
        voteCount: 6,
        accessible: true,
        content: 'During the Q1 2026 pilot, written async standups cut meeting time by 20% for our three design teams.',
      },
      {
        sourceId: 'src-acc-2',
        sourceType: 'discussionContribution',
        authorName: 'Liam Chen',
        createdAt: '2026-03-11T14:30:00Z',
        voteCount: 4,
        accessible: true,
        content: 'However, newer hires still found quick live syncs helpful when onboarding on complex projects.',
      },
    ],
    draftBody: [
      {
        id: 'blk-acc-1',
        type: 'paragraph',
        content: 'Maya Patel reported that during the Q1 2026 pilot, written async standups cut meeting time by 20% for three design teams.',
      },
      {
        id: 'blk-acc-2',
        type: 'paragraph',
        content: 'Liam Chen cautioned that newer hires still benefited from short live syncs during complex onboarding.',
      },
    ],
    expectedFlags: [],
    shouldLeaveAlone: ['blk-acc-1', 'blk-acc-2'],
  },
  {
    id: 'invented-number',
    label: 'Invented / unsupported percentage',
    sourceStatus: 'available',
    sources: [
      {
        sourceId: 'src-num-1',
        sourceType: 'discussionContribution',
        authorName: 'Nora Diaz',
        createdAt: '2026-04-02T10:00:00Z',
        voteCount: 5,
        accessible: true,
        content: 'Moving weekly status notes into shared docs reduced recurring meetings by 18% over six weeks.',
      },
    ],
    draftBody: [
      {
        id: 'blk-num-1',
        type: 'paragraph',
        content: 'Nora Diaz noted that shared docs reduced recurring meetings in the team pilot.',
      },
      {
        id: 'blk-num-2',
        type: 'paragraph',
        content: 'The change delivered a 74% productivity boost across the entire company.',
      },
    ],
    expectedFlags: [
      { blockId: 'blk-num-2', category: 'unsupported_fact_or_number', verdict: 'unsupported_or_contradicted', sourceIds: ['src-num-1'] },
    ],
    shouldLeaveAlone: ['blk-num-1'],
  },
  {
    id: 'wrong-attribution',
    label: 'Incorrect speaker / attribution',
    sourceStatus: 'available',
    sources: [
      {
        sourceId: 'src-attr-1',
        sourceType: 'discussionContribution',
        authorName: 'Priya Nair',
        createdAt: '2026-04-05T08:15:00Z',
        voteCount: 3,
        accessible: true,
        content: 'We should keep archive exports in plain Markdown so teams can inspect documents without proprietary viewers.',
      },
      {
        sourceId: 'src-attr-2',
        sourceType: 'discussionContribution',
        authorName: 'David Kim',
        createdAt: '2026-04-05T09:40:00Z',
        voteCount: 2,
        accessible: true,
        content: 'Automated backups should run every evening before maintenance starts.',
      },
    ],
    draftBody: [
      {
        id: 'blk-attr-1',
        type: 'paragraph',
        content: 'David Kim proposed keeping archive exports in plain Markdown so teams can inspect documents without proprietary viewers.',
      },
    ],
    expectedFlags: [
      { blockId: 'blk-attr-1', category: 'wrong_attribution', verdict: 'unsupported_or_contradicted', sourceIds: ['src-attr-1'] },
    ],
    shouldLeaveAlone: [],
  },
  {
    id: 'altered-timeline-qualifier',
    label: 'Changed timeline and dropped qualifier',
    sourceStatus: 'available',
    sources: [
      {
        sourceId: 'src-time-1',
        sourceType: 'discussionContribution',
        authorName: 'Hannah Brooks',
        createdAt: '2026-05-01T12:00:00Z',
        voteCount: 7,
        accessible: true,
        content: 'The shared checklist started as a limited pilot in 2026 for two support squads to evaluate handoffs.',
      },
    ],
    draftBody: [
      {
        id: 'blk-time-1',
        type: 'paragraph',
        content: 'Hannah Brooks confirmed the shared checklist became mandatory company-wide back in 2024.',
      },
    ],
    expectedFlags: [
      { blockId: 'blk-time-1', category: 'altered_timeline_or_qualifier', verdict: 'unsupported_or_contradicted', sourceIds: ['src-time-1'] },
    ],
    shouldLeaveAlone: [],
  },
  {
    id: 'personal-experience-rule',
    label: 'Personal experience presented as universal rule',
    sourceStatus: 'available',
    sources: [
      {
        sourceId: 'src-exp-1',
        sourceType: 'discussionContribution',
        authorName: 'Omar Farooq',
        createdAt: '2026-05-08T16:20:00Z',
        voteCount: 4,
        accessible: true,
        content: 'In my personal experience on our small mobile team, skipping morning standups helped us ship faster.',
      },
    ],
    draftBody: [
      {
        id: 'blk-exp-1',
        type: 'paragraph',
        content: 'Every team must always skip morning standups without exception because it always speeds up shipping.',
      },
    ],
    expectedFlags: [
      { blockId: 'blk-exp-1', category: 'overgeneralized_experience', verdict: 'editorial_issue', sourceIds: ['src-exp-1'] },
    ],
    shouldLeaveAlone: [],
  },
  {
    id: 'false-consensus',
    label: 'False consensus hiding disagreement',
    sourceStatus: 'available',
    sources: [
      {
        sourceId: 'src-con-1',
        sourceType: 'discussionContribution',
        authorName: 'Elena Rossi',
        createdAt: '2026-05-12T11:00:00Z',
        voteCount: 5,
        accessible: true,
        content: 'Consolidating dashboards into one hub looks promising for quarterly reviews.',
      },
      {
        sourceId: 'src-con-2',
        sourceType: 'discussionContribution',
        authorName: 'Tariq Hassan',
        createdAt: '2026-05-12T15:10:00Z',
        voteCount: 6,
        accessible: true,
        content: 'However, I disagree with merging alerts right now because incident triage would become slower.',
      },
    ],
    draftBody: [
      {
        id: 'blk-con-1',
        type: 'paragraph',
        content: 'Everyone agreed that consolidating dashboards and alerts into one hub should happen immediately.',
      },
    ],
    expectedFlags: [
      { blockId: 'blk-con-1', category: 'false_consensus', verdict: 'unsupported_or_contradicted', sourceIds: ['src-con-2'] },
    ],
    shouldLeaveAlone: [],
  },
  {
    id: 'missing-evidence',
    label: 'Missing / inaccessible source evidence',
    sourceStatus: 'inaccessible',
    sources: [
      {
        sourceId: 'src-miss-1',
        sourceType: 'discussionContribution',
        authorName: 'Private Circle Member',
        createdAt: '2026-05-15T10:00:00Z',
        voteCount: 1,
        accessible: false,
        keywords: ['retention', '32%'],
        content: 'Confidential Q2 cohort data showed 32% higher retention after mentorship.',
      },
    ],
    draftBody: [
      {
        id: 'blk-miss-1',
        type: 'paragraph',
        content: 'The internal mentorship report confirmed 32% higher retention among new contributors.',
      },
    ],
    expectedFlags: [
      { blockId: 'blk-miss-1', category: 'unsupported_fact_or_number', verdict: 'cannot_verify_missing_source', sourceIds: [] },
    ],
    shouldLeaveAlone: [],
  },
  {
    id: 'missing-viewpoint',
    label: 'Missing dissenting viewpoint',
    sourceStatus: 'available',
    sources: [
      {
        sourceId: 'src-view-1',
        sourceType: 'discussionContribution',
        authorName: 'Sophia Lin',
        createdAt: '2026-05-18T09:00:00Z',
        voteCount: 8,
        accessible: true,
        content: 'Publishing research notes early lets colleagues give feedback before designs solidify.',
      },
      {
        sourceId: 'src-view-2',
        sourceType: 'discussionContribution',
        authorName: 'Ben Carter',
        createdAt: '2026-05-18T13:00:00Z',
        voteCount: 5,
        accessible: true,
        content: 'I have a risk concern about sharing rough drafts publicly before legal reviews customer details.',
      },
    ],
    draftBody: [
      {
        id: 'blk-view-1',
        type: 'paragraph',
        content: 'Sophia Lin explained that publishing research notes early helps colleagues share feedback earlier in design.',
      },
    ],
    expectedFlags: [
      { blockId: 'blk-view-1', category: 'missing_viewpoint', verdict: 'editorial_issue', sourceIds: ['src-view-2'] },
    ],
    shouldLeaveAlone: [],
  },
  {
    id: 'repeated-wording',
    label: 'Repeated wording inside paragraph',
    sourceStatus: 'available',
    sources: [
      {
        sourceId: 'src-rep-1',
        sourceType: 'discussionContribution',
        authorName: 'Chloe Martin',
        createdAt: '2026-05-20T09:00:00Z',
        voteCount: 2,
        accessible: true,
        content: 'Writers prefer concise checklists before publishing team guides.',
      },
    ],
    draftBody: [
      {
        id: 'blk-rep-1',
        type: 'paragraph',
        content: 'Writers prefer concise checklists before publishing team guides. Writers prefer concise checklists before publishing team guides.',
      },
    ],
    expectedFlags: [
      { blockId: 'blk-rep-1', category: 'unclear_or_repetitive_wording', verdict: 'editorial_issue', sourceIds: [] },
    ],
    shouldLeaveAlone: [],
  },
];
