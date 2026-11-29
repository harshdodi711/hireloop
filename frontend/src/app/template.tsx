"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

/** Fast fade-and-rise on every route change. Remounts per navigation, which is the point. */
export default function Template({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}
