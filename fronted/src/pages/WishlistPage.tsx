import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../api/client";
import { catalogApi, listingsApi } from "../api/endpoints";
import type { Book, Listing } from "../api/types";
import { useApiResource } from "../hooks/useApiResource";
import { useCatalogIndex } from "../hooks/useCatalogIndex";
import { usePageMeta } from "../hooks/useUtilities";
import { useI18n } from "../i18n/I18nContext";
import { useWishlist } from "../context/WishlistContext";
import { BookCard, ListingCard } from "../components/catalog/Cards";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  PageLoader,
} from "../components/ui/States";
import { IconBook, IconHeart, IconPackage } from "../components/Icons";

type WishlistData = {
  books: Book[];
  listings: Listing[];
  missing: number;
};

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

export default function WishlistPage() {
  const { t, formatNumber } = useI18n();
  const wishlist = useWishlist();
  const index = useCatalogIndex();
  const [confirmClear, setConfirmClear] = useState(false);
  usePageMeta(t("wishlist.title"), t("wishlist.subtitle"));

  const resource = useApiResource<WishlistData>(async () => {
    const bookResults = await Promise.allSettled(
      wishlist.books.map((id) => catalogApi.book(id)),
    );
    const listingResults = await Promise.allSettled(
      wishlist.listings.map((id) => listingsApi.detail(id)),
    );

    let missing = 0;
    const failed: unknown[] = [];
    const books: Book[] = [];
    const listings: Listing[] = [];

    for (const result of bookResults) {
      if (result.status === "fulfilled") {
        books.push(result.value);
      } else if (isMissing(result.reason)) {
        missing += 1;
      } else {
        failed.push(result.reason);
      }
    }
    for (const result of listingResults) {
      if (result.status === "fulfilled") {
        listings.push(result.value);
      } else if (isMissing(result.reason)) {
        missing += 1;
      } else {
        failed.push(result.reason);
      }
    }

    if (failed.length > 0 && books.length + listings.length === 0) {
      throw failed[0];
    }
    return { books, listings, missing };
  }, [wishlist.books, wishlist.listings]);

  const total = wishlist.books.length + wishlist.listings.length;
  const summary = useMemo(
    () =>
      t("wishlist.itemsCount", {
        count: formatNumber(total),
      }),
    [formatNumber, t, total],
  );

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__copy">
          <span className="eyebrow">{t("common.account")}</span>
          <h1>{t("wishlist.title")}</h1>
          <p>{t("wishlist.subtitle")}</p>
          <div className="row mt-1">
            <Badge tone="warning">{t("wishlist.localBadge")}</Badge>
            <span className="small muted">{summary}</span>
          </div>
        </div>
        <div className="page-head__actions">
          <Button
            variant="ghost"
            size="sm"
            disabled={total === 0}
            onClick={() => setConfirmClear(true)}
          >
            {t("wishlist.clear")}
          </Button>
        </div>
      </div>

      <InlineNotice tone="info" className="mb-2">
        {t("common.deviceOnly")} — {t("wishlist.emptyHint")}
      </InlineNotice>

      {resource.loading && !resource.data ? <PageLoader /> : null}
      {resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : null}

      {resource.data?.missing ? (
        <InlineNotice tone="warning" className="mb-2">
          {t("wishlist.missing", {
            count: formatNumber(resource.data.missing),
          })}
        </InlineNotice>
      ) : null}

      {!resource.loading && !resource.error && total === 0 ? (
        <EmptyState
          title={t("wishlist.empty")}
          text={t("wishlist.emptyHint")}
          icon={<IconHeart size={28} />}
          action={
            <div className="row">
              <Link className="btn btn--primary btn--sm" to="/search">
                {t("common.search")}
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/discover">
                {t("discover.enter")}
              </Link>
            </div>
          }
        />
      ) : null}

      {resource.data && resource.data.books.length > 0 ? (
        <section className="shelf mt-2" aria-labelledby="wishlist-books">
          <div className="shelf__head">
            <div>
              <h2 id="wishlist-books">{t("wishlist.books")}</h2>
              <p>{t("wishlist.localBadge")}</p>
            </div>
            <Badge tone="ice">
              {formatNumber(resource.data.books.length)}
            </Badge>
          </div>
          <div className="book-grid">
            {resource.data.books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                categoryName={
                  book.category
                    ? index.categoryById.get(book.category)?.name ?? null
                    : null
                }
                listingCount={index.activeCountByBook.get(book.id)}
                minPrice={index.minPriceByBook.get(book.id)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {resource.data && resource.data.listings.length > 0 ? (
        <section className="shelf mt-2" aria-labelledby="wishlist-listings">
          <div className="shelf__head">
            <div>
              <h2 id="wishlist-listings">{t("wishlist.listings")}</h2>
              <p>{t("wishlist.localBadge")}</p>
            </div>
            <Badge tone="emerald">
              {formatNumber(resource.data.listings.length)}
            </Badge>
          </div>
          <div className="listing-grid">
            {resource.data.listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        </section>
      ) : null}

      {resource.data &&
      total > 0 &&
      resource.data.books.length === 0 &&
      resource.data.listings.length === 0 ? (
        <EmptyState
          title={t("wishlist.empty")}
          text={t("wishlist.emptyHint")}
          icon={<IconPackage size={28} />}
          action={
            <Button variant="secondary" onClick={wishlist.clear}>
              {t("wishlist.clear")}
            </Button>
          }
        />
      ) : null}

      <section className="account-card mt-2">
        <div className="row">
          <IconBook size={20} />
          <div>
            <h2 className="mt-0">{t("search.allBooks")}</h2>
            <p className="small muted">{t("discover.backendText")}</p>
          </div>
        </div>
        <Link className="btn btn--secondary btn--sm mt-1" to="/search?tab=books">
          {t("common.search")}
        </Link>
      </section>

      <Modal
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title={t("wishlist.clear")}
        description={t("wishlist.clearConfirm")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                wishlist.clear();
                setConfirmClear(false);
              }}
            >
              {t("wishlist.clear")}
            </Button>
          </>
        }
      >
        <p className="small muted">{t("wishlist.emptyHint")}</p>
      </Modal>
    </div>
  );
}
