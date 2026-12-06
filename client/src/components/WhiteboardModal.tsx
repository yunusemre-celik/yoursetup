import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Socket } from 'socket.io-client';
import { Eraser, Paintbrush, Trash2, Undo2, X } from 'lucide-react';

export interface WhiteboardStroke {
  id: string;
  userId?: number;
  color: string;
  size: number;
  points: Array<[number, number]>;
}

export interface WhiteboardModalProps {
  open: boolean;
  onClose: () => void;
  socket: Socket | null;
  currentUserId: number;
}

const CANVAS_BG = '#1E1F22';
const BRUSH_SIZES = [2, 5, 10, 20] as const;

function drawStrokeOnContext(
  ctx: CanvasRenderingContext2D,
  stroke: WhiteboardStroke,
  width: number,
  height: number
) {
  if (!stroke.points || stroke.points.length === 0) return;

  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.points.length === 1) {
    const [nx, ny] = stroke.points[0];
    ctx.beginPath();
    ctx.arc(nx * width, ny * height, stroke.size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  const [x0, y0] = stroke.points[0];
  ctx.moveTo(x0 * width, y0 * height);
  for (let i = 1; i < stroke.points.length; i++) {
    const [nx, ny] = stroke.points[i];
    ctx.lineTo(nx * width, ny * height);
  }
  ctx.stroke();
  ctx.restore();
}

export function WhiteboardModal({
  open,
  onClose,
  socket,
  currentUserId,
}: WhiteboardModalProps) {
  const [color, setColor] = useState('#FFFFFF');
  const [brushSize, setBrushSize] = useState<number>(5);
  const [eraser, setEraser] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const strokesRef = useRef<WhiteboardStroke[]>([]);
  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);
  const isDrawingRef = useRef(false);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 800, height: 500 });

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    ctx.fillStyle = CANVAS_BG;
    ctx.fillRect(0, 0, width, height);

    for (const s of strokesRef.current) {
      drawStrokeOnContext(ctx, s, width, height);
    }
    if (activeStrokeRef.current) {
      drawStrokeOnContext(ctx, activeStrokeRef.current, width, height);
    }
  }, []);

  // ResizeObserver for crisp HiDPI canvas rendering
  useEffect(() => {
    if (!open) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width));
      const height = Math.max(200, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      sizeRef.current = { width, height };
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      redrawAll();
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [open, redrawAll]);

  // Socket.IO sync
  useEffect(() => {
    if (!open || !socket) return;

    const handleState = (payload: WhiteboardStroke[] | { strokes?: WhiteboardStroke[] }) => {
      const list = Array.isArray(payload) ? payload : (payload?.strokes ?? []);
      strokesRef.current = list;
      redrawAll();
    };

    const handleStroke = (stroke: WhiteboardStroke) => {
      if (!stroke?.id) return;
      if (strokesRef.current.some((s) => s.id === stroke.id)) return;
      strokesRef.current = [...strokesRef.current, stroke];
      redrawAll();
    };

    socket.on('wb:state', handleState);
    socket.on('wb:stroke', handleStroke);
    socket.emit('wb:get');

    return () => {
      socket.off('wb:state', handleState);
      socket.off('wb:stroke', handleStroke);
    };
  }, [open, redrawAll, socket]);

  if (!open) return null;

  function getNormalizedPoint(e: PointerEvent<HTMLCanvasElement>): [number, number] {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return [Number(x.toFixed(4)), Number(y.toFixed(4))];
  }

  function handlePointerDown(e: PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    const stroke: WhiteboardStroke = {
      id: `${currentUserId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: currentUserId,
      color: eraser ? CANVAS_BG : color,
      size: eraser ? Math.max(brushSize * 2, 12) : brushSize,
      points: [pt],
    };
    isDrawingRef.current = true;
    activeStrokeRef.current = stroke;
    redrawAll();
  }

  function handlePointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const pt = getNormalizedPoint(e);
    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.002) {
      return;
    }
    pts.push(pt);
    redrawAll();
  }

  function finishStroke() {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const completed = activeStrokeRef.current;
    isDrawingRef.current = false;
    activeStrokeRef.current = null;

    strokesRef.current = [...strokesRef.current, completed];
    redrawAll();
    socket?.emit('wb:stroke', {
      id: completed.id,
      color: completed.color,
      size: completed.size,
      points: completed.points,
    });
  }

  function handleUndo() {
    socket?.emit('wb:undo');
  }

  function handleClear() {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    redrawAll();
    socket?.emit('wb:clear');
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[85vh] bg-[var(--hz-bg-chat,#313338)] rounded-xl border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header & Toolbar */}
        <div className="px-4 py-2.5 bg-[var(--hz-bg-sidebar,#2B2D31)] border-b border-black/30 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Paintbrush className="w-4 h-4 text-[var(--hz-accent,#5865F2)]" />
            <h2 className="text-sm font-semibold text-white">Çizim Tahtası</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Color picker */}
            <label
              title="Renk Seç"
              className="flex items-center gap-1.5 px-2 py-1 rounded bg-[var(--hz-bg-rail,#1E1F22)] border border-white/10 cursor-pointer"
            >
              <input
                type="color"
                value={color}
                onChange={(e) => {
                  setColor(e.target.value);
                  setEraser(false);
                }}
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
              />
              <span className="text-[11px] font-mono text-[#DBDEE1] hidden sm:inline">
                {color.toUpperCase()}
              </span>
            </label>

            {/* Brush sizes */}
            <div className="flex items-center gap-1 bg-[var(--hz-bg-rail,#1E1F22)] rounded p-1 border border-white/10">
              {BRUSH_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setBrushSize(sz)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                    brushSize === sz
                      ? 'bg-[var(--hz-accent,#5865F2)] text-white'
                      : 'text-[#949BA4] hover:text-white'
                  }`}
                >
                  {sz}px
                </button>
              ))}
            </div>

            {/* Eraser toggle */}
            <button
              type="button"
              onClick={() => setEraser((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                eraser
                  ? 'bg-[var(--hz-accent,#5865F2)] text-white'
                  : 'bg-[var(--hz-bg-rail,#1E1F22)] text-[#B5BAC1] hover:text-white border border-white/10'
              }`}
              title="Silgi"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Silgi</span>
            </button>

            {/* Undo */}
            <button
              type="button"
              onClick={handleUndo}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium bg-[var(--hz-bg-rail,#1E1F22)] text-[#B5BAC1] hover:text-white border border-white/10 transition-colors cursor-pointer"
              title="Geri Al"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Geri Al</span>
            </button>

            {/* Clear */}
            <button
              type="button"
              onClick={handleClear}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium bg-[#DA373C]/20 text-[#FA777C] hover:bg-[#DA373C] hover:text-white transition-colors cursor-pointer"
              title="Tahtayı Temizle"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Temizle</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="text-[#949BA4] hover:text-white p-1.5 rounded cursor-pointer"
              title="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Canvas area */}
        <div ref={containerRef} className="flex-1 w-full h-full relative overflow-hidden bg-[#1E1F22]">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className="block w-full h-full touch-none cursor-crosshair"
          />
        </div>
      </div>
    </div>
  );
}
