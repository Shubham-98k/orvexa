export const getChildContributions = (contributions, parentId) => contributions.filter((contribution) => {
  const contributionParentId = contribution.parentContributionId?.id ?? contribution.parentContributionId;
  return contributionParentId != null && String(contributionParentId) === String(parentId);
});

export const canReplyToContribution = (contribution) => contribution?.status === 'active';

export const getActiveContributionCounts = (contributions) => {
  const active = contributions.filter((contribution) => contribution.status === 'active');
  const authorIds = new Set(
    active
      .map((contribution) => contribution.authorId?.id ?? contribution.authorId)
      .filter((authorId) => authorId != null)
      .map(String)
  );

  return {
    contributionCount: active.length,
    contributorCount: authorIds.size,
  };
};
