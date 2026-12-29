import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Hand, Orbit, Pause, Play } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { useReducedMotion } from "../lib/useAsync";

type OrbitObject = {
  id: string;
  src: string;
  label: { fa: string; en: string };
  description: { fa: string; en: string };
  query: { fa: string; en: string };
};

const OBJECTS: OrbitObject[] = [
  {
    id: "gear",
    src: "/assets/orbit-gear.png",
    label: { fa: "چرخ‌دنده", en: "Gear" },
    description: {
      fa: "مهندسی، مکانیک و ساخت؛ جهانی که با دقت و حرکت شناخته می‌شود.",
      en: "Engineering, mechanics and making — a world understood through precision and motion.",
    },
    query: { fa: "مهندسی", en: "Engineering" },
  },
  {
    id: "book",
    src: "/assets/orbit-book.png",
    label: { fa: "کتاب باز", en: "Open book" },
    description: {
      fa: "هستهٔ کمپس‌بوک؛ دانشی که از دستی به دست دیگر می‌رسد.",
      en: "The heart of CampusBook: knowledge passed from one reader to the next.",
    },
    query: { fa: "کتاب", en: "Book" },
  },
  {
    id: "math",
    src: "/assets/orbit-math.png",
    label: { fa: "هندسهٔ ریاضی", en: "Mathematical geometry" },
    description: {
      fa: "ریاضی، هندسه و منطق؛ زبان مشترک همهٔ رشته‌ها.",
      en: "Mathematics, geometry and logic — the shared language of every discipline.",
    },
    query: { fa: "ریاضی", en: "Mathematics" },
  },
  {
    id: "chemistry",
    src: "/assets/orbit-chemistry.png",
    label: { fa: "بشر شیمی", en: "Chemistry flask" },
    description: {
      fa: "شیمی، آزمایش و کشف؛ از فرمول تا واکنش.",
      en: "Chemistry, experiment and discovery — from formula to reaction.",
    },
    query: { fa: "شیمی", en: "Chemistry" },
  },
  {
    id: "blackhole",
    src: "/assets/orbit-blackhole.png",
    label: { fa: "سیاه‌چاله", en: "Black hole" },
    description: {
      fa: "نجوم و فیزیک؛ مرزی که کنجکاوی را به سفر تبدیل می‌کند.",
      en: "Astronomy and physics — a boundary that turns curiosity into a journey.",
    },
    query: { fa: "فیزیک", en: "Physics" },
  },
  {
    id: "chip",
    src: "/assets/orbit-chip.png",
    label: { fa: "تراشه", en: "Chip" },
    description: {
      fa: "کامپیوتر، داده و فناوری؛ نبض دنیای دیجیتال.",
      en: "Computing, data and technology — the pulse of the digital world.",
    },
    query: { fa: "کامپیوتر", en: "Computer" },
  },
  {
    id: "statue",
    src: "/assets/orbit-statue.png",
    label: { fa: "مجسمهٔ کلاسیک", en: "Classical statue" },
    description: {
      fa: "علوم انسانی، هنر و تاریخ؛ حافظهٔ تمدن روی قفسه.",
      en: "Humanities, art and history — civilisation's memory on a shelf.",
    },
    query: { fa: "تاریخ", en: "History" },
  },
];

const STEP = (Math.PI * 2) / OBJECTS.length;
const TAU = Math.PI * 2;
const SNAP_DURATION = 640;

function normalizeAngle(value: number): number {
  let angle = value % TAU;
  if (angle > Math.PI) angle -= TAU;
  if (angle < -Math.PI) angle += TAU;
  return angle;
}

function nearestTarget(activeIndex: number, current: number): number {
  const raw = -activeIndex * STEP;
  return current + normalizeAngle(raw - current);
}

function easeOutQuint(t: number): number {
  return 1 - Math.pow(1 - t, 5);
}

export function OrbitalHero({
  booksCount,
  editionsCount,
  listingsCount,
}: {
  booksCount: number | null;
  editionsCount: number | null;
  listingsCount: number | null;
}) {
  const { lang, t, locale } = useI18n();
  const reduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [rotation, setRotation] = useState(() => nearestTarget(0, 0));
  const [dragging, setDragging] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(rotation);
  const baseRotationRef = useRef(rotation);
  const activeRef = useRef(activeIndex);
  const animRef = useRef<{
    from: number;
    to: number;
    start: number;
    duration: number;
  } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    moved: number;
    startRotation: number;
    captured: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const lastInteractionRef = useRef(0);
  const hoverRef = useRef(false);
  const pausedRef = useRef(false);
  const visibleRef = useRef(true);

  activeRef.current = activeIndex;
  pausedRef.current = paused;
  visibleRef.current = visible;

  const goTo = useCallback(
    (index: number, immediate = false) => {
      const target = nearestTarget(index, rotationRef.current);
      setActiveIndex(index);
      lastInteractionRef.current = performance.now();
      if (reduced || immediate) {
        rotationRef.current = target;
        baseRotationRef.current = target;
        setRotation(target);
        animRef.current = null;
        return;
      }
      animRef.current = {
        from: rotationRef.current,
        to: target,
        start: performance.now(),
        duration: SNAP_DURATION,
      };
    },
    [reduced],
  );

  useEffect(() => {
    let frame = 0;
    const tick = (now: number) => {
      const animation = animRef.current;
      if (animation) {
        const progress = Math.min(1, (now - animation.start) / animation.duration);
        const next = animation.from + (animation.to - animation.from) * easeOutQuint(progress);
        rotationRef.current = next;
        setRotation(next);
        if (progress >= 1) {
          baseRotationRef.current = animation.to;
          animRef.current = null;
        }
      } else if (
        !reduced &&
        !pausedRef.current &&
        visibleRef.current &&
        !document.hidden &&
        !dragRef.current
      ) {
        const idleFor = now - lastInteractionRef.current;
        if (idleFor > 5200 && !hoverRef.current) {
          const drift = Math.sin(now / 4600) * 0.022;
          const next = baseRotationRef.current + drift;
          if (Math.abs(next - rotationRef.current) > 0.00003) {
            rotationRef.current = next;
            setRotation(next);
          }
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [reduced]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => setVisible(entry.isIntersecting)),
      { threshold: 0.08 },
    );
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const stage = stageRef.current;
    if (!stage) return;
    animRef.current = null;
    suppressClickRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
      lastTime: performance.now(),
      velocity: 0,
      moved: 0,
      startRotation: rotationRef.current,
      captured: false,
    };
    lastInteractionRef.current = performance.now();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const now = performance.now();
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    const deltaTime = Math.max(8, now - drag.lastTime);
    const angular = (dx + dy * 0.35) / 360;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 5) {
      suppressClickRef.current = true;
      if (!drag.captured) {
        const stage = stageRef.current;
        if (stage) {
          drag.captured = true;
          stage.setPointerCapture(event.pointerId);
          setDragging(true);
        }
      }
    }
    drag.velocity = angular / (deltaTime / 16.67);
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastTime = now;
    const next = rotationRef.current + angular;
    rotationRef.current = next;
    setRotation(next);
    lastInteractionRef.current = now;
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    const stage = stageRef.current;
    if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    lastInteractionRef.current = performance.now();
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 90);

    if (drag.moved <= 5) return;

    const projected = rotationRef.current + drag.velocity * 12;
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    OBJECTS.forEach((_, index) => {
      const target = -index * STEP;
      const distance = Math.abs(normalizeAngle(target - projected));
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });

    setActiveIndex(best);
    if (reduced) {
      const target = nearestTarget(best, rotationRef.current);
      rotationRef.current = target;
      baseRotationRef.current = target;
      setRotation(target);
    } else {
      animRef.current = {
        from: rotationRef.current,
        to: nearestTarget(best, rotationRef.current),
        start: performance.now(),
        duration: 760,
      };
      if (navigator.vibrate) navigator.vibrate(6);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      goTo((activeRef.current + 1) % OBJECTS.length);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      goTo((activeRef.current - 1 + OBJECTS.length) % OBJECTS.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(OBJECTS.length - 1);
    } else if (event.key === " ") {
      event.preventDefault();
      setPaused((value) => !value);
    }
  };

  const nodePositions = useMemo(
    () =>
      OBJECTS.map((object, index) => {
        const angle = index * STEP + rotation;
        const x = Math.sin(angle) * 42;
        const y = Math.cos(angle) * 27;
        const depth = (Math.cos(angle) + 1) / 2;
        return { object, index, x, y, depth };
      }),
    [rotation],
  );

  const active = OBJECTS[activeIndex];
  const copy = {
    fa: {
      kicker: "کتابخانهٔ مداری دانش",
      title: "کتاب بعدی‌ات، در مدار تو.",
      body: "هفت جهان دانش را بچرخانید؛ از مهندسی و شیمی تا هنر و نجوم. هر شیء یک مسیر به قفسه‌های واقعی CampusBook است.",
      browse: "کاوش در کاتالوگ",
      sourcing: "کتاب ناموجود را بخواهید",
      drag: "بکشید، رها کنید، یا با کلیدهای جهت‌دار بچرخانید",
      active: "شیء فعال",
      explore: "کتاب‌های مرتبط",
      pause: "توقف چرخش",
      resume: "ادامهٔ چرخش",
      books: "عنوان",
      editions: "نسخه",
      listings: "آگهی فعال",
      hint: "همهٔ اشیا روی همان مدار می‌مانند.",
    },
    en: {
      kicker: "An orbital library of knowledge",
      title: "Your next book is in orbit.",
      body: "Spin seven worlds of knowledge — from engineering and chemistry to art and astronomy. Each object is a route into real CampusBook shelves.",
      browse: "Explore the catalog",
      sourcing: "Request a missing book",
      drag: "Drag, release, or use the arrow keys",
      active: "Active object",
      explore: "Related books",
      pause: "Pause orbit",
      resume: "Resume orbit",
      books: "titles",
      editions: "editions",
      listings: "active listings",
      hint: "Every object stays on the same orbit.",
    },
  }[lang];

  const stats = [
    { label: copy.books, value: booksCount },
    { label: copy.editions, value: editionsCount },
    { label: copy.listings, value: listingsCount },
  ];

  return (
    <section className="orbital-hero" aria-labelledby="hero-title">
      <div className="hero-aurora" aria-hidden="true" />
      <div className="hero-starfield" aria-hidden="true" />
      <div className="hero-inner">
        <div className="hero-copy">
          <span className="hero-kicker">
            <Orbit size={15} aria-hidden="true" /> {copy.kicker}
          </span>
          <h1 id="hero-title">
            {lang === "fa" ? (
              <>
                کتاب بعدی‌ات،
                <span className="hero-title-accent"> در مدار تو.</span>
              </>
            ) : (
              <>
                Your next book
                <span className="hero-title-accent"> is in orbit.</span>
              </>
            )}
          </h1>
          <p className="hero-lede">{copy.body}</p>
          <div className="hero-actions">
            <Link to="/catalog" className="btn btn-primary btn-lg">
              {copy.browse}
              <ArrowUpRight size={17} />
            </Link>
            <Link to="/account/book-requests" className="btn btn-secondary btn-lg">
              {copy.sourcing}
            </Link>
          </div>
          <div className="hero-stats">
            {stats.map((stat) => (
              <div key={stat.label} className="hero-stat">
                <strong>
                  {stat.value === null
                    ? "—"
                    : new Intl.NumberFormat(locale).format(stat.value)}
                </strong>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>
          <p className="hero-footnote">
            <span className="live-dot" aria-hidden="true" /> {t("footer.rights")}
          </p>
        </div>

        <div className="orbit-scene">
          <div
            ref={stageRef}
            className={`orbit-stage ${dragging ? "is-dragging" : ""} ${paused ? "is-paused" : ""}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onPointerEnter={() => {
              hoverRef.current = true;
            }}
            onPointerLeave={() => {
              hoverRef.current = false;
            }}
            onKeyDown={onKeyDown}
            tabIndex={0}
            role="group"
            aria-roledescription="carousel"
            aria-label={copy.kicker}
          >
            <div className="orbit-ambient" aria-hidden="true">
              <span className="orbit-ring ring-one" />
              <span className="orbit-ring ring-two" />
              <span className="orbit-core" />
              <span className="orbit-scan" />
            </div>
            {nodePositions.map(({ object, index, x, y, depth }) => {
              const isActive = index === activeIndex;
              const style = {
                "--node-x": `${x}%`,
                "--node-y": `${y}%`,
                "--node-scale": isActive ? 1.1 : 0.68 + depth * 0.3,
                "--node-depth": depth.toFixed(3),
                "--node-delay": `${index * -1.4}s`,
                zIndex: isActive ? 40 : Math.round(depth * 20) + 2,
              } as CSSProperties;
              return (
                <button
                  key={object.id}
                  type="button"
                  tabIndex={-1}
                  className={`orbit-node art-${object.id} ${isActive ? "active" : ""}`}
                  style={style}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    goTo(index);
                  }}
                  aria-label={`${object.label[lang]} — ${object.description[lang]}`}
                  aria-pressed={isActive}
                >
                  <span className="orbit-node-art">
                    <img src={object.src} alt="" draggable={false} />
                    <span className="orbit-node-shine" aria-hidden="true" />
                  </span>
                  <span className="orbit-node-label">{object.label[lang]}</span>
                </button>
              );
            })}
            <button
              type="button"
              className="orbit-pause"
              aria-label={paused ? copy.resume : copy.pause}
              onClick={(event) => {
                event.stopPropagation();
                setPaused((value) => !value);
              }}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
            <span className="orbit-drag-hint">
              <Hand size={14} /> {copy.drag}
            </span>
          </div>

          <div className="orbit-caption" aria-live="polite">
            <div className="orbit-caption-main">
              <span className="orbit-caption-thumb">
                <img src={active.src} alt="" />
              </span>
              <div>
                <span className="eyebrow">{copy.active}</span>
                <h2>{active.label[lang]}</h2>
                <p>{active.description[lang]}</p>
              </div>
            </div>
            <div className="orbit-caption-foot">
              <Link
                to={`/search?q=${encodeURIComponent(active.query[lang])}`}
                className="text-link"
              >
                {copy.explore} <ArrowUpRight size={14} />
              </Link>
              <div className="orbit-dots" role="group" aria-label={copy.active}>
                {OBJECTS.map((object, index) => (
                  <button
                    key={object.id}
                    type="button"
                    className={`orbit-dot ${index === activeIndex ? "active" : ""}`}
                    aria-label={object.label[lang]}
                    aria-pressed={index === activeIndex}
                    onClick={() => goTo(index)}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
