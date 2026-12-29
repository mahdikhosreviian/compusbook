import {
  useEffect,
  useRef,
  type CSSProperties,
  type RefObject,
} from "react";
import {
  FIELDS,
  nearestFieldIndex,
  rotationForField,
} from "../data/fields";
import type { OrbitState } from "./orbitState";
import "../styles/orbit.css";

/* ------------------------------------------------------------------ */
/* Composition constants — same fitted values as the 3D scene.        */
/* ------------------------------------------------------------------ */

/** Semi-width (world X) of the ellipse the seven orbs travel on. */
const A = 3.3631;
/** Semi-depth (world Z) of the orb ellipse. */
const B = 1.9217;
/** The visible orbit ring. */
const RING_A = 4.23;
const RING_B = 2.9369;
/** Base height of the orb centres. */
const ORBIT_Y = 0.0941;
/** Height of the thin luminous ring. */
const RING_Y = 0.057;
/** Height of the light pool on the ring plane. */
const FLOOR_Y = RING_Y + 0.012;
/** How far the active orb floats above the base orbit. */
const ACTIVE_LIFT = 0.3496;

const BEAD_ANGLES = [12, 58, 112, 168, 214, 262, 318, 344];
const SPARKLE_ANGLES = [26, 74, 136, 196, 238, 286, 334];
const SPARKLE_LIFTS = [0.05, 0.14, 0.06, 0.18, 0.05, 0.12, 0.08];

/** Equal screen-space diameter for every subject orb. */
const ORB_DIAMETER_WIDTH = 0.125;
const ORB_DIAMETER_HEIGHT = 0.18;
const ORB_DIAMETER_MIN = 44;

/** Constant idle rotation of the whole orbit, in radians per second. */
const AUTO_SPIN_SPEED = 0.035;

type OrbArt = {
  img: string;
  className: string;
  l: string;
  t: string;
  w: string;
  h: string;
  /** glass-ball centre inside the orb box, 0..1 */
  ballCx: number;
  ballCy: number;
  /** glass-ball diameter / orb-box width */
  ballFrac: number;
  extra?: "chem" | "galaxy" | "chip" | "sweep";
};

const ART: Record<string, OrbArt> = {
  chemistry: {
    img: "/assets/chem.webp",
    className: "orb--chem",
    l: "-0.90%",
    t: "-26.65%",
    w: "101.80%",
    h: "127.54%",
    ballCx: 0.496,
    ballCy: 0.469,
    ballFrac: 0.973,
    extra: "chem",
  },
  physics: {
    img: "/assets/galaxy.webp",
    className: "orb--galaxy",
    l: "-1.32%",
    t: "-1.32%",
    w: "102.63%",
    h: "102.63%",
    ballCx: 0.5,
    ballCy: 0.5,
    ballFrac: 1.007,
    extra: "galaxy",
  },
  mechanical: {
    img: "/assets/gear.webp",
    className: "orb--gear",
    l: "-1.79%",
    t: "-1.79%",
    w: "103.57%",
    h: "103.57%",
    ballCx: 0.5,
    ballCy: 0.5,
    ballFrac: 1.012,
  },
  literature: {
    img: "/assets/book.webp",
    className: "orb--book",
    l: "-1.92%",
    t: "-1.92%",
    w: "103.85%",
    h: "103.85%",
    ballCx: 0.5,
    ballCy: 0.5,
    ballFrac: 1.015,
    extra: "sweep",
  },
  mathematics: {
    img: "/assets/hex.webp",
    className: "orb--hex",
    l: "-1.92%",
    t: "-1.92%",
    w: "103.85%",
    h: "103.85%",
    ballCx: 0.5,
    ballCy: 0.5,
    ballFrac: 1.015,
  },
  arts: {
    img: "/assets/bust.webp",
    className: "orb--bust",
    l: "-1.76%",
    t: "-1.76%",
    w: "103.53%",
    h: "103.53%",
    ballCx: 0.5,
    ballCy: 0.5,
    ballFrac: 1.009,
    extra: "sweep",
  },
  computer: {
    img: "/assets/chip.webp",
    className: "orb--chip",
    l: "-1.40%",
    t: "-1.40%",
    w: "102.80%",
    h: "102.80%",
    ballCx: 0.5,
    ballCy: 0.5,
    ballFrac: 1.006,
    extra: "chip",
  },
};

const CHEM_MASK = {
  "--mliq":
    "radial-gradient(ellipse 36.8% 22.3% at 49.41% 71.83%,#000 55%,transparent 100%)",
  "--oliq": "49.41% 71.83%",
  "--mspl":
    "radial-gradient(ellipse 27.1% 18.3% at 75.88% 15.49%,#000 55%,transparent 100%)",
  "--ospl": "59.12% 35.21%",
} as CSSProperties;

const BUBBLES = Array.from({ length: 10 }, (_, i) => ({
  x: `${38 + ((i * 7) % 25)}%`,
  s: `${(1.6 + ((i * 3) % 23) / 10).toFixed(2)}%`,
  d: `${(3 + ((i * 5) % 31) / 10).toFixed(1)}s`,
  dl: `${(-((i * 1.7) % 6)).toFixed(2)}s`,
}));

function artStyle(fieldId: string): CSSProperties {
  const art = ART[fieldId];
  const style: CSSProperties & Record<string, string> = {
    "--img": `url(${art.img})`,
    "--l": art.l,
    "--t": art.t,
    "--w": art.w,
    "--h": art.h,
  };
  if (fieldId === "chemistry") Object.assign(style, CHEM_MASK);
  if (fieldId === "physics") {
    style["--bh"] = "55.98% 45.3%";
    style["--bx"] = "56.14%";
    style["--by"] = "45.18%";
  }
  if (fieldId === "computer") {
    style["--tr"] = "url(/assets/chip_tr.webp)";
    style["--cx"] = "46.36%";
    style["--cy"] = "41.36%";
  }
  return style;
}

function orbContents(fieldId: string) {
  const extra = ART[fieldId].extra;
  if (extra === "chem") {
    return (
      <>
        <i className="ly liq" />
        <i className="ly spl" />
        <i className="gl" />
        <div className="bb">
          {BUBBLES.map((bubble, index) => (
            <i
              key={index}
              style={
                {
                  "--x": bubble.x,
                  "--s": bubble.s,
                  "--d": bubble.d,
                  "--dl": bubble.dl,
                } as CSSProperties
              }
            />
          ))}
        </div>
      </>
    );
  }
  if (extra === "galaxy") {
    return (
      <div className="disk">
        <i />
      </div>
    );
  }
  if (extra === "chip") {
    return (
      <>
        <div className="sw" />
        <div className="ly tr">
          <i style={{ "--dl": "0s" } as CSSProperties} />
          <i style={{ "--dl": "-1.2s" } as CSSProperties} />
          <i style={{ "--dl": "-2.4s" } as CSSProperties} />
          <b />
        </div>
      </>
    );
  }
  if (extra === "sweep") {
    return <div className="sw" />;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* SVG filters — kept from the provided standalone hero               */
/* ------------------------------------------------------------------ */

function OrbFilters() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: "absolute" }}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter
          id="orb-liq"
          x="-10%"
          y="-10%"
          width="120%"
          height="120%"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.02"
            numOctaves={2}
            seed={3}
            result="n"
          >
            <animate
              attributeName="baseFrequency"
              dur="5s"
              values="0.012 0.02;0.024 0.012;0.012 0.02"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale={30}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter
          id="orb-swirl"
          x="-5%"
          y="-5%"
          width="110%"
          height="110%"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.009 0.012"
            numOctaves={2}
            seed={8}
            result="n"
          >
            <animate
              attributeName="baseFrequency"
              dur="9s"
              values="0.009 0.012;0.014 0.008;0.009 0.012"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale={28}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter
          id="orb-soft"
          x="-5%"
          y="-5%"
          width="110%"
          height="110%"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.02 0.03"
            numOctaves={1}
            seed={5}
            result="n"
          >
            <animate
              attributeName="baseFrequency"
              dur="7s"
              values="0.02 0.03;0.03 0.02;0.02 0.03"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale={8}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter
          id="orb-liq2"
          x="-5%"
          y="-5%"
          width="110%"
          height="110%"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.01 0.014"
            numOctaves={2}
            seed={11}
            result="n"
          >
            <animate
              attributeName="baseFrequency"
              dur="8s"
              values="0.01 0.014;0.017 0.009;0.01 0.014"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale={16}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Stage                                                               */
/* ------------------------------------------------------------------ */

export type OrbitStageProps = {
  stateRef: RefObject<OrbitState>;
  selected: number;
  onSelect: (index: number) => void;
};

export default function OrbitStage({
  stateRef,
  selected,
  onSelect,
}: OrbitStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const poolRef = useRef<HTMLDivElement>(null);
  const shadowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const orbRefs = useRef<Array<HTMLDivElement | null>>([]);
  const beadRefs = useRef<Array<HTMLDivElement | null>>([]);
  const sparkRefs = useRef<Array<HTMLDivElement | null>>([]);

  const selectedRef = useRef(selected);
  const onSelectRef = useRef(onSelect);
  selectedRef.current = selected;
  onSelectRef.current = onSelect;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const orbit = stateRef.current;
    const lifts = FIELDS.map(() => 0);
    const nearest = { current: selectedRef.current };
    let frame = 0;
    let last = performance.now();
    const start = performance.now();
    let ringBox = { w: -1, h: -1, left: 0, top: 0, width: 0, height: 0 };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const time = (now - start) / 1000;

      /* --- motion machine (shared with the rest of the hero) ------- */
      if (orbit.mode === "inertia") {
        orbit.rotation += orbit.velocity;
        orbit.velocity *= Math.pow(0.0025, dt);
        if (Math.abs(orbit.velocity) < 0.004) {
          orbit.mode = "snap";
          orbit.snapFrom = orbit.rotation;
          orbit.snapTo = rotationForField(
            nearestFieldIndex(orbit.rotation),
            orbit.rotation,
          );
          orbit.snapT = 0;
        }
      } else if (orbit.mode === "snap") {
        orbit.snapT = Math.min(1, orbit.snapT + dt / 0.75);
        const eased = 1 - Math.pow(1 - orbit.snapT, 3);
        orbit.rotation = orbit.snapFrom + (orbit.snapTo - orbit.snapFrom) * eased;
        if (orbit.snapT >= 1) {
          orbit.mode = "idle";
          orbit.rotation = orbit.snapTo;
          orbit.idleAnchor = orbit.snapTo;
        }
      } else if (orbit.mode === "idle" && !reduced) {
        orbit.idleAnchor += AUTO_SPIN_SPEED * dt;
        orbit.rotation = orbit.idleAnchor;
      }

      /* --- live selection while dragging / flinging ----------------- */
      if (orbit.mode === "drag" || orbit.mode === "inertia") {
        const index = nearestFieldIndex(orbit.rotation);
        if (index !== nearest.current) {
          nearest.current = index;
          onSelectRef.current(index);
        }
      }

      const W = stage.clientWidth;
      const H = stage.clientHeight;
      if (!W || !H) return;

      /* --- camera: same fit as the reference (fov 34, 1600×900) ----- */
      const aspect = W / Math.max(H, 1);
      const portrait = aspect < 0.9;
      const fov = portrait ? 46 : 34;
      const pullBack = Math.max(1, 1.62 / aspect);
      const camZ = portrait ? 20.4 : Math.min(8.4257 * pullBack, 13.2);
      const lookY = portrait ? -2.9 : -0.87475;
      const camY = lookY + 0.42031 * camZ;
      const pitch = Math.atan(0.42031);
      const sinP = Math.sin(pitch);
      const cosP = Math.cos(pitch);
      const tanFov = Math.tan(((fov * Math.PI) / 180) / 2);
      const halfH = H / 2;

      const project = (x: number, y: number, z: number) => {
        const yv = (y - camY) * cosP + (z - camZ) * -sinP;
        const zv = (y - camY) * -sinP + (z - camZ) * -cosP;
        return {
          x: W / 2 + (halfH * (x / zv)) / tanFov,
          y: halfH - (halfH * (yv / zv)) / tanFov,
          depth: zv,
        };
      };

      /* --- ring & pool --------------------------------------------- */
      if (
        !ringBox.w ||
        Math.abs(ringBox.w - W) > 0.5 ||
        Math.abs(ringBox.h - H) > 0.5
      ) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < 180; i++) {
          const angle = (i / 180) * Math.PI * 2;
          const p = project(
            RING_A * Math.sin(angle),
            RING_Y,
            RING_B * Math.cos(angle),
          );
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y);
          maxY = Math.max(maxY, p.y);
        }
        ringBox = {
          w: W,
          h: H,
          left: minX,
          top: minY,
          width: maxX - minX,
          height: maxY - minY,
        };
      }
      if (ringRef.current) {
        ringRef.current.style.width = `${ringBox.width}px`;
        ringRef.current.style.height = `${ringBox.height}px`;
        ringRef.current.style.transform = `translate3d(${ringBox.left}px, ${ringBox.top}px, 0)`;
      }

      /* --- beads on the ring --------------------------------------- */
      BEAD_ANGLES.forEach((deg, index) => {
        const el = beadRefs.current[index];
        if (!el) return;
        const rad = (deg * Math.PI) / 180;
        const p = project(
          RING_A * Math.sin(rad),
          RING_Y + 0.012,
          RING_B * Math.cos(rad),
        );
        const sizes = [0.042, 0.03, 0.05, 0.026, 0.038, 0.032, 0.046, 0.028];
        const size = Math.max(
          3,
          (H * sizes[index % sizes.length]) / (2 * tanFov * p.depth),
        );
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.transform = `translate3d(${p.x - size / 2}px, ${p.y - size / 2}px, 0)`;
      });

      /* --- sparkles ------------------------------------------------ */
      SPARKLE_ANGLES.forEach((deg, index) => {
        const el = sparkRefs.current[index];
        if (!el) return;
        const rad = (deg * Math.PI) / 180;
        const p = project(
          RING_A * Math.sin(rad),
          RING_Y + SPARKLE_LIFTS[index],
          RING_B * Math.cos(rad),
        );
        const size = Math.max(
          7,
          (H * 0.09) / (2 * tanFov * p.depth),
        );
        const twinkle = reduced
          ? 0.6
          : 0.5 + 0.35 * Math.sin(time * 1.3 + index * 1.9);
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.opacity = twinkle.toFixed(3);
        el.style.transform = `translate3d(${p.x - size / 2}px, ${p.y - size / 2}px, 0)`;
      });

      /* --- the seven glass orbs ------------------------------------ */
      FIELDS.forEach((field, index) => {
        const el = orbRefs.current[index];
        if (!el) return;
        const art = ART[field.id];
        const angle = (field.angle * Math.PI) / 180 + orbit.rotation;
        const x = A * Math.sin(angle);
        const z = B * Math.cos(angle);
        const depth = (z + B) / (2 * B);
        const isActive = index === selectedRef.current;

        lifts[index] +=
          ((isActive ? ACTIVE_LIFT : 0) - lifts[index]) *
          (1 - Math.pow(0.004, dt));

        const bob = reduced
          ? 0
          : Math.sin(time * 0.8 + index * 1.7) * 0.018;
        const p = project(
          x,
          ORBIT_Y + lifts[index] + bob,
          z,
        );

        const ballDiameter = Math.max(
          ORB_DIAMETER_MIN,
          Math.min(W * ORB_DIAMETER_WIDTH, H * ORB_DIAMETER_HEIGHT),
        );
        const size = ballDiameter / art.ballFrac;

        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.transform = `translate3d(${p.x - art.ballCx * size}px, ${
          p.y - art.ballCy * size
        }px, 0)`;
        el.style.zIndex = String(Math.round(depth * 1000));
        el.style.opacity = (0.88 + 0.12 * depth).toFixed(3);
        el.style.filter =
          z < 0 && !reduced
            ? `blur(${Math.min(0.7, (-z / B) * 0.7).toFixed(2)}px)`
            : "";
        el.classList.toggle("active", isActive);

        /* soft reflection on the glossy floor */
        const shadowEl = shadowRefs.current[index];
        if (shadowEl) {
          if (isActive) {
            shadowEl.style.opacity = "0";
          } else {
            const shadowW = ballDiameter * 1.5;
            const shadowH = ballDiameter * 0.4;
            const shadowY = p.y + ballDiameter * 0.68;
            shadowEl.style.width = `${shadowW}px`;
            shadowEl.style.height = `${shadowH}px`;
            shadowEl.style.transform = `translate3d(${
              p.x - shadowW / 2
            }px, ${shadowY - shadowH / 2}px, 0)`;
            shadowEl.style.opacity = (0.3 + 0.55 * depth).toFixed(2);
          }
        }
      });

      /* --- luminous pool under the active orb ---------------------- */
      if (poolRef.current) {
        const active = FIELDS[selectedRef.current];
        if (active) {
          const angle = (active.angle * Math.PI) / 180 + orbit.rotation;
          const x = A * Math.sin(angle);
          const p = project(x, FLOOR_Y, RING_B * 1.075);
          const poolW = Math.max(120, W * 0.15);
          const poolH = Math.max(22, H * 0.036);
          poolRef.current.style.width = `${poolW}px`;
          poolRef.current.style.height = `${poolH}px`;
          poolRef.current.style.transform = `translate3d(${
            p.x - poolW / 2
          }px, ${p.y - poolH / 2}px, 0)`;
        }
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [stateRef]);

  return (
    <div className="orbit-stage" ref={stageRef} aria-hidden="true">
      <OrbFilters />
      {FIELDS.map((field, index) => (
        <div
          className={`orbit-shadow ${field.id}`}
          key={`shadow-${field.id}`}
          ref={(el) => {
            shadowRefs.current[index] = el;
          }}
        />
      ))}
      <div className="orbit-ring" ref={ringRef} />
      <div className="orbit-pool" ref={poolRef} />
      {BEAD_ANGLES.map((_, index) => (
        <div
          className="orbit-bead"
          key={`bead-${index}`}
          ref={(el) => {
            beadRefs.current[index] = el;
          }}
        />
      ))}
      {SPARKLE_ANGLES.map((_, index) => (
        <div
          className="orbit-spark"
          key={`spark-${index}`}
          ref={(el) => {
            sparkRefs.current[index] = el;
          }}
        />
      ))}
      {FIELDS.map((field, index) => (
        <div
          key={field.id}
          className={`orb ${ART[field.id].className}`}
          style={artStyle(field.id)}
          ref={(el) => {
            orbRefs.current[index] = el;
          }}
        >
          <i className="ly base" />
          <i className="ly inner" />
          {orbContents(field.id)}
        </div>
      ))}
    </div>
  );
}
