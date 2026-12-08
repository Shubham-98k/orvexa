import assert from 'node:assert/strict';
import { runZeroCostAnalysis } from '../src/services/analysisPipelineService.js';
import {
  AIServiceError,
  checkAIAvailability,
  parseGeminiJsonResponse,
} from '../src/services/aiProviderService.js';

const runTests = async () => {
  const analysis = await runZeroCostAnalysis({
    snapshot: {
      id: '00000000-0000-4000-8000-000000000001',
      sourceType: 'discussion',
      sourceId: '00000000-0000-4000-8000-000000000002',
      totalEligibleSources: 2,
      uniqueContributors: 2,
    },
    rawItems: [
      {
        sourceId: '00000000-0000-4000-8000-000000000003',
        authorName: 'Alex',
        fullBody: 'Async teams share written updates and document their decisions.',
        voteCount: 2,
      },
      {
        sourceId: '00000000-0000-4000-8000-000000000004',
        authorName: 'Sam',
        fullBody: 'Clear documentation helps distributed teams coordinate their work.',
        voteCount: 1,
      },
    ],
  });
  assert.equal(analysis.snapshotId, '00000000-0000-4000-8000-000000000001');
  assert.equal(analysis.stats.totalAnalyzed, 2);
  assert.equal(analysis.stats.uniqueContributors, 2);
  assert.equal(analysis.stats.sampledCount, 2);
  assert.ok(analysis.themes.length > 0);
  assert.deepEqual(analysis.suggestedOutline, []);

  const oldAIEnabled = process.env.AI_ENABLED;
  process.env.AI_ENABLED = 'false';
  try {
    const availability = await checkAIAvailability('00000000-0000-4000-8000-000000000005');
    assert.equal(availability.available, false);
    assert.equal(availability.code, 'AI_PROVIDER_DISABLED');
  } finally {
    if (oldAIEnabled === undefined) delete process.env.AI_ENABLED;
    else process.env.AI_ENABLED = oldAIEnabled;
  }

  const parsed = parseGeminiJsonResponse({
    candidates: [{
      finishReason: 'STOP',
      content: { parts: [{ text: JSON.stringify({ sections: [
        { heading: 'Evidence', notes: 'Separate evidence from interpretation.' },
        { heading: 'Perspectives', notes: 'Represent the sources faithfully.' },
        { heading: 'Implications', notes: 'Use only supported conclusions.' },
      ] }) }] },
    }],
  });
  assert.equal(parsed.sections.length, 3);
  assert.throws(
    () => parseGeminiJsonResponse({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not json' }] } }],
    }),
    (error) => error instanceof AIServiceError && error.code === 'AI_INVALID_RESPONSE'
  );
  assert.throws(
    () => parseGeminiJsonResponse({
      candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: '{}' }] } }],
    }),
    (error) => error instanceof AIServiceError && error.code === 'AI_RESPONSE_BLOCKED'
  );

  console.log('SQL-backed Knowledge analysis and AI validation checks passed.');
};

runTests().catch((error) => {
  console.error('Test failed:', error);
  process.exitCode = 1;
});
