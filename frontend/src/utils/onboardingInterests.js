export const DEFAULT_ONBOARDING_TOPICS = [
  'React',
  'Design',
  'AI & Future',
  'JavaScript',
  'Backend Systems',
  'TypeScript',
  'Product',
  'Data Engineering',
  'Open Source',
  'DevOps',
  'Writing',
  'Career Growth',
];

/**
 * Normalize, trim, and deduplicate topic labels case-insensitively.
 */
export function normalizeSelectedTopics(topics = []) {
  const unique = [];
  const seen = new Set();
  for (const item of topics) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(trimmed);
    }
  }
  return unique;
}

/**
 * Toggle a topic in the selected list (case-insensitive).
 */
export function toggleTopicSelection(selected = [], topic) {
  const clean = typeof topic === 'string' ? topic.trim() : '';
  if (!clean) return selected;
  const key = clean.toLowerCase();
  const exists = selected.some((item) => item.trim().toLowerCase() === key);
  if (exists) {
    return selected.filter((item) => item.trim().toLowerCase() !== key);
  }
  return [...selected, clean];
}

/**
 * Save selected onboarding topics via PATCH /users/me.
 * - If no topics are selected, skips the API call so we never send {"interests": []}.
 * - Requires the server response to include a confirmed `interests` array.
 */
export async function saveOnboardingInterests({ selectedTopics = [], patchUserFn }) {
  const cleaned = normalizeSelectedTopics(selectedTopics);
  if (cleaned.length === 0) {
    return { skipped: true, savedInterests: null };
  }

  const response = await patchUserFn({ interests: cleaned });
  if (!Array.isArray(response?.interests)) {
    throw new Error('Could not confirm saved interests from server. Please retry or skip.');
  }

  return { skipped: false, savedInterests: response.interests };
}
