import { useLayoutEffect, useState } from 'react';

export function useDarkMode() {
  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem('orvexa_dark_mode') === 'true'
  );

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('orvexa_dark_mode', String(darkMode));
  }, [darkMode]);

  return { darkMode, toggleDarkMode: () => setDarkMode(previous => !previous) };
}
