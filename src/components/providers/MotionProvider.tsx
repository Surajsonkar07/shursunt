"use client";

import { LazyMotion, domAnimation, MotionConfig } from "motion/react";

/** Loads only the DOM animation features (no layout/drag) and honours reduced-motion. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
    return (
        <LazyMotion features={domAnimation} strict>
            <MotionConfig reducedMotion="user">{children}</MotionConfig>
        </LazyMotion>
    );
}
