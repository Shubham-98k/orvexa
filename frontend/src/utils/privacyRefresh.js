/**
 * Build an id -> isFollowing lookup from a list of user objects.
 */
export function buildFollowingMap(users = []) {
  const map = {};
  for (const person of users) {
    if (person?.id) {
      map[person.id] = Boolean(person.isFollowing);
    }
  }
  return map;
}

/**
 * Redact restricted profile fields locally when unfollowing so private details
 * are never left visible while a refresh is pending or if it fails.
 */
export function redactProfileOnUnfollow(profile) {
  if (!profile) return profile;
  return { ...profile, headline: null, bio: null, interests: null };
}

/**
 * Create a sequence-guarded async runner so stale responses cannot overwrite
 * newer state updates.
 */
export function createLatestRequestRunner() {
  let latestSeq = 0;
  return {
    nextSeq() {
      latestSeq += 1;
      return latestSeq;
    },
    isLatest(seq) {
      return seq === latestSeq;
    },
  };
}
