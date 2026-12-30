import { Moon, Sun } from 'lucide-react';
import { useDarkMode } from '../../hooks/useDarkMode';

export default function AuthThemeToggle() {
  const { darkMode, toggleDarkMode } = useDarkMode();
  const Icon = darkMode ? Sun : Moon;
  const label = darkMode ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      className="lantern-icon-btn absolute top-3 right-3 cursor-pointer"
      onClick={toggleDarkMode}
      aria-label={label}
      title={label}
    >
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
