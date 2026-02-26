import React, { useState } from 'react';
import { Clip } from '../types';
import { formatTime } from '../utils';
import { Trash2, Play, Download, Scissors, Image as ImageIcon, Camera, Edit2, Check, X, CheckSquare, Square } from 'lucide-react';

interface ClipListProps {
  clips: Clip[];
  activeClipId: string | null;
  selectedClipIds: Set<string>;
  onDelete: (id: string) => void;
  onPlay: (clip: Clip) => void;
  onExportSingle: (clip: Clip) => void;
  onUpdateThumbnail: (clipId: string) => void;
  onRename: (clipId: string, newName: string) => void;
  onToggleClipSelection: (clipId: string) => void;
  onToggleAllClips: () => void;
}

const ClipList: React.FC<ClipListProps> = ({ 
  clips, 
  activeClipId, 
  selectedClipIds,
  onDelete, 
  onPlay, 
  onExportSingle, 
  onUpdateThumbnail,
  onRename,
  onToggleClipSelection,
  onToggleAllClips
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const startEditing = (clip: Clip) => {
    setEditingId(clip.id);
    setEditName(clip.name);
  };

  const saveEditing = () => {
    if (editingId && editName.trim()) {
      onRename(editingId, editName.trim());
    }
    setEditingId(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
  };

  const allSelected = clips.length > 0 && selectedClipIds.size === clips.length;
  const isIndeterminate = selectedClipIds.size > 0 && selectedClipIds.size < clips.length;

  return (
    <div className="flex flex-col h-full bg-surface border-l border-slate-700 w-80">
      <div className="p-4 border-b border-slate-700 flex flex-col gap-2">
        <div className="flex items-center gap-2">
            <Scissors className="w-5 h-5 text-primary" />
            <h2 className="font-bold text-lg">Meine Clips ({clips.length})</h2>
        </div>
        
        {/* Bulk Selection Header */}
        {clips.length > 0 && (
            <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-700/50">
                <button 
                    onClick={onToggleAllClips}
                    className="flex items-center gap-2 text-sm text-gray-400 hover:text-white transition-colors"
                >
                    {allSelected ? <CheckSquare className="w-4 h-4 text-primary" /> : <Square className={`w-4 h-4 ${isIndeterminate ? 'text-gray-300 fill-gray-500/50' : ''}`} />}
                    <span>{selectedClipIds.size} ausgewählt</span>
                </button>
            </div>
        )}
      </div>
      
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {clips.length === 0 ? (
          <div className="text-gray-500 text-center mt-10 text-sm">
            <p className="mb-2">Noch keine Clips erstellt.</p>
            <p>Wähle einen Bereich und nutze "Clip erstellen" (C) oder aktiviere den Turbo-Modus.</p>
          </div>
        ) : (
          clips.map((clip) => {
            const isSelected = selectedClipIds.has(clip.id);
            
            return (
            <div 
              key={clip.id}
              onClick={() => onPlay(clip)}
              className={`p-3 rounded-lg border transition-all cursor-pointer relative ${
                activeClipId === clip.id 
                  ? 'bg-primary/20 border-primary shadow-lg shadow-primary/10' 
                  : 'bg-slate-800 border-slate-700 hover:border-slate-500'
              }`}
            >
              <div className="flex justify-between items-start mb-2 gap-2">
                {/* Selection Checkbox (Left of Thumb) */}
                <div 
                    className="flex items-center justify-center pt-2 px-1"
                    onClick={(e) => { e.stopPropagation(); onToggleClipSelection(clip.id); }}
                >
                     {isSelected ? <CheckSquare className="w-5 h-5 text-primary hover:text-primary/80" /> : <Square className="w-5 h-5 text-gray-500 hover:text-gray-300" />}
                </div>

                {/* Thumbnail Preview */}
                <div className="w-16 h-9 bg-black rounded overflow-hidden flex-shrink-0 border border-slate-600 relative group">
                    {clip.thumbnail ? (
                        <img src={clip.thumbnail} alt="Thumb" className="w-full h-full object-cover" />
                    ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-600">
                            <ImageIcon className="w-4 h-4" />
                        </div>
                    )}
                </div>

                <div className="flex-1 min-w-0">
                    {editingId === clip.id ? (
                      <div className="flex items-center gap-1 mb-1" onClick={(e) => e.stopPropagation()}>
                        <input 
                          type="text" 
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-xs text-white w-full focus:outline-none focus:border-primary"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEditing();
                            if (e.key === 'Escape') cancelEditing();
                          }}
                        />
                        <button onClick={saveEditing} className="text-green-400 hover:text-green-300"><Check className="w-3 h-3" /></button>
                        <button onClick={cancelEditing} className="text-red-400 hover:text-red-300"><X className="w-3 h-3" /></button>
                      </div>
                    ) : (
                      <div className="flex justify-between items-start group/title">
                          <span className="font-medium text-sm truncate pr-1 text-white" title={clip.name}>{clip.name}</span>
                          <div className="flex items-center gap-1 opacity-0 group-hover/title:opacity-100 transition-opacity">
                            <button 
                              onClick={(e) => { e.stopPropagation(); startEditing(clip); }}
                              className="text-gray-400 hover:text-white transition-colors"
                              title="Umbenennen"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button 
                              onClick={(e) => { e.stopPropagation(); onDelete(clip.id); }}
                              className="text-gray-400 hover:text-red-400 transition-colors"
                              title="Clip entfernen"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                      </div>
                    )}
                    <div className="flex items-center gap-2 text-xs text-gray-400 font-mono mt-1">
                        <span className="text-green-400">{formatTime(clip.startTime)}</span>
                        <span>-</span>
                        <span className="text-red-400">{formatTime(clip.endTime)}</span>
                    </div>
                </div>
              </div>
              
              <div className="flex gap-2 mt-2" onClick={(e) => e.stopPropagation()}>
                <button 
                  onClick={() => onPlay(clip)}
                  className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded text-xs font-medium transition-colors ${
                    activeClipId === clip.id ? 'bg-primary text-white hover:bg-blue-600' : 'bg-slate-700 hover:bg-slate-600 text-gray-200'
                  }`}
                  title="Vorschau abspielen"
                >
                  <Play className="w-3 h-3" /> {activeClipId === clip.id ? 'Aktiv' : 'Vorschau'}
                </button>
                <button 
                  onClick={() => onUpdateThumbnail(clip.id)}
                  className="flex-none w-8 flex items-center justify-center bg-slate-700 hover:bg-slate-600 rounded transition-colors text-gray-300 hover:text-white"
                  title="Aktuelles Videobild als Thumbnail setzen"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => onExportSingle(clip)}
                  className="flex-none w-8 flex items-center justify-center bg-slate-700 hover:bg-slate-600 rounded transition-colors text-primary"
                  title="Diesen Clip exportieren"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default ClipList;