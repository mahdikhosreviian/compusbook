import { useI18n } from "../../i18n/I18nContext";
import { cx } from "../../lib/cx";

const PALETTES = [
  { from: "#0B2A3D", to: "#1E7EA0", ink: "#E6F8FF" },
  { from: "#104E6F", to: "#4DB6D6", ink: "#F4FDFF" },
  { from: "#071D16", to: "#2E7D5B", ink: "#D6F7E8" },
  { from: "#0E3B2E", to: "#5EBE97", ink: "#F2FFFA" },
  { from: "#0B2A3D", to: "#2E7D5B", ink: "#E8FFFA" },
];

function hashText(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

export function BookCover({
  title,
  author,
  src,
  alt,
  className,
  size = "md",
}: {
  title: string;
  author?: string;
  src?: string | null;
  alt?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const { t } = useI18n();
  if (src) {
    return (
      <img
        className={cx("book-cover-image", `book-cover-image--${size}`, className)}
        src={src}
        alt={alt ?? title}
        loading="lazy"
        decoding="async"
      />
    );
  }
  const palette = PALETTES[hashText(title) % PALETTES.length];
  return (
    <div
      className={cx("book-cover", `book-cover--${size}`, className)}
      style={
        {
          "--cover-from": palette.from,
          "--cover-to": palette.to,
          "--cover-ink": palette.ink,
        } as React.CSSProperties
      }
      role="img"
      aria-label={`${title} — ${t("book.placeholderCover")}`}
      title={t("book.placeholderCover")}
    >
      <span className="book-cover__spine" aria-hidden="true" />
      <span className="book-cover__grain" aria-hidden="true" />
      <span className="book-cover__mark">CampusBook</span>
      <span className="book-cover__title">{title}</span>
      {author ? <span className="book-cover__author">{author}</span> : null}
      <span className="book-cover__rule" aria-hidden="true" />
    </div>
  );
}
