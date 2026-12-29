import { useEffect, useState } from "react";

/**
 * Returns 1 for normal motion and 0 when the user asked the OS for reduced
 * motion. Scene code multiplies its speeds by this value.
 */
export function useMotionSpeed(): number {
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setSpeed(query.matches ? 0 : 1);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return speed;
}
