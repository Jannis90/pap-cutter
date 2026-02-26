import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, Play, Pause, Plus, Video, Film, Loader2, Download, AlertCircle, Menu, Camera, Save, FolderOpen, Scissors, ArrowRightFromLine, ArrowLeftFromLine, Zap, FastForward, Rewind, SkipBack, SkipForward, RotateCcw, ZoomIn, ZoomOut, Volume2, VolumeX, Maximize, Music, X, CheckSquare, Square, Files, CheckCircle2, Image as ImageIcon } from 'lucide-react';
import JSZip from 'jszip';
import Timeline from './components/Timeline';
import ClipList from './components/ClipList';
import { Clip, VideoState, ProcessingState } from './types';
import { generateId, formatTime } from './utils';

const App: React.FC = () => {
  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const rewindIntervalRef = useRef<number | null>(null);
  const wasPlayingBeforeInteractRef = useRef<boolean>(false);
  const wasPlayingBeforeSpaceHoldRef = useRef<boolean>(false);
  const animationFrameRef = useRef<number | null>(null);
  
  // Audio Scrubbing Refs
  const playbackAudioContextRef = useRef<AudioContext | null>(null);
  const lastScrubSourceRef = useRef<AudioBufferSourceNode | null>(null);
  
  // State
  const [videoState, setVideoState] = useState<VideoState>({
    src: null,
    originalType: null,
    duration: 0,
    currentTime: 0,
    isPlaying: false,
    videoWidth: 0,
    videoHeight: 0,
  });

  const [selection, setSelection] = useState({ start: 0, end: 10 });
  const [clips, setClips] = useState<Clip[]>([]);
  // Selection State for Bulk Export
  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [clipName, setClipName] = useState("Clip"); 
  const [pendingThumbnail, setPendingThumbnail] = useState<string | null>(null);
  const [autoCreateMode, setAutoCreateMode] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  // --- EXPORT SETTINGS ---
  type ExportMode = 'both' | 'video' | 'screenshot';

  const [exportPreferences, setExportPreferences] = useState<{
      dontAskAgain: boolean;
      mode: ExportMode;
  }>({
      dontAskAgain: false,
      mode: 'both'
  });

  const [exportModal, setExportModal] = useState<{ 
      isOpen: boolean; 
      clips: Clip[]; 
  }>({
      isOpen: false,
      clips: []
  });

  // Local state for the modal options
  const [tempExportMode, setTempExportMode] = useState<ExportMode>('both');
  const [tempDontAsk, setTempDontAsk] = useState(false);


  const [processing, setProcessing] = useState<ProcessingState>({
    isProcessing: false,
    currentClipIndex: 0,
    totalClips: 0,
    progress: 0
  });
  const [error, setError] = useState<string | null>(null);

  // Derived state
  const isAudio = videoState.originalType?.startsWith('audio/') || false;

  // ZOOM LOGIC: 
  // Old logic was dependent on duration (duration / 10). 
  // New logic: Fixed sensible range (1x to 50x) to allow deep zoom regardless of length.
  const maxZoom = 50;

  // --- AUDIO EXTRACTION & CONTEXT SETUP ---
  useEffect(() => {
    // Initialize AudioContext if needed
    if (!playbackAudioContextRef.current) {
        playbackAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }

    const extractAudio = async () => {
      if (!videoState.src) {
        setAudioBuffer(null);
        return;
      }

      try {
        const response = await fetch(videoState.src);
        const arrayBuffer = await response.arrayBuffer();
        
        // Use the existing context to decode
        if (playbackAudioContextRef.current) {
             const decodedBuffer = await playbackAudioContextRef.current.decodeAudioData(arrayBuffer);
             setAudioBuffer(decodedBuffer);
        }
      } catch (e) {
        console.error("Audio extraction failed", e);
      }
    };

    extractAudio();
  }, [videoState.src]);


  // --- UTILS for Recording ---
  const getStreamAndMimeType = () => {
    if (!videoRef.current) throw new Error("Video element not found");
    
    // @ts-ignore
    const stream = videoRef.current.captureStream ? videoRef.current.captureStream() : videoRef.current.mozCaptureStream ? videoRef.current.mozCaptureStream() : null;
    
    if (!stream) {
        throw new Error("Dein Browser unterstützt keine Aufnahme (captureStream).");
    }

    let mimeType = '';
    let extension = '';

    if (isAudio) {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
            mimeType = 'audio/webm;codecs=opus';
            extension = 'webm';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
            mimeType = 'audio/mp4';
            extension = 'mp4'; 
        } else {
            mimeType = 'audio/webm';
            extension = 'webm';
        }
    } else {
        // Video Logic
        if (videoState.originalType && MediaRecorder.isTypeSupported(videoState.originalType)) {
            mimeType = videoState.originalType;
            const subtype = mimeType.split('/')[1]?.split(';')[0];
            if (subtype) extension = subtype;
        } else if (MediaRecorder.isTypeSupported('video/mp4')) {
            mimeType = 'video/mp4';
            extension = 'mp4';
        } else if (MediaRecorder.isTypeSupported('video/webm')) {
            mimeType = 'video/webm';
            extension = 'webm';
        } else {
             mimeType = 'video/webm';
             extension = 'webm';
        }
    }

    return { stream, mimeType, extension };
  };

  const captureFrame = useCallback((): string | null => {
      if (!videoRef.current || isAudio) return null; // No screenshot for audio
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.7);
  }, [isAudio]);

  // --- Handlers ---
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const type = file.type || (file.name.endsWith('.mp3') ? 'audio/mpeg' : file.name.endsWith('.wav') ? 'audio/wav' : 'video/mp4');
    
    setVideoState(prev => ({ 
        ...prev, 
        src: url,
        originalType: type
    }));
    // Reset Zoom
    setZoomLevel(1);
    
    // Don't reset clips if loading a project, only if purely new upload and no existing clips
    if (clips.length === 0) {
        setClipName("Clip");
    }
    setError(null);
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      const duration = videoRef.current.duration;
      setVideoState(prev => ({
        ...prev,
        duration: duration,
        videoWidth: videoRef.current!.videoWidth || 0,
        videoHeight: videoRef.current!.videoHeight || 0,
      }));
      // Set selection to full video duration by default so it plays normally
      setSelection({ start: 0, end: duration });
    }
  };

  // --- HIGH FREQUENCY UPDATE LOOP FOR SMOOTH PLAYBACK ---
  useEffect(() => {
    const updateLoop = () => {
        if (videoRef.current && !videoRef.current.paused) {
            setVideoState(prev => ({
                ...prev,
                currentTime: videoRef.current!.currentTime
            }));
            animationFrameRef.current = requestAnimationFrame(updateLoop);
        }
    };

    if (videoState.isPlaying) {
        animationFrameRef.current = requestAnimationFrame(updateLoop);
    } else {
        if (animationFrameRef.current) {
            cancelAnimationFrame(animationFrameRef.current);
            animationFrameRef.current = null;
        }
    }

    return () => {
        if (animationFrameRef.current) {
            cancelAnimationFrame(animationFrameRef.current);
        }
    };
  }, [videoState.isPlaying]);


  const handleTimeUpdate = () => {
    // We still keep this for non-playing updates or as a fallback sync
    if (videoRef.current) {
      // Logic for looping selection
      // We check this here because rAF might be too fast/visual only, 
      // but strictly speaking both handle the state.
      if (!processing.isProcessing) {
        // If we are not playing, we still want to update state when dragging scrub
        if (!videoState.isPlaying) {
             setVideoState(prev => ({
                ...prev,
                currentTime: videoRef.current!.currentTime,
             }));
        }

        // Loop selection logic
        if (videoState.isPlaying) {
            if (videoRef.current.currentTime >= selection.end) {
                if (!autoCreateMode) {
                    videoRef.current.pause();
                    videoRef.current.currentTime = selection.start;
                    setVideoState(prev => ({ ...prev, isPlaying: false }));
                }
            }
        }
      }
    }
  };

  const togglePlay = useCallback(() => {
    if (!videoRef.current) return;
    if (videoState.isPlaying) {
      videoRef.current.pause();
    } else {
      // If at the end of selection, jump to start (only in normal mode)
      if (!autoCreateMode && videoRef.current.currentTime >= selection.end - 0.1) {
          videoRef.current.currentTime = selection.start;
      }
      videoRef.current.play();
    }
    setVideoState(prev => ({ ...prev, isPlaying: !prev.isPlaying }));
  }, [videoState.isPlaying, selection, autoCreateMode]);

  const handleSeek = useCallback((time: number) => {
    if (videoRef.current) {
      const newTime = Math.max(0, Math.min(time, videoState.duration || 0));
      videoRef.current.currentTime = newTime;
      setVideoState(prev => ({ ...prev, currentTime: newTime }));
      
      // --- AUDIO SCRUBBING LOGIC ---
      // If video is paused and we have an audio buffer, play a small snippet
      if (!videoState.isPlaying && audioBuffer && playbackAudioContextRef.current) {
          const ctx = playbackAudioContextRef.current;
          
          // Resume if suspended (browser requirement after user interaction)
          if (ctx.state === 'suspended') ctx.resume();

          // Stop previous scrub sound to avoid layering
          if (lastScrubSourceRef.current) {
              try { lastScrubSourceRef.current.stop(); } catch(e){}
          }

          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          
          // Apply volume/mute
          const gainNode = ctx.createGain();
          gainNode.gain.value = isMuted ? 0 : volume;
          
          source.connect(gainNode);
          gainNode.connect(ctx.destination);

          // Play a short snippet (e.g. 100ms) starting from the current seek time
          // We start at '0' (immediately)
          // We use the offset 'newTime'
          // We play for '0.1' seconds
          const playDuration = 0.1; 
          source.start(0, newTime, playDuration);
          
          lastScrubSourceRef.current = source;
      }
    }
  }, [videoState.duration, videoState.isPlaying, audioBuffer, volume, isMuted]);

  // --- PLAYBACK SPEED & VOLUME ---
  const handleChangeSpeed = useCallback((delta: number) => {
      setPlaybackRate(prev => {
          const newRate = Math.max(0.1, Math.min(16, parseFloat((prev + delta).toFixed(2))));
          if (videoRef.current) {
              videoRef.current.playbackRate = newRate;
          }
          return newRate;
      });
  }, []);

  const resetSpeed = useCallback(() => {
      setPlaybackRate(1);
      if (videoRef.current) {
          videoRef.current.playbackRate = 1;
      }
  }, []);

  useEffect(() => {
      if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [videoState.src, playbackRate]);

  const toggleMute = useCallback(() => {
    if (videoRef.current) {
        const newMuted = !videoRef.current.muted;
        videoRef.current.muted = newMuted;
        setIsMuted(newMuted);
    }
  }, []);

  const handleVolumeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
      const v = parseFloat(e.target.value);
      setVolume(v);
      if (videoRef.current) {
          videoRef.current.volume = v;
          videoRef.current.muted = (v === 0);
          setIsMuted(v === 0);
      }
  }, []);

  const toggleFullscreen = useCallback(() => {
      if (videoRef.current) {
          if (document.fullscreenElement) {
              document.exitFullscreen();
          } else {
              videoRef.current.requestFullscreen();
          }
      }
  }, []);

  // --- TOUCH/HOVER AREA LOGIC ---
  const startRewind = useCallback(() => {
      if (rewindIntervalRef.current) return;
      if (videoRef.current) {
          wasPlayingBeforeInteractRef.current = !videoRef.current.paused;
          videoRef.current.pause();
      }
      
      // Scroll back: Decrement time every 50ms (Simulate 2x backward)
      rewindIntervalRef.current = window.setInterval(() => {
          if (videoRef.current) {
              videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 0.1); 
          }
      }, 50);
  }, []);

  const stopRewind = useCallback(() => {
      if (rewindIntervalRef.current) {
          clearInterval(rewindIntervalRef.current);
          rewindIntervalRef.current = null;
          if (wasPlayingBeforeInteractRef.current && videoRef.current) {
              videoRef.current.play();
          }
      }
  }, []);

  const startFastForward = useCallback(() => {
      if (videoRef.current) {
          wasPlayingBeforeInteractRef.current = !videoRef.current.paused;
          setPlaybackRate(2);
          videoRef.current.play();
      }
  }, []);

  const stopFastForward = useCallback(() => {
      if (videoRef.current) {
          setPlaybackRate(1);
          if (!wasPlayingBeforeInteractRef.current) {
              videoRef.current.pause();
          }
      }
  }, []);

  // --- CLIP MANAGEMENT ---
  const addClip = useCallback((customStart?: number, customEnd?: number) => {
    const baseName = clipName.trim() || "Clip";
    const escapedBaseName = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`^${escapedBaseName}_(\\d+)$`);
    
    let maxIndex = 0;
    clips.forEach(c => {
        const match = c.name.match(regex);
        if (match) {
            const num = parseInt(match[1], 10);
            if (!isNaN(num) && num > maxIndex) maxIndex = num;
        }
    });

    const nextIndex = maxIndex + 1;
    const finalName = `${baseName}_${nextIndex.toString().padStart(2, '0')}`;
    
    const start = customStart !== undefined ? customStart : selection.start;
    const end = customEnd !== undefined ? customEnd : selection.end;

    let thumb = pendingThumbnail;
    if (!thumb && !isAudio) thumb = captureFrame();

    const newClip: Clip = {
      id: generateId(),
      name: finalName,
      startTime: start,
      endTime: end,
      thumbnail: thumb || undefined
    };
    
    setClips(prev => [...prev, newClip]);
    setPendingThumbnail(null); 
    
    // Auto-advance In-Point: The new start is the old end.
    setSelection(prev => ({ 
        start: end, 
        end: Math.min(end + 10, videoState.duration) 
    }));
    
  }, [clips, clipName, selection, pendingThumbnail, captureFrame, isAudio, videoState.duration]);

  const handleUpdateClipThumbnail = (clipId: string) => {
      if (isAudio) return;
      const dataUrl = captureFrame();
      if (dataUrl) {
          setClips(prev => prev.map(c => 
              c.id === clipId ? { ...c, thumbnail: dataUrl } : c
          ));
      }
  };

  const handleRenameClip = (clipId: string, newName: string) => {
      setClips(prev => prev.map(c => 
          c.id === clipId ? { ...c, name: newName } : c
      ));
  };

  // --- SELECTION LOGIC ---
  const handleToggleClipSelection = (clipId: string) => {
      const newSet = new Set(selectedClipIds);
      if (newSet.has(clipId)) {
          newSet.delete(clipId);
      } else {
          newSet.add(clipId);
      }
      setSelectedClipIds(newSet);
  };

  const handleToggleAllClips = () => {
      if (selectedClipIds.size === clips.length && clips.length > 0) {
          setSelectedClipIds(new Set());
      } else {
          setSelectedClipIds(new Set(clips.map(c => c.id)));
      }
  };

  // --- IN / OUT / SCREENSHOT ---
  const handleSetIn = useCallback(() => {
      if (!videoRef.current) return;
      const t = videoRef.current.currentTime;
      if (autoCreateMode) {
          setSelection(prev => ({ ...prev, start: t }));
      } else {
          if (t < selection.end) {
              setSelection(prev => ({ ...prev, start: t }));
          }
      }
  }, [selection.end, autoCreateMode]);

  const handleSetOut = useCallback(() => {
      if (!videoRef.current) return;
      const t = videoRef.current.currentTime;
      if (autoCreateMode) {
          if (t > selection.start) {
              addClip(selection.start, t);
          }
      } else {
          if (t > selection.start) {
              setSelection(prev => ({ ...prev, end: t }));
          }
      }
  }, [selection.start, autoCreateMode, addClip]);

  const handleJumpToIn = useCallback(() => {
      if (videoRef.current) {
          videoRef.current.currentTime = selection.start;
          setVideoState(prev => ({ ...prev, currentTime: selection.start }));
      }
  }, [selection.start]);

  const handleJumpToOut = useCallback(() => {
      if (videoRef.current) {
          videoRef.current.currentTime = selection.end;
          setVideoState(prev => ({ ...prev, currentTime: selection.end }));
      }
  }, [selection.end]);

  const handleScreenshot = useCallback(() => {
      if (isAudio) return;
      const dataUrl = captureFrame();
      if (!dataUrl) return;

      if (activeClipId) {
          setClips(prev => prev.map(c => 
              c.id === activeClipId ? { ...c, thumbnail: dataUrl } : c
          ));
      } else {
          setPendingThumbnail(dataUrl);
      }
  }, [captureFrame, activeClipId, isAudio]);

  // --- PROJECT MANAGEMENT ---
  const saveProject = () => {
      const projectData = {
          version: 1,
          timestamp: Date.now(),
          clipNameBase: clipName,
          clips: clips
      };
      const blob = new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clipcut-project-${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
  };

  const loadProject = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      
      const reader = new FileReader();
      reader.onload = (ev) => {
          try {
              const data = JSON.parse(ev.target?.result as string);
              if (data.clips && Array.isArray(data.clips)) {
                  setClips(data.clips);
                  if (data.clipNameBase) setClipName(data.clipNameBase);
                  alert("Projekt geladen! Bitte lade nun das dazugehörige Video.");
              }
          } catch (err) {
              setError("Projektdatei konnte nicht gelesen werden.");
          }
      };
      reader.readAsText(file);
      if (projectInputRef.current) projectInputRef.current.value = '';
  };

  const deleteClip = (id: string) => {
    setClips(clips.filter(c => c.id !== id));
    if (activeClipId === id) setActiveClipId(null);
    if (selectedClipIds.has(id)) {
        const newSet = new Set(selectedClipIds);
        newSet.delete(id);
        setSelectedClipIds(newSet);
    }
  };

  const previewClip = (clip: Clip) => {
    setSelection({ start: clip.startTime, end: clip.endTime });
    setActiveClipId(clip.id); // Mark as active
    if (videoRef.current) {
      videoRef.current.currentTime = clip.startTime;
      videoRef.current.play();
      setVideoState(prev => ({ ...prev, isPlaying: true }));
    }
  };

  // --- KEYBOARD SHORTCUTS ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
        // DISABLE SHORTCUTS IF PROCESSING OR MODAL OPEN
        if (processing.isProcessing || exportModal.isOpen) return;

        if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
            return;
        }
        if (!videoState.src) return;

        switch(e.code) {
            case 'Space': 
                e.preventDefault(); 
                if (e.repeat) {
                    // Hold Space: Play 2x
                    if (videoRef.current && videoRef.current.playbackRate !== 2) {
                        wasPlayingBeforeSpaceHoldRef.current = !videoRef.current.paused;
                        setPlaybackRate(2);
                        if(videoRef.current.paused) videoRef.current.play();
                    }
                } else {
                    // Tap Space: Toggle
                    togglePlay(); 
                }
                break;
            case 'KeyK': 
                e.preventDefault(); 
                togglePlay(); 
                break;
            case 'ArrowLeft': 
            case 'KeyJ': 
                e.preventDefault(); 
                handleSeek(videoRef.current ? videoRef.current.currentTime - 5 : 0); 
                break;
            case 'ArrowRight': 
            case 'KeyL': 
                e.preventDefault(); 
                handleSeek(videoRef.current ? videoRef.current.currentTime + 5 : 0); 
                break;
            case 'KeyC': 
                e.preventDefault(); 
                addClip(); 
                break;
            case 'KeyI': 
                e.preventDefault(); 
                if (e.shiftKey) handleJumpToIn();
                else handleSetIn(); 
                break;
            case 'KeyO': 
                e.preventDefault(); 
                if (e.shiftKey) handleJumpToOut();
                else handleSetOut(); 
                break;
            case 'KeyS': 
                e.preventDefault(); 
                if (e.shiftKey) handleScreenshot(); 
                else handleChangeSpeed(-0.1); 
                break;
            case 'KeyD':
                e.preventDefault();
                handleChangeSpeed(0.5); 
                break;
            case 'KeyR':
                e.preventDefault();
                resetSpeed();
                break;
            case 'KeyM':
                e.preventDefault();
                toggleMute();
                break;
            case 'KeyF':
                e.preventDefault();
                toggleFullscreen();
                break;
            case 'Equal': // +
            case 'NumpadAdd':
                e.preventDefault();
                setZoomLevel(prev => Math.min(prev + 0.5, maxZoom));
                break;
            case 'Minus': // -
            case 'NumpadSubtract':
                e.preventDefault();
                setZoomLevel(prev => Math.max(prev - 0.5, 1));
                break;
        }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
        if (processing.isProcessing) return;

        if (e.code === 'Space') {
             // Release Space: Revert speed to 1x.
             // We generally keep playing if we held it down (common editor behavior for fast forward hold)
             setPlaybackRate(1);
        }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
    };
  }, [videoState.src, togglePlay, handleSeek, addClip, handleSetIn, handleSetOut, handleScreenshot, handleChangeSpeed, handleJumpToIn, handleJumpToOut, resetSpeed, toggleMute, toggleFullscreen, maxZoom, processing.isProcessing, exportModal.isOpen]);


  // --- EXPORT LOGIC ---
  const recordClip = async (clip: Clip, stream: MediaStream, mimeType: string) : Promise<Blob> => {
      return new Promise((resolve, reject) => {
          if (!videoRef.current) return reject("No video");

          const mediaRecorder = new MediaRecorder(stream, { mimeType });
          const chunks: Blob[] = [];
          
          mediaRecorder.ondataavailable = (e) => {
              if (e.data.size > 0) chunks.push(e.data);
          };
          
          mediaRecorder.onstop = () => {
              resolve(new Blob(chunks, { type: mimeType }));
          };
          
          // Mute during export to avoid audio noise during process
          const originalMuted = videoRef.current.muted;
          videoRef.current.muted = true;
          
          // Ensure normal speed for recording
          const originalRate = videoRef.current.playbackRate;
          videoRef.current.playbackRate = 1;

          videoRef.current.currentTime = clip.startTime;
          
          let checkInterval: number | null = null;

          const cleanup = () => {
              if (videoRef.current) {
                  videoRef.current.removeEventListener('seeked', onSeeked);
                  videoRef.current.muted = originalMuted;
                  videoRef.current.playbackRate = originalRate;
                  videoRef.current.pause();
              }
              if (checkInterval) clearInterval(checkInterval);
          };

          const onSeeked = () => {
             if (!videoRef.current) return;
             videoRef.current.removeEventListener('seeked', onSeeked);
             
             mediaRecorder.start();
             videoRef.current.play().catch(e => {
                 cleanup();
                 reject(e);
             });
             
             // Use setInterval instead of requestAnimationFrame to prevent hanging in background tabs
             checkInterval = window.setInterval(() => {
                 if (!videoRef.current) {
                     cleanup();
                     reject("Video element lost");
                     return;
                 }
                 
                 // Check if we reached the end
                 // Small buffer prevents skipping frame if playback is slightly fast
                 if (videoRef.current.currentTime >= clip.endTime || videoRef.current.paused) {
                     mediaRecorder.stop();
                     cleanup();
                 }
             }, 50); 
          };
          
          // Timeout in case seek never fires
          setTimeout(() => {
              if(mediaRecorder.state === 'inactive' && !checkInterval) {
                   if(videoRef.current) {
                       // Try to start manually if seek event missed
                       onSeeked();
                   }
              }
          }, 3000);
          
          videoRef.current.addEventListener('seeked', onSeeked);
          videoRef.current.currentTime = clip.startTime;
      });
  };

  const performSingleExport = async (clip: Clip, mode: ExportMode) => {
     if (!videoRef.current && mode !== 'screenshot') return;
     
     // Only set processing if we are actually recording video
     if (mode !== 'screenshot') {
         // Pause video before starting recording logic to ensure we start from clean state
         videoRef.current?.pause();
         setProcessing({ isProcessing: true, currentClipIndex: 1, totalClips: 1, progress: 0 });
     }

     const originalTime = videoRef.current?.currentTime || 0;

     try {
         // Handle Video Export
         if (mode !== 'screenshot') {
             const { stream, mimeType, extension } = getStreamAndMimeType();
             const blob = await recordClip(clip, stream, mimeType);
             
             const url = URL.createObjectURL(blob);
             const a = document.createElement('a');
             a.href = url;
             a.download = `${clip.name}.${extension}`;
             a.click();
             URL.revokeObjectURL(url);
         }

         // Handle Thumbnail Export
         if ((mode === 'both' || mode === 'screenshot') && clip.thumbnail && !isAudio) {
             const aThumb = document.createElement('a');
             aThumb.href = clip.thumbnail;
             aThumb.download = `${clip.name}_thumbnail.jpg`;
             aThumb.click();
         }

     } catch (err: any) {
         setError(err.message || "Export fehlgeschlagen");
     } finally {
         if (mode !== 'screenshot') {
             setProcessing({ isProcessing: false, currentClipIndex: 0, totalClips: 0, progress: 0 });
             if (videoRef.current) {
                 videoRef.current.currentTime = originalTime;
             }
         }
     }
  };

  const handleExportSingleRequest = (clip: Clip) => {
      // If user selected "Don't ask again" previously, skip modal
      if (exportPreferences.dontAskAgain) {
          performSingleExport(clip, exportPreferences.mode);
      } else {
          // Reset local checkbox states for the modal
          setTempExportMode('both'); 
          setTempDontAsk(false);
          setExportModal({ isOpen: true, clips: [clip] });
      }
  };

  const handleModalExportConfirm = () => {
      if (tempDontAsk) {
          setExportPreferences({
              dontAskAgain: true,
              mode: tempExportMode
          });
      }
      
      const targets = exportModal.clips;
      if (targets.length === 1) {
          performSingleExport(targets[0], tempExportMode);
      } else if (targets.length > 1) {
          exportClipsZip(targets, tempExportMode);
      }
      
      setExportModal({ isOpen: false, clips: [] });
  };

  // Refactored to accept optional list of clips. If empty, uses selected or all.
  const handleBatchExport = () => {
      const clipsToExport = selectedClipIds.size > 0 
        ? clips.filter(c => selectedClipIds.has(c.id))
        : clips;
      
      // Batch export always opens dialog (per requirements), initialized with preference if available
      setTempExportMode(exportPreferences.dontAskAgain ? exportPreferences.mode : 'both');
      setTempDontAsk(exportPreferences.dontAskAgain); 
      setExportModal({ isOpen: true, clips: clipsToExport });
  };

  const exportClipsZip = async (targetClips: Clip[], mode: ExportMode) => {
    if ((!videoRef.current && mode !== 'screenshot') || targetClips.length === 0) return;
    
    // Only engage processing loop if we are recording video
    if (mode !== 'screenshot') {
        setProcessing({ isProcessing: true, currentClipIndex: 0, totalClips: targetClips.length, progress: 0 });
        videoRef.current?.pause();
    }
    
    const originalTime = videoRef.current?.currentTime || 0;

    try {
        let stream: MediaStream | undefined;
        let mimeType = '';
        let extension = '';

        if (mode !== 'screenshot') {
            const result = getStreamAndMimeType();
            stream = result.stream;
            mimeType = result.mimeType;
            extension = result.extension;
        }

        const zip = new JSZip();
        
        // Use clipName for the zip file base name
        const zipBaseName = clipName.trim() || "Project";
        const folder = zip.folder(`${zipBaseName}_export`);
        
        for (let i = 0; i < targetClips.length; i++) {
            const clip = targetClips[i];
            
            // Set current clip index for progress bar
            if (mode !== 'screenshot') {
                setProcessing(prev => ({ 
                    ...prev, 
                    currentClipIndex: i + 1, 
                    progress: 0 
                }));
            }
            
            // Add Video if mode is both or video
            if (mode !== 'screenshot' && stream) {
                const blob = await recordClip(clip, stream, mimeType);
                folder?.file(`${clip.name}.${extension}`, blob);
            }

            // Add Screenshot if mode is both or screenshot
            if ((mode === 'both' || mode === 'screenshot') && clip.thumbnail && !isAudio) {
                const base64Data = clip.thumbnail.split(',')[1];
                folder?.file(`${clip.name}_thumb.jpg`, base64Data, {base64: true});
            }
        }

        // Set state to archiving
        if (mode !== 'screenshot') {
            setProcessing(prev => ({ 
                ...prev, 
                isProcessing: true, 
                currentClipIndex: targetClips.length + 1, 
                totalClips: targetClips.length, 
                progress: 0 
            }));
        }
        
        // Use STORE compression (speed optimization for video files)
        const content = await zip.generateAsync({
            type: "blob",
            compression: "STORE"
        }, (metadata) => {
             if (mode !== 'screenshot') {
                 setProcessing(prev => ({ 
                    ...prev, 
                    progress: metadata.percent 
                }));
             }
        });

        const url = URL.createObjectURL(content);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${zipBaseName}_export.zip`;
        a.click();
        URL.revokeObjectURL(url);

    } catch (err: any) {
        setError(err.message || "ZIP Export fehlgeschlagen.");
        console.error(err);
    } finally {
        if (mode !== 'screenshot') {
            setProcessing({ isProcessing: false, currentClipIndex: 0, totalClips: 0, progress: 0 });
            if (videoRef.current) {
                videoRef.current.currentTime = originalTime;
            }
        }
    }
  };

  // Calculate visual progress percentage
  // If we are recording (currentClipIndex <= totalClips), we calculate based on which clip we are on.
  // We don't get granular progress from MediaRecorder, so we approximate based on clip count.
  // If we are zipping (currentClipIndex > totalClips), we use the zip progress.
  const visualProgress = processing.totalClips > 0 
    ? (processing.currentClipIndex <= processing.totalClips 
        ? ((processing.currentClipIndex - 1) / processing.totalClips) * 100 
        : processing.progress) 
    : 0;

  return (
    <div className="flex flex-col h-full overflow-hidden relative">
      {/* EXPORT CONFIRMATION MODAL */}
      {exportModal.isOpen && (
          <div className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-surface border border-slate-600 rounded-xl p-6 w-full max-w-md shadow-2xl animate-in fade-in zoom-in duration-200">
                  <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                      <Download className="w-5 h-5 text-primary" />
                      Export Optionen
                  </h3>
                  <p className="text-gray-300 mb-6">
                      Was möchtest du exportieren?
                  </p>
                  
                  <div className="grid grid-cols-1 gap-3 mb-6">
                      <button 
                          onClick={() => setTempExportMode('both')}
                          className={`flex items-center gap-4 p-4 rounded-xl border-2 transition-all ${
                              tempExportMode === 'both' 
                              ? 'border-primary bg-primary/10 text-white' 
                              : 'border-slate-700 hover:border-slate-500 bg-slate-800 text-gray-400'
                          }`}
                      >
                          <div className={`p-2 rounded-lg ${tempExportMode === 'both' ? 'bg-primary text-white' : 'bg-slate-700'}`}>
                              <Files className="w-6 h-6" />
                          </div>
                          <div className="text-left">
                              <div className="font-bold">Video & Screenshot</div>
                              <div className="text-xs opacity-70">Beides exportieren</div>
                          </div>
                          {tempExportMode === 'both' && <CheckCircle2 className="w-6 h-6 ml-auto text-primary" />}
                      </button>
                      
                      <button 
                          onClick={() => setTempExportMode('video')}
                          className={`flex items-center gap-4 p-4 rounded-xl border-2 transition-all ${
                              tempExportMode === 'video' 
                              ? 'border-primary bg-primary/10 text-white' 
                              : 'border-slate-700 hover:border-slate-500 bg-slate-800 text-gray-400'
                          }`}
                      >
                          <div className={`p-2 rounded-lg ${tempExportMode === 'video' ? 'bg-primary text-white' : 'bg-slate-700'}`}>
                              <Film className="w-6 h-6" />
                          </div>
                          <div className="text-left">
                              <div className="font-bold">Nur Video</div>
                              <div className="text-xs opacity-70">MP4/WebM Datei</div>
                          </div>
                          {tempExportMode === 'video' && <CheckCircle2 className="w-6 h-6 ml-auto text-primary" />}
                      </button>
                      
                      <button 
                          onClick={() => setTempExportMode('screenshot')}
                          className={`flex items-center gap-4 p-4 rounded-xl border-2 transition-all ${
                              tempExportMode === 'screenshot' 
                              ? 'border-primary bg-primary/10 text-white' 
                              : 'border-slate-700 hover:border-slate-500 bg-slate-800 text-gray-400'
                          }`}
                      >
                          <div className={`p-2 rounded-lg ${tempExportMode === 'screenshot' ? 'bg-primary text-white' : 'bg-slate-700'}`}>
                              <ImageIcon className="w-6 h-6" />
                          </div>
                          <div className="text-left">
                              <div className="font-bold">Nur Screenshot</div>
                              <div className="text-xs opacity-70">JPG Bilddatei</div>
                          </div>
                          {tempExportMode === 'screenshot' && <CheckCircle2 className="w-6 h-6 ml-auto text-primary" />}
                      </button>
                  </div>

                  <div className="mb-8">
                       <label className="flex items-center gap-3 cursor-pointer group">
                          <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${tempDontAsk ? 'bg-primary border-primary' : 'border-slate-500 group-hover:border-primary'}`}>
                              {tempDontAsk && <Zap className="w-3 h-3 text-white fill-current" />}
                          </div>
                          <input type="checkbox" className="hidden" checked={tempDontAsk} onChange={(e) => setTempDontAsk(e.target.checked)} />
                          <span className="text-sm text-gray-400">Entscheidung merken (nicht mehr fragen)</span>
                      </label>
                  </div>
                  
                  <div className="flex gap-3 justify-end">
                      <button 
                          onClick={() => setExportModal({ isOpen: false, clips: [] })}
                          className="px-4 py-2 rounded-lg hover:bg-slate-700 text-gray-300 transition-colors text-sm font-medium"
                      >
                          Abbrechen
                      </button>
                      <button 
                          onClick={handleModalExportConfirm}
                          className="px-6 py-2 rounded-lg bg-primary hover:bg-blue-600 text-white font-medium transition-colors shadow-lg shadow-blue-500/20"
                      >
                          {exportModal.clips.length > 1 ? `Alle Exportieren (${exportModal.clips.length})` : 'Exportieren'}
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* GLOBAL BLOCKING OVERLAY WHEN PROCESSING */}
      {processing.isProcessing && (
        <div className="fixed inset-0 z-[100] bg-black/80 flex flex-col items-center justify-center text-white backdrop-blur-sm cursor-wait">
            <Loader2 className="w-16 h-16 animate-spin text-primary mb-6" />
            <h3 className="text-2xl font-bold mb-2">
                {processing.currentClipIndex > processing.totalClips ? "Erstelle Archiv..." : "Verarbeite Clips..."}
            </h3>
            <p className="text-gray-300 mb-6 text-lg">
                {processing.currentClipIndex > processing.totalClips 
                    ? `Packe ZIP Datei (${Math.round(processing.progress)}%)` 
                    : `Clip ${Math.min(processing.currentClipIndex, processing.totalClips)} von ${processing.totalClips}`
                }
            </p>
            <div className="w-96 h-3 bg-slate-700 rounded-full overflow-hidden shadow-xl">
                <div 
                    className="h-full bg-primary transition-all duration-300 ease-out"
                    style={{ width: `${visualProgress}%` }}
                />
            </div>
            <p className="text-sm text-red-400 mt-8 animate-pulse font-medium">
                Bitte warten - Interface ist gesperrt
            </p>
        </div>
      )}

      {/* Header */}
      <header className="h-16 bg-surface border-b border-slate-700 flex items-center justify-between px-6 z-10 shrink-0">
        <div className="flex items-center gap-3">
            <button className="p-1 hover:bg-slate-700 rounded transition-colors lg:hidden">
                <Menu className="w-6 h-6 text-gray-400" />
            </button>
            <div className="flex items-center gap-2">
                {isAudio ? <Music className="w-6 h-6 text-accent" /> : <Film className="w-6 h-6 text-primary" />}
                <h1 className="text-xl font-bold bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent hidden sm:block">
                    {isAudio ? "PAP Cutter (Audio)" : "PAP Cutter"}
                </h1>
            </div>
            
            {/* Project Controls */}
            <div className="flex items-center gap-2 ml-4 pl-4 border-l border-slate-700">
                <button 
                  onClick={saveProject} 
                  className="p-2 text-gray-400 hover:text-white hover:bg-slate-700 rounded"
                  title="Projekt speichern"
                >
                    <Save className="w-5 h-5" />
                </button>
                <label className="p-2 text-gray-400 hover:text-white hover:bg-slate-700 rounded cursor-pointer" title="Projekt laden">
                    <FolderOpen className="w-5 h-5" />
                    <input ref={projectInputRef} type="file" accept=".json" className="hidden" onChange={loadProject} />
                </label>
            </div>
        </div>
        
        <div className="flex items-center gap-4">
             {videoState.src && !processing.isProcessing && (
                 <button 
                    onClick={handleBatchExport}
                    disabled={clips.length === 0}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                        clips.length === 0 
                        ? 'bg-slate-700 text-slate-500 cursor-not-allowed' 
                        : 'bg-primary hover:bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                    }`}
                 >
                    <Download className="w-4 h-4" />
                    <span className="hidden sm:inline">
                        {selectedClipIds.size > 0 ? `Auswahl exportieren (${selectedClipIds.size})` : `Alles Exportieren (${clips.length})`}
                    </span> 
                    <span className="inline sm:hidden">Export</span>
                 </button>
             )}
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        
        {/* Left: Editor Area */}
        <div className="flex-1 flex flex-col relative bg-black/50 min-w-0">
            {/* Error Overlay */}
            {error && (
                <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-red-500/90 text-white px-4 py-2 rounded shadow-lg z-50 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    {error}
                    <button onClick={() => setError(null)} className="ml-2 font-bold hover:opacity-80">✕</button>
                </div>
            )}

            {/* Stage */}
            <div className="flex-1 flex items-center justify-center p-6 relative min-h-0">
                 {!videoState.src ? (
                    <div className="text-center">
                        <label className="cursor-pointer group">
                            <div className="w-64 h-40 border-2 border-dashed border-slate-600 rounded-2xl flex flex-col items-center justify-center gap-4 group-hover:border-primary group-hover:bg-slate-800/50 transition-all">
                                <Upload className="w-10 h-10 text-slate-400 group-hover:text-primary transition-colors" />
                                <span className="text-slate-400 group-hover:text-white font-medium">Video oder Audio hier ablegen</span>
                            </div>
                            <input 
                                ref={fileInputRef}
                                type="file" 
                                accept="video/*,audio/*" 
                                className="hidden" 
                                onChange={handleFileUpload}
                            />
                        </label>
                        <p className="mt-4 text-sm text-gray-500">Unterstützt MP4, MOV, MP3, WAV</p>
                    </div>
                 ) : (
                    <div className="relative w-full h-full flex items-center justify-center bg-black/50 select-none">
                        
                        {isAudio ? (
                            <div className="flex flex-col items-center justify-center text-gray-500 p-12 bg-black/40 rounded-xl border border-slate-800 shadow-2xl relative z-0">
                                <div className="w-32 h-32 rounded-full bg-slate-800 flex items-center justify-center mb-4 animate-pulse">
                                    <Music className="w-16 h-16 text-accent" />
                                </div>
                                <h3 className="text-lg font-medium text-white mb-1">Audio-Modus</h3>
                                <p className="text-sm">Screenshot-Funktion deaktiviert</p>
                            </div>
                        ) : null}

                        {/* Video Element: Must exist but can be invisible if audio */}
                        <video 
                            ref={videoRef}
                            src={videoState.src}
                            className={`max-h-full max-w-full shadow-2xl rounded-lg bg-black border border-slate-800 ${isAudio ? 'absolute opacity-0 pointer-events-none' : 'relative z-10'}`}
                            onLoadedMetadata={handleLoadedMetadata}
                            onTimeUpdate={handleTimeUpdate}
                            onClick={togglePlay}
                            onEnded={() => setVideoState(prev => ({...prev, isPlaying: false}))}
                        />

                        {/* HOVER ZONES for Interaction */}
                        <div className="absolute inset-0 flex z-30 pointer-events-none">
                            {/* Left Zone (Rewind) */}
                            <div 
                                className="w-1/4 h-full cursor-w-resize pointer-events-auto hover:bg-white/5 transition-colors"
                                onMouseDown={startRewind}
                                onMouseUp={stopRewind}
                                onMouseLeave={stopRewind}
                                onDoubleClick={(e) => { e.preventDefault(); handleSeek((videoRef.current?.currentTime || 0) + 5); }}
                                title="Halten: Zurückspulen (2x) | Doppelklick: +5 Sek"
                            />
                             {/* Center Zone (Play Toggle) - Not explicitly asked but useful gap */}
                            <div className="w-2/4 h-full pointer-events-auto" onClick={togglePlay} />
                             
                            {/* Right Zone (Forward) */}
                            <div 
                                className="w-1/4 h-full cursor-e-resize pointer-events-auto hover:bg-white/5 transition-colors"
                                onMouseDown={startFastForward}
                                onMouseUp={stopFastForward}
                                onMouseLeave={stopFastForward}
                                onDoubleClick={(e) => { e.preventDefault(); handleSeek((videoRef.current?.currentTime || 0) - 5); }}
                                title="Halten: Vorspulen (2x) | Doppelklick: -5 Sek"
                            />
                        </div>

                        {/* Speed Indicator Overlay */}
                        {!isAudio && (
                            <div className="absolute top-4 right-4 bg-black/60 px-2 py-1 rounded text-xs font-mono text-white/80 pointer-events-none z-40">
                                {playbackRate}x
                            </div>
                        )}
                    </div>
                 )}
            </div>

            {/* Controls Area */}
            {videoState.src && (
                <div className="bg-surface border-t border-slate-700 p-4 flex flex-col gap-4 shrink-0 z-20">
                    {/* Top Row: Playback Controls & Info */}
                    <div className="flex items-center justify-between flex-wrap gap-4">
                         {/* Playback & Time */}
                         <div className="flex items-center gap-2 sm:gap-4">
                             <div className="flex items-center gap-1 mr-2">
                                 <button onClick={() => handleChangeSpeed(-0.1)} className="p-1 hover:bg-slate-700 rounded text-gray-400" title="Langsamer (S)"><Rewind className="w-4 h-4"/></button>
                                 <button onClick={resetSpeed} className="p-1 hover:bg-slate-700 rounded text-gray-400" title="Reset Speed (R)"><RotateCcw className="w-4 h-4"/></button>
                                 <button 
                                    onClick={togglePlay}
                                    className="w-10 h-10 rounded-full bg-primary hover:bg-blue-600 text-white flex items-center justify-center transition-colors shadow-lg mx-1"
                                    title="Play/Pause (Leertaste)"
                                 >
                                     {videoState.isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-1" />}
                                 </button>
                                 <button onClick={() => handleChangeSpeed(0.5)} className="p-1 hover:bg-slate-700 rounded text-gray-400" title="Schneller (D)"><FastForward className="w-4 h-4"/></button>
                             </div>

                            {/* Volume Controls */}
                            <div className="flex items-center gap-1 mr-4 group">
                                <button onClick={toggleMute} className="p-1 hover:bg-slate-700 rounded text-gray-400 hover:text-white" title="Stummschalten (M)">
                                    {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                                </button>
                                <div className="w-0 overflow-hidden group-hover:w-20 transition-all duration-300 ease-in-out flex items-center">
                                    <input 
                                        type="range" 
                                        min="0" 
                                        max="1" 
                                        step="0.05" 
                                        value={isMuted ? 0 : volume} 
                                        onChange={handleVolumeChange}
                                        className="w-16 h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-primary ml-1"
                                    />
                                </div>
                            </div>

                             <div className="flex items-center gap-1 border-l border-slate-600 pl-4">
                                <div className="flex flex-col gap-0.5">
                                    <button onClick={handleJumpToIn} className="p-1 hover:bg-slate-700 rounded text-gray-400 hover:text-white" title="Springe zu In (Shift+I)">
                                        <SkipBack className="w-3 h-3" />
                                    </button>
                                    <button onClick={handleSetIn} className="px-2 py-0.5 bg-slate-700 rounded hover:bg-slate-600 text-xs font-bold flex items-center gap-1" title="In-Punkt setzen (I)">
                                        <ArrowRightFromLine className="w-3 h-3" /> In
                                    </button>
                                </div>
                                <div className="flex flex-col gap-0.5 ml-1">
                                    <button onClick={handleJumpToOut} className="p-1 hover:bg-slate-700 rounded text-gray-400 hover:text-white" title="Springe zu Out (Shift+O)">
                                        <SkipForward className="w-3 h-3" />
                                    </button>
                                    <button onClick={handleSetOut} className={`px-2 py-0.5 rounded text-xs font-bold flex items-center gap-1 transition-colors ${autoCreateMode ? 'bg-accent hover:bg-rose-600' : 'bg-slate-700 hover:bg-slate-600'}`} title="Out-Punkt setzen (O)">
                                        Out <ArrowLeftFromLine className="w-3 h-3" />
                                    </button>
                                </div>
                             </div>

                             <div className="text-sm font-mono text-gray-300 hidden sm:flex items-center ml-2 gap-4">
                                 <div>
                                     <span className="text-white">{formatTime(videoState.currentTime)}</span> 
                                     <span className="text-gray-600 mx-2">/</span>
                                     <span>{formatTime(videoState.duration)}</span>
                                 </div>
                                 {!isAudio && (
                                     <button onClick={toggleFullscreen} className="p-1 hover:bg-slate-700 rounded text-gray-400 hover:text-white" title="Vollbild (F)">
                                         <Maximize className="w-4 h-4" />
                                     </button>
                                 )}
                             </div>
                         </div>

                         {/* Clip Creation */}
                         <div className="flex items-center gap-4">
                             <div className="flex flex-col items-end mr-2 hidden sm:flex">
                                 <span className="text-xs text-gray-500 uppercase tracking-wider font-bold">Dauer</span>
                                 <span className="font-mono text-primary font-bold">
                                     {formatTime(selection.end - selection.start)}
                                 </span>
                             </div>
                             
                             <div className="flex items-center gap-2 bg-slate-800 p-1 rounded-lg border border-slate-600">
                                 {/* Zoom Controls */}
                                 <div className="flex items-center px-2 gap-1 border-r border-slate-600 mr-1">
                                    <button onClick={() => setZoomLevel(z => Math.max(1, z - 0.5))} className="p-1 text-gray-400 hover:text-white"><ZoomOut className="w-4 h-4"/></button>
                                    <input 
                                        type="range" 
                                        min="1" 
                                        max={maxZoom} 
                                        step="0.1" 
                                        value={zoomLevel} 
                                        onChange={(e) => setZoomLevel(parseFloat(e.target.value))}
                                        className="w-16 sm:w-24 accent-primary h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer"
                                    />
                                    <button onClick={() => setZoomLevel(z => Math.min(maxZoom, z + 0.5))} className="p-1 text-gray-400 hover:text-white"><ZoomIn className="w-4 h-4"/></button>
                                 </div>

                                 {/* Auto Cut Toggle */}
                                 <button 
                                    onClick={() => setAutoCreateMode(!autoCreateMode)}
                                    className={`p-2 rounded relative transition-colors ${autoCreateMode ? 'bg-accent/20 text-accent' : 'hover:bg-slate-700 text-gray-400'}`}
                                    title="Turbo-Modus: Out-Punkt erstellt sofort Clip"
                                 >
                                    <Zap className={`w-5 h-5 ${autoCreateMode ? 'fill-current' : ''}`} />
                                    {autoCreateMode && <span className="absolute -top-1 -right-1 flex h-2 w-2"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75"></span><span className="relative inline-flex rounded-full h-2 w-2 bg-accent"></span></span>}
                                 </button>

                                 <div className="w-px h-6 bg-slate-700 mx-1"></div>

                                 <button 
                                    onClick={handleScreenshot}
                                    disabled={isAudio}
                                    className={`p-2 rounded relative transition-colors ${isAudio ? 'opacity-30 cursor-not-allowed' : 'hover:bg-slate-700 text-gray-400 hover:text-white'}`}
                                    title={isAudio ? "Nicht verfügbar im Audiomodus" : "Thumbnail für Clip wählen (Shift+S)"}
                                 >
                                    <Camera className="w-5 h-5" />
                                    {pendingThumbnail && <div className="absolute top-1 right-1 w-2 h-2 bg-green-500 rounded-full"></div>}
                                 </button>
                                 
                                 <input 
                                    type="text"
                                    value={clipName}
                                    onChange={(e) => setClipName(e.target.value)}
                                    className="bg-transparent text-sm text-white focus:outline-none w-24 sm:w-32 placeholder-gray-500"
                                    placeholder="Name..."
                                 />
                                 
                                 {!autoCreateMode && (
                                     <button 
                                        onClick={() => addClip()}
                                        className="bg-primary hover:bg-blue-600 text-white px-3 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1"
                                        title="Clip erstellen (Taste C)"
                                     >
                                         <Plus className="w-4 h-4" />
                                         <span className="hidden sm:inline">Erstellen</span>
                                     </button>
                                 )}
                             </div>
                         </div>
                    </div>

                    {/* Timeline */}
                    <Timeline 
                        duration={videoState.duration}
                        currentTime={videoState.currentTime}
                        startTime={selection.start}
                        endTime={selection.end}
                        onSeek={handleSeek}
                        onRangeChange={(start, end) => {
                            setSelection({ start, end });
                            if (videoRef.current) {
                                videoRef.current.currentTime = start;
                            }
                        }}
                        isFastMode={autoCreateMode}
                        zoomLevel={zoomLevel}
                        setZoomLevel={setZoomLevel}
                        audioBuffer={audioBuffer}
                        maxZoom={maxZoom}
                    />
                </div>
            )}
        </div>

        {/* Right: Sidebar */}
        <div className="hidden lg:block h-full shrink-0">
            <ClipList 
                clips={clips} 
                activeClipId={activeClipId}
                selectedClipIds={selectedClipIds}
                onDelete={deleteClip}
                onPlay={previewClip}
                onExportSingle={handleExportSingleRequest}
                onUpdateThumbnail={handleUpdateClipThumbnail}
                onRename={handleRenameClip}
                onToggleClipSelection={handleToggleClipSelection}
                onToggleAllClips={handleToggleAllClips}
            />
        </div>
      </div>
    </div>
  );
};

export default App;