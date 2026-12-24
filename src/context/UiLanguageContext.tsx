import React, { createContext, useContext } from 'react';
import type { UiLanguage } from '../types/omr.ts';

const UiLanguageContext = createContext<UiLanguage>('en');

export interface UiLanguageProviderProps {
  language: UiLanguage;
  children: React.ReactNode;
}

export const UiLanguageProvider: React.FC<UiLanguageProviderProps> = ({
  language,
  children,
}) => (
  <UiLanguageContext.Provider value={language === 'de' ? 'de' : 'en'}>
    {children}
  </UiLanguageContext.Provider>
);

export function useUiLanguage(): UiLanguage {
  return useContext(UiLanguageContext);
}
