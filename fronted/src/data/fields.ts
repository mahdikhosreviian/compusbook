/**
 * Seven academic fields shown on the elliptical orbit.
 *
 * Angles are degrees on the fixed ellipse: 0 = front-center (closest to the
 * viewer), positive angles go to the right side of the screen. The values
 * below divide the projected orbit into seven equal arc-length steps, so the
 * subject orbs sit at even distances around the ring on a 1600×900 canvas.
 *
 * Screen order left → right:
 *   mechanical · physics · literature · chemistry · mathematics · computer · arts
 *
 * The array itself is sorted by angle so the arrow buttons walk the ring
 * continuously: literature → mechanical → physics → chemistry → computer →
 * arts → mathematics.
 */

export type FieldDef = {
  id: string;
  /** Persian title */
  title: string;
  /** English title used in the bilingual subtitle */
  en: string;
  /** Short Persian description under the title */
  description: string;
  /** Base angle in degrees on the orbit (0 = front-center) */
  angle: number;
};

export const FIELDS: FieldDef[] = [
  {
    id: "literature",
    title: "ادبیات",
    en: "Literature",
    description: "شعر، داستان و نثر فارسی و جهان",
    angle: -158.889,
  },
  {
    id: "mechanical",
    title: "مهندسی مکانیک",
    en: "Mechanical Engineering",
    description: "از طراحی و حرکت تا ساخت و تولید",
    angle: -107.12,
  },
  {
    id: "physics",
    title: "فیزیک و نجوم",
    en: "Physics & Astronomy",
    description: "از ذرات بنیادی تا کهکشان‌ها",
    angle: -29.937,
  },
  {
    id: "chemistry",
    title: "شیمی",
    en: "Chemistry",
    description: "دنیای شگفت‌انگیز مواد و واکنش‌ها",
    angle: 0,
  },
  {
    id: "computer",
    title: "مهندسی کامپیوتر",
    en: "Computer Engineering",
    description: "سخت‌افزار، نرم‌افزار و هوش مصنوعی",
    angle: 29.937,
  },
  {
    id: "arts",
    title: "هنر و علوم انسانی",
    en: "Arts & Humanities",
    description: "فکر، فرهنگ و بیان هنری",
    angle: 107.12,
  },
  {
    id: "mathematics",
    title: "ریاضیات",
    en: "Mathematics",
    description: "منطق، الگو و زبان جهان",
    angle: 158.889,
  },
];

/** Decorative timeline under the hero (visual parity with the reference). */
export const TIMELINE_YEARS = [1955, 1960, 1970, 1980, 1990];
export const TIMELINE_ACTIVE_YEAR = 1980;

export const degToRad = (deg: number): number => (deg * Math.PI) / 180;

/** Wrap an angle to (-PI, PI]. */
export const wrapAngle = (a: number): number => {
  const twoPi = Math.PI * 2;
  let x = (a + Math.PI) % twoPi;
  if (x < 0) x += twoPi;
  return x - Math.PI;
};

/** Index of the field closest to the front of the orbit for a rotation R. */
export const nearestFieldIndex = (rotation: number): number => {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  FIELDS.forEach((field, index) => {
    const distance = Math.abs(wrapAngle(degToRad(field.angle) + rotation));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
};

/** Rotation that brings the given field to the front-center position. */
export const rotationForField = (index: number, around: number): number => {
  const target = -degToRad(FIELDS[index].angle);
  const twoPi = Math.PI * 2;
  return target + Math.round((around - target) / twoPi) * twoPi;
};
