import { invoke } from './runtime';

export const readLog = async (): Promise<string> => {
  return await invoke<string>('read_log');
};
