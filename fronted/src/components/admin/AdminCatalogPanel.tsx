import { useState, type FormEvent } from "react";
import { catalogAdminApi } from "../../api/endpoints";
import type {
  Book,
  BookEdition,
  BookEditionInput,
  BookInput,
  Category,
  CategoryInput,
} from "../../api/types";
import { useApiResource } from "../../hooks/useApiResource";
import { useI18n } from "../../i18n/I18nContext";
import { useToast } from "../../context/ToastContext";
import { errorFields, errorText, fieldError } from "../../lib/errors";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CheckboxField, SelectField, TextArea, TextField } from "../ui/Field";
import { Modal } from "../ui/Modal";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  PageLoader,
} from "../ui/States";

type CatalogKind = "category" | "book" | "edition";

type Editor =
  | { kind: "category"; item: Category | null }
  | { kind: "book"; item: Book | null }
  | { kind: "edition"; item: BookEdition | null };

type DeleteTarget = {
  kind: CatalogKind;
  id: number;
  label: string;
};

const KINDS: Array<{ id: CatalogKind; label: string; create: string }> = [
  {
    id: "category",
    label: "admin.catalogCategories",
    create: "admin.catalogNewCategory",
  },
  { id: "book", label: "admin.catalogBooks", create: "admin.catalogNewBook" },
  {
    id: "edition",
    label: "admin.catalogEditions",
    create: "admin.catalogNewEdition",
  },
];

const EDIT_TITLES: Record<CatalogKind, string> = {
  category: "admin.catalogEditCategory",
  book: "admin.catalogEditBook",
  edition: "admin.catalogEditEdition",
};

const NEW_TITLES: Record<CatalogKind, string> = {
  category: "admin.catalogNewCategory",
  book: "admin.catalogNewBook",
  edition: "admin.catalogNewEdition",
};

function languageLabel(language: string): string {
  if (language === "fa") return "edition.langFa";
  if (language === "en") return "edition.langEn";
  return language || "—";
}

function collectDescendants(categories: Category[], rootId: number): Set<number> {
  const blocked = new Set<number>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of categories) {
      if (
        entry.parent !== null &&
        blocked.has(entry.parent) &&
        !blocked.has(entry.id)
      ) {
        blocked.add(entry.id);
        changed = true;
      }
    }
  }
  return blocked;
}

function parseNullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function AdminCatalogPanel() {
  const { t, formatNumber, lang } = useI18n();
  const { showToast } = useToast();
  const [kind, setKind] = useState<CatalogKind>("category");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const categories = useApiResource(() => catalogAdminApi.categories(), []);
  const books = useApiResource(() => catalogAdminApi.books(), []);
  const editions = useApiResource(() => catalogAdminApi.editions(), []);

  const reloadAll = () => {
    categories.reload();
    books.reload();
    editions.reload();
  };

  const categoryNames = new Map(
    (categories.data?.results ?? []).map((entry) => [entry.id, entry.name]),
  );
  const formatYear = (year: number) =>
    new Intl.NumberFormat(lang === "fa" ? "fa-IR" : "en-US", {
      useGrouping: false,
    }).format(year);

  const current = KINDS.find((entry) => entry.id === kind) ?? KINDS[0];
  const currentCount =
    kind === "category"
      ? categories.data?.count
      : kind === "book"
        ? books.data?.count
        : editions.data?.count;

  const openCreate = () => {
    if (kind === "category") setEditor({ kind: "category", item: null });
    else if (kind === "book") setEditor({ kind: "book", item: null });
    else setEditor({ kind: "edition", item: null });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      if (deleteTarget.kind === "category") {
        await catalogAdminApi.deleteCategory(deleteTarget.id);
      } else if (deleteTarget.kind === "book") {
        await catalogAdminApi.deleteBook(deleteTarget.id);
      } else {
        await catalogAdminApi.deleteEdition(deleteTarget.id);
      }
      showToast({ message: t("admin.catalogDeleted"), type: "success" });
      setDeleteTarget(null);
      reloadAll();
    } catch (caught) {
      setDeleteError(errorText(caught, t));
    } finally {
      setDeleteBusy(false);
    }
  };

  const renderCategories = () => {
    const data = categories.data;
    if (categories.loading && !data) return <PageLoader />;
    if (categories.error) {
      return <ErrorState error={categories.error} onRetry={categories.reload} />;
    }
    if (!data || data.results.length === 0) {
      return <EmptyState title={t("admin.catalogEmpty")} />;
    }
    return (
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("admin.catalogName")}</th>
              <th>{t("admin.catalogSlug")}</th>
              <th>{t("admin.catalogParent")}</th>
              <th>{t("admin.catalogSortOrder")}</th>
              <th>{t("admin.status")}</th>
              <th>{t("admin.action")}</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <strong>{entry.name}</strong>
                  <div className="small muted">#{entry.id}</div>
                </td>
                <td className="is-mono">{entry.slug}</td>
                <td>
                  {entry.parent
                    ? categoryNames.get(entry.parent) ?? `#${entry.parent}`
                    : t("admin.catalogNoParent")}
                </td>
                <td>{formatNumber(entry.sort_order)}</td>
                <td>
                  <Badge tone={entry.is_active ? "emerald" : "muted"} dot>
                    {entry.is_active
                      ? t("admin.catalogActive")
                      : t("admin.catalogInactive")}
                  </Badge>
                </td>
                <td>
                  <div className="row">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditor({ kind: "category", item: entry })}
                    >
                      {t("common.edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setDeleteTarget({
                          kind: "category",
                          id: entry.id,
                          label: entry.name,
                        })
                      }
                    >
                      {t("common.delete")}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderBooks = () => {
    const data = books.data;
    if (books.loading && !data) return <PageLoader />;
    if (books.error) {
      return <ErrorState error={books.error} onRetry={books.reload} />;
    }
    if (!data || data.results.length === 0) {
      return <EmptyState title={t("admin.catalogEmpty")} />;
    }
    return (
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("admin.book")}</th>
              <th>{t("admin.catalogCategory")}</th>
              <th>{t("common.language")}</th>
              <th>{t("admin.editions")}</th>
              <th>{t("admin.status")}</th>
              <th>{t("admin.action")}</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <strong>{entry.title}</strong>
                  <div className="small muted">
                    {entry.author}
                    {entry.isbn ? ` · ${entry.isbn}` : ""}
                  </div>
                </td>
                <td>{entry.category_name || t("admin.catalogNoCategory")}</td>
                <td>{t(languageLabel(entry.language))}</td>
                <td>{formatNumber(entry.editions.length)}</td>
                <td>
                  <Badge tone={entry.is_active ? "emerald" : "muted"} dot>
                    {entry.is_active
                      ? t("admin.catalogActive")
                      : t("admin.catalogInactive")}
                  </Badge>
                </td>
                <td>
                  <div className="row">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditor({ kind: "book", item: entry })}
                    >
                      {t("common.edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setDeleteTarget({
                          kind: "book",
                          id: entry.id,
                          label: entry.title,
                        })
                      }
                    >
                      {t("common.delete")}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderEditions = () => {
    const data = editions.data;
    if (editions.loading && !data) return <PageLoader />;
    if (editions.error) {
      return <ErrorState error={editions.error} onRetry={editions.reload} />;
    }
    if (!data || data.results.length === 0) {
      return <EmptyState title={t("admin.catalogEmpty")} />;
    }
    return (
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("admin.book")}</th>
              <th>{t("admin.catalogPublisher")}</th>
              <th>{t("admin.catalogPrintYear")}</th>
              <th>{t("admin.catalogIsbn")}</th>
              <th>{t("common.language")}</th>
              <th>{t("admin.status")}</th>
              <th>{t("admin.action")}</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <strong>{entry.book_title}</strong>
                  <div className="small muted">
                    #{entry.id}
                    {entry.edition_number
                      ? ` · ${t("admin.catalogEditionNumber")} ${entry.edition_number}`
                      : ""}
                  </div>
                </td>
                <td>{entry.publisher || "—"}</td>
                <td>{entry.print_year ? formatYear(entry.print_year) : "—"}</td>
                <td className="is-mono">{entry.isbn || "—"}</td>
                <td>{t(languageLabel(entry.language))}</td>
                <td>
                  <Badge tone={entry.is_active ? "emerald" : "muted"} dot>
                    {entry.is_active
                      ? t("admin.catalogActive")
                      : t("admin.catalogInactive")}
                  </Badge>
                </td>
                <td>
                  <div className="row">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditor({ kind: "edition", item: entry })}
                    >
                      {t("common.edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setDeleteTarget({
                          kind: "edition",
                          id: entry.id,
                          label: entry.book_title,
                        })
                      }
                    >
                      {t("common.delete")}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <>
      <div className="admin-panel__head">
        <div>
          <h2>{t("admin.catalog")}</h2>
          <p>{t("admin.catalogHint")}</p>
        </div>
        <div className="row">
          <Badge tone="ice">
            {typeof currentCount === "number"
              ? formatNumber(currentCount)
              : "…"}
          </Badge>
          <Button size="sm" onClick={openCreate}>
            {t(current.create)}
          </Button>
        </div>
      </div>

      <div className="catalog-tabs" aria-label={t("admin.catalog")}>
        {KINDS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={kind === entry.id ? "is-active" : undefined}
            aria-pressed={kind === entry.id}
            onClick={() => setKind(entry.id)}
          >
            {t(entry.label)}
          </button>
        ))}
      </div>

      {kind === "category" ? renderCategories() : null}
      {kind === "book" ? renderBooks() : null}
      {kind === "edition" ? renderEditions() : null}

      <Modal
        open={Boolean(editor)}
        onClose={() => setEditor(null)}
        title={
          editor
            ? t(editor.item ? EDIT_TITLES[editor.kind] : NEW_TITLES[editor.kind])
            : t("admin.catalog")
        }
        size="lg"
        closeLabel={t("common.close")}
      >
        {editor ? (
          <CatalogForm
            key={`${editor.kind}-${editor.item?.id ?? "new"}`}
            editor={editor}
            categories={categories.data?.results ?? []}
            books={books.data?.results ?? []}
            onCancel={() => setEditor(null)}
            onSaved={(message) => {
              showToast({ message, type: "success" });
              setEditor(null);
              reloadAll();
            }}
          />
        ) : null}
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t("admin.catalogDeleteTitle")}
        description={deleteTarget?.label}
        size="sm"
        closeLabel={t("common.close")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={deleteBusy}
              onClick={() => void confirmDelete()}
            >
              {t("admin.catalogDeleteConfirm")}
            </Button>
          </>
        }
      >
        <div className="stack">
          <InlineNotice tone="warning">
            {t("admin.catalogDeleteHint")}
          </InlineNotice>
          {deleteError ? (
            <InlineNotice tone="danger">{deleteError}</InlineNotice>
          ) : null}
        </div>
      </Modal>
    </>
  );
}

function CatalogForm({
  editor,
  categories,
  books,
  onCancel,
  onSaved,
}: {
  editor: Editor;
  categories: Category[];
  books: Book[];
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const { t } = useI18n();
  const category = editor.kind === "category" ? editor.item : null;
  const book = editor.kind === "book" ? editor.item : null;
  const edition = editor.kind === "edition" ? editor.item : null;

  const [name, setName] = useState(category?.name ?? "");
  const [slug, setSlug] = useState(category?.slug ?? "");
  const [parentId, setParentId] = useState(
    category?.parent ? String(category.parent) : "",
  );
  const [sortOrder, setSortOrder] = useState(
    String(category?.sort_order ?? 0),
  );

  const [title, setTitle] = useState(book?.title ?? "");
  const [author, setAuthor] = useState(book?.author ?? "");
  const [isbn, setIsbn] = useState(book?.isbn ?? "");
  const [categoryId, setCategoryId] = useState(
    book?.category ? String(book.category) : "",
  );
  const [description, setDescription] = useState(book?.description ?? "");

  const [bookId, setBookId] = useState(
    edition ? String(edition.book) : "",
  );
  const [publisher, setPublisher] = useState(edition?.publisher ?? "");
  const [editionNumber, setEditionNumber] = useState(
    edition?.edition_number ?? "",
  );
  const [printYear, setPrintYear] = useState(
    edition?.print_year ? String(edition.print_year) : "",
  );
  const [pageCount, setPageCount] = useState(
    edition?.page_count ? String(edition.page_count) : "",
  );
  const [editionIsbn, setEditionIsbn] = useState(edition?.isbn ?? "");
  const [coverType, setCoverType] = useState(edition?.cover_type ?? "");

  const [bookLanguage, setBookLanguage] = useState(book?.language || "fa");
  const [editionLanguage, setEditionLanguage] = useState(
    edition?.language || "fa",
  );

  const [isActive, setIsActive] = useState(
    (category ?? book ?? edition)?.is_active ?? true,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const blockedParentIds = category
    ? collectDescendants(categories, category.id)
    : new Set<number>();

  const validate = () => {
    const next: Record<string, string> = {};
    if (editor.kind === "category") {
      if (!name.trim()) next.name = t("error.fieldRequired");
      if (!slug.trim()) next.slug = t("error.fieldRequired");
    } else if (editor.kind === "book") {
      if (!title.trim()) next.title = t("error.fieldRequired");
      if (!author.trim()) next.author = t("error.fieldRequired");
    } else if (!bookId) {
      next.book = t("admin.catalogBookRequired");
    }
    setFields(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setError(null);
    setFields({});
    try {
      if (editor.kind === "category") {
        const input: CategoryInput = {
          name: name.trim(),
          slug: slug.trim(),
          parent: parentId ? Number(parentId) : null,
          is_active: isActive,
          sort_order: parseNullableNumber(sortOrder) ?? 0,
        };
        if (category) {
          await catalogAdminApi.updateCategory(category.id, input);
        } else {
          await catalogAdminApi.createCategory(input);
        }
      } else if (editor.kind === "book") {
        const input: BookInput = {
          title: title.trim(),
          author: author.trim(),
          isbn: isbn.trim() || null,
          category: categoryId ? Number(categoryId) : null,
          description: description.trim(),
          language: bookLanguage,
          is_active: isActive,
        };
        if (book) {
          await catalogAdminApi.updateBook(book.id, input);
        } else {
          await catalogAdminApi.createBook(input);
        }
      } else {
        const input: BookEditionInput = {
          book: Number(bookId),
          publisher: publisher.trim(),
          edition_number: editionNumber.trim(),
          print_year: parseNullableNumber(printYear),
          language: editionLanguage,
          page_count: parseNullableNumber(pageCount),
          isbn: editionIsbn.trim(),
          cover_type: coverType.trim(),
          is_active: isActive,
        };
        if (edition) {
          await catalogAdminApi.updateEdition(edition.id, input);
        } else {
          await catalogAdminApi.createEdition(input);
        }
      }
      onSaved(
        editor.item ? t("admin.catalogUpdated") : t("admin.catalogCreated"),
      );
    } catch (caught) {
      setFields(errorFields(caught));
      setError(errorText(caught, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={(event) => void submit(event)}>
      <div className="form-grid">
        {editor.kind === "category" ? (
          <>
            <TextField
              label={t("admin.catalogName")}
              value={name}
              maxLength={120}
              required
              error={fieldError(fields, "name", t)}
              onChange={(event) => setName(event.target.value)}
            />
            <TextField
              label={t("admin.catalogSlug")}
              value={slug}
              maxLength={140}
              inputDir="ltr"
              required
              hint={t("admin.catalogSlugHint")}
              error={fieldError(fields, "slug", t)}
              onChange={(event) => setSlug(event.target.value)}
            />
            <SelectField
              label={t("admin.catalogParent")}
              value={parentId}
              error={fieldError(fields, "parent", t)}
              onChange={(event) => setParentId(event.target.value)}
            >
              <option value="">{t("admin.catalogNoParent")}</option>
              {categories
                .filter((entry) => !blockedParentIds.has(entry.id))
                .map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
            </SelectField>
            <TextField
              label={t("admin.catalogSortOrder")}
              type="number"
              min={0}
              inputMode="numeric"
              value={sortOrder}
              error={fieldError(fields, "sort_order", t)}
              onChange={(event) => setSortOrder(event.target.value)}
            />
          </>
        ) : null}

        {editor.kind === "book" ? (
          <>
            <TextField
              label={t("admin.catalogBookTitle")}
              value={title}
              maxLength={250}
              required
              error={fieldError(fields, "title", t)}
              onChange={(event) => setTitle(event.target.value)}
            />
            <TextField
              label={t("admin.catalogAuthor")}
              value={author}
              maxLength={180}
              required
              error={fieldError(fields, "author", t)}
              onChange={(event) => setAuthor(event.target.value)}
            />
            <TextField
              label={t("admin.catalogIsbn")}
              value={isbn}
              maxLength={20}
              inputDir="ltr"
              error={fieldError(fields, "isbn", t)}
              onChange={(event) => setIsbn(event.target.value)}
            />
            <SelectField
              label={t("admin.catalogCategory")}
              value={categoryId}
              error={fieldError(fields, "category", t)}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">{t("admin.catalogNoCategory")}</option>
              {categories.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label={t("common.language")}
              value={bookLanguage}
              onChange={(event) => setBookLanguage(event.target.value)}
            >
              <option value="fa">{t("edition.langFa")}</option>
              <option value="en">{t("edition.langEn")}</option>
            </SelectField>
            <TextArea
              className="field--full"
              label={t("admin.catalogDescription")}
              value={description}
              rows={4}
              onChange={(event) => setDescription(event.target.value)}
            />
          </>
        ) : null}

        {editor.kind === "edition" ? (
          <>
            <SelectField
              label={t("admin.book")}
              value={bookId}
              required
              error={fieldError(fields, "book", t)}
              onChange={(event) => setBookId(event.target.value)}
            >
              <option value="">{t("admin.catalogSelectBook")}</option>
              {books.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title} — {entry.author}
                </option>
              ))}
            </SelectField>
            <TextField
              label={t("admin.catalogPublisher")}
              value={publisher}
              maxLength={180}
              onChange={(event) => setPublisher(event.target.value)}
            />
            <TextField
              label={t("admin.catalogEditionNumber")}
              value={editionNumber}
              maxLength={40}
              onChange={(event) => setEditionNumber(event.target.value)}
            />
            <TextField
              label={t("admin.catalogPrintYear")}
              type="number"
              min={1200}
              max={2100}
              inputMode="numeric"
              value={printYear}
              error={fieldError(fields, "print_year", t)}
              onChange={(event) => setPrintYear(event.target.value)}
            />
            <TextField
              label={t("admin.catalogPageCount")}
              type="number"
              min={1}
              inputMode="numeric"
              value={pageCount}
              error={fieldError(fields, "page_count", t)}
              onChange={(event) => setPageCount(event.target.value)}
            />
            <TextField
              label={t("admin.catalogIsbn")}
              value={editionIsbn}
              maxLength={20}
              inputDir="ltr"
              error={fieldError(fields, "isbn", t)}
              onChange={(event) => setEditionIsbn(event.target.value)}
            />
            <TextField
              label={t("admin.catalogCoverType")}
              value={coverType}
              maxLength={40}
              onChange={(event) => setCoverType(event.target.value)}
            />
            <SelectField
              label={t("common.language")}
              value={editionLanguage}
              onChange={(event) => setEditionLanguage(event.target.value)}
            >
              <option value="fa">{t("edition.langFa")}</option>
              <option value="en">{t("edition.langEn")}</option>
            </SelectField>
          </>
        ) : null}

        <div className="field--full">
          <CheckboxField
            label={t("admin.catalogActive")}
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
        </div>
      </div>

      {editor.kind === "edition" && books.length === 0 ? (
        <InlineNotice tone="warning">{t("admin.catalogNoBooks")}</InlineNotice>
      ) : null}
      {error ? <InlineNotice tone="danger">{error}</InlineNotice> : null}

      <div className="form-actions">
        <Button variant="ghost" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          loading={busy}
          disabled={editor.kind === "edition" && books.length === 0}
        >
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
