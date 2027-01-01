export default function DashboardEmpty({ icon: Icon, title, children }) {
  return (
    <div className="dashboard-placeholder">
      <Icon aria-hidden="true" />
      <strong>{title}</strong>
      {children}
    </div>
  );
}
