import { useI18n } from "../../i18n/I18nContext";
import { IconChevronLeft, IconChevronRight } from "../Icons";
import { cx } from "../../lib/cx";

export function Pagination({
  page,
  count,
  pageSize,
  onChange,
}: {
  page: number;
  count: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const { t, formatNumber } = useI18n();
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return null;

  const visible: number[] = [];
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const end = Math.min(pages, start + 4);
  for (let index = start; index <= end; index += 1) visible.push(index);

  return (
    <nav className="pagination" aria-label={t("common.page")}>
      <button
        type="button"
        className="pagination__arrow"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label={t("common.previous")}
      >
        <IconChevronLeft size={18} />
      </button>
      {start > 1 ? (
        <>
          <button
            type="button"
            className={cx("pagination__page", page === 1 && "is-active")}
            onClick={() => onChange(1)}
          >
            1
          </button>
          {start > 2 ? <span className="pagination__ellipsis">…</span> : null}
        </>
      ) : null}
      {visible.map((entry) => (
        <button
          key={entry}
          type="button"
          className={cx("pagination__page", entry === page && "is-active")}
          onClick={() => onChange(entry)}
          aria-current={entry === page ? "page" : undefined}
        >
          {formatNumber(entry)}
        </button>
      ))}
      {end < pages ? (
        <>
          {end < pages - 1 ? (
            <span className="pagination__ellipsis">…</span>
          ) : null}
          <button
            type="button"
            className={cx("pagination__page", page === pages && "is-active")}
            onClick={() => onChange(pages)}
          >
            {formatNumber(pages)}
          </button>
        </>
      ) : null}
      <button
        type="button"
        className="pagination__arrow"
        onClick={() => onChange(page + 1)}
        disabled={page >= pages}
        aria-label={t("common.next")}
      >
        <IconChevronRight size={18} />
      </button>
    </nav>
  );
}
