import { useEffect, useRef, useState } from 'react';
import { Download, FileCode2, Maximize2, Printer, X } from 'lucide-react';
import { POSTER_HEIGHT, POSTER_WIDTH, renderVictoryPoster } from './posterRenderer';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lightboxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);

  useEffect(() => {
    let active = true;

    async function drawPoster() {
      const canvas = canvasRef.current;
      if (!canvas) return;

      renderVictoryPoster(canvas);

      try {
        await Promise.all([
          document.fonts.load("900 116px 'Playfair Display'"),
          document.fonts.load("800 58px 'Playfair Display'"),
          document.fonts.load("600 31px 'Plus Jakarta Sans'"),
          document.fonts.load("700 62px 'Hind Siliguri'"),
        ]);
        await document.fonts.ready;
      } catch {
        // Fallback system fonts remain active if font API rejects
      }

      if (active && canvasRef.current) {
        renderVictoryPoster(canvasRef.current);
        setFontsLoaded(true);
      }
    }

    drawPoster();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!inspectOpen) return;
    if (lightboxCanvasRef.current) {
      renderVictoryPoster(lightboxCanvasRef.current);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectOpen]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'victory-day-1971-poster.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleDownloadPrintPng = () => {
    const offscreen = document.createElement('canvas');
    renderVictoryPoster(offscreen, 2);
    const link = document.createElement('a');
    link.download = 'victory-day-1971-poster-2160x2880.png';
    link.href = offscreen.toDataURL('image/png');
    link.click();
  };

  const handleDownloadHtml = () => {
    const link = document.createElement('a');
    link.download = 'victory-day-1971-poster.html';
    link.href = '/victory-day-poster.html';
    link.click();
  };

  return (
    <main className="min-h-screen w-full bg-[#f2efe9] text-stone-900 flex flex-col items-center justify-center px-5 py-7 gap-5">
      <div className="relative bg-[#fbf9f5] p-3.5 border border-stone-900/10 shadow-[0_28px_64px_-18px_rgba(15,23,18,0.26),0_6px_16px_rgba(0,0,0,0.06)]">
        <canvas
          ref={canvasRef}
          width={POSTER_WIDTH}
          height={POSTER_HEIGHT}
          aria-label="Victory Day 1971 Bangladesh procedural canvas poster"
          className="block w-[min(88vw,540px,calc((100vh-150px)*0.75))] h-auto aspect-[3/4] bg-[#04140e]"
        />
        <button
          type="button"
          onClick={() => setInspectOpen(true)}
          aria-label="Inspect full-screen poster"
          title="Inspect full-screen"
          className="absolute bottom-6 right-6 inline-flex items-center justify-center w-9 h-9 rounded-md bg-stone-950/70 text-stone-100 hover:bg-stone-950/90 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
        >
          <Maximize2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={handleDownloadPng}
          disabled={!fontsLoaded}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#0b271a] text-[#f5f3ea] text-sm font-semibold hover:bg-[#143d2a] active:translate-y-px transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b271a]"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Download PNG
        </button>

        <button
          type="button"
          onClick={handleDownloadPrintPng}
          disabled={!fontsLoaded}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white text-stone-800 border border-stone-300 text-sm font-medium hover:bg-stone-50 active:translate-y-px transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-700"
        >
          <Printer className="w-4 h-4 text-stone-600" aria-hidden="true" />
          Export 2× Print
        </button>

        <button
          type="button"
          onClick={handleDownloadHtml}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white text-stone-800 border border-stone-300 text-sm font-medium hover:bg-stone-50 active:translate-y-px transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-700"
        >
          <FileCode2 className="w-4 h-4 text-stone-600" aria-hidden="true" />
          Download HTML
        </button>

        <span className="text-xs text-stone-500 whitespace-nowrap pl-1 tabular-nums">
          1080 × 1440 · Pure HTML5 Canvas
        </span>
      </div>

      {inspectOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full-screen poster preview"
          onClick={() => setInspectOpen(false)}
          className="fixed inset-0 z-50 bg-stone-950/92 flex items-center justify-center p-4 sm:p-8"
        >
          <button
            type="button"
            onClick={() => setInspectOpen(false)}
            aria-label="Close full-screen preview"
            className="fixed top-5 right-5 inline-flex items-center justify-center w-10 h-10 rounded-md bg-stone-900 text-stone-100 border border-stone-700 hover:bg-stone-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
          <canvas
            ref={lightboxCanvasRef}
            width={POSTER_WIDTH}
            height={POSTER_HEIGHT}
            onClick={(e) => e.stopPropagation()}
            className="block max-h-[92vh] max-w-[92vw] w-auto h-auto aspect-[3/4] shadow-2xl"
          />
        </div>
      )}
    </main>
  );
}
