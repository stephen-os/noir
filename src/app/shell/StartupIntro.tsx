import { AnimatePresence, motion } from "framer-motion";
import noirLogo from "@/assets/noir-logo.png";

/**
 * The logo animation over the app while it starts. Not interactive; it fades
 * out when `visible` turns false. The shimmer styles come from shimmer.css.
 */
export function StartupIntro({ visible }: { visible: boolean }) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-background"
          aria-hidden="true"
        >
          {/* Ambient glow */}
          <motion.div
            className="absolute inset-0 pointer-events-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25 }}
            style={{
              background:
                "radial-gradient(800px circle at 50% 55%, color-mix(in oklch, var(--color-primary) 8%, transparent), transparent 65%)",
            }}
          />

          {/* Vignette */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "radial-gradient(1200px circle at 50% 40%, transparent 60%, rgba(0,0,0,0.25))",
            }}
          />

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ type: "spring", stiffness: 280, damping: 22 }}
            className="relative flex flex-col items-center justify-center gap-1"
          >
            {/* The logo slides left; the name reveals to its right */}
            <div className="relative flex items-center justify-center">
              <motion.div
                className="relative z-10"
                initial={{ opacity: 0, x: 0 }}
                animate={{ opacity: 1, x: -14 }}
                transition={{ duration: 0.35, ease: "easeOut", delay: 0.2 }}
              >
                <motion.div
                  className="absolute inset-0 rounded-full bg-primary/15 blur-2xl"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: [0, 1, 0.9] }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                />
                <img src={noirLogo} alt="Noir" className="h-20 w-20 rounded-lg shadow-sm" />
              </motion.div>

              <motion.div
                initial={{ x: -35, opacity: 0, clipPath: "inset(0 100% 0 0)" }}
                animate={{ x: 2, opacity: 1, clipPath: "inset(0 0% 0 0)" }}
                transition={{ duration: 0.6, ease: "easeOut", delay: 0.1 }}
                style={{ willChange: "transform, opacity, clip-path" }}
              >
                <div className="text-5xl font-extrabold tracking-tight brand-text">
                  <span className="brand-text-solid">Noir</span>
                  <span aria-hidden="true" className="brand-text-shimmer">
                    Noir
                  </span>
                </div>
              </motion.div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
