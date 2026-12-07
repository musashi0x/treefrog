'use client';

import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';

export interface CountUpProps {
  value: number;
  format: (n: number) => string;
  className?: string;
}

export function CountUp({ value, format, className = '' }: CountUpProps) {
  const prefersReducedMotion = useReducedMotion();
  const skipAnimation =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const safeValue = Number.isFinite(value) ? value : 0;

  const [displayValue, setDisplayValue] = useState<number>(safeValue);
  const prevValueRef = useRef<number>(skipAnimation ? safeValue : 0);

  useEffect(() => {
    if (skipAnimation) {
      prevValueRef.current = safeValue;
      return;
    }

    const from = prevValueRef.current;
    prevValueRef.current = safeValue;

    const controls = animate(from, safeValue, {
      duration: 0.5,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => setDisplayValue(latest),
      onComplete: () => setDisplayValue(safeValue),
    });

    return () => {
      controls.stop();
    };
  }, [safeValue, skipAnimation]);

  const rendered = skipAnimation ? format(safeValue) : format(displayValue);

  return <span className={className}>{rendered}</span>;
}
