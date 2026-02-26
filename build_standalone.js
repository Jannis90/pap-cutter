const fs = require('fs');
const path = require('path');

// --- KONFIGURATION ---
const OUTPUT_FILE = 'standalone_player.html';

// Die Dateien in der Reihenfolge, wie sie geladen werden müssen (Abhängigkeiten zuerst)
const SOURCE_FILES = [
    'utils.ts',
    'types.ts',
    'components/Timeline.tsx',
    'components/ClipList.tsx',
    'App.tsx'
];

// HTML Template Header
const HTML_HEAD = `<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>PAP Cutter - Standalone</title>
    
    <!-- 1. STYLE: Tailwind & Custom CSS -->
    <script src="https://cdn.tailwindcss.com"></script>
    <script>
      tailwind.config = {
        theme: {
          extend: {
            colors: {
              background: '#0f172a',
              surface: '#1e293b',
              primary: '#3b82f6',
              accent: '#f43f5e',
            }
          }
        }
      }
    </script>
    <style>
      ::-webkit-scrollbar { width: 8px; height: 8px; }
      ::-webkit-scrollbar-track { background: #0f172a; }
      ::-webkit-scrollbar-thumb { background: #334155; border-radius: 4px; }
      ::-webkit-scrollbar-thumb:hover { background: #475569; }
      input[type=range]::-webkit-slider-thumb {
        -webkit-appearance: none; pointer-events: all; width: 16px; height: 16px;
        -webkit-border-radius: 50%; border-radius: 50%; background-color: white;
        cursor: pointer; z-index: 10; position: relative;
      }
      .custom-scrollbar { scrollbar-width: thin; scrollbar-color: #334155 #0f172a; }
      
      /* Loading Overlay */
      #app-loading { position: fixed; inset: 0; background: #0f172a; color: white; display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 9999; }
      .spinner { width: 40px; height: 40px; border: 4px solid #334155; border-top-color: #3b82f6; border-radius: 50%; animation: spin 1s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
    
    <!-- 2. LIBRARIES (Globals/UMD) -->
    <!-- React & DOM -->
    <script crossorigin src="https://unpkg.com/react@18.2.0/umd/react.production.min.js"></script>
    <script crossorigin src="https://unpkg.com/react-dom@18.2.0/umd/react-dom.production.min.js"></script>
    
    <!-- Babel for JSX/TS -->
    <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
    
    <!-- JSZip -->
    <script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>
    
    <!-- Lucide Icons -->
    <script src="https://unpkg.com/lucide@0.294.0/dist/umd/lucide.min.js"></script>
</head>
<body class="bg-background text-white h-screen overflow-hidden">
    <div id="app-loading">
        <div class="spinner mb-4"></div>
        <h2 class="text-xl font-bold">Lade Editor...</h2>
    </div>

    <div id="root" class="h-full"></div>

    <!-- MAIN APP SCRIPT -->
    <script type="text/babel" data-presets="react,typescript">
`;

// Helper Code für Icons und React Globals
const SHIM_CODE = `
        // --- GLOBALS SETUP ---
        const { useState, useRef, useEffect, useCallback, useLayoutEffect } = React;
        const JSZip = window.JSZip;

        // --- ICON SYSTEM SHIM ---
        // Dies emuliert 'lucide-react' basierend auf der globalen 'lucide' Variable
        const LucideIcon = ({ name, size = 24, color = "currentColor", strokeWidth = 2, className = "", ...props }) => {
            const iconData = window.lucide && window.lucide.icons ? window.lucide.icons[name] : null;
            if (!iconData) return <span className={className}>?</span>;
            const [tag, attrs, children] = iconData;
            const renderChildren = (childList) => {
                return childList.map((child, index) => {
                    const [childTag, childAttrs] = child;
                    return React.createElement(childTag, { ...childAttrs, key: index });
                });
            };
            return React.createElement(tag, { ...attrs, width: size, height: size, stroke: color, strokeWidth: strokeWidth, className: className, ...props }, renderChildren(children));
        };

        // Helper um Komponenten für alle Icons zu erstellen, die im Code importiert werden
        const createIcon = (name) => (props) => <LucideIcon name={name} {...props} />;
        
        // Globale Icon Definitionen (damit die JSX <Play /> Aufrufe funktionieren)
        const Upload = createIcon("Upload");
        const Play = createIcon("Play");
        const Pause = createIcon("Pause");
        const Plus = createIcon("Plus");
        const Video = createIcon("Video");
        const Film = createIcon("Film");
        const Loader2 = createIcon("Loader2");
        const Download = createIcon("Download");
        const AlertCircle = createIcon("AlertCircle");
        const Menu = createIcon("Menu");
        const Camera = createIcon("Camera");
        const Save = createIcon("Save");
        const FolderOpen = createIcon("FolderOpen");
        const Scissors = createIcon("Scissors");
        const ArrowRightFromLine = createIcon("ArrowRightFromLine");
        const ArrowLeftFromLine = createIcon("ArrowLeftFromLine");
        const Zap = createIcon("Zap");
        const FastForward = createIcon("FastForward");
        const Rewind = createIcon("Rewind");
        const SkipBack = createIcon("SkipBack");
        const SkipForward = createIcon("SkipForward");
        const RotateCcw = createIcon("RotateCcw");
        const ZoomIn = createIcon("ZoomIn");
        const ZoomOut = createIcon("ZoomOut");
        const Volume2 = createIcon("Volume2");
        const VolumeX = createIcon("VolumeX");
        const Maximize = createIcon("Maximize");
        const Music = createIcon("Music");
        const X = createIcon("X");
        const CheckSquare = createIcon("CheckSquare");
        const Square = createIcon("Square");
        const Files = createIcon("Files");
        const CheckCircle2 = createIcon("CheckCircle2");
        const Image = createIcon("Image"); // Mapping 'Image' to lucide icon
        const ImageIcon = createIcon("Image"); // Mapping alias
        const Edit2 = createIcon("Edit2");
        const Trash2 = createIcon("Trash2");
        const Check = createIcon("Check");
        const GripHorizontal = createIcon("GripHorizontal");

        // --- ENDE SHIM ---

`;

// Footer Code zum Starten der App
const HTML_FOOTER = `
        // --- MOUNT APP ---
        const root = ReactDOM.createRoot(document.getElementById('root'));
        root.render(<App />);
        
        // Loader entfernen
        setTimeout(() => {
            const loader = document.getElementById('app-loading');
            if(loader) loader.style.display = 'none';
        }, 100);
    </script>
</body>
</html>
`;

function processFileContent(content) {
    let processed = content;

    // 1. Entferne alle Import-Statements
    processed = processed.replace(/^import .*[\r\n]*/gm, '');

    // 2. Entferne 'export default'
    processed = processed.replace(/export default \w+;/g, '');
    
    // 3. Entferne 'export' vor const, function, interface, type
    processed = processed.replace(/export (const|function|interface|type|class)/g, '$1');

    // 4. Entferne 'export { ... }' am Ende von Dateien falls vorhanden
    processed = processed.replace(/export \{.*\};/g, '');

    return processed;
}

function build() {
    console.log("Start Building Standalone Version...");
    
    let combinedScript = SHIM_CODE;

    for (const file of SOURCE_FILES) {
        const filePath = path.join(__dirname, file);
        if (fs.existsSync(filePath)) {
            console.log(`Processing ${file}...`);
            const content = fs.readFileSync(filePath, 'utf8');
            combinedScript += `\n// --- SOURCE: ${file} ---\n`;
            combinedScript += processFileContent(content);
            combinedScript += `\n`;
        } else {
            console.error(`WARNUNG: Datei nicht gefunden: ${file}`);
        }
    }

    const finalHtml = HTML_HEAD + combinedScript + HTML_FOOTER;

    fs.writeFileSync(OUTPUT_FILE, finalHtml);
    console.log(`\nERFOLGREICH! Datei erstellt: ${OUTPUT_FILE}`);
    console.log(`Öffne ${OUTPUT_FILE} direkt in deinem Browser.`);
}

build();
