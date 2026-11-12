"use client";

import { motion, useReducedMotion } from "motion/react";

/** Fades content up once when it scrolls into view. Instant with reduced motion. */
export function Reveal({
    children,
    delay = 0,
    className,
    as = "div",
}: {
    children: React.ReactNode;
    delay?: number;
    className?: string;
    as?: "div" | "li";
}) {
    const reduce = useReducedMotion();
    const Comp = as === "li" ? motion.li : motion.div;
    return (
        <Comp
            className={className}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.3, delay, ease: [0.2, 0.8, 0.2, 1] }}
        >
            {children}
        </Comp>
    );
}
