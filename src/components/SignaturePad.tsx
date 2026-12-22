import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

export interface SignaturePadHandle {
  clear: () => void;
  exportSignature: () => string | null;
}

interface SignaturePadProps {
  onChange: (hasSignature: boolean) => void;
  disabled?: boolean;
}

const SignaturePad = forwardRef<SignaturePadHandle, SignaturePadProps>(
  ({ onChange, disabled = false }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawingRef = useRef(false);
    const hasDrawnRef = useRef(false);

    const clear = () => {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (canvas && context) {
        context.clearRect(0, 0, canvas.width, canvas.height);
      }
      drawingRef.current = false;
      hasDrawnRef.current = false;
      onChange(false);
    };

    useImperativeHandle(ref, () => ({
      clear,
      exportSignature: () => {
        const canvas = canvasRef.current;
        if (!canvas || !hasDrawnRef.current) return null;
        return canvas.toDataURL("image/png");
      },
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const resize = () => {
        const bounds = canvas.getBoundingClientRect();
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.round((bounds.width || 600) * ratio));
        const height = Math.max(1, Math.round((bounds.height || 180) * ratio));
        if (canvas.width === width && canvas.height === height) return;
        canvas.width = width;
        canvas.height = height;
        if (hasDrawnRef.current) {
          hasDrawnRef.current = false;
          drawingRef.current = false;
          onChange(false);
        }
      };

      resize();
      const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
      observer?.observe(canvas);
      window.addEventListener("resize", resize);
      return () => {
        observer?.disconnect();
        window.removeEventListener("resize", resize);
      };
    }, [onChange]);

    const pointFromEvent = (event: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current!;
      const bounds = canvas.getBoundingClientRect();
      const width = bounds.width || canvas.width;
      const height = bounds.height || canvas.height;
      return {
        x: ((event.clientX - bounds.left) / width) * canvas.width,
        y: ((event.clientY - bounds.top) / height) * canvas.height,
      };
    };

    const beginStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (disabled || event.button !== 0) return;
      event.preventDefault();
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;

      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      context.strokeStyle = "hsl(var(--foreground))";
      context.lineWidth = 2.2 * ratio;
      context.lineCap = "round";
      context.lineJoin = "round";

      const point = pointFromEvent(event);
      context.beginPath();
      context.moveTo(point.x, point.y);
      context.lineTo(point.x + 0.01, point.y + 0.01);
      context.stroke();
      drawingRef.current = true;
      hasDrawnRef.current = true;
      onChange(true);
      canvas.setPointerCapture?.(event.pointerId);
    };

    const continueStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawingRef.current || disabled) return;
      event.preventDefault();
      const context = canvasRef.current?.getContext("2d");
      if (!context) return;
      const point = pointFromEvent(event);
      context.lineTo(point.x, point.y);
      context.stroke();
    };

    const endStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
      drawingRef.current = false;
      const canvas = canvasRef.current;
      if (canvas?.hasPointerCapture?.(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    };

    return (
      <div>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Signature drawing area. Use a mouse, touch, or stylus to sign."
          className="h-44 w-full touch-none rounded-md border-2 border-input bg-card shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          onPointerDown={beginStroke}
          onPointerMove={continueStroke}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
          onContextMenu={(event) => event.preventDefault()}
        />
        <p className="mt-2 text-xs text-muted-foreground">
          Sign inside the box. Use Retry to clear this draft and sign again.
        </p>
      </div>
    );
  },
);

SignaturePad.displayName = "SignaturePad";

export default SignaturePad;
