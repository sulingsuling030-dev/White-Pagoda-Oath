
import React, { createContext, useContext, useState, useEffect } from 'react';
import { ThemeConfig, ThemeId } from '../types';
import { THEMES } from '../constants';

interface ThemeContextType {
  currentTheme: ThemeConfig;
  setTheme: (id: ThemeId) => void;
  availableThemes: ThemeConfig[];
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 将默认主题设置为 RETRO_TERMINAL
  const [themeId, setThemeId] = useState<ThemeId>('RETRO_TERMINAL');

  const setTheme = (id: ThemeId) => {
    setThemeId(id);
    // Persist preference
    localStorage.setItem('WT_THEME_PREF', id);
  };

  useEffect(() => {
      try {
          const params = new URLSearchParams(window.location.search);
          const urlTheme = params.get('theme') as ThemeId | null;
          if (urlTheme && THEMES[urlTheme]) {
              setThemeId(urlTheme);
              return;
          }
      } catch { /* ignore */ }
      const saved = localStorage.getItem('WT_THEME_PREF') as ThemeId;
      if (saved && THEMES[saved]) {
          setThemeId(saved);
      }
  }, []);

  // 将回退主题也设置为 RETRO_TERMINAL
  const currentTheme = THEMES[themeId] || THEMES['RETRO_TERMINAL'];
  const availableThemes = Object.values(THEMES);

  return (
    <ThemeContext.Provider value={{ currentTheme, setTheme, availableThemes }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
