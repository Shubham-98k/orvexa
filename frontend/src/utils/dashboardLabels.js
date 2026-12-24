export const dashboardLabels = {
  admin: {
    title: 'Admin Dashboard',
    overview: 'Admin Overview',
    badge: 'Platform Admin',
  },
  moderator: {
    title: 'Moderator Dashboard',
    overview: 'Moderator Overview',
    badge: 'Platform Moderator',
  },
};

export function getDashboardLabels(user) {
  const role = user?.platformRole || user?.role;
  return dashboardLabels[role] || null;
}
