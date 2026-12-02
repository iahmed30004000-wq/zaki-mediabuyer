export const MAX_FILE_GZ: number;
export interface EngineFile {
  name: string;
  bytes: number;
  gz: number;
  beforeFirstFrame: boolean;
}
export function buildEngine(outDir: string): Promise<{ manifest: { entry: string; preload: string[] }; files: EngineFile[] }>;
