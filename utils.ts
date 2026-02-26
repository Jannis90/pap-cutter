export const formatTime = (seconds: number): string => {
  if (!isFinite(seconds) || isNaN(seconds)) return "00:00.00";
  
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 100); // Changed to 100 for 2 decimal places
  
  const mStr = m.toString().padStart(2, '0');
  const sStr = s.toString().padStart(2, '0');
  const msStr = ms.toString().padStart(2, '0');
  
  return `${mStr}:${sStr}.${msStr}`;
};

export const generateId = (): string => {
  return Math.random().toString(36).substring(2, 9);
};