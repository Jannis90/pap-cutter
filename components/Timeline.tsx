import React, { useRef, useEffect, useState, useLayoutEffect } from 'react';
import { formatTime } from '../utils';
import { GripHorizontal } from 'lucide-react';

interface TimelineProps {
  duration: number;
  currentTime: number;
  startTime: number;
  endTime: number;
  onSeek: (time: number) => void;
  onRangeChange: (start: number, end: number) => void;
  isFastMode?: boolean;
  zoomLevel?: number;
  setZoomLevel?: React.Dispatch<React.SetStateAction<number>>;
  audioBuffer?: AudioBuffer | null;
  maxZoom?: number;
}

const Timeline: React.FC<TimelineProps> = ({ 
  duration, 
  currentTime, 
  startTime, 
  endTime, 
  onSeek, 
  onRangeChange,
  isFastMode = false,
  zoomLevel = 1,
  setZoomLevel,
  audioBuffer,
  maxZoom = 50
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // State for dragging operations
  const [isDragging, setIsDragging] = useState<'start' | 'end' | 'scrub' | 'pan' | null>(null);
  const dragStartRef = useRef({ x: 0, scrollLeft: 0 });
  
  // State for Timeline Height
  const [height, setHeight] = useState(160); // Default height in px
  const [isResizingHeight, setIsResizingHeight] = useState(false);

  // Ref to store data for maintaining scroll position after zoom
  // We store: { ratio: number (0-1 position in total content), mouseX: number (pixel offset from container left) }
  const lastZoomFocusRef = useRef<{ ratio: number, mouseX: number } | null>(null);

  const getPercentage = (time: number) => {
    if (duration === 0) return 0;
    return (time / duration) * 100;
  };

  const getTimeFromEvent = (e: MouseEvent | React.MouseEvent) => {
    if (!trackRef.current) return 0;
    const rect = trackRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    return (x / rect.width) * duration;
  };

  // --- HEIGHT RESIZING HANDLERS ---
  const handleResizeStart = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsResizingHeight(true);
  };

  useEffect(() => {
      if (!isResizingHeight) return;

      const handleResizeMove = (e: MouseEvent) => {
          // Calculate new height based on mouse Y position relative to container bottom
          // Since the timeline is at the bottom, moving mouse UP increases height.
          // We need the bounding rect of the container to know where the 'bottom' is fixed.
          // Actually, in this layout, the timeline is in a flex container. 
          // An easier way is just deltaY.
          const newHeight = Math.max(128, Math.min(600, height - e.movementY));
          setHeight(newHeight);
      };

      const handleResizeUp = () => {
          setIsResizingHeight(false);
      };

      window.addEventListener('mousemove', handleResizeMove);
      window.addEventListener('mouseup', handleResizeUp);
      return () => {
          window.removeEventListener('mousemove', handleResizeMove);
          window.removeEventListener('mouseup', handleResizeUp);
      };
  }, [isResizingHeight, height]);


  // --- WHEEL ZOOM HANDLER ---
  const handleWheel = (e: React.WheelEvent) => {
      if (!e.altKey || !setZoomLevel || !scrollContainerRef.current || !trackRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const scrollContainer = scrollContainerRef.current;
      const rect = scrollContainer.getBoundingClientRect();
      const mouseX = e.clientX - rect.left; // Mouse X relative to visible container
      
      // Calculate the absolute X position in the *scrollable content*
      const scrollLeft = scrollContainer.scrollLeft;
      const absoluteX = scrollLeft + mouseX;
      
      // Calculate ratio (0 to 1) of where the mouse is in the total content width
      const contentWidth = trackRef.current.offsetWidth;
      const ratio = absoluteX / contentWidth;

      // New Zoom calculation
      // Slower zoom speed for finer control
      const zoomFactor = 1.1; 
      let newZoom = e.deltaY > 0 ? zoomLevel / zoomFactor : zoomLevel * zoomFactor;

      // Clamp
      newZoom = Math.max(1, Math.min(maxZoom, newZoom));

      if (newZoom !== zoomLevel) {
          // Save the focal point data to restore scroll position AFTER render
          lastZoomFocusRef.current = { ratio, mouseX };
          setZoomLevel(newZoom);
      }
  };

  // --- RESTORE SCROLL POSITION AFTER ZOOM ---
  useLayoutEffect(() => {
      if (lastZoomFocusRef.current && trackRef.current && scrollContainerRef.current) {
          const { ratio, mouseX } = lastZoomFocusRef.current;
          
          // New content width after zoom render
          const newContentWidth = trackRef.current.offsetWidth;
          
          // Calculate where that ratio is now in pixels
          const newAbsoluteX = newContentWidth * ratio;
          
          // Scroll so that newAbsoluteX is at mouseX
          scrollContainerRef.current.scrollLeft = newAbsoluteX - mouseX;
          
          // Clear the ref
          lastZoomFocusRef.current = null;
      }
  }, [zoomLevel]); // Run immediately after zoomLevel changes and DOM updates


  // --- DRAG HANDLERS ---
  const handleMouseDown = (e: React.MouseEvent, type: 'start' | 'end' | 'scrub') => {
    // Middle Mouse -> Pan
    if (e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
        if (scrollContainerRef.current) {
            setIsDragging('pan');
            dragStartRef.current = {
                x: e.clientX,
                scrollLeft: scrollContainerRef.current.scrollLeft
            };
        }
        return;
    }

    // Only allow Left Mouse for scrub/resize
    if (e.button !== 0) return;

    e.stopPropagation();
    e.preventDefault();
    
    if (isFastMode && (type === 'start' || type === 'end')) return;

    setIsDragging(type);
    
    if (type === 'scrub') {
        const time = getTimeFromEvent(e);
        onSeek(time);
    }
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      
      if (isDragging === 'pan') {
          if (scrollContainerRef.current) {
              const delta = e.clientX - dragStartRef.current.x;
              scrollContainerRef.current.scrollLeft = dragStartRef.current.scrollLeft - delta;
          }
          return;
      }

      const time = getTimeFromEvent(e);
      
      if (isDragging === 'scrub') {
        onSeek(time);
      } else if (isDragging === 'start') {
        const newStart = Math.max(0, Math.min(time, endTime - 0.1));
        onRangeChange(newStart, endTime);
      } else if (isDragging === 'end') {
        const newEnd = Math.min(duration, Math.max(time, startTime + 0.1));
        onRangeChange(startTime, newEnd);
      }
    };

    const handleMouseUp = () => {
      setIsDragging(null);
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, duration, endTime, startTime, onSeek, onRangeChange]);

  // --- DRAW WAVEFORM ---
  useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || !audioBuffer || !trackRef.current) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = trackRef.current.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      ctx.fillStyle = 'rgba(96, 165, 250, 0.6)'; 
      
      const data = audioBuffer.getChannelData(0); 
      
      const barWidth = 2; 
      const step = Math.ceil(data.length / (canvas.width / barWidth));
      const amp = canvas.height / 2;
      
      ctx.beginPath();
      for (let i = 0; i < canvas.width; i += barWidth) {
          let min = 1.0;
          let max = -1.0;
          
          const stepIndex = Math.floor(i / barWidth) * step;
          
          for (let j = 0; j < step; j++) {
              if (stepIndex + j >= data.length) break;
              
              const datum = data[stepIndex + j];
              if (datum < min) min = datum;
              if (datum > max) max = datum;
          }
          
          if (min > max) { min=0; max=0; }
          
          ctx.fillRect(i, (1 + min) * amp, barWidth, Math.max(1, (max - min) * amp));
      }
  }, [audioBuffer, zoomLevel, duration, height]); // Redraw when height changes


  const leftPos = getPercentage(startTime);
  const rightPos = getPercentage(endTime);
  const currentPos = getPercentage(currentTime);

  return (
    <div 
        className="w-full bg-surface rounded-lg p-4 pb-4 flex flex-col justify-center select-none relative transition-all duration-75"
        style={{ height: `${height}px` }}
    >
        {/* Resize Handle */}
        <div 
            className="absolute top-0 left-0 right-0 h-3 cursor-row-resize flex items-center justify-center hover:bg-slate-700/50 group/handle z-50 rounded-t-lg"
            onMouseDown={handleResizeStart}
        >
            <div className="w-12 h-1 bg-slate-600 rounded-full group-hover/handle:bg-primary/50 transition-colors" />
        </div>

       {/* Fixed Header Labels */}
       <div className="flex justify-between text-xs text-gray-400 mb-2 font-mono px-1 mt-2 shrink-0">
          <span className={isFastMode ? "text-accent font-bold" : ""}>{formatTime(startTime)}</span>
          <div className="flex gap-4">
             <span className="text-primary font-bold">{formatTime(currentTime)}</span>
             {isFastMode && <span className="text-gray-600 italic">Turbo</span>}
          </div>
          {!isFastMode && <span>{formatTime(endTime)}</span>}
       </div>

      {/* Scrollable Container */}
      <div 
        ref={scrollContainerRef}
        onWheel={handleWheel}
        className="w-full flex-1 overflow-x-auto overflow-y-hidden custom-scrollbar relative rounded bg-slate-800/50"
      >
          {/* Inner Track (Scalable) */}
          <div 
            ref={trackRef}
            className={`relative h-full bg-slate-700 group ${isDragging === 'pan' ? 'cursor-grabbing' : 'cursor-pointer'}`}
            style={{ width: `${zoomLevel * 100}%`, minWidth: '100%' }}
            onMouseDown={(e) => handleMouseDown(e, 'scrub')}
          >
            {/* Waveform Canvas */}
            <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

            {/* Progress Fill (Current Time) */}
            <div 
                className="absolute top-0 bottom-0 left-0 bg-slate-600 opacity-30 pointer-events-none rounded-l"
                style={{ width: `${currentPos}%` }}
            />

            {/* Standard Mode: Range Bar & Handles */}
            {!isFastMode && (
                <>
                    <div 
                      className="absolute top-1 bottom-1 bg-primary/20 border-t border-b border-primary/50"
                      style={{ left: `${leftPos}%`, width: `${rightPos - leftPos}%` }}
                    />
                    <div 
                      className="absolute top-0 bottom-0 w-4 -ml-2 bg-primary/80 hover:bg-primary cursor-ew-resize flex items-center justify-center rounded-l z-20 group-hover:bg-primary shadow-lg"
                      style={{ left: `${leftPos}%` }}
                      onMouseDown={(e) => handleMouseDown(e, 'start')}
                    >
                        <div className="w-1 h-6 bg-white/50 rounded-full" />
                    </div>
                    <div 
                      className="absolute top-0 bottom-0 w-4 -ml-2 bg-primary/80 hover:bg-primary cursor-ew-resize flex items-center justify-center rounded-r z-20 group-hover:bg-primary shadow-lg"
                      style={{ left: `${rightPos}%` }}
                      onMouseDown={(e) => handleMouseDown(e, 'end')}
                    >
                        <div className="w-1 h-6 bg-white/50 rounded-full" />
                    </div>
                </>
            )}

            {/* Fast Mode: Cut Marker */}
            {isFastMode && (
                <>
                    <div 
                        className="absolute top-0 bottom-0 w-0.5 bg-accent z-10"
                        style={{ left: `${leftPos}%` }}
                    >
                        <div className="absolute -top-3 -left-2 bg-accent text-white text-[10px] font-bold px-1 rounded-sm shadow-sm flex items-center gap-1 z-30">
                            IN
                        </div>
                        {currentTime > startTime && (
                            <div 
                                className="absolute top-0 bottom-0 left-0 bg-accent/10 border-t border-b border-accent/30 dashed"
                                style={{ width: `${(trackRef.current?.getBoundingClientRect().width || 0) * ((currentTime - startTime) / duration)}px`, minWidth: '1px' }} 
                            />
                        )}
                    </div>
                    {currentTime > startTime && (
                        <div 
                            className="absolute top-0 bottom-0 w-0.5 bg-accent/50 z-10 border-r border-accent border-dashed"
                            style={{ left: `${currentPos}%` }}
                        />
                    )}
                </>
            )}

            {/* Playhead */}
            <div 
                className="absolute top-[-6px] bottom-[-6px] w-4 -ml-2 z-30 cursor-grab active:cursor-grabbing group-hover:opacity-100 flex justify-center"
                style={{ left: `${currentPos}%` }}
                onMouseDown={(e) => handleMouseDown(e, 'scrub')}
            >
                <div className={`w-0.5 h-full shadow-[0_0_10px_rgba(255,255,255,0.8)] relative ${isFastMode ? 'bg-accent' : 'bg-white'}`}>
                    <div className={`absolute -top-1.5 -left-1.5 w-3.5 h-3.5 rounded-full shadow-sm ${isFastMode ? 'bg-accent' : 'bg-white'}`} />
                </div>
            </div>
          </div>
      </div>
      
      <div className="mt-2 text-center text-xs text-gray-500 shrink-0">
        {isFastMode 
            ? <span className="text-accent">Turbo-Modus: Setze Startpunkt (I) und drücke OUT (O) zum Schneiden</span>
            : "Alt + Mausrad zum Zoomen. Oben ziehen zum Vergrößern. Mausrad zum Pannen gedrückt halten."
        }
      </div>
    </div>
  );
};

export default Timeline;