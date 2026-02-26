export interface Clip {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  thumbnail?: string; // Base64 data URL
}

export interface VideoState {
  src: string | null;
  originalType: string | null; // Added to track original MIME type
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  videoWidth: number;
  videoHeight: number;
}

export interface ProcessingState {
  isProcessing: boolean;
  currentClipIndex: number;
  totalClips: number;
  progress: number; // 0-100
}