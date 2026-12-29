import { useMemo, useState } from "react";
import {
  BookOpen,
  Boxes,
  Coins,
  FileJson,
  Layers,
  PencilLine,
  Plus,
  ScrollText,
  Search,
  Settings2,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  adminApi,
  catalogAdminApi,
  catalogApi,
  type BookInput,
  type CategoryInput,
  type EditionInput,
} from "../api/endpoints";
import type {
  AdminSettings,
  AdminSourcingOffer,
  AuditLog,
  Book,
  BookEdition,
  BookRequest,
  Category,
  Supplier,
} from "../api/types";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { useAsync, useDebounced, useDocumentTitle } from "../lib/useAsync";
import { formatDateTime, formatMoney, formatNumber } from "../lib/format";
import {
  Badge,
  Button,
  DataRow,
  EmptyState,
  ErrorState,
  InlineNote,
  LoadingState,
  Modal,
  Money,
  PageHeader,
  Pagination,
  SelectField,
  Stat,
  Tabs,
  TextAreaField,
  TextField,
} from "../components/ui";
import { AdminShell } from "./AdminPages";

function asApiError(caught: unknown, fallback: string): ApiError {
  return caught instanceof ApiError ? caught : new ApiError(fallback);
}

function ActiveBadge({ active, labels }: { active: boolean; labels: { yes: string; no: string } }) {
  return (
    <Badge tone={active ? "success" : "muted"}>
      {active ? labels.yes : labels.no}
    </Badge>
  );
}

export function AdminCatalogPage() {
  const { lang } = useI18n();
  const [tab, setTab] = useState("books");
  useDocumentTitle(lang === "fa" ? "مدیریت کاتالوگ" : "Catalog management");

  const copy =
    lang === "fa"
      ? {
          eyebrow: "منبع داده بازار",
          title: "مدیریت کاتالوگ",
          lede: "دسته‌بندی‌ها، کتاب‌ها و نسخه‌ها را از همان API کاتالوگ مدیریت کنید. هر تغییر با نقش مدیریت ثبت می‌شود.",
          books: "کتاب‌ها",
          editions: "نسخه‌ها",
          categories: "دسته‌بندی‌ها",
          note: "حذف یک رکوردی که نسخه یا آگهی وابسته دارد توسط سرور رد می‌شود؛ پیام واقعی همان خطا نمایش داده می‌شود.",
        }
      : {
          eyebrow: "Marketplace source data",
          title: "Catalog management",
          lede: "Manage categories, books and editions through the catalog API. Every change is recorded under the admin role.",
          books: "Books",
          editions: "Editions",
          categories: "Categories",
          note: "Deleting a record with dependent editions or listings is rejected by the server; the real error is shown.",
        };

  return (
    <AdminShell active="/admin/catalog">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <InlineNote tone="info">{copy.note}</InlineNote>
      <Tabs
        tabs={[
          { id: "books", label: copy.books },
          { id: "editions", label: copy.editions },
          { id: "categories", label: copy.categories },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "books" && <BooksPanel />}
      {tab === "editions" && <EditionsPanel />}
      {tab === "categories" && <CategoriesPanel />}
    </AdminShell>
  );
}

type CategoryDraft = {
  name: string;
  slug: string;
  parent: string;
  sort_order: string;
  is_active: boolean;
};

function CategoriesPanel() {
  const { lang, locale } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [draft, setDraft] = useState<CategoryDraft>({
    name: "",
    slug: "",
    parent: "",
    sort_order: "0",
    is_active: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const state = useAsync(() => catalogAdminApi.categories({ page_size: 100 }), []);

  const copy =
    lang === "fa"
      ? {
          add: "دستهٔ تازه",
          title: "دسته‌بندی",
          name: "نام",
          slug: "شناسه (slug)",
          parent: "دستهٔ والد",
          none: "بدون والد",
          order: "ترتیب نمایش",
          active: "فعال",
          yes: "فعال",
          no: "غیرفعال",
          books: "کتاب",
          edit: "ویرایش",
          remove: "حذف",
          empty: "دسته‌بندی‌ای ثبت نشده است",
          emptyBody: "برای شروع ساختار کاتالوگ، نخستین دسته را بسازید.",
          createTitle: "ساخت دسته‌بندی",
          editTitle: "ویرایش دسته‌بندی",
          submit: "ذخیره",
          saving: "در حال ذخیره…",
          created: "دسته‌بندی ساخته شد.",
          updated: "دسته‌بندی به‌روزرسانی شد.",
          removed: "دسته‌بندی حذف شد.",
          nameRequired: "نام دسته الزامی است.",
          slugRequired: "شناسهٔ دسته الزامی است.",
          deleteTitle: "حذف دسته‌بندی",
          deleteBody:
            "این دسته فقط اگر کتاب وابسته نداشته باشد حذف می‌شود. سرور وابستگی‌ها را بررسی می‌کند.",
          deleting: "در حال حذف…",
          parentHint: "والد را از دسته‌های موجود انتخاب کنید؛ امکان حلقه وجود ندارد.",
          slugHint: "فقط حروف لاتین کوچک، عدد و خط تیره؛ یکتا است.",
        }
      : {
          add: "New category",
          title: "Category",
          name: "Name",
          slug: "Slug",
          parent: "Parent category",
          none: "No parent",
          order: "Sort order",
          active: "Active",
          yes: "Active",
          no: "Inactive",
          books: "books",
          edit: "Edit",
          remove: "Delete",
          empty: "No categories yet",
          emptyBody: "Create the first category to start the catalog tree.",
          createTitle: "Create category",
          editTitle: "Edit category",
          submit: "Save",
          saving: "Saving…",
          created: "Category created.",
          updated: "Category updated.",
          removed: "Category deleted.",
          nameRequired: "Category name is required.",
          slugRequired: "Category slug is required.",
          deleteTitle: "Delete category",
          deleteBody:
            "The category is deleted only when no books depend on it. The server checks dependencies.",
          deleting: "Deleting…",
          parentHint: "Pick an existing category as parent; cycles are rejected.",
          slugHint: "Lowercase letters, numbers and hyphens only; must be unique.",
        };

  const categories = state.data?.results ?? [];

  const openCreate = () => {
    setEditing(null);
    setDraft({ name: "", slug: "", parent: "", sort_order: "0", is_active: true });
    setError(null);
    setOpen(true);
  };

  const openEdit = (category: Category) => {
    setEditing(category);
    setDraft({
      name: category.name,
      slug: category.slug,
      parent: category.parent === null ? "" : String(category.parent),
      sort_order: String(category.sort_order),
      is_active: category.is_active,
    });
    setError(null);
    setOpen(true);
  };

  const submit = async () => {
    if (!draft.name.trim()) {
      setError(new ApiError(copy.nameRequired));
      return;
    }
    if (!draft.slug.trim()) {
      setError(new ApiError(copy.slugRequired));
      return;
    }
    setBusy(true);
    setError(null);
    const payload: CategoryInput = {
      name: draft.name.trim(),
      slug: draft.slug.trim(),
      parent: draft.parent ? Number(draft.parent) : null,
      sort_order: Number(draft.sort_order) || 0,
      is_active: draft.is_active,
    };
    try {
      if (editing) {
        await catalogAdminApi.updateCategory(editing.id, payload);
        toast.push(copy.updated, "success");
      } else {
        await catalogAdminApi.createCategory(payload);
        toast.push(copy.created, "success");
      }
      setOpen(false);
      state.reload();
    } catch (caught) {
      setError(asApiError(caught, copy.saving));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await catalogAdminApi.deleteCategory(deleteTarget.id);
      toast.push(copy.removed, "success");
      setDeleteTarget(null);
      state.reload();
    } catch (caught) {
      setDeleteError(asApiError(caught, copy.deleting).message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const categoryName = (id: number | null) =>
    id === null ? copy.none : categories.find((item) => item.id === id)?.name ?? `#${id}`;

  return (
    <section className="admin-panel">
      <div className="admin-panel-head">
        <div className="info-card-head">
          <Boxes size={18} />
          <h2>{copy.title}</h2>
        </div>
        <Button size="sm" icon={<Plus size={14} />} onClick={openCreate}>
          {copy.add}
        </Button>
      </div>

      {state.loading ? (
        <LoadingState rows={4} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : categories.length === 0 ? (
        <EmptyState
          title={copy.empty}
          body={copy.emptyBody}
          icon={<Boxes size={22} />}
          action={
            <Button size="sm" onClick={openCreate}>
              {copy.add}
            </Button>
          }
        />
      ) : (
        <div className="admin-table-wrap">
          <table className="data-table admin-table">
            <thead>
              <tr>
                <th>{copy.name}</th>
                <th>{copy.slug}</th>
                <th>{copy.parent}</th>
                <th>{copy.order}</th>
                <th>{copy.active}</th>
                <th>{copy.edit}</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category.id}>
                  <td>
                    <strong>{category.name}</strong>
                    <span className="small muted mono">#{category.id}</span>
                  </td>
                  <td>
                    <span className="mono small" dir="ltr">
                      {category.slug}
                    </span>
                  </td>
                  <td>{categoryName(category.parent)}</td>
                  <td>{formatNumber(category.sort_order, locale)}</td>
                  <td>
                    <ActiveBadge active={category.is_active} labels={{ yes: copy.yes, no: copy.no }} />
                  </td>
                  <td>
                    <div className="inline-actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<PencilLine size={13} />}
                        onClick={() => openEdit(category)}
                      >
                        {copy.edit}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setDeleteTarget(category);
                          setDeleteError(null);
                        }}
                      >
                        <Trash2 size={13} /> {copy.remove}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? copy.editTitle : copy.createTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              {busy ? copy.saving : copy.submit}
            </Button>
          </>
        }
      >
        <div className="stack-form">
          <TextField
            label={copy.name}
            value={draft.name}
            required
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <TextField
            label={copy.slug}
            value={draft.slug}
            dir="ltr"
            required
            hint={copy.slugHint}
            onChange={(event) =>
              setDraft({
                ...draft,
                slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
              })
            }
          />
          <SelectField
            label={copy.parent}
            value={draft.parent}
            hint={copy.parentHint}
            onChange={(event) => setDraft({ ...draft, parent: event.target.value })}
          >
            <option value="">{copy.none}</option>
            {categories
              .filter((category) => category.id !== editing?.id)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </SelectField>
          <div className="form-grid two">
            <TextField
              label={copy.order}
              value={draft.sort_order}
              inputMode="numeric"
              dir="ltr"
              onChange={(event) =>
                setDraft({ ...draft, sort_order: event.target.value.replace(/[^\d-]/g, "") })
              }
            />
            <label className="toggle-row compact">
              <input
                type="checkbox"
                checked={draft.is_active}
                onChange={(event) => setDraft({ ...draft, is_active: event.target.checked })}
              />
              <span>
                <strong>{copy.active}</strong>
              </span>
            </label>
          </div>
          {error && <InlineNote tone="danger">{error.message}</InlineNote>}
        </div>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={copy.deleteTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button variant="danger" loading={deleteBusy} onClick={() => void remove()}>
              {deleteBusy ? copy.deleting : copy.remove}
            </Button>
          </>
        }
      >
        <div className="stack-form">
          <p className="modal-lede">
            {deleteTarget ? `${deleteTarget.name} — ` : ""}
            {copy.deleteBody}
          </p>
          {deleteError && <InlineNote tone="danger">{deleteError}</InlineNote>}
        </div>
      </Modal>
    </section>
  );
}

type BookDraft = {
  title: string;
  author: string;
  isbn: string;
  category: string;
  description: string;
  language: string;
  is_active: boolean;
};

function BooksPanel() {
  const { lang, locale } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Book | null>(null);
  const [draft, setDraft] = useState<BookDraft>({
    title: "",
    author: "",
    isbn: "",
    category: "",
    description: "",
    language: "fa",
    is_active: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const state = useAsync(async () => {
    const [books, categories] = await Promise.all([
      catalogAdminApi.books({ page_size: 100 }),
      catalogAdminApi.categories({ page_size: 100 }),
    ]);
    return { books, categories };
  }, []);

  const copy =
    lang === "fa"
      ? {
          add: "کتاب تازه",
          title: "کتاب‌ها",
          bookTitle: "عنوان",
          author: "نویسنده",
          isbn: "شابک",
          category: "دسته‌بندی",
          noCategory: "بدون دسته",
          description: "توضیح",
          language: "زبان",
          active: "فعال",
          yes: "فعال",
          no: "غیرفعال",
          editions: "نسخه",
          edit: "ویرایش",
          remove: "حذف",
          empty: "کتابی ثبت نشده است",
          emptyBody: "نخستین کتاب کاتالوگ را بسازید، سپس نسخه‌ها را اضافه کنید.",
          createTitle: "ساخت کتاب",
          editTitle: "ویرایش کتاب",
          submit: "ذخیره",
          saving: "در حال ذخیره…",
          created: "کتاب ساخته شد.",
          updated: "کتاب به‌روزرسانی شد.",
          removed: "کتاب حذف شد.",
          titleRequired: "عنوان کتاب الزامی است.",
          authorRequired: "نویسنده الزامی است.",
          isbnHint: "شابک باید ۱۰ یا ۱۳ رقم باشد؛ خالی هم مجاز است.",
          isbnInvalid: "شابک باید ۱۰ یا ۱۳ رقم باشد.",
          deleteTitle: "حذف کتاب",
          deleteBody: "کتاب دارای نسخه یا آگهی وابسته توسط سرور حذف نمی‌شود.",
          deleting: "در حال حذف…",
          search: "جست‌وجوی عنوان یا نویسنده",
          all: "همه",
        }
      : {
          add: "New book",
          title: "Books",
          bookTitle: "Title",
          author: "Author",
          isbn: "ISBN",
          category: "Category",
          noCategory: "No category",
          description: "Description",
          language: "Language",
          active: "Active",
          yes: "Active",
          no: "Inactive",
          editions: "editions",
          edit: "Edit",
          remove: "Delete",
          empty: "No books yet",
          emptyBody: "Create the first catalog book, then add editions.",
          createTitle: "Create book",
          editTitle: "Edit book",
          submit: "Save",
          saving: "Saving…",
          created: "Book created.",
          updated: "Book updated.",
          removed: "Book deleted.",
          titleRequired: "Book title is required.",
          authorRequired: "Author is required.",
          isbnHint: "ISBN must have 10 or 13 digits; blank is allowed.",
          isbnInvalid: "ISBN must have 10 or 13 digits.",
          deleteTitle: "Delete book",
          deleteBody: "A book with editions or listings is rejected by the server.",
          deleting: "Deleting…",
          search: "Search title or author",
          all: "All",
        };

  const categories = state.data?.categories.results ?? [];
  const books = state.data?.books.results ?? [];

  const openCreate = () => {
    setEditing(null);
    setDraft({
      title: "",
      author: "",
      isbn: "",
      category: "",
      description: "",
      language: "fa",
      is_active: true,
    });
    setError(null);
    setOpen(true);
  };

  const openEdit = (book: Book) => {
    setEditing(book);
    setDraft({
      title: book.title,
      author: book.author,
      isbn: book.isbn ?? "",
      category: book.category === null ? "" : String(book.category),
      description: book.description,
      language: book.language,
      is_active: book.is_active,
    });
    setError(null);
    setOpen(true);
  };

  const submit = async () => {
    if (!draft.title.trim()) {
      setError(new ApiError(copy.titleRequired));
      return;
    }
    if (!draft.author.trim()) {
      setError(new ApiError(copy.authorRequired));
      return;
    }
    const isbn = draft.isbn.replace(/[-\s]/g, "");
    if (isbn && !/^\d{10}$|^\d{13}$/.test(isbn)) {
      setError(new ApiError(copy.isbnInvalid));
      return;
    }
    setBusy(true);
    setError(null);
    const payload: BookInput = {
      title: draft.title.trim(),
      author: draft.author.trim(),
      isbn: isbn || null,
      category: draft.category ? Number(draft.category) : null,
      description: draft.description.trim(),
      language: draft.language.trim() || "fa",
      is_active: draft.is_active,
    };
    try {
      if (editing) {
        await catalogAdminApi.updateBook(editing.id, payload);
        toast.push(copy.updated, "success");
      } else {
        await catalogAdminApi.createBook(payload);
        toast.push(copy.created, "success");
      }
      setOpen(false);
      state.reload();
    } catch (caught) {
      setError(asApiError(caught, copy.saving));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await catalogAdminApi.deleteBook(deleteTarget.id);
      toast.push(copy.removed, "success");
      setDeleteTarget(null);
      state.reload();
    } catch (caught) {
      setDeleteError(asApiError(caught, copy.deleting).message);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <section className="admin-panel">
      <div className="admin-panel-head">
        <div className="info-card-head">
          <BookOpen size={18} />
          <h2>{copy.title}</h2>
        </div>
        <Button size="sm" icon={<Plus size={14} />} onClick={openCreate}>
          {copy.add}
        </Button>
      </div>

      {state.loading ? (
        <LoadingState rows={4} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : books.length === 0 ? (
        <EmptyState
          title={copy.empty}
          body={copy.emptyBody}
          icon={<BookOpen size={22} />}
          action={
            <Button size="sm" onClick={openCreate}>
              {copy.add}
            </Button>
          }
        />
      ) : (
        <div className="admin-table-wrap">
          <table className="data-table admin-table">
            <thead>
              <tr>
                <th>{copy.bookTitle}</th>
                <th>{copy.author}</th>
                <th>{copy.isbn}</th>
                <th>{copy.category}</th>
                <th>{copy.language}</th>
                <th>{copy.editions}</th>
                <th>{copy.active}</th>
                <th>{copy.edit}</th>
              </tr>
            </thead>
            <tbody>
              {books.map((book) => (
                <tr key={book.id}>
                  <td>
                    <strong>{book.title}</strong>
                    <span className="small muted mono">#{book.id}</span>
                  </td>
                  <td>{book.author}</td>
                  <td>
                    <span className="mono small" dir="ltr">
                      {book.isbn || "—"}
                    </span>
                  </td>
                  <td>{book.category_name || copy.noCategory}</td>
                  <td>
                    <Badge tone="neutral">{book.language}</Badge>
                  </td>
                  <td>{formatNumber(book.editions.length, locale)}</td>
                  <td>
                    <ActiveBadge active={book.is_active} labels={{ yes: copy.yes, no: copy.no }} />
                  </td>
                  <td>
                    <div className="inline-actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<PencilLine size={13} />}
                        onClick={() => openEdit(book)}
                      >
                        {copy.edit}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setDeleteTarget(book);
                          setDeleteError(null);
                        }}
                      >
                        <Trash2 size={13} /> {copy.remove}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? copy.editTitle : copy.createTitle}
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              {busy ? copy.saving : copy.submit}
            </Button>
          </>
        }
      >
        <div className="stack-form">
          <div className="form-grid two">
            <TextField
              label={copy.bookTitle}
              value={draft.title}
              required
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
            <TextField
              label={copy.author}
              value={draft.author}
              required
              onChange={(event) => setDraft({ ...draft, author: event.target.value })}
            />
            <TextField
              label={copy.isbn}
              value={draft.isbn}
              dir="ltr"
              hint={copy.isbnHint}
              onChange={(event) => setDraft({ ...draft, isbn: event.target.value })}
            />
            <TextField
              label={copy.language}
              value={draft.language}
              dir="ltr"
              onChange={(event) => setDraft({ ...draft, language: event.target.value })}
            />
          </div>
          <SelectField
            label={copy.category}
            value={draft.category}
            onChange={(event) => setDraft({ ...draft, category: event.target.value })}
          >
            <option value="">{copy.noCategory}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </SelectField>
          <TextAreaField
            label={copy.description}
            value={draft.description}
            rows={4}
            maxLength={8000}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          />
          <label className="toggle-row compact">
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(event) => setDraft({ ...draft, is_active: event.target.checked })}
            />
            <span>
              <strong>{copy.active}</strong>
            </span>
          </label>
          {error && <InlineNote tone="danger">{error.message}</InlineNote>}
        </div>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={copy.deleteTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button variant="danger" loading={deleteBusy} onClick={() => void remove()}>
              {deleteBusy ? copy.deleting : copy.remove}
            </Button>
          </>
        }
      >
        <div className="stack-form">
          <p className="modal-lede">
            {deleteTarget ? `${deleteTarget.title} — ` : ""}
            {copy.deleteBody}
          </p>
          {deleteError && <InlineNote tone="danger">{deleteError}</InlineNote>}
        </div>
      </Modal>
    </section>
  );
}

type EditionDraft = {
  book: string;
  publisher: string;
  edition_number: string;
  print_year: string;
  language: string;
  page_count: string;
  isbn: string;
  cover_type: string;
  is_active: boolean;
};

function EditionsPanel() {
  const { lang, locale } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BookEdition | null>(null);
  const [draft, setDraft] = useState<EditionDraft>({
    book: "",
    publisher: "",
    edition_number: "",
    print_year: "",
    language: "fa",
    page_count: "",
    isbn: "",
    cover_type: "",
    is_active: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BookEdition | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const state = useAsync(async () => {
    const [editions, books] = await Promise.all([
      catalogAdminApi.editions({ page_size: 100 }),
      catalogAdminApi.books({ page_size: 100 }),
    ]);
    return { editions, books };
  }, []);

  const copy =
    lang === "fa"
      ? {
          add: "نسخهٔ تازه",
          title: "نسخه‌ها",
          book: "کتاب",
          chooseBook: "کتاب را انتخاب کنید",
          publisher: "ناشر",
          editionNumber: "شمارهٔ نسخه",
          year: "سال چاپ",
          language: "زبان",
          pages: "تعداد صفحات",
          isbn: "شابک نسخه",
          cover: "نوع جلد",
          active: "فعال",
          yes: "فعال",
          no: "غیرفعال",
          edit: "ویرایش",
          remove: "حذف",
          empty: "نسخه‌ای ثبت نشده است",
          emptyBody: "برای هر کتاب، نسخه‌های واقعی را اضافه کنید تا آگهی روی آن‌ها ساخته شود.",
          createTitle: "ساخت نسخه",
          editTitle: "ویرایش نسخه",
          submit: "ذخیره",
          saving: "در حال ذخیره…",
          created: "نسخه ساخته شد.",
          updated: "نسخه به‌روزرسانی شد.",
          removed: "نسخه حذف شد.",
          bookRequired: "کتاب را انتخاب کنید.",
          yearHint: "سال چاپ باید خالی یا بزرگ‌تر از ۱۲۰۰ باشد؛ سرور این قاعده را اعمال می‌کند.",
          deleteTitle: "حذف نسخه",
          deleteBody: "نسخه‌ای که آگهی وابسته دارد توسط سرور حذف نمی‌شود.",
          deleting: "در حال حذف…",
          booksLabel: "کتاب",
        }
      : {
          add: "New edition",
          title: "Editions",
          book: "Book",
          chooseBook: "Choose a book",
          publisher: "Publisher",
          editionNumber: "Edition number",
          year: "Print year",
          language: "Language",
          pages: "Page count",
          isbn: "Edition ISBN",
          cover: "Cover type",
          active: "Active",
          yes: "Active",
          no: "Inactive",
          edit: "Edit",
          remove: "Delete",
          empty: "No editions yet",
          emptyBody: "Add real editions per book so listings can reference them.",
          createTitle: "Create edition",
          editTitle: "Edit edition",
          submit: "Save",
          saving: "Saving…",
          created: "Edition created.",
          updated: "Edition updated.",
          removed: "Edition deleted.",
          bookRequired: "Choose a book.",
          yearHint: "Print year must be blank or above 1200; the server enforces this.",
          deleteTitle: "Delete edition",
          deleteBody: "An edition with dependent listings is rejected by the server.",
          deleting: "Deleting…",
          booksLabel: "Book",
        };

  const editions = state.data?.editions.results ?? [];
  const books = state.data?.books.results ?? [];

  const openCreate = () => {
    setEditing(null);
    setDraft({
      book: "",
      publisher: "",
      edition_number: "",
      print_year: "",
      language: "fa",
      page_count: "",
      isbn: "",
      cover_type: "",
      is_active: true,
    });
    setError(null);
    setOpen(true);
  };

  const openEdit = (edition: BookEdition) => {
    setEditing(edition);
    setDraft({
      book: String(edition.book),
      publisher: edition.publisher,
      edition_number: edition.edition_number,
      print_year: edition.print_year === null ? "" : String(edition.print_year),
      language: edition.language,
      page_count: edition.page_count === null ? "" : String(edition.page_count),
      isbn: edition.isbn,
      cover_type: edition.cover_type,
      is_active: edition.is_active,
    });
    setError(null);
    setOpen(true);
  };

  const submit = async () => {
    if (!draft.book) {
      setError(new ApiError(copy.bookRequired));
      return;
    }
    setBusy(true);
    setError(null);
    const payload: EditionInput = {
      book: Number(draft.book),
      publisher: draft.publisher.trim(),
      edition_number: draft.edition_number.trim(),
      print_year: draft.print_year ? Number(draft.print_year) : null,
      language: draft.language.trim() || "fa",
      page_count: draft.page_count ? Number(draft.page_count) : null,
      isbn: draft.isbn.trim(),
      cover_type: draft.cover_type.trim(),
      is_active: draft.is_active,
    };
    try {
      if (editing) {
        await catalogAdminApi.updateEdition(editing.id, payload);
        toast.push(copy.updated, "success");
      } else {
        await catalogAdminApi.createEdition(payload);
        toast.push(copy.created, "success");
      }
      setOpen(false);
      state.reload();
    } catch (caught) {
      setError(asApiError(caught, copy.saving));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await catalogAdminApi.deleteEdition(deleteTarget.id);
      toast.push(copy.removed, "success");
      setDeleteTarget(null);
      state.reload();
    } catch (caught) {
      setDeleteError(asApiError(caught, copy.deleting).message);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <section className="admin-panel">
      <div className="admin-panel-head">
        <div className="info-card-head">
          <Layers size={18} />
          <h2>{copy.title}</h2>
        </div>
        <Button size="sm" icon={<Plus size={14} />} onClick={openCreate}>
          {copy.add}
        </Button>
      </div>

      {state.loading ? (
        <LoadingState rows={4} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : editions.length === 0 ? (
        <EmptyState
          title={copy.empty}
          body={copy.emptyBody}
          icon={<Layers size={22} />}
          action={
            <Button size="sm" onClick={openCreate}>
              {copy.add}
            </Button>
          }
        />
      ) : (
        <div className="admin-table-wrap">
          <table className="data-table admin-table">
            <thead>
              <tr>
                <th>{copy.book}</th>
                <th>{copy.publisher}</th>
                <th>{copy.editionNumber}</th>
                <th>{copy.year}</th>
                <th>{copy.language}</th>
                <th>{copy.pages}</th>
                <th>{copy.isbn}</th>
                <th>{copy.active}</th>
                <th>{copy.edit}</th>
              </tr>
            </thead>
            <tbody>
              {editions.map((edition) => (
                <tr key={edition.id}>
                  <td>
                    <strong>{edition.book_title}</strong>
                    <span className="small muted mono">#{edition.id}</span>
                  </td>
                  <td>{edition.publisher || "—"}</td>
                  <td>{edition.edition_number || "—"}</td>
                  <td>{edition.print_year ? formatNumber(edition.print_year, locale) : "—"}</td>
                  <td>
                    <Badge tone="neutral">{edition.language}</Badge>
                  </td>
                  <td>{edition.page_count ? formatNumber(edition.page_count, locale) : "—"}</td>
                  <td>
                    <span className="mono small" dir="ltr">
                      {edition.isbn || "—"}
                    </span>
                  </td>
                  <td>
                    <ActiveBadge active={edition.is_active} labels={{ yes: copy.yes, no: copy.no }} />
                  </td>
                  <td>
                    <div className="inline-actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<PencilLine size={13} />}
                        onClick={() => openEdit(edition)}
                      >
                        {copy.edit}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setDeleteTarget(edition);
                          setDeleteError(null);
                        }}
                      >
                        <Trash2 size={13} /> {copy.remove}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? copy.editTitle : copy.createTitle}
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              {busy ? copy.saving : copy.submit}
            </Button>
          </>
        }
      >
        <div className="stack-form">
          <SelectField
            label={copy.book}
            value={draft.book}
            required
            onChange={(event) => setDraft({ ...draft, book: event.target.value })}
          >
            <option value="">{copy.chooseBook}</option>
            {books.map((book) => (
              <option key={book.id} value={book.id}>
                {book.title} — {book.author}
              </option>
            ))}
          </SelectField>
          <div className="form-grid two">
            <TextField
              label={copy.publisher}
              value={draft.publisher}
              onChange={(event) => setDraft({ ...draft, publisher: event.target.value })}
            />
            <TextField
              label={copy.editionNumber}
              value={draft.edition_number}
              onChange={(event) => setDraft({ ...draft, edition_number: event.target.value })}
            />
            <TextField
              label={copy.year}
              value={draft.print_year}
              inputMode="numeric"
              dir="ltr"
              hint={copy.yearHint}
              onChange={(event) =>
                setDraft({ ...draft, print_year: event.target.value.replace(/[^\d]/g, "") })
              }
            />
            <TextField
              label={copy.language}
              value={draft.language}
              dir="ltr"
              onChange={(event) => setDraft({ ...draft, language: event.target.value })}
            />
            <TextField
              label={copy.pages}
              value={draft.page_count}
              inputMode="numeric"
              dir="ltr"
              onChange={(event) =>
                setDraft({ ...draft, page_count: event.target.value.replace(/[^\d]/g, "") })
              }
            />
            <TextField
              label={copy.isbn}
              value={draft.isbn}
              dir="ltr"
              onChange={(event) => setDraft({ ...draft, isbn: event.target.value })}
            />
            <TextField
              label={copy.cover}
              value={draft.cover_type}
              onChange={(event) => setDraft({ ...draft, cover_type: event.target.value })}
            />
          </div>
          <label className="toggle-row compact">
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(event) => setDraft({ ...draft, is_active: event.target.checked })}
            />
            <span>
              <strong>{copy.active}</strong>
            </span>
          </label>
          {error && <InlineNote tone="danger">{error.message}</InlineNote>}
        </div>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={copy.deleteTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button variant="danger" loading={deleteBusy} onClick={() => void remove()}>
              {deleteBusy ? copy.deleting : copy.remove}
            </Button>
          </>
        }
      >
        <div className="stack-form">
          <p className="modal-lede">
            {deleteTarget
              ? `${deleteTarget.book_title} · ${deleteTarget.edition_number || "—"} — `
              : ""}
            {copy.deleteBody}
          </p>
          {deleteError && <InlineNote tone="danger">{deleteError}</InlineNote>}
        </div>
      </Modal>
    </section>
  );
}

function settingKind(setting: AdminSettings["settings"][number]): "boolean" | "number" | "string" | "json" {
  if (typeof setting.value === "boolean") return "boolean";
  if (typeof setting.value === "number") return "number";
  if (typeof setting.value === "string") return "string";
  return "json";
}

function settingDisplay(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

export function AdminSettingsPage() {
  const { lang, locale } = useI18n();
  const toast = useToast();
  const [editing, setEditing] = useState<AdminSettings["settings"][number] | null>(null);
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useDocumentTitle(lang === "fa" ? "تنظیمات سیستم" : "System settings");

  const state = useAsync(() => adminApi.settings(), []);

  const copy =
    lang === "fa"
      ? {
          eyebrow: "کنترل عملیاتی",
          title: "تنظیمات سیستم",
          lede: "مقادیر از endpoint تنظیمات مدیریت خوانده می‌شوند. هر تغییر دلیل می‌خواهد و در گزارش ممیزی و تاریخچهٔ تنظیمات ثبت می‌شود.",
          key: "کلید",
          value: "مقدار",
          defaultValue: "پیش‌فرض",
          description: "توضیح",
          updated: "آخرین تغییر",
          never: "تغییر نکرده",
          sensitive: "حساس",
          edit: "ویرایش",
          empty: "تنظیمی برای نمایش نیست",
          editTitle: "ویرایش تنظیم",
          current: "مقدار فعلی",
          next: "مقدار جدید",
          reason: "دلیل تغییر",
          reasonPlaceholder: "دلیل عملیاتی این تغییر را برای audit بنویسید…",
          reasonRequired: "دلیل تغییر الزامی است.",
          submit: "ثبت تغییر",
          saving: "در حال ثبت…",
          saved: "تنظیم به‌روزرسانی شد.",
          invalidJson: "مقدار JSON معتبر نیست.",
          invalidNumber: "مقدار باید عدد باشد.",
          providerNote:
            "تأیید پرداخت، تسویه و پیامک تا زمان تنظیم ارائه‌دهندهٔ تأییدشده به‌صورت بسته (fail-closed) می‌مانند. سرور فعال‌سازی زودهنگام را رد می‌کند.",
          fixedNote:
            "نرخ کمیسیون C2C در MVP ثابت ۵٪ (۵۰۰ bps) است و حداقل کمیسیون باید null بماند؛ رابط این قواعد را دور نمی‌زند.",
          jsonHint: "برای مقدار تهی null و برای ساختارها JSON معتبر وارد کنید.",
          numberHint: "فقط عدد صحیح؛ اعتبارسنجی نهایی سمت سرور است.",
        }
      : {
          eyebrow: "Operational control",
          title: "System settings",
          lede: "Values come from the admin settings endpoint. Every change requires a reason and is recorded in the audit log and setting history.",
          key: "Key",
          value: "Value",
          defaultValue: "Default",
          description: "Description",
          updated: "Last changed",
          never: "Never changed",
          sensitive: "Sensitive",
          edit: "Edit",
          empty: "No settings to show",
          editTitle: "Edit setting",
          current: "Current value",
          next: "New value",
          reason: "Change reason",
          reasonPlaceholder: "Write the operational reason for this change for the audit log…",
          reasonRequired: "A change reason is required.",
          submit: "Record change",
          saving: "Saving…",
          saved: "Setting updated.",
          invalidJson: "The JSON value is not valid.",
          invalidNumber: "The value must be a number.",
          providerNote:
            "Payment, payout and SMS enablement stay fail-closed until an approved provider is configured. The server rejects premature enablement.",
          fixedNote:
            "The C2C commission rate is fixed at 5% (500 bps) in the MVP and the minimum commission must stay null; the interface does not bypass these rules.",
          jsonHint: "Use null for an empty value and valid JSON for structures.",
          numberHint: "Integer only; final validation happens server-side.",
        };

  const settings = state.data?.settings ?? [];

  const openEdit = (setting: AdminSettings["settings"][number]) => {
    setEditing(setting);
    setValue(setting.value === null ? "" : settingDisplay(setting.value));
    setReason("");
    setError(null);
  };

  const submit = async () => {
    if (!editing) return;
    if (!reason.trim()) {
      setError(new ApiError(copy.reasonRequired));
      return;
    }
    const kind = settingKind(editing);
    let parsed: unknown;
    try {
      if (kind === "boolean") {
        parsed = value === "true";
      } else if (kind === "number") {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) {
          setError(new ApiError(copy.invalidNumber));
          return;
        }
        parsed = numeric;
      } else if (kind === "string") {
        parsed = value;
      } else {
        const trimmed = value.trim();
        parsed = trimmed === "" || trimmed === "null" ? null : JSON.parse(trimmed);
      }
    } catch {
      setError(new ApiError(copy.invalidJson));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminApi.updateSetting(editing.key, parsed, reason.trim());
      toast.push(copy.saved, "success");
      setEditing(null);
      state.reload();
    } catch (caught) {
      setError(asApiError(caught, copy.saving));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell active="/admin/settings">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <InlineNote tone="warn" title={copy.sensitive}>
        {copy.providerNote}
      </InlineNote>
      <InlineNote tone="info">{copy.fixedNote}</InlineNote>

      {state.loading ? (
        <LoadingState rows={6} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : settings.length === 0 ? (
        <EmptyState title={copy.empty} icon={<Settings2 size={22} />} />
      ) : (
        <div className="settings-grid">
          {settings.map((setting) => (
            <article key={setting.key} className="setting-card">
              <div className="setting-card-head">
                <div>
                  <code className="setting-key" dir="ltr">
                    {setting.key}
                  </code>
                  <span className="small muted">{setting.description}</span>
                </div>
                {setting.is_sensitive && (
                  <Badge tone="warning">
                    <ShieldCheck size={11} /> {copy.sensitive}
                  </Badge>
                )}
              </div>
              <div className="setting-value-row">
                <div>
                  <span className="setting-label">{copy.value}</span>
                  <strong className="setting-value" dir="ltr">
                    {settingDisplay(setting.value)}
                  </strong>
                </div>
                <div>
                  <span className="setting-label">{copy.defaultValue}</span>
                  <span className="small muted" dir="ltr">
                    {settingDisplay(setting.default)}
                  </span>
                </div>
              </div>
              <div className="setting-card-foot">
                <span className="small muted">
                  {copy.updated}:{" "}
                  {setting.updated_at ? formatDateTime(setting.updated_at, locale) : copy.never}
                </span>
                <Button size="sm" variant="secondary" onClick={() => openEdit(setting)}>
                  <PencilLine size={13} /> {copy.edit}
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={copy.editTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              {busy ? copy.saving : copy.submit}
            </Button>
          </>
        }
      >
        {editing && (
          <div className="stack-form">
            <DataRow label={copy.key}>
              <code dir="ltr">{editing.key}</code>
            </DataRow>
            <DataRow label={copy.current}>
              <code dir="ltr">{settingDisplay(editing.value)}</code>
            </DataRow>
            {settingKind(editing) === "boolean" ? (
              <SelectField
                label={copy.next}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </SelectField>
            ) : settingKind(editing) === "json" ? (
              <TextAreaField
                label={copy.next}
                value={value}
                rows={3}
                dir="ltr"
                hint={copy.jsonHint}
                placeholder="null"
                onChange={(event) => setValue(event.target.value)}
              />
            ) : (
              <TextField
                label={copy.next}
                value={value}
                dir="ltr"
                inputMode={settingKind(editing) === "number" ? "numeric" : undefined}
                hint={settingKind(editing) === "number" ? copy.numberHint : undefined}
                onChange={(event) => setValue(event.target.value)}
              />
            )}
            <TextAreaField
              label={copy.reason}
              value={reason}
              rows={3}
              maxLength={500}
              required
              placeholder={copy.reasonPlaceholder}
              onChange={(event) => setReason(event.target.value)}
            />
            {error && <InlineNote tone="danger">{error.message}</InlineNote>}
            {editing.is_sensitive && <InlineNote tone="warn">{copy.providerNote}</InlineNote>}
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export function AdminAuditPage() {
  const { lang, locale } = useI18n();
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AuditLog | null>(null);

  useDocumentTitle(lang === "fa" ? "گزارش ممیزی" : "Audit log");

  const state = useAsync(
    () =>
      adminApi.auditLogs({
        page,
        page_size: 50,
        action: action || undefined,
        entity_type: entityType || undefined,
        search: search || undefined,
        ordering: "-created_at",
      }),
    [page, action, entityType, search],
  );

  const copy =
    lang === "fa"
      ? {
          eyebrow: "ردپای تغییرات",
          title: "گزارش ممیزی",
          lede: "هر اقدام حساس با عامل، موجودیت، فراداده و IP ثبت می‌شود. فیلترها با فیلدهای واقعی endpoint هم‌خوان‌اند.",
          action: "اقدام",
          entityType: "نوع موجودیت",
          search: "جست‌وجوی اقدام، موجودیت یا شناسه",
          all: "همه",
          actor: "عامل",
          entity: "موجودیت",
          ip: "IP",
          created: "زمان",
          detail: "جزئیات",
          open: "دیدن",
          empty: "رکوردی با این فیلتر نیست",
          emptyBody: "فیلتر را تغییر دهید یا بعداً دوباره بررسی کنید.",
          detailTitle: "جزئیات رکورد ممیزی",
          metadata: "فراداده",
          none: "—",
          note: "فیلترهای اقدام و نوع موجودیت تطابق دقیق دارند؛ جست‌وجو آزاد است.",
        }
      : {
          eyebrow: "Change trail",
          title: "Audit log",
          lede: "Every sensitive action records the actor, entity, metadata and IP. Filters map to the real endpoint fields.",
          action: "Action",
          entityType: "Entity type",
          search: "Search action, entity or ID",
          all: "All",
          actor: "Actor",
          entity: "Entity",
          ip: "IP",
          created: "Time",
          detail: "Details",
          open: "View",
          empty: "No record in this filter",
          emptyBody: "Change the filter or check again later.",
          detailTitle: "Audit record details",
          metadata: "Metadata",
          none: "—",
          note: "Action and entity-type filters are exact matches; search is free text.",
        };

  const logs = state.data?.results ?? [];

  return (
    <AdminShell active="/admin/audit">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.lede} />
      <div className="admin-toolbar">
        <TextField
          label={copy.action}
          value={action}
          dir="ltr"
          placeholder="order.created"
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
        />
        <TextField
          label={copy.entityType}
          value={entityType}
          dir="ltr"
          placeholder="listing"
          onChange={(event) => {
            setEntityType(event.target.value);
            setPage(1);
          }}
        />
        <label className="admin-search">
          <Search size={15} />
          <input
            type="search"
            value={search}
            placeholder={copy.search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>
      <p className="small muted">{copy.note}</p>

      {state.loading ? (
        <LoadingState rows={6} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : logs.length === 0 ? (
        <EmptyState title={copy.empty} body={copy.emptyBody} icon={<ScrollText size={23} />} />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="data-table admin-table audit-table">
              <thead>
                <tr>
                  <th>{copy.actor}</th>
                  <th>{copy.action}</th>
                  <th>{copy.entity}</th>
                  <th>{copy.ip}</th>
                  <th>{copy.created}</th>
                  <th>{copy.detail}</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <strong>{log.actor?.display_name ?? copy.none}</strong>
                      <span className="small muted" dir="ltr">
                        {log.actor_phone || copy.none}
                      </span>
                    </td>
                    <td>
                      <code className="mono small" dir="ltr">
                        {log.action}
                      </code>
                    </td>
                    <td>
                      <Badge tone="neutral">{log.entity_type}</Badge>
                      <span className="small muted mono" dir="ltr">
                        {log.entity_id}
                      </span>
                    </td>
                    <td>
                      <span className="mono small" dir="ltr">
                        {log.ip_address || copy.none}
                      </span>
                    </td>
                    <td>
                      <span className="small">{formatDateTime(log.created_at, locale)}</span>
                    </td>
                    <td>
                      <Button size="sm" variant="secondary" onClick={() => setDetail(log)}>
                        <FileJson size={13} /> {copy.open}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.data && (
            <Pagination page={page} count={state.data.count} pageSize={50} onChange={setPage} />
          )}
        </>
      )}

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={copy.detailTitle}
        wide
        footer={
          <Button variant="secondary" onClick={() => setDetail(null)}>
            {lang === "fa" ? "بستن" : "Close"}
          </Button>
        }
      >
        {detail && (
          <div className="stack-form">
            <DataRow label={copy.action}>
              <code dir="ltr">{detail.action}</code>
            </DataRow>
            <DataRow label={copy.actor}>
              {detail.actor?.display_name ?? copy.none}
              {detail.actor_phone ? ` · ${detail.actor_phone}` : ""}
            </DataRow>
            <DataRow label={copy.entity}>
              {detail.entity_type} · {detail.entity_id}
            </DataRow>
            <DataRow label={copy.created}>{formatDateTime(detail.created_at, locale)}</DataRow>
            <DataRow label={copy.ip}>
              <span dir="ltr">{detail.ip_address || copy.none}</span>
            </DataRow>
            <div>
              <span className="setting-label">{copy.metadata}</span>
              <pre className="json-block" dir="ltr">
                {JSON.stringify(detail.metadata, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

const REQUEST_STATUS_LABEL: Record<string, { fa: string; en: string }> = {
  OPEN: { fa: "باز", en: "Open" },
  QUOTED: { fa: "پیشنهاد رسیده", en: "Quoted" },
  ACCEPTED: { fa: "پذیرفته‌شده", en: "Accepted" },
  FULFILLED: { fa: "تأمین‌شده", en: "Fulfilled" },
  CANCELLED: { fa: "لغو‌شده", en: "Cancelled" },
  EXPIRED: { fa: "منقضی", en: "Expired" },
};

const OFFER_STATUS_LABEL: Record<string, { fa: string; en: string }> = {
  ACTIVE: { fa: "فعال", en: "Active" },
  ACCEPTED: { fa: "پذیرفته‌شده", en: "Accepted" },
  EXPIRED: { fa: "منقضی", en: "Expired" },
  CANCELLED: { fa: "لغو‌شده", en: "Cancelled" },
};

function defaultExpiry(): string {
  const date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

type OfferDraft = {
  supplier: string;
  book_edition: string;
  title_snapshot: string;
  sale_price_rial: string;
  supply_cost_rial: string;
  direct_cost_rial: string;
  quantity_available: string;
  expires_at: string;
  notes: string;
};

export function AdminSourcingPage() {
  const { lang, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [offerTarget, setOfferTarget] = useState<BookRequest | null>(null);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [supplierBusy, setSupplierBusy] = useState(false);
  const [supplierError, setSupplierError] = useState<ApiError | null>(null);
  const [editionQuery, setEditionQuery] = useState("");
  const debouncedEditionQuery = useDebounced(editionQuery, 350);
  const [draft, setDraft] = useState<OfferDraft>({
    supplier: "",
    book_edition: "",
    title_snapshot: "",
    sale_price_rial: "",
    supply_cost_rial: "",
    direct_cost_rial: "0",
    quantity_available: "1",
    expires_at: defaultExpiry(),
    notes: "",
  });
  const [supplierDraft, setSupplierDraft] = useState({
    name: "",
    contact_name: "",
    phone: "",
    email: "",
    notes: "",
  });

  useDocumentTitle(lang === "fa" ? "تأمین کتاب — مدیریت" : "Sourcing admin");

  const state = useAsync(async () => {
    const [requests, offers, suppliers] = await Promise.all([
      adminApi.bookRequests({ page_size: 100, ordering: "-created_at" }),
      adminApi.sourcingOffers(),
      adminApi.suppliers(),
    ]);
    return { requests, offers, suppliers };
  }, []);

  const editionsState = useAsync(
    () => catalogApi.editions({ page_size: 30, search: debouncedEditionQuery || undefined }),
    [debouncedEditionQuery],
    { immediate: offerTarget !== null },
  );

  const copy =
    lang === "fa"
      ? {
          eyebrow: "زنجیرهٔ تأمین",
          title: "تأمین کتاب",
          lede: "درخواست‌های واقعی دانشجویان را ببینید، تأمین‌کننده ثبت کنید و پیشنهاد با قیمت، هزینه و انقضای مشخص بسازید. تأیید نهایی و ساخت سفارش با خریدار است.",
          requests: "درخواست‌های کتاب",
          offers: "پیشنهادهای تأمین",
          suppliers: "تأمین‌کنندگان",
          filter: "وضعیت درخواست",
          all: "همه",
          addSupplier: "تأمین‌کنندهٔ تازه",
          createOffer: "ثبت پیشنهاد",
          emptyRequests: "درخواستی با این فیلتر نیست",
          emptyRequestsBody: "درخواست‌های تأمین از صفحهٔ تأمین دانشجو ثبت می‌شوند.",
          emptyOffers: "پیشنهادی ثبت نشده است",
          emptyOffersBody: "برای درخواست باز، نخستین پیشنهاد واقعی را ثبت کنید.",
          emptySuppliers: "تأمین‌کننده‌ای ثبت نشده است",
          emptySuppliersBody: "برای ثبت پیشنهاد، ابتدا یک تأمین‌کنندهٔ فعال بسازید.",
          request: "درخواست",
          requester: "متقاضی",
          book: "کتاب",
          status: "وضعیت",
          budget: "سقف بودجه",
          created: "ثبت",
          offersCount: "پیشنهاد",
          supplier: "تأمین‌کننده",
          price: "قیمت فروش",
          margin: "حاشیه",
          quantity: "تعداد",
          expires: "انقضا",
          actions: "اقدام",
          active: "فعال",
          inactive: "غیرفعال",
          offerTitle: "ثبت پیشنهاد تأمین",
          offerBody:
            "قیمت و هزینهٔ واقعی را وارد کنید. سرور موجودی و پذیرش خریدار را مدیریت می‌کند؛ موفقیت سفارش از این فرم ساخته نمی‌شود.",
          chooseSupplier: "تأمین‌کننده را انتخاب کنید",
          chooseEdition: "نسخهٔ کاتالوگ (اختیاری)",
          noEdition: "بدون اتصال به نسخه",
          editionSearch: "جست‌وجوی نسخه در کاتالوگ",
          titleSnapshot: "عنوان پیشنهاد",
          salePrice: "قیمت فروش (ریال)",
          supplyCost: "هزینهٔ تأمین (ریال)",
          directCost: "هزینهٔ مستقیم (ریال)",
          quantityLabel: "تعداد قابل تأمین",
          expiryLabel: "انقضای پیشنهاد",
          notes: "یادداشت",
          submit: "ثبت پیشنهاد",
          submitting: "در حال ثبت…",
          createdOffer: "پیشنهاد ثبت شد.",
          supplierTitle: "ثبت تأمین‌کننده",
          supplierName: "نام تأمین‌کننده",
          contactName: "نام رابط",
          phone: "تلفن",
          email: "ایمیل",
          supplierNotes: "یادداشت",
          saveSupplier: "ثبت تأمین‌کننده",
          supplierSaved: "تأمین‌کننده ثبت شد.",
          required: "فیلدهای لازم را کامل کنید.",
          numberError: "قیمت‌ها و تعداد باید عدد معتبر باشند.",
          expiryError: "انقضا باید در آینده باشد.",
          supplierRequired: "تأمین‌کننده را انتخاب کنید.",
          search: "جست‌وجوی عنوان، نویسنده یا متقاضی",
          supplierNameRequired: "نام تأمین‌کننده الزامی است.",
          trust:
            "این صفحه هیچ موجودی یا قیمتی نمی‌سازد؛ فقط همان چیزی را ثبت می‌کند که مدیریت وارد کرده و سرور می‌پذیرد.",
          adminNote: "یادداشت مدیریت",
          markQuoted: "درخواست با ثبت پیشنهاد به وضعیت QUOTED می‌رود.",
        }
      : {
          eyebrow: "Supply chain",
          title: "Book sourcing",
          lede: "See real student requests, register suppliers and create offers with explicit price, cost and expiry. The buyer makes the final acceptance that creates the order.",
          requests: "Book requests",
          offers: "Sourcing offers",
          suppliers: "Suppliers",
          filter: "Request status",
          all: "All",
          addSupplier: "New supplier",
          createOffer: "Create offer",
          emptyRequests: "No request in this filter",
          emptyRequestsBody: "Sourcing requests are submitted from the student sourcing page.",
          emptyOffers: "No offers yet",
          emptyOffersBody: "Create the first real offer for an open request.",
          emptySuppliers: "No suppliers yet",
          emptySuppliersBody: "Create an active supplier before recording an offer.",
          request: "Request",
          requester: "Requester",
          book: "Book",
          status: "Status",
          budget: "Budget cap",
          created: "Created",
          offersCount: "offers",
          supplier: "Supplier",
          price: "Sale price",
          margin: "Margin",
          quantity: "Qty",
          expires: "Expires",
          actions: "Action",
          active: "Active",
          inactive: "Inactive",
          offerTitle: "Record sourcing offer",
          offerBody:
            "Enter real prices and costs. The server manages inventory and buyer acceptance; this form does not fabricate order success.",
          chooseSupplier: "Choose a supplier",
          chooseEdition: "Catalog edition (optional)",
          noEdition: "No edition link",
          editionSearch: "Search catalog editions",
          titleSnapshot: "Offer title",
          salePrice: "Sale price (IRR)",
          supplyCost: "Supply cost (IRR)",
          directCost: "Direct cost (IRR)",
          quantityLabel: "Available quantity",
          expiryLabel: "Offer expiry",
          notes: "Notes",
          submit: "Create offer",
          submitting: "Saving…",
          createdOffer: "Offer recorded.",
          supplierTitle: "Register supplier",
          supplierName: "Supplier name",
          contactName: "Contact name",
          phone: "Phone",
          email: "Email",
          supplierNotes: "Notes",
          saveSupplier: "Save supplier",
          supplierSaved: "Supplier registered.",
          required: "Complete the required fields.",
          numberError: "Prices and quantity must be valid numbers.",
          expiryError: "Expiry must be in the future.",
          supplierRequired: "Choose a supplier.",
          search: "Search title, author or requester",
          supplierNameRequired: "Supplier name is required.",
          trust:
            "This page invents no stock or price; it records only what the admin enters and the server accepts.",
          adminNote: "Admin note",
          markQuoted: "Recording an offer moves the request to QUOTED.",
        };

  const requests = state.data?.requests.results ?? [];
  const offers = state.data?.offers.results ?? [];
  const suppliers = state.data?.suppliers.results ?? [];
  const editions = editionsState.data?.results ?? [];

  const filteredRequests = useMemo(() => {
    const term = search.trim().toLowerCase();
    return requests.filter((request) => {
      if (status && request.status !== status) return false;
      if (!term) return true;
      return `${request.title} ${request.author} ${request.isbn} ${request.requester}`
        .toLowerCase()
        .includes(term);
    });
  }, [requests, search, status]);

  const offersByRequest = useMemo(() => {
    const map = new Map<number, number>();
    offers.forEach((offer) => {
      map.set(offer.book_request, (map.get(offer.book_request) ?? 0) + 1);
    });
    return map;
  }, [offers]);

  const openOffer = (request: BookRequest) => {
    setOfferTarget(request);
    setEditionQuery("");
    setError(null);
    setDraft({
      supplier: suppliers.find((supplier) => supplier.is_active)?.id
        ? String(suppliers.find((supplier) => supplier.is_active)?.id)
        : "",
      book_edition: "",
      title_snapshot: request.title,
      sale_price_rial: "",
      supply_cost_rial: "",
      direct_cost_rial: "0",
      quantity_available: "1",
      expires_at: defaultExpiry(),
      notes: "",
    });
  };

  const submitOffer = async () => {
    if (!offerTarget) return;
    if (!draft.supplier) {
      setError(new ApiError(copy.supplierRequired));
      return;
    }
    const sale = Number(draft.sale_price_rial);
    const supply = Number(draft.supply_cost_rial);
    const direct = Number(draft.direct_cost_rial || 0);
    const quantity = Number(draft.quantity_available);
    if (
      !Number.isFinite(sale) ||
      sale < 1 ||
      !Number.isFinite(supply) ||
      supply < 0 ||
      !Number.isFinite(direct) ||
      direct < 0 ||
      !Number.isFinite(quantity) ||
      quantity < 1
    ) {
      setError(new ApiError(copy.numberError));
      return;
    }
    const expires = new Date(draft.expires_at);
    if (Number.isNaN(expires.getTime()) || expires.getTime() <= Date.now()) {
      setError(new ApiError(copy.expiryError));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminApi.createSourcingOffer({
        book_request: offerTarget.id,
        supplier: Number(draft.supplier),
        book_edition: draft.book_edition ? Number(draft.book_edition) : null,
        title_snapshot: draft.title_snapshot.trim() || offerTarget.title,
        sale_price_rial: Math.round(sale),
        supply_cost_rial: Math.round(supply),
        direct_cost_rial: Math.round(direct),
        quantity_available: Math.round(quantity),
        expires_at: expires.toISOString(),
        notes: draft.notes.trim(),
      });
      toast.push(copy.createdOffer, "success");
      setOfferTarget(null);
      state.reload();
    } catch (caught) {
      setError(asApiError(caught, copy.submitting));
    } finally {
      setBusy(false);
    }
  };

  const submitSupplier = async () => {
    if (!supplierDraft.name.trim()) {
      setSupplierError(new ApiError(copy.supplierNameRequired));
      return;
    }
    setSupplierBusy(true);
    setSupplierError(null);
    try {
      await adminApi.createSupplier({
        name: supplierDraft.name.trim(),
        contact_name: supplierDraft.contact_name.trim(),
        phone: supplierDraft.phone.trim(),
        email: supplierDraft.email.trim(),
        notes: supplierDraft.notes.trim(),
        is_active: true,
      });
      toast.push(copy.supplierSaved, "success");
      setSupplierDraft({ name: "", contact_name: "", phone: "", email: "", notes: "" });
      setSupplierOpen(false);
      state.reload();
    } catch (caught) {
      setSupplierError(asApiError(caught, copy.saveSupplier));
    } finally {
      setSupplierBusy(false);
    }
  };

  const requestLabel = (statusValue: string) =>
    REQUEST_STATUS_LABEL[statusValue]?.[lang] ?? statusValue;
  const offerLabel = (statusValue: string) =>
    OFFER_STATUS_LABEL[statusValue]?.[lang] ?? statusValue;

  const supplierName = (id: number) =>
    suppliers.find((supplier) => supplier.id === id)?.name ?? `#${id}`;

  return (
    <AdminShell active="/admin/sourcing">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          <>
            <Button variant="secondary" icon={<Store size={15} />} onClick={() => setSupplierOpen(true)}>
              {copy.addSupplier}
            </Button>
          </>
        }
      />
      <InlineNote tone="info">{copy.trust}</InlineNote>

      {state.loading ? (
        <LoadingState rows={6} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : (
        <>
          <div className="admin-kpis">
            <Stat label={copy.requests} value={formatNumber(requests.length, locale)} />
            <Stat
              label={copy.offers}
              value={formatNumber(offers.filter((offer) => offer.status === "ACTIVE").length, locale)}
              hint={`${formatNumber(offers.length, locale)} total`}
              tone="accent"
            />
            <Stat
              label={copy.suppliers}
              value={formatNumber(suppliers.length, locale)}
              hint={`${formatNumber(suppliers.filter((supplier) => supplier.is_active).length, locale)} ${copy.active}`}
            />
          </div>

          <div className="admin-toolbar">
            <label className="toolbar-select">
              <span>{copy.filter}</span>
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="">{copy.all}</option>
                {Object.keys(REQUEST_STATUS_LABEL).map((value) => (
                  <option key={value} value={value}>
                    {requestLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            <label className="admin-search">
              <Search size={15} />
              <input
                type="search"
                value={search}
                placeholder={copy.search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>

          <div className="sourcing-admin-grid">
            <section className="admin-panel">
              <div className="admin-panel-head">
                <div className="info-card-head">
                  <BookOpen size={18} />
                  <h2>{copy.requests}</h2>
                </div>
              </div>
              {filteredRequests.length === 0 ? (
                <EmptyState
                  compact
                  title={copy.emptyRequests}
                  body={copy.emptyRequestsBody}
                  icon={<BookOpen size={22} />}
                />
              ) : (
                <div className="admin-table-wrap">
                  <table className="data-table admin-table">
                    <thead>
                      <tr>
                        <th>{copy.request}</th>
                        <th>{copy.status}</th>
                        <th>{copy.budget}</th>
                        <th>{copy.offersCount}</th>
                        <th>{copy.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRequests.map((request) => (
                        <tr key={request.id}>
                          <td>
                            <strong>{request.title}</strong>
                            <span className="small muted">{request.author || "—"}</span>
                            <span className="small muted mono">
                              #{request.id} · {copy.requester} #{request.requester}
                            </span>
                          </td>
                          <td>
                            <Badge
                              tone={
                                request.status === "OPEN"
                                  ? "info"
                                  : request.status === "QUOTED"
                                    ? "warning"
                                    : request.status === "ACCEPTED" ||
                                        request.status === "FULFILLED"
                                      ? "success"
                                      : "muted"
                              }
                            >
                              {requestLabel(request.status)}
                            </Badge>
                            <span className="small muted">
                              {formatDateTime(request.created_at, locale)}
                            </span>
                          </td>
                          <td>
                            <Money rial={request.max_budget_rial} showToman />
                          </td>
                          <td>{formatNumber(offersByRequest.get(request.id) ?? 0, locale)}</td>
                          <td>
                            {(request.status === "OPEN" || request.status === "QUOTED") && (
                              <Button
                                size="sm"
                                onClick={() => openOffer(request)}
                                icon={<Plus size={13} />}
                              >
                                {copy.createOffer}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div className="info-card-head">
                  <Coins size={18} />
                  <h2>{copy.offers}</h2>
                </div>
              </div>
              {offers.length === 0 ? (
                <EmptyState
                  compact
                  title={copy.emptyOffers}
                  body={copy.emptyOffersBody}
                  icon={<Coins size={22} />}
                />
              ) : (
                <div className="admin-table-wrap">
                  <table className="data-table admin-table">
                    <thead>
                      <tr>
                        <th>{copy.book}</th>
                        <th>{copy.supplier}</th>
                        <th>{copy.price}</th>
                        <th>{copy.margin}</th>
                        <th>{copy.quantity}</th>
                        <th>{copy.expires}</th>
                        <th>{copy.status}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {offers.map((offer: AdminSourcingOffer) => (
                        <tr key={offer.id}>
                          <td>
                            <strong>{offer.title_snapshot || `#${offer.book_request}`}</strong>
                            <span className="small muted mono">
                              {copy.request} #{offer.book_request}
                            </span>
                            {offer.book_edition && (
                              <span className="small muted">edition #{offer.book_edition}</span>
                            )}
                          </td>
                          <td>{offer.supplier_name || supplierName(offer.supplier)}</td>
                          <td>
                            <Money rial={offer.sale_price_rial} showToman />
                            <span className="small muted">
                              {formatMoney(offer.supply_cost_rial, locale, "IRR")}
                            </span>
                          </td>
                          <td>
                            <Money rial={offer.expected_margin_rial} showToman />
                          </td>
                          <td>{formatNumber(offer.quantity_available, locale)}</td>
                          <td>
                            <span className="small">
                              {formatDateTime(offer.expires_at, locale)}
                            </span>
                          </td>
                          <td>
                            <Badge
                              tone={
                                offer.status === "ACTIVE"
                                  ? "success"
                                  : offer.status === "ACCEPTED"
                                    ? "info"
                                    : "muted"
                              }
                            >
                              {offerLabel(offer.status)}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div className="info-card-head">
                  <Truck size={18} />
                  <h2>{copy.suppliers}</h2>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setSupplierOpen(true)}>
                  <Plus size={13} /> {copy.addSupplier}
                </Button>
              </div>
              {suppliers.length === 0 ? (
                <EmptyState
                  compact
                  title={copy.emptySuppliers}
                  body={copy.emptySuppliersBody}
                  icon={<Truck size={22} />}
                />
              ) : (
                <ul className="supplier-list">
                  {suppliers.map((supplier: Supplier) => (
                    <li key={supplier.id}>
                      <span className="supplier-mark">
                        <Store size={17} />
                      </span>
                      <div>
                        <strong>{supplier.name}</strong>
                        <span className="small muted">
                          {supplier.contact_name || "—"} ·{" "}
                          <span dir="ltr">{supplier.phone || "—"}</span>
                        </span>
                      </div>
                      <ActiveBadge
                        active={supplier.is_active}
                        labels={{ yes: copy.active, no: copy.inactive }}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      <Modal
        open={offerTarget !== null}
        onClose={() => setOfferTarget(null)}
        title={copy.offerTitle}
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setOfferTarget(null)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button loading={busy} onClick={() => void submitOffer()}>
              {busy ? copy.submitting : copy.submit}
            </Button>
          </>
        }
      >
        {offerTarget && (
          <div className="stack-form">
            <DataRow label={copy.request}>
              #{offerTarget.id} · {offerTarget.title}
              {offerTarget.author ? ` — ${offerTarget.author}` : ""}
            </DataRow>
            <p className="small muted">{copy.offerBody}</p>
            {suppliers.length === 0 ? (
              <InlineNote tone="warn">{copy.emptySuppliersBody}</InlineNote>
            ) : (
              <SelectField
                label={copy.supplier}
                value={draft.supplier}
                required
                onChange={(event) => setDraft({ ...draft, supplier: event.target.value })}
              >
                <option value="">{copy.chooseSupplier}</option>
                {suppliers
                  .filter((supplier) => supplier.is_active)
                  .map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
              </SelectField>
            )}
            <div className="form-grid two">
              <TextField
                label={copy.salePrice}
                value={draft.sale_price_rial}
                inputMode="numeric"
                dir="ltr"
                required
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    sale_price_rial: event.target.value.replace(/[^\d]/g, ""),
                  })
                }
              />
              <TextField
                label={copy.supplyCost}
                value={draft.supply_cost_rial}
                inputMode="numeric"
                dir="ltr"
                required
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    supply_cost_rial: event.target.value.replace(/[^\d]/g, ""),
                  })
                }
              />
              <TextField
                label={copy.directCost}
                value={draft.direct_cost_rial}
                inputMode="numeric"
                dir="ltr"
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    direct_cost_rial: event.target.value.replace(/[^\d]/g, ""),
                  })
                }
              />
              <TextField
                label={copy.quantityLabel}
                value={draft.quantity_available}
                inputMode="numeric"
                dir="ltr"
                required
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    quantity_available: event.target.value.replace(/[^\d]/g, ""),
                  })
                }
              />
              <TextField
                label={copy.titleSnapshot}
                value={draft.title_snapshot}
                onChange={(event) =>
                  setDraft({ ...draft, title_snapshot: event.target.value })
                }
              />
              <TextField
                label={copy.expiryLabel}
                type="datetime-local"
                value={draft.expires_at}
                required
                onChange={(event) => setDraft({ ...draft, expires_at: event.target.value })}
              />
            </div>

            <div className="edition-picker-block">
              <TextField
                label={copy.editionSearch}
                value={editionQuery}
                placeholder={copy.editionSearch}
                onChange={(event) => setEditionQuery(event.target.value)}
              />
              <SelectField
                label={copy.chooseEdition}
                value={draft.book_edition}
                onChange={(event) => setDraft({ ...draft, book_edition: event.target.value })}
              >
                <option value="">{copy.noEdition}</option>
                {editions.map((edition) => (
                  <option key={edition.id} value={edition.id}>
                    {edition.book_title} — {edition.publisher || "—"} ·{" "}
                    {edition.edition_number || "—"}
                  </option>
                ))}
              </SelectField>
              {editionsState.error && <InlineNote tone="danger">{editionsState.error.message}</InlineNote>}
            </div>

            <TextAreaField
              label={copy.notes}
              value={draft.notes}
              rows={3}
              maxLength={2000}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            />
            {error && <InlineNote tone="danger">{error.message}</InlineNote>}
            <InlineNote tone="warn">{copy.markQuoted}</InlineNote>
          </div>
        )}
      </Modal>

      <Modal
        open={supplierOpen}
        onClose={() => setSupplierOpen(false)}
        title={copy.supplierTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSupplierOpen(false)}>
              {lang === "fa" ? "انصراف" : "Cancel"}
            </Button>
            <Button loading={supplierBusy} onClick={() => void submitSupplier()}>
              {supplierBusy ? copy.submitting : copy.saveSupplier}
            </Button>
          </>
        }
      >
        <div className="stack-form">
          <TextField
            label={copy.supplierName}
            value={supplierDraft.name}
            required
            onChange={(event) => setSupplierDraft({ ...supplierDraft, name: event.target.value })}
          />
          <div className="form-grid two">
            <TextField
              label={copy.contactName}
              value={supplierDraft.contact_name}
              onChange={(event) =>
                setSupplierDraft({ ...supplierDraft, contact_name: event.target.value })
              }
            />
            <TextField
              label={copy.phone}
              value={supplierDraft.phone}
              dir="ltr"
              onChange={(event) => setSupplierDraft({ ...supplierDraft, phone: event.target.value })}
            />
            <TextField
              label={copy.email}
              value={supplierDraft.email}
              dir="ltr"
              type="email"
              onChange={(event) => setSupplierDraft({ ...supplierDraft, email: event.target.value })}
            />
          </div>
          <TextAreaField
            label={copy.supplierNotes}
            value={supplierDraft.notes}
            rows={3}
            maxLength={4000}
            onChange={(event) => setSupplierDraft({ ...supplierDraft, notes: event.target.value })}
          />
          {supplierError && <InlineNote tone="danger">{supplierError.message}</InlineNote>}
        </div>
      </Modal>
    </AdminShell>
  );
}
