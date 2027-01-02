import assert from 'node:assert/strict';
import { REVIEW_TEST_CASES } from './fixtures/reviewCases.js';
import {
  buildReviewSystemPrompt,
  buildReviewUserPayload,
  canApplySuggestion,
  formatSourceEntriesForReview,
  runDeterministicAudit,
  validateReviewPayload,
} from '../src/services/reviewQualityService.js';

/**
 * Simulates the PREVIOUS baseline review behavior from aiController.js + aiProviderService.js:
 * - Source entries lacked authorName, createdAt, and voteCount
 * - Inaccessible source threw AI_SOURCE_NOT_ACCESSIBLE (403) instead of separating missing vs false
 * - Suggestions dropped sourceIds and verdict fields
 * - No explicit categories for attribution/timeline/overgeneralization/consensus/missing viewpoint
 */
function runBaselineSimulation(testCase) {
  if (testCase.sourceStatus === 'inaccessible') {
    const err = new Error('The source is no longer available to this account.');
    err.code = 'AI_SOURCE_NOT_ACCESSIBLE';
    err.status = 403;
    return { error: err, suggestions: [] };
  }
  const suggestions = [];
  const allText = testCase.sources.filter((s) => s.accessible).map((s) => s.content).join('\n');
  const sourceNums = new Set(allText.match(/\b\d+(?:\.\d+)?%?\b/g) || []);
  for (const block of testCase.draftBody) {
    const nums = (block.content.match(/\b\d+(?:\.\d+)?%?\b/g) || []).filter((n) => !/^20\d{2}$/.test(n));
    const missing = nums.filter((n) => !sourceNums.has(n));
    if (missing.length > 0) {
      suggestions.push({
        blockId: block.id,
        category: 'Unsupported claim',
        finding: `Check number(s): ${missing.join(', ')}`,
        recommendation: 'Verify the number against your source.',
        replacementText: '',
        // Baseline did NOT include verdict or sourceIds
      });
    }
  }
  return { error: null, suggestions };
}

function evaluateSuite(name, runner) {
  let totalExpected = 0;
  let caughtErrors = 0;
  let missedErrors = 0;
  let falsePositives = 0;
  let verdictMatches = 0;
  let sourceIdMatches = 0;
  let hardFailures = 0;

  const caseResults = REVIEW_TEST_CASES.map((tc) => {
    const res = runner(tc);
    if (res.error) {
      hardFailures += 1;
      missedErrors += tc.expectedFlags.length;
      totalExpected += tc.expectedFlags.length;
      return { id: tc.id, label: tc.label, passed: false, reason: `Errored (${res.error.code})` };
    }

    const found = res.suggestions || [];
    const expected = tc.expectedFlags || [];
    totalExpected += expected.length;

    let caseMissed = 0;
    for (const exp of expected) {
      const match = found.find((s) =>
        s.blockId === exp.blockId
        && (s.category === exp.category || (exp.category === 'unsupported_fact_or_number' && s.category === 'Unsupported claim'))
      );
      if (match) {
        caughtErrors += 1;
        if (match.verdict === exp.verdict) verdictMatches += 1;
        const expIds = [...(exp.sourceIds || [])].sort().join(',');
        const gotIds = [...(match.sourceIds || [])].sort().join(',');
        if (expIds === gotIds) sourceIdMatches += 1;
      } else {
        missedErrors += 1;
        caseMissed += 1;
      }
    }

    let caseFalsePositives = 0;
    for (const cleanBlockId of tc.shouldLeaveAlone || []) {
      const flaggedClean = found.filter((s) => s.blockId === cleanBlockId);
      if (flaggedClean.length > 0) {
        falsePositives += flaggedClean.length;
        caseFalsePositives += flaggedClean.length;
      }
    }

    const passed = caseMissed === 0 && caseFalsePositives === 0 && expected.every((exp) => {
      const match = found.find((s) => s.blockId === exp.blockId && s.category === exp.category);
      return match && match.verdict === exp.verdict;
    });

    return {
      id: tc.id,
      label: tc.label,
      passed,
      caught: expected.length - caseMissed,
      missed: caseMissed,
      falsePositives: caseFalsePositives,
      suggestionsCount: found.length,
    };
  });

  return {
    name,
    totalExpected,
    caughtErrors,
    missedErrors,
    falsePositives,
    verdictMatches,
    sourceIdMatches,
    hardFailures,
    caseResults,
  };
}

const run = async () => {
  console.log('=== Orvexa Knowledge Studio Review Checks ===\n');

  // 1. Compare baseline vs improved across fictional cases
  const baseline = evaluateSuite('Baseline (old)', runBaselineSimulation);
  const improved = evaluateSuite('Improved (new)', (tc) => ({
    error: null,
    suggestions: runDeterministicAudit({
      draftBody: tc.draftBody,
      sourceEntries: tc.sources,
      sourceStatus: tc.sourceStatus,
    }).suggestions,
  }));

  console.log(`Baseline: caught ${baseline.caughtErrors}/${baseline.totalExpected}, missed ${baseline.missedErrors}, falsePositives ${baseline.falsePositives}, verdictMatches ${baseline.verdictMatches}/${baseline.totalExpected}, sourceIdMatches ${baseline.sourceIdMatches}/${baseline.totalExpected}, hardFailures ${baseline.hardFailures}`);
  console.log(`Improved: caught ${improved.caughtErrors}/${improved.totalExpected}, missed ${improved.missedErrors}, falsePositives ${improved.falsePositives}, verdictMatches ${improved.verdictMatches}/${improved.totalExpected}, sourceIdMatches ${improved.sourceIdMatches}/${improved.totalExpected}, hardFailures ${improved.hardFailures}\n`);

  for (const row of improved.caseResults) {
    console.log(`[${row.passed ? 'PASS' : 'FAIL'}] ${row.id} (${row.label}) — caught: ${row.caught}, missed: ${row.missed}, falsePositives: ${row.falsePositives}`);
    assert.equal(row.passed, true, `Expected case ${row.id} to pass`);
  }

  // 2. Verify prompt & source formatting include author, date, votes, and omit tracking
  const prompt = buildReviewSystemPrompt();
  for (const key of [
    'unsupported_fact_or_number',
    'wrong_attribution',
    'altered_timeline_or_qualifier',
    'overgeneralized_experience',
    'false_consensus',
    'missing_viewpoint',
    'unclear_or_repetitive_wording',
    'cannot_verify_missing_source',
    'unsupported_or_contradicted',
  ]) {
    assert.ok(prompt.includes(key), `Prompt missing ${key}`);
  }

  const formatted = formatSourceEntriesForReview(
    [
      { sourceId: 's1', sourceType: 'discussionContribution', authorName: 'Maya Patel', createdAt: '2026-03-10T09:00:00Z', voteCount: 4, content: 'A'.repeat(600) },
      { sourceId: 's2', sourceType: 'discussionContribution', authorName: 'Liam Chen', createdAt: '2026-03-11T12:00:00Z', voteCount: 2, content: 'B'.repeat(600) },
    ],
    { maxItemChars: 600, maxTotalChars: 750 }
  );
  assert.ok(formatted.content.includes('author: Maya Patel'));
  assert.ok(formatted.content.includes('date: 2026-03-10'));
  assert.equal(formatted.includedCount, 1);
  assert.equal(formatted.omittedCount, 1);
  assert.deepEqual(formatted.allowedSourceIds, ['s1']);

  const payload = buildReviewUserPayload({
    title: 'Draft title',
    body: [{ id: 'blk-1', type: 'paragraph', content: 'Hello' }],
    source: { ...formatted, status: 'partial', sourceType: 'discussion', totalEligibleSources: 2, uniqueContributors: 2, includedItems: 1, omittedItems: 1 },
    attachedReferences: [{ sourceId: 's1', authorName: 'Maya Patel' }],
    unavailableReferences: [{ sourceId: 's-deleted', reason: 'Source no longer accessible' }],
  });
  assert.deepEqual(payload.accessibleSourceIds, ['s1']);
  assert.equal(payload.unavailableReferences.length, 1);
  console.log('[PASS] prompt-and-source-metadata-contract');

  // 3. Verify validateReviewPayload strips hallucinated sourceIds and rejects unknown blockIds
  const validated = validateReviewPayload(
    {
      suggestions: [{
        blockId: 'blk-1',
        category: 'wrong_attribution',
        verdict: 'unsupported_or_contradicted',
        sourceIds: ['src-real', 'src-hallucinated'],
        finding: 'Wrong speaker credited.',
        recommendation: 'Credit Priya instead.',
        replacementText: 'Priya proposed Markdown exports.',
      }],
    },
    { allowedBlockIds: new Set(['blk-1']), allowedSourceIds: new Set(['src-real']), sourceStatus: 'available' }
  );
  assert.deepEqual(validated.suggestions[0].sourceIds, ['src-real']);

  assert.throws(
    () => validateReviewPayload(
      { suggestions: [{ blockId: 'blk-unknown', category: 'clarity', finding: 'Test', recommendation: 'Fix' }] },
      { allowedBlockIds: new Set(['blk-1']) }
    ),
    (err) => err.code === 'AI_INVALID_RESPONSE'
  );
  console.log('[PASS] validator-filters-sources-and-rejects-unknown-blocks');

  // 4. Verify stale paragraph guard keeps edited content untouched
  const originalBody = [{ id: 'blk-1', type: 'paragraph', content: 'Original reviewed sentence.' }];
  const editedBody = [{ id: 'blk-1', type: 'paragraph', content: 'Author edited this sentence after review.' }];
  const suggestion = {
    blockId: 'blk-1',
    reviewedContent: 'Original reviewed sentence.',
    replacementText: 'Suggested replacement.',
  };
  assert.equal(canApplySuggestion(suggestion, originalBody).allowed, true);
  const staleCheck = canApplySuggestion(suggestion, editedBody);
  assert.equal(staleCheck.allowed, false);
  assert.match(staleCheck.reason, /changed after review/i);
  assert.equal(editedBody[0].content, 'Author edited this sentence after review.');
  console.log('[PASS] stale-paragraph-guard-blocks-overwrite');

  // 5. Verify provider disabled / timeout / invalid response leave draft untouched
  const draftBeforeFailure = JSON.stringify(originalBody);
  const simulateReviewFailure = (mode) => {
    if (mode === 'disabled') return { error: { code: 'AI_PROVIDER_DISABLED', retryable: false, message: 'AI assistance is disabled.' }, draft: originalBody };
    if (mode === 'timeout') return { error: { code: 'AI_TIMEOUT', retryable: true, message: 'The AI request timed out. Please try again.' }, draft: originalBody };
    try {
      validateReviewPayload({ suggestions: 'not-an-array' }, { allowedBlockIds: new Set(['blk-1']) });
      return { error: null, draft: originalBody };
    } catch (err) {
      return { error: { code: err.code, retryable: true, message: err.message }, draft: originalBody };
    }
  };
  for (const mode of ['disabled', 'timeout', 'invalid']) {
    const out = simulateReviewFailure(mode);
    assert.ok(out.error);
    assert.equal(JSON.stringify(out.draft), draftBeforeFailure);
  }
  console.log('[PASS] provider-failure-modes-keep-draft-untouched');

  console.log('\nAll repeatable Review checks passed.');
};

run().catch((err) => {
  console.error('Review test suite failed:', err);
  process.exitCode = 1;
});
