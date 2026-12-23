import { atom, useAtom } from 'jotai';

const settingsResetVersionAtom = atom(0);

export const useSettingsResetVersion = () => useAtom(settingsResetVersionAtom);
