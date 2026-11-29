"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const words = ["پول", "طلا", "سرمایه", "پس‌انداز", "نیکوکاری"];

export function RotatingWord() {
  const [w, setW] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setW((x) => (x + 1) % words.length), 2200);
    return () => clearInterval(t);
  }, []);
  return (
    <span key={w} className="word-in">
      {words[w]}
    </span>
  );
}

export function Tiles() {
  const cells = Array.from({ length: 48 }, (_, i) => i);
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      aria-hidden
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 800 600"
    >
      {cells.map((i) => {
        const x = (i % 8) * 100 + 50,
          y = Math.floor(i / 8) * 100 + 50;
        return (
          <g
            key={i}
            className="tile"
            style={{ animationDelay: `${((i * 37) % 60) / 10}s` }}
            fill="none"
            stroke="#fff"
            strokeWidth="1.2"
          >
            <rect x={x - 30} y={y - 30} width="60" height="60" />
            <rect x={x - 30} y={y - 30} width="60" height="60" transform={`rotate(45 ${x} ${y})`} />
          </g>
        );
      })}
    </svg>
  );
}

export function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

export function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const style: CSSProperties = { transitionDelay: `${delay}ms` };
  return (
    <div ref={ref} style={style} className={`reveal ${seen ? "in" : ""} ${className}`}>
      {children}
    </div>
  );
}
