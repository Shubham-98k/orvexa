export const migratedReplyContributionJoinSql = (replyAlias, contributionAlias) => `
  LEFT JOIN discussion_contributions ${contributionAlias}
    ON ${contributionAlias}.id = ${replyAlias}.migrated_to_contribution_id`;

export const migratedReplyIsInactiveSql = (replyAlias, contributionAlias) => `
  (${replyAlias}.migrated_to_contribution_id IS NOT NULL
   AND ${contributionAlias}.status IS DISTINCT FROM 'active')`;

export const migratedReplyIsAvailableSql = (replyAlias, contributionAlias) => `
  (${replyAlias}.migrated_to_contribution_id IS NULL
   OR ${contributionAlias}.status = 'active')`;
