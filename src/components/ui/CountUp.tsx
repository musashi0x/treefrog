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

  const [displayValue, setDisplayValue] = useState<number>(value);
  const prevValueRef = useRef<number>(skipAnimation ? value : 0);

  useEffect(() => {
    if (skipAnimation) {
      prevValueRef.current = value;
      return;
    }

    const from = prevValueRef.current;
    prevValueRef.current = value;

    const controls = animate(from, value, {
      duration: 0.45,
      ease: 'easeOut',
      onUpdate: (latest) => setDisplayValue(latest),
      onComplete: () => setDisplayValue(value),
    });

    return () => {
      controls.stop();
    };
  }, [value, skipAnimation]);

  const rendered = skipAnimation ? format(value) : format(displayValue);

  return <span className={className}>{rendered}</span>;
}
