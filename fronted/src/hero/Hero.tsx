import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import OrbitStage from "./OrbitStage";
import { createOrbitState, type OrbitState } from "./orbitState";
import {
  FIELDS,
  TIMELINE_ACTIVE_YEAR,
  TIMELINE_YEARS,
  nearestFieldIndex,
  rotationForField,
} from "../data/fields";
import { useI18n } from "../i18n/I18nContext";

const FIELD_EN_DESCRIPTIONS: Record<string, string> = {
  literature: "Poetry and prose, from classical texts to contemporary Iranian fiction.",
  mechanical: "Thermodynamics, solid mechanics and machine design references.",
  physics: "Mechanics, electromagnetism, quantum theory and astronomy.",
  chemistry: "Organic, inorganic, analytical and physical chemistry references.",
  computer: "Algorithms, data structures, software engineering and networks.",
  arts: "Art, philosophy, history and cultural studies references.",
  mathematics: "Calculus, linear algebra, analysis and discrete mathematics.",
};
const DRAG_SENSITIVITY = 0.0055;
const FLING_THRESHOLD = 0.004;

/** Horizontal positions of the timeline years, measured from the reference. */
const TIMELINE_POSITIONS: Record<number, number> = {
  1955: 0,
  1960: 0.1525,
  1970: 0.4525,
  1980: 0.7266,
  1990: 1,
};

export default function Hero() {
  const { t, lang } = useI18n();
  const stateRef = useRef<OrbitState>(createOrbitState());
  const [selected, setSelected] = useState(() => nearestFieldIndex(0));
  const drag = useRef({ active: false, lastX: 0, moved: 0, pointerId: -1 });

  const snapToField = useCallback((index: number) => {
    const orbit = stateRef.current;
    orbit.mode = "snap";
    orbit.snapFrom = orbit.rotation;
    orbit.snapTo = rotationForField(index, orbit.rotation);
    orbit.snapT = 0;
    orbit.velocity = 0;
    setSelected(index);
  }, []);

  const goNext = useCallback(() => {
    snapToField((selected + 1) % FIELDS.length);
  }, [selected, snapToField]);

  const goPrev = useCallback(() => {
    snapToField((selected + FIELDS.length - 1) % FIELDS.length);
  }, [selected, snapToField]);

  /* keep the selected field centred when the browser window changes */
  useEffect(() => {
    const orbit = stateRef.current;
    if (orbit.mode === "idle") {
      orbit.idleAnchor = rotationForField(selected, orbit.rotation);
      orbit.rotation = orbit.idleAnchor;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const orbit = stateRef.current;
    drag.current = {
      active: true,
      lastX: event.clientX,
      moved: 0,
      pointerId: event.pointerId,
    };
    orbit.mode = "drag";
    orbit.velocity = 0;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current.active) return;
    const deltaX = event.clientX - drag.current.lastX;
    drag.current.lastX = event.clientX;
    drag.current.moved += Math.abs(deltaX);

    const orbit = stateRef.current;
    const delta = deltaX * DRAG_SENSITIVITY;
    orbit.rotation += delta;
    orbit.velocity = orbit.velocity * 0.55 + delta * 0.45;
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current.active) return;
    drag.current.active = false;
    const orbit = stateRef.current;
    if (
      drag.current.moved < 4 ||
      Math.abs(orbit.velocity) < FLING_THRESHOLD
    ) {
      // treat as a tap: settle on the nearest field
      orbit.mode = "snap";
      orbit.snapFrom = orbit.rotation;
      orbit.snapTo = rotationForField(
        nearestFieldIndex(orbit.rotation),
        orbit.rotation,
      );
      orbit.snapT = 0;
    } else {
      orbit.mode = "inertia";
    }
    try {
      event.currentTarget.releasePointerCapture(drag.current.pointerId);
    } catch {
      /* pointer already released */
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goNext();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goPrev();
    }
  };

  const field = FIELDS[selected];

  return (
    <section className="hero" aria-label={t("home.heroAria")}>
      <div
        className="hero__stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        role="application"
        aria-roledescription={t("home.heroStageAria")}
        aria-label={t("home.heroStageAria")}
        tabIndex={0}
      >
        <OrbitStage stateRef={stateRef} selected={selected} onSelect={setSelected} />
      </div>

      <div className="hero__overlay">
        <div className="hero__controls">
          <button
            type="button"
            className="hero__arrow hero__arrow--left"
            onClick={goNext}
            aria-label={t("home.heroNext")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M15 5l-7 7 7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <div className="hero__copy" aria-live="polite">
            <h1 className="hero__title">
              {lang === "fa" ? field.title : field.en}
            </h1>
            <p className="hero__subtitle">
              <span>{lang === "fa" ? field.title : field.en}</span>
              <span className="hero__divider" aria-hidden="true" />
              <span lang={lang === "fa" ? "en" : "fa"}>
                {lang === "fa" ? field.en : field.title}
              </span>
            </p>
            <p className="hero__desc">
              {lang === "fa"
                ? field.description
                : FIELD_EN_DESCRIPTIONS[field.id] ?? field.en}
            </p>
            <Link className="hero__cta" to={`/search?field=${field.id}`}>
              {t("home.heroCta")}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M9 5l7 7-7 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
          </div>

          <button
            type="button"
            className="hero__arrow hero__arrow--right"
            onClick={goPrev}
            aria-label={t("home.heroPrev")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M9 5l7 7-7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>

        <ol className="hero__timeline" aria-hidden="true">
          {TIMELINE_YEARS.map((year) => (
            <li
              key={year}
              className={
                year === TIMELINE_ACTIVE_YEAR ? "is-active" : undefined
              }
              style={
                {
                  "--p": TIMELINE_POSITIONS[year] ?? 0,
                } as CSSProperties
              }
            >
              <span className="hero__timeline-dot" />
              <span className="hero__timeline-year">{year}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
