'use client';

import { useEffect, useRef, useState } from 'react';

type SmoothPriceProps = {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
};

/** Eased numeric transition — avoids harsh price flicker on live ticks. */
export default function SmoothPrice({
  value,
  decimals = 2,
  prefix = '',
  suffix = '',
  className = '',
}: SmoothPriceProps) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(value) || value <= 0) {
      setDisplay(value);
      fromRef.current = value;
      return;
    }

    const from = fromRef.current;
    const to = value;
    if (Math.abs(to - from) < 0.0001) return;

    const start = performance.now();
    const duration = 400;

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (to - from) * eased;
      setDisplay(next);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        fromRef.current = to;
      }
    };

    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [value]);

  if (!Number.isFinite(display) || display <= 0) {
    return <span className={className}>—</span>;
  }

  return (
    <span className={`price-value tabular-nums ${className}`}>
      {prefix}{display.toFixed(decimals)}{suffix}
    </span>
  );
}
